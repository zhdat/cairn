import { around, buildings, inside, offset, reachable, shuffle, spots, spread, zonesIn, type Polygons, type Spot } from './areas'
import { campNear, type Camp } from './camp'
import { densify, distance, length, type LonLat } from './geo'
import { comma, measure, sketch, TOO_FAR, trailRemarks } from './fit'
import { common, repeated, toPlan, trimSpurs } from './pieces'
import type { Measure, Night, Proposal, Step } from './proposal'
import { closeEnough, driveTimes } from './routing'
import { guideFor } from './guide'
import { elevations } from './ign'
import { lots } from './parking'
import { ALLOWED, hourArea, protectedAreas, ruleAt, toEdge, type Area, type Rule } from './rules'
import { snowLine } from './season'
import { looks, place, sightsIn, suits, title, type Looks, type Mood, type Placed } from './sights'
import { duration } from './sport'
import { overview } from './terrain'
import { breathe, explore, link, loadNetwork, nearest, type Network, type Quality } from './trails'

/** Randonnée de plusieurs jours : choisir un secteur, y trouver des nuits permises, puis les relier en étapes de la bonne durée. */

export type Trek = {
  from: LonLat
  /** Heures de route acceptées ; 0 : autour du point de départ. */
  drive: number
  days: number
  /** Marche par jour (h), sans pause. */
  hours: number
  loop: boolean
  /** Dormir près d'un lac ; avoir une source, une fontaine ou un refuge gardé à côté. */
  lake: boolean
  water: boolean
  /** Tentes à planter chaque soir, au même endroit. */
  tents: number
  date: string
  /** Traces déjà proposées, à ne pas redonner. */
  seen?: LonLat[][]
  /** Ce qu'on a envie de voir. */
  mood?: Mood
}

const NEAR_WATER = 800
const NEAR_LAKE = 450
/** Endroits où chercher une place de tente, par secteur : chaque recherche télécharge le relief fin et ses abords. */
const MAX_CAMPS = 40
/** Part de route au-delà de laquelle un parcours est écarté. */
const MAX_ROAD = 0.15
/** Estimation avant de connaître le chemin. */
const guess = (a: LonLat, b: LonLat, dz: number) => {
  const metres = distance(a, b) * 1.45
  return duration('hike', metres, Math.max(0, dz) + metres * 0.03, Math.max(0, -dz) + metres * 0.03)
}

export type Sequence = { nights: number[]; /** Points de passage : `vias[j]` pour le jour j, null si direct. */ vias: (number | null)[]; cost: number }
/**
 * Enchaînements de nuits depuis le départ 0, retour compris, dont chaque étape dure à peu près `hours`. `times[a][b]` : heures entre
 * deux points, Infinity sans chemin. `sleep` : points où l'on peut dormir. `roads` : part de route entre deux points.
 * `gain` : intérêt de chaque point, où l'on peut passer même sans y dormir.
 */
export function sequences(times: number[][], sleep: number[], days: number, hours: number, loop: boolean, roads?: number[][], gain: number[] = [], width = 150): Sequence[] {
  type State = Sequence & { at: number; used: Set<string>; seen: Set<number> }
  let beam: State[] = [{ nights: [], vias: [], cost: 0, at: 0, used: new Set(), seen: new Set() }]
  const passing = [...new Set([...sleep, ...gain.flatMap((g, i) => (g > 0 ? [i] : []))])]
  const road = (a: number, b: number) => roads?.[a][b] ?? 0
  const id = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  for (let day = 0; day < days; day++) {
    const next: State[] = []
    for (const s of beam) {
      const add = (to: number, via: number | null, h: number) => {
        // La nuit au même endroit que la veille ou une étape bien trop longue ne se proposent pas.
        if (!(h >= hours * 0.5 && h <= hours * 1.25)) return
        const edges = via === null ? [id(s.at, to)] : [id(s.at, via), id(via, to)]
        const again = loop ? edges.filter((e) => s.used.has(e)).length + (via !== null && s.seen.has(via) ? 1 : 0) : 0
        next.push({
          nights: day < days - 1 ? [...s.nights, to] : s.nights,
          vias: [...s.vias, via],
          cost: s.cost + Math.abs(h / hours - 1) + again + (via === null ? 0 : 0.05 - (s.seen.has(via) ? 0 : 0.35 * (gain[via] ?? 0))) + 2 * (via === null ? road(s.at, to) : Math.max(road(s.at, via), road(via, to))),
          at: to,
          used: new Set([...s.used, ...edges]),
          seen: new Set([...s.seen, to, ...(via === null ? [] : [via])]),
        })
      }
      for (const to of day < days - 1 ? sleep : [0]) {
        if (to === s.at || (to !== 0 && s.nights.includes(to))) continue
        const direct = times[s.at][to]
        add(to, null, direct)
        for (const via of passing) {
          if (via === to || via === s.at) continue
          const h = times[s.at][via] + times[via][to]
          // Un détour minime repasse par le même chemin.
          if (h > direct * 1.15) add(to, via, h)
        }
      }
    }
    beam = next.sort((a, b) => a.cost - b.cost).slice(0, width)
  }
  return beam.map(({ nights, vias, cost }) => ({ nights, vias, cost }))
}

