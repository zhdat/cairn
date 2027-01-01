import { around, inside, offset, shuffle, spots, spread, zonesIn, type Polygons, type Spot } from './areas'
import { CLIMB_COST, comma, EACH, guessed, measure, NO_LOT, NONE, ratio, RELIEF_WEIGHT, reliefGap, sized, sketch, strict, TOO_FAR, trailRemarks } from './fit'
import { distance, type LonLat } from './geo'
import { guideFor } from './guide'
import { lots } from './parking'
import { circuit, common, fresh, joined, repeated, toPlan, trimSpurs } from './pieces'
import type { Measure, Proposal, Request, Step } from './proposal'
import { outAndBack } from './route'
import { closeEnough, driveTimes } from './routing'
import { ideas, looks, place, sightsIn, suits, title, type Looks, type Placed } from './sights'
import { duration, SPORTS } from './sport'
import { overview } from './terrain'
import { avoidClimbs, breathe, link, loadNetwork, nearest, tracing, waymarked, type Known, type Quality, type Network as Trails } from './trails'
import { centre, gapTo, missed, names, orders, REACH, ring, rough, tours } from './via'

/**
 * Une balade balisée, à partir du point le plus proche d'un départ possible, à `near` mètres au plus. `legal` : là où l'on peut aussi
 * partir d'une route, faute de parking connu.
 */
function fromDoor(net: Trails, k: Known, doors: LonLat[], near: number, legal: ((p: LonLat) => boolean) | null): { legs: LonLat[][]; door: LonLat | null } | null {
  const tried = k.closed ? [...k.nodes.slice(0, -1).keys()] : [0, k.nodes.length - 1]
  let best: { metres: number; at: number; door: LonLat | null } = { metres: near, at: -1, door: null }
  for (const at of tried)
    for (const door of doors) {
      const metres = distance(net.nodes[k.nodes[at]], door)
      if (metres < best.metres) best = { metres, at, door }
    }
  if (best.at < 0 && legal) best.at = tried.find((at) => net.from[k.nodes[at]].some((e) => net.edges[e].road) && legal(net.nodes[k.nodes[at]])) ?? -1
  if (best.at < 0) return null
  const track = tracing(net, k, best.at)
  if (!k.closed && best.at) track.reverse()
  // Quelques points de passage : la trace reste facile à modifier.
  const count = Math.min(4, track.length - 1)
  const marks = Array.from({ length: count + 1 }, (_, i) => Math.round((i * (track.length - 1)) / count))
  return { legs: marks.slice(1).map((to, i) => track.slice(marks[i], to + 1)), door: best.door }
}