type Stop = { at: LonLat; ele: number; /** Endroit du réseau de chemins où l'on s'arrête. */ node: number; /** Le lac, la source ou le refuge lui-même ; null pour un simple lieu de passage. */ spot: Spot | null }
/** Heures de marche entre tous les points, et part de route, par les meilleurs sentiers. */
async function matrix(net: Network, nodes: Stop[], limit: number, signal: AbortSignal): Promise<{ times: number[][]; roads: number[][] }> {
  const times = nodes.map(() => nodes.map(() => Infinity))
  const roads = nodes.map(() => nodes.map(() => 0))
  for (const [m, a] of nodes.entries()) {
    await breathe(signal)
    const { cost, metres, poor } = explore(net, a.node, limit)
    for (const [n, b] of nodes.entries()) {
      if (m === n || cost[b.node] === Infinity || !metres[b.node]) continue
      const [dz, rolling] = [b.ele - a.ele, (metres[b.node] / 1000) * 35]
      times[m][n] = duration('hike', metres[b.node], Math.max(0, dz) + rolling, Math.max(0, -dz) + rolling)
      roads[m][n] = poor[b.node] / metres[b.node]
    }
  }
  return { times, roads }
}

/** Marche (h) le long de la trace, d'une extrémité jusqu'à la sortie de l'espace protégé, ou jusqu'au bout. */
async function hoursToEdge(track: LonLat[], area: Area, signal: AbortSignal): Promise<number> {
  const line = densify(track, 50)
  const out = line.findIndex((p) => !inside([p.lon, p.lat], area.polygons))
  const kept = line.slice(0, out < 0 ? line.length : out + 1).map((p): LonLat => [p.lon, p.lat])
  return kept.length > 1 ? (await measure(kept, 'hike', signal)).hours : 0
}

type Around = { lakes: Spot[]; waters: Spot[]; huts: Spot[]; areas: Area[] }
const closest = (at: LonLat, all: Spot[]) =>
  all.reduce<{ spot: Spot; metres: number } | null>((best, spot) => {
    const metres = distance(at, spot.at)
    return !best || metres < best.metres ? { spot, metres } : best
  }, null)

function describe(at: LonLat, ele: number | null, rule: Rule, { lakes, waters, huts }: Around, wanted: Spot): Night {
  const lake = wanted.kind === 'lake' ? wanted : (closest(at, lakes.filter((l) => distance(at, l.at) < NEAR_LAKE))?.spot ?? null)
  const water = closest(at, [...waters, ...huts.filter((h) => h.main)])
  const hut = closest(at, huts.filter((h) => distance(at, h.at) < 400))
  return {
    at, ele, rule,
    name: wanted.name || lake?.name || hut?.spot.name || (wanted.kind === 'hut' ? 'Abri' : 'Source'),
    lake: lake?.name ?? null,
    water: water && water.metres < NEAR_WATER ? { name: water.spot.name || (water.spot.kind === 'hut' ? 'Refuge' : 'Source ou fontaine'), metres: water.metres } : null,
  }
}

/** Premier tri sur le relief grossier : sans aucun replat autour, inutile d'aller voir au mètre près. */
function hopeful(at: LonLat, ele: Awaited<ReturnType<typeof overview>>): boolean {
  const z = (p: LonLat) => ele({ lon: p[0], lat: p[1] })
  for (const p of [at, ...[60, 120].flatMap((m) => [0, 60, 120, 180, 240, 300].map((turn) => offset(at, m, turn)))]) {
    const [n, s, e, w] = [0, 180, 90, 270].map((turn) => z(offset(p, 20, turn)))
    if (n === null || s === null || e === null || w === null || Math.hypot(n - s, e - w) / 40 < 0.15) return true
  }
  return false
}

type Zone = { name: string; at: LonLat }
function survey(zone: Zone, signal: AbortSignal) {
  const box = around(zone.at, 13_000)
  const height = overview(zone.at, 16_000, signal)
  return Promise.all([
    loadNetwork(zone.at, 13_000, signal), spots('lake', box, signal), spots('water', box, signal), spots('hut', box, signal), spots('parking', box, signal), protectedAreas(box, signal),
    height, height.then((e) => sightsIn(box, e, signal)).catch((e) => (signal.throwIfAborted(), console.error(e), [])),
  ])
}

async function planIn(zone: Zone, data: ReturnType<typeof survey>, reach: Polygons | null, trek: Trek, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const { days, hours, date } = trek
  onStep(`${zone.name || 'Autour du départ'} : sentiers, lacs, eau, refuges et réglementation…`)
  const [net, lakes, waters, huts, parkings, areas, ele, sights] = await data
  const placed = place(net, sights)
  const here: Around = { lakes, waters, huts, areas }
  const places = [...lakes, ...huts]
  const wet = [...waters, ...huts.filter((h) => h.main)]
  const beds = [...lakes, ...(trek.lake ? [] : [...huts, ...waters.filter((w) => w.main)])].flatMap((spot) => {
    // On dort au bord du sentier : c'est cet endroit-là qui doit être permis.
    const node = nearest(net, spot.at, NEAR_LAKE)
    return node === null ? [] : [{ ...spot, at: net.nodes[node], node, spot }]
  }).filter((s) => {
    const { status } = ruleAt(s.at, date, areas, places)
    if (!ALLOWED.includes(status) || !hopeful(s.at, ele)) return false
    // À moins de 1,2 km à vol d'oiseau, une heure de marche est peu probable ; la durée exacte est vérifiée sur la trace.
    const park = status === 'hour' ? hourArea(s.at, areas) : undefined
    if (park && toEdge(s.at, park.polygons) < 1200) return false
    return !trek.water || wet.some((w) => distance(w.at, s.at) < NEAR_WATER * 0.8)
  })
  // Un parking d'où part un sentier balisé.
  const gates = lots(net.parks, parkings).filter((p) => !reach || inside(p.at, reach)).flatMap((spot) => {
    if (nearest(net, spot.at, 600, { marked: true }) === null) return []
    const node = nearest(net, spot.at, 300, { road: true })
    return node === null ? [] : [{ ...spot, node, spot }]
  })
  if (!beds.length || !gates.length) return []

  // Quelques centaines de points au plus : une seule question à l'altimétrie.
  const [someBeds, someGates] = [spread(shuffle(beds).sort((a, b) => Number(b.kind === 'lake') - Number(a.kind === 'lake')), 500, 150), spread(shuffle(gates).sort((a, b) => Number(b.main) - Number(a.main)), 600, 120)]
  const eles = await elevations([...someBeds, ...someGates].map((s) => ({ lon: s.at[0], lat: s.at[1] })), signal)
  const high = [...someBeds, ...someGates].flatMap((s, i) => (eles[i] === null ? [] : [{ ...s, ele: eles[i] }]))
  // Là où la neige tient encore, seulement s'il n'y a rien plus bas.
  const dry = high.filter((s) => s.kind !== 'parking' && s.ele < snowLine(date))
  const [sleeps, doors] = [dry.length >= days * 2 ? dry : high.filter((s) => s.kind !== 'parking'), high.filter((s) => s.kind === 'parking')]
  const reachables = (d: (typeof doors)[number]) => sleeps.filter((s) => {
    const h = guess(d.at, s.at, s.ele - d.ele)
    return h > hours * 0.4 && h < hours * (1 + Math.max(0, days - 2) * 0.3)
  })
  // Les départs qui desservent le plus de nuits d'abord, avec une part de hasard pour varier d'une demande à l'autre.
  const ranked = doors.map((d) => ({ d, near: reachables(d) })).filter((r) => r.near.length >= Math.max(1, days - 1))
    .map((r) => ({ ...r, rank: Math.sqrt(Math.min(40, r.near.length)) * (0.5 + Math.random()) })).sort((a, b) => b.rank - a.rank)

  onStep(`${zone.name || 'Autour du départ'} : assemblage des étapes…`)
  const drafts: Draft[] = []
  for (const { d: door, near } of spread(ranked.map((r) => ({ ...r, at: r.d.at })), 2000, 5)) {
    const nodes = [door, ...spread(shuffle(near).sort((a, b) => Number(b.kind === 'lake') - Number(a.kind === 'lake')), 700, 30)] as Stop[]
    const beds = nodes.length
    // Les plus beaux lieux des environs, où passer en route.
    const views = spread(placed.filter((s) => s.kind !== 'lake' && distance(s.at, door.at) < hours * days * 1200).sort((a, b) => b.weight - a.weight), 600, 16)
    for (const s of views) nodes.push({ at: net.nodes[s.node], ele: ele({ lon: s.at[0], lat: s.at[1] }) ?? door.ele, node: s.node, spot: null })
    const { times, roads } = await matrix(net, nodes, hours * 6000, signal)
    const all = sequences(times, nodes.slice(1, beds).map((_, i) => i + 1), days, hours, trek.loop, roads, [...Array<number>(beds).fill(0), ...views.map((s) => s.weight)])
    // Des nuits différentes d'un essai à l'autre.
    const varied: Sequence[] = []
    for (const s of all) if (varied.length < 8 && varied.every((v) => s.nights.some((n) => !v.nights.includes(n)))) varied.push(s)
    for (const s of varied) {
      await breathe(signal)
      const d = draft(net, s, nodes, trek, ele, placed)
      if (d) drafts.push(d)
    }
  }
  drafts.sort((a, b) => a.cost - b.cost)
  const out: Proposal[] = []
  let checked = 0
  const camps = new Map<number, Promise<Camp | null | 'unknown'>>()
  const campAt = ({ node, at }: Stop) => {
    let camp = camps.get(node)
    if (!camp) {
      camp = camps.size >= MAX_CAMPS ? Promise.resolve(null) : campNear(at, trek.tents, (p) => ALLOWED.includes(ruleAt(p, date, areas, places).status), signal)
      camps.set(node, camp)
      camp.catch(() => {})
    }
    return camp
  }
  for (const [rank, d] of drafts.entries()) {
    if (out.length >= 3 || checked >= 8) break
    // Les suivants se préparent pendant qu'on juge celui-ci.
    if (rank % 4 === 0) {
      onStep(`${zone.name || 'Autour du départ'} : recherche de places de tente…`)
      for (const next of drafts.slice(rank, rank + 4)) for (const n of next.s.nights) void campAt(next.nodes[n])
    }
    if ([...(trek.seen ?? []), ...out.map((o) => o.track)].some((t) => common(d.track, t) >= 0.7)) continue
    const spots = await Promise.all(d.s.nights.map((n) => campAt(d.nodes[n])))
    if (spots.includes(null)) continue
    checked++
    onStep(`${zone.name || 'Autour du départ'} : vérification d'un parcours…`)
    const p = await verify(d, spots.map((c) => (c === 'unknown' || c === null ? undefined : c)), zone, trek, here, places, signal)
    if (p) out.push(p)
  }
  // D'abord ce qui repasse le moins par le même chemin et tient le mieux la durée demandée.
  const off = (p: Proposal) => 2 * (p.trail?.road ?? 0) - (p.trail?.marked ?? 0) + Number(snowy(p)) + (trek.loop ? 2 * repeated(p.track) : 0) + p.days.reduce((a, m) => a + Math.abs(m.hours / hours - 1), 0) / days
  return out.sort((a, b) => off(a) - off(b))
}