/** Rando et trail : balades balisées qui existent déjà, et parcours inédits assemblés sur les sentiers du secteur. */
export async function assembled(req: Request, within: Promise<Polygons> | null, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const { sport, goal, relief, loop, seen, mood = 'any', via = [] } = req
  const guess = guessed(req)
  const size = Math.max(Math.min(14_000, guess * (loop ? 0.35 : 0.5) + 1500), ...(req.drive ? [] : via.map((v) => distance(req.from, v.at) + 2000)))

  let zones: { name: string; at: LonLat }[] = [{ name: '', at: req.from }]
  let reach: Polygons | null = null
  if (within) {
    onStep('Recherche des secteurs à portée de voiture…')
    reach = await within
    zones = via.length ? [{ name: '', at: centre(via) }] : zonesIn(reach, req.date, false).slice(0, 6)
    if (!zones.length) throw new Error(TOO_FAR)
  }
  const running = sport !== 'hike'
  /** Un terrain où l'on ne court pas pèse presque autant que la route. */
  const clumsy = ({ rough, unsure }: Quality) => (running ? 3 * rough + 2 * unsure : 0)
  type Found = { legs: LonLat[][]; track: LonLat[]; quality: Quality; m: Measure; again: number; bearing: number; metres: number; place: string; known: string | null; looks: Looks; world: World }
  type World = { net: Trails; ele: Awaited<ReturnType<typeof overview>>; waters: Spot[] }
  const score = (t: Found) =>
    (strict(goal) ? 6 : 3.5) * Math.abs(Math.log(ratio(goal, t.m))) + 1.5 * t.again + RELIEF_WEIGHT * reliefGap(relief, sport, t.m) + 4 * t.quality.road + clumsy(t.quality) - 0.9 * t.quality.marked - t.looks.value
  const off = (t: Found) => Math.abs(Math.log(ratio(goal, t.m)))
  /** Écart jugé bon : on cherche encore tant qu'il n'y en a pas assez. */
  const close = strict(goal) ? 0.12 : 0.3
  const whole = (legs: LonLat[][]) => (loop ? joined(legs) : joined([...legs, joined(legs).toReversed()]))
  const all: Found[] = []
  /** Les meilleures d'une sorte, toutes différentes. */
  const pick = (known: boolean, others: Found[] = []) => {
    const mine = all.filter((t) => (t.known !== null) === known && off(t) < 0.5).sort((a, b) => score(a) - score(b))
    // Inédit, mais sur des sentiers balisés, sauf s'il n'y en a pas.
    const signed = mine.filter((t) => t.quality.marked >= 0.4)
    if (!known && signed.length) mine.splice(0, mine.length, ...signed)
    const wanted = mine.filter((t) => suits(t.looks, mood))
    if (wanted.length) mine.splice(0, mine.length, ...wanted)
    // La longueur demandée passe avant les beaux endroits et le relief ; une durée n'est qu'estimée, on y est plus souple.
    const exact = mine.filter((t) => off(t) < (strict(goal) ? close : 0.2))
    if (exact.length) mine.splice(0, mine.length, ...exact)
    const kept: Found[] = []
    for (const t of mine) if (kept.length < EACH && score(t) <= score(mine[0]) + 1 && [...others, ...kept].every((k) => common(t.track, k.track) < 0.7)) kept.push(t)
    return kept
  }
  const load = (zone: (typeof zones)[number]) => {
    const wide = reach ? 12_000 : size
    const height = overview(zone.at, wide + 3000, signal)
    return Promise.all([
      loadNetwork(zone.at, wide, signal, running), reach ? spots('parking', around(zone.at, wide), signal) : [], height,
      // Sans les lieux, on cherche encore des boucles, moins intéressantes.
      height.then((e) => sightsIn(around(zone.at, wide), e, signal)).catch((e) => (signal.throwIfAborted(), console.error(e), [])),
      Promise.all([spots('water', around(zone.at, wide), signal), spots('hut', around(zone.at, wide), signal)]).then(([w, h]) => [...w, ...h.filter((x) => x.main)]).catch((e) => (signal.throwIfAborted(), console.error(e), [])),
    ])
  }
  /** Le secteur suivant se charge pendant qu'on calcule. */
  let ahead: ReturnType<typeof load> | null = null
  for (const [rank, zone] of zones.entries()) {
    const where = zone.name || (reach && via.length ? `Autour de ${names(via)}` : 'Autour du départ')
    onStep(`${where} : chargement des sentiers et du relief…`)
    let net: Trails
    let ele: Awaited<ReturnType<typeof overview>>
    let parked: LonLat[] = [zone.at]
    let placed: Placed[]
    let goals: number[] = []
    let world: World
    try {
      const loading = ahead ?? load(zone)
      ahead = zones[rank + 1] ? load(zones[rank + 1]) : null
      ahead?.catch(() => {})
      const [n, p, e, s, waters] = await loading
      ;[net, ele] = [n, e]
      if (CLIMB_COST[relief]) avoidClimbs(net, ele, CLIMB_COST[relief])
      placed = place(net, s)
      // Après les autres lieux : couper un tronçon ajoute des nœuds sans changer ceux qui existent.
      const own = via.map((v) => place(net, [{ kind: 'heritage', name: v.name, at: v.at, ele: null, weight: 0 }])[0]?.node ?? nearest(net, v.at, REACH, { road: true }))
      const lost = via.filter((_, i) => own[i] === null)
      if (lost.length) throw new Error(`Aucun chemin ouvert et sans difficulté alpine à moins de ${REACH} m de ${names(lost)}. Trace ce passage à la main, ou choisis un autre lieu.`)
      goals = own.filter((n) => n !== null)
      world = { net, ele, waters }
      if (reach) parked = spread(shuffle(lots(net.parks, p).filter((s) => inside(s.at, reach))).sort((a, b) => Number(b.main) - Number(a.main)), 300, 400).map((s) => s.at)
    } catch (e) {
      signal.throwIfAborted()
      if (rank === zones.length - 1 && !all.length) throw e
      console.error(e)
      continue
    }

    onStep(`${where} : balades balisées…`)
    const near = (k: Known) => Math.abs(Math.log((k.metres * (loop ? 1 : 2)) / guess))
    // Un peu de hasard : la même demande ne redonne pas toujours les mêmes.
    const likely = waymarked(net).filter((k) => k.closed === loop && near(k) < 0.6 && k.quality.road < 0.35)
      .map((k) => ({ k, rank: near(k) + 2 * k.quality.road + 0.5 * clumsy(k.quality) + Math.random() * 0.3 })).sort((a, b) => a.rank - b.rank)
    let walks = 0
    for (const { k } of likely) {
      if (walks >= 12) break
      const found = fromDoor(net, k, parked, reach ? 500 : Math.min(2000, guess * 0.15), reach && ((p) => inside(p, reach)))
      if (!found) continue
      let { legs } = found
      if (!reach && found.door && distance(legs[0][0], found.door) > 150) {
        // Sans voiture, on rejoint le parcours à pied, et on en revient.
        const [a, b] = [nearest(net, found.door, 600, { road: true }), nearest(net, legs[0][0], 5, { road: true })]
        const way = a === null || b === null || a === b ? null : link(net, [a, b], guess * 0.3)
        if (!way) continue
        legs = loop ? [way.legs[0], ...legs, way.legs[0].toReversed()] : [way.legs[0], ...legs]
      }
      const track = whole(legs)
      if (!fresh(track, seen) || via.some((v) => gapTo(track, v.at) > 100)) continue
      const m = sketch(track, sport, ele)
      if (!m) continue
      walks++
      all.push({ legs, track, quality: k.quality, m, again: loop ? repeated(track) : 0, bearing: 0, metres: k.metres, place: zone.name, known: k.name, looks: looks(joined(legs), placed, net, ele, mood, loop), world })
    }

    const height = (n: number) => ele({ lon: net.nodes[n][0], lat: net.nodes[n][1] })
    /** Écart au relief voulu, estimé avant de chercher le chemin : même un bon sentier monte et descend un peu. */
    const away = (metres: number, up: number) => RELIEF_WEIGHT * 0.5 * reliefGap(relief, sport, { metres, up: up + metres * 0.02, down: 0, hours: 0, top: null })
    let doors: number[] = []
    if (reach && via.length) {
      // Au plus près des lieux demandés, de bord de route compris.
      const close = parked.toSorted((a, b) => distance(a, zone.at) - distance(b, zone.at))
      doors = spread(close.map((at) => ({ at })), 800, 5).flatMap((p) => nearest(net, p.at, 300, { road: true }) ?? [])
      if (!doors.length) throw new Error(NO_LOT(via))
    } else if (reach) {
      const signed = parked.slice(0, 60).filter((p) => nearest(net, p, 400, { marked: true }) !== null)
      doors = spread(signed.map((at) => ({ at })), 1200, 6).flatMap((p) => nearest(net, p.at, 300, { road: true }) ?? [])
    } else {
      const here = nearest(net, zone.at, 600, { road: true })
      if (here !== null) doors = [here]
    }
    /** `keep` : étapes où un aller-retour est voulu. */
    const assemble = async (stops: number[], keep: Set<number>, metres: number, bearing: number): Promise<Found | null> => {
      await breathe(signal)
      const found = link(net, stops, metres * 1.5)
      if (!found) return null
      // Un détour jusqu'à un but se garde ; un crochet pour rien se retire.
      let legs = trimSpurs(found.legs, keep)
      let seenOn = looks(joined(legs), placed, net, ele, mood, loop)
      if (loop && seenOn.peak < 0.5 && Math.abs(1 - seenOn.peak - 0.55) < Math.abs(seenOn.peak - 0.55)) {
        // Dans l'autre sens, le point haut arrive au meilleur moment.
        legs = legs.map((l) => l.toReversed()).toReversed()
        seenOn = looks(joined(legs), placed, net, ele, mood, loop)
      }
      const track = whole(legs)
      const m = sketch(track, sport, ele)
      return m && { legs, track, m, quality: found.quality, again: loop ? repeated(track) : 0, bearing, metres, place: zone.name, known: null, looks: seenOn, world }
    }
    const accept = (t: Found | null) => t !== null && t.again < 0.5 && off(t) < 0.6 && fresh(t.track, seen) && all.push(t)

    if (via.length) {
      onStep(`${where} : passage par ${names(via)}…`)
      type Goal = { at: LonLat; weight: number; node: number; aim: boolean }
      const wanted = goals.map((node): Goal => ({ at: net.nodes[node], weight: 0, node, aim: true }))
      for (const door of doors) {
        const from = net.nodes[door]
        const left = guess - Math.min(...orders(wanted).map((path) => rough(from, path, loop)))
        const mid = centre([{ at: from }, ...wanted])
        const seenOn = placed.filter((s) => !goals.includes(s.node) && s.node !== door && distance(net.nodes[s.node], mid) < Math.max(1500, guess * 0.4))
          .map((s): Goal => ({ at: net.nodes[s.node], weight: s.weight * (0.75 + 0.5 * Math.random()), node: s.node, aim: true })).sort((a, b) => b.weight - a.weight)
        // Un relief demandé peut exclure tous les beaux endroits : plus de points au jugé, plus ou moins loin.
        const rings = relief === 'any' ? [2.7] : [2.7, 4]
        const blind = left < 500 ? [] : rings.flatMap((k) => ring(mid, left / k, 8, Math.random() * 45)).flatMap((p): Goal[] => {
          const node = nearest(net, p, Math.max(300, left * 0.1), { sure: true })
          return node === null || node === door || goals.includes(node) ? [] : [{ at: net.nodes[node], weight: 0, node, aim: false }]
        })
        const extras = [...spread(seenOn, 200, 18), ...blind]
        const climbing = (path: Goal[], metres: number) => {
          const z = [door, ...path.map((p) => p.node), ...(loop ? [door] : path.slice(0, -1).map((p) => p.node).reverse().concat(door))].map(height).filter((v) => v !== null)
          return away(metres, z.reduce((s, v, i) => (i ? s + Math.max(0, v - z[i - 1]) : 0), 0))
        }
        // La première série dit de combien les chemins d'ici rallongent la ligne droite ; la seconde vise juste.
        let aimed = guess
        for (const round of [0, 1]) {
          const over: number[] = []
          for (const path of tours(from, wanted, extras, aimed, loop, reach ? 6 : 14, climbing)) {
            const metres = Math.max(guess, rough(from, path, loop) * 1.5)
            // Sans borne de durée : un lieu imposé peut demander plus que prévu, et une remarque le dira.
            const t = await assemble([door, ...path.map((p) => p.node), ...(loop ? [door] : [])], new Set(path.flatMap((p, i) => (p.aim ? [i] : []))), metres, 0)
            if (!t) continue
            over.push(ratio(goal, t.m))
            if (t.again < 0.52 && fresh(t.track, seen)) all.push(t)
          }
          const usual = over.sort((a, b) => a - b)[over.length >> 1]
          if (round || !usual || Math.abs(Math.log(usual)) < 0.1) break
          aimed = guess / Math.min(2, Math.max(0.5, usual))
        }
      }
      continue
    }

    onStep(`${where} : beaux endroits à relier…`)
    const share = (metres: number, dz: number) => {
      const rolling = metres * 0.02
      const [up, down] = [Math.max(0, dz) + rolling, Math.max(0, -dz) + rolling]
      return ratio(goal, { metres, up, down, hours: duration(sport, metres, up, down), top: null })
    }
    for (const { door, stops } of ideas(net, doors, placed, ele, share, guess, loop, mood, reach ? 14 : 24, Math.random, away)) accept(await assemble(loop ? [door, ...stops, door] : [door, ...stops], new Set([0, 1, 2, 3]), guess, 0))

    // Secteur sans lieu remarquable accessible : des boucles au jugé, notées de la même façon.
    const attempt = async (door: number, metres: number, bearing: number): Promise<Found | null> => {
      const at = net.nodes[door]
      const wide = Math.max(400, metres * 0.12)
      const via = (loop ? circuit(at, metres, bearing) : [offset(at, metres / 2 / 1.4, bearing)]).map((p) => nearest(net, p, wide, { sure: true }))
      const stops = via.filter((n) => n !== null)
      return stops.length < via.length ? null : assemble(loop ? [door, ...stops, door] : [door, ...stops], new Set(), metres, bearing)
    }
    const first = Math.random() * 360
    const count = all.filter((t) => t.known === null && t.place === zone.name && off(t) < close && reliefGap(relief, sport, t.m) < 0.3).length >= 5 ? 0 : reach ? 8 : 14
    for (let i = 0; i < count && doors.length; i++) {
      const door = doors[i % doors.length]
      let t = await attempt(door, guess, first + i * (360 / count))
      // La durée réelle dépend du relief : deux corrections de taille suffisent en général.
      for (let k = 0; t && k < (strict(goal) ? 3 : 2) && off(t) > (strict(goal) ? 0.05 : 0.12); k++) {
        const better = await attempt(door, t.metres * Math.min(1.8, Math.max(0.5, 1 / ratio(goal, t.m))), t.bearing)
        if (better && score(better) < score(t)) t = better
        else break
      }
      accept(t)
    }
    const good = (known: boolean) => pick(known).filter((t) => off(t) < close && suits(t.looks, mood) && t.looks.value > 0.8 && t.quality.road < 0.15 && reliefGap(relief, sport, t.m) < 0.3 && clumsy(t.quality) < 0.6 && t.quality.marked > 0.4).length
    if (good(true) >= 3 && good(false) >= 3) break
  }
  if (!all.length) throw new Error(via.length ? `Aucun itinéraire trouvé par ${names(via)}. Essaie un autre départ, ou une autre durée.` : NONE)
  const known = pick(true)
  let kept = [...known, ...pick(false, known)].sort((a, b) => score(a) - score(b))
  const wanted = kept.filter((t) => suits(t.looks, mood))
  if (wanted.length >= 3) kept = wanted
  // Rien de la bonne durée : le moins mauvais, avec sa remarque.
  if (!kept.length) kept = all.sort((a, b) => score(a) - score(b)).slice(0, 2)
  onStep('Mesure des meilleurs…')
  const [drives, exact] = await Promise.all([
    req.drive ? driveTimes(req.from, kept.map((t) => t.track[0]), signal) : [],
    Promise.all(kept.map((t) => measure(t.track, sport, signal))),
  ])
  kept.forEach((t, i) => (t.m = exact[i]))
  const out = kept.map((t, i): Proposal => {
    const built = toPlan(t.legs, SPORTS[sport].network)
    const r = ratio(goal, t.m)
    const by = t.quality.names[0]
    const others = title(t.looks.sights.filter((s) => via.every((v) => distance(v.at, s.at) > 300)))
    const goals = via.length ? `Par ${names(via)}${others && ` : ${others}`}` : others
    return {
      ...(loop ? built : { ...built, plan: outAndBack(built.plan), track: joined([built.track, built.track.toReversed()]) }),
      name: t.known ?? (goals || `${loop ? 'Boucle' : 'Aller-retour'}${t.place && ` ${t.place}`}${by ? ` par ${by}` : `, ${comma(t.m.metres / 1000)} km`}`),
      total: t.m, days: [], nights: [], paved: null, sights: t.looks.sights, ridge: t.looks.ridge, place: t.place,
      guide: guideFor({ ...t.world, track: joined(t.legs), back: !loop, sights: t.looks.sights, hours: t.m.hours, top: t.m.top, date: req.date }), trail: t.quality, date: req.date, drive: drives[i] ?? null, origin: t.known === null ? 'new' : 'known',
      remarks: [
        ...sized(goal, r),
        reliefGap(relief, sport, t.m) > 0.15 && `Relief différent de ta demande : ${Math.round(t.m.up / (t.m.metres / 1000))} m de montée par km.`,
        t.again > 0.25 && `${Math.round(t.again * 100)} % du parcours se fait deux fois.`,
        !suits(t.looks, mood) && 'Rien trouvé ici pour ton envie : voici ce qui s’en approche.',
        ...trailRemarks(t.quality, running),
        ...missed(t.track, via),
      ].filter((x) => x !== false),
    }
  })
  return closeEnough(out, req.drive)
}