type Draft = { s: Sequence; nodes: Stop[]; nightAt: number[]; legs: LonLat[][]; stages: LonLat[][]; track: LonLat[]; quality: Quality; looks: Looks; cost: number; net: Network; ele: Awaited<ReturnType<typeof overview>> }
/** Relie les étapes, et écarte sans rien demander au réseau ce qui ne tiendra pas la durée. */
function draft(net: Network, s: Sequence, nodes: Stop[], trek: Trek, ele: Awaited<ReturnType<typeof overview>>, placed: Placed[]): Draft | null {
  const stops: number[] = [0]
  /** Rang, parmi les points du parcours, de chaque nuit. */
  const nightAt: number[] = []
  s.vias.forEach((via, day) => {
    if (via !== null) stops.push(via)
    stops.push(s.nights[day] ?? 0)
    if (day < s.nights.length) nightAt.push(stops.length - 1)
  })
  const found = link(net, stops.map((n) => nodes[n].node), trek.hours * 8000)
  if (!found || found.quality.road > MAX_ROAD) return null
  const legs = trimSpurs(found.legs, new Set(stops.flatMap((n, i) => (i && (nightAt.includes(i) || nodes[n].spot === null) ? [i - 1] : []))))
  const bounds = [0, ...nightAt, legs.length]
  const stages = bounds.slice(1).map((to, i) => legs.slice(bounds[i], to).flatMap((l, k) => (k ? l.slice(1) : l)))
  let gap = 0
  for (const stage of stages) {
    const h = sketch(stage, 'hike', ele)?.hours ?? 0
    if (h > trek.hours * 1.35 || h < trek.hours * 0.4) return null
    gap += Math.abs(h / trek.hours - 1) / stages.length
  }
  const track = stages.flatMap((x, i) => (i ? x.slice(1) : x))
  const again = repeated(track)
  // Demander une boucle et recevoir un aller-retour serait trompeur.
  if (trek.loop && again > 0.4) return null
  const seenOn = looks(track, placed, net, ele, trek.mood ?? 'any', false)
  return { net, ele, s, nodes, nightAt, legs, stages, track, quality: found.quality, looks: seenOn, cost: Number(!suits(seenOn, trek.mood ?? 'any')) - 0.6 * seenOn.value + gap + (trek.loop ? 2 * again : 0) + 2 * found.quality.road - 1.5 * found.quality.marked }
}

async function verify({ s, nodes, nightAt, legs, stages, track, quality, looks: seenOn, net, ele: height }: Draft, camps: (Camp | undefined)[], zone: Zone, trek: Trek, here: Around, places: Spot[], signal: AbortSignal): Promise<Proposal | null> {
  const nights: Night[] = []
  for (const [i, n] of s.nights.entries()) {
    const at = stages[i].at(-1)!
    const wanted = nodes[n].spot!
    const rule = ruleAt(at, trek.date, here.areas, places)
    if (!ALLOWED.includes(rule.status)) return null
    // Un village ou un hameau : personne ne veut y planter sa tente. Un refuge et ses annexes passent.
    if ((await buildings(at, 200, signal)) > 5) return null
    const park = rule.status === 'hour' ? hourArea(at, here.areas) : undefined
    if (park) {
      const both = [stages.slice(0, i + 1).flat().toReversed(), stages.slice(i + 1).flat()]
      for (const way of both) if ((await hoursToEdge(way, park, signal)) < 1) return null
    }
    const [ele] = await elevations([{ lon: at[0], lat: at[1] }], signal)
    const night = describe(at, ele, rule, here, wanted)
    if (trek.water && !night.water) return null
    nights.push({ ...night, camp: camps[i] })
  }
  const days = await Promise.all(stages.map((stage) => measure(stage, 'hike', signal)))
  if (days.some((m) => m.hours > trek.hours * 1.35 || m.hours < trek.hours * 0.4)) return null
  const again = repeated(track)
  const sum = (f: (m: Measure) => number) => days.reduce((a, m) => a + f(m), 0)
  const top = days.reduce<number | null>((a, m) => (m.top === null ? a : Math.max(a ?? -Infinity, m.top)), null)
  const snow = top !== null && top > snowLine(trek.date)
  const built = toPlan(legs, 'foot')
  return {
    ...built,
    // Mêmes points que le plan : la carte et les étapes s'y rattachent.
    nights: nights.map((n, i) => ({ ...n, at: built.plan.points[nightAt[i]] })),
    name: `${trek.days} jours${zone.name ? `, ${zone.name}` : ''}${title(seenOn.sights) && ` : ${title(seenOn.sights)}`}`,
    sights: seenOn.sights, ridge: seenOn.ridge,
    guide: guideFor({ net, track, back: false, ele: height, sights: seenOn.sights, nights, waters: [...here.waters, ...here.huts.filter((h) => h.main)], hours: Math.max(...days.map((m) => m.hours)), top, date: trek.date }),
    total: { metres: length(track), up: sum((m) => m.up), down: sum((m) => m.down), hours: sum((m) => m.hours), top },
    days,
    paved: null,
    trail: quality,
    date: trek.date,
    drive: null,
    origin: 'new',
    remarks: [
      !suits(seenOn, trek.mood ?? 'any') && 'Rien trouvé ici pour ton envie : voici ce qui s’en approche.',
      ...trailRemarks(quality),
      camps.includes(undefined) && 'Relevé fin du terrain pas encore publié ici : la place pour les tentes n’a pas pu être vérifiée.',
      snow && `Monte à ${Math.round(top!)} m : neige probable à cette date. Sources gelées, lacs couverts, risque d’avalanche.${trek.lake ? ' Sans le filtre lac, un secteur plus bas est possible.' : ''}`,
      again > 0.2 && `${Math.round(again * 100)} % du parcours se fait deux fois.`,
      days.some((m) => m.hours > trek.hours * 1.2) && `Une étape dépasse ${comma(trek.hours)} h de marche.`,
    ].filter((r) => r !== false),
  }
}

const snowy = (p: Proposal) => p.total.top !== null && p.total.top > snowLine(p.date)

export async function createTrek(trek: Trek, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  let reach: Polygons | null = null
  let zones: Zone[] = [{ name: '', at: trek.from }]
  if (trek.drive) {
    onStep('Recherche des secteurs à portée de voiture…')
    reach = await reachable(trek.from, trek.drive, signal)
    zones = zonesIn(reach, trek.date, trek.lake).slice(0, 4)
    if (!zones.length) throw new Error(TOO_FAR)
  }
  // Enneigé ou peu balisé : gardé de côté, le temps de regarder ailleurs.
  const spare: Proposal[] = []
  const good: Proposal[] = []
  let trouble: unknown = null
  const poor = (p: Proposal) => Number(snowy(p)) + Math.max(0, 0.5 - (p.trail?.marked ?? 0))
  /** Le secteur suivant se charge pendant qu'on calcule. */
  let ahead: ReturnType<typeof survey> | null = null
  for (const [rank, zone] of zones.entries()) {
    let found: Proposal[]
    try {
      const data = ahead ?? survey(zone, signal)
      ahead = zones[rank + 1] ? survey(zones[rank + 1], signal) : null
      ahead?.catch(() => {})
      found = await planIn(zone, data, reach, trek, signal, onStep)
    } catch (e) {
      // Un service en panne pour ce secteur : le suivant peut répondre.
      signal.throwIfAborted()
      console.error(e)
      trouble = e
      continue
    }
    const drives = trek.drive && found.length ? await driveTimes(trek.from, found.map((p) => p.track[0]), signal) : []
    found.forEach((p, i) => (p.drive = drives[i] ?? null))
    for (const p of found) (poor(p) === 0 && (p.drive ?? 0) <= trek.drive * 1.2 ? good : spare).push(p)
    if (good.length >= 4 || (good.length && rank > 0)) break
  }
  if (good.length) return good.slice(0, 6)
  if (spare.length) return closeEnough(spare, trek.drive).sort((a, b) => poor(a) - poor(b)).slice(0, 4)
  if (trouble) throw trouble
  throw new Error(
    `Aucun parcours ne réunit tous ces critères, avec de la place pour ${trek.tents > 1 ? `${trek.tents} tentes` : 'une tente'} chaque soir. Retire un filtre, ${trek.tents > 1 ? 'réduis le nombre de tentes, ' : ''}change la durée des étapes ou ` +
      (trek.drive ? 'relance : d’autres secteurs seront essayés.' : 'autorise un trajet en voiture.'),
  )
}
