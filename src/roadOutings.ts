import { around, inside, offset, reachable, shuffle, spots, spread, zonesIn } from './areas'
import { comma, guessed, measure, NO_LOT, NONE, ratio, reliefGap, sized, strict, TOO_FAR } from './fit'
import { climb, densify, distance, type LonLat } from './geo'
import { elevations } from './ign'
import { circuit, common, fresh, joined, repeated, toPlan, trimSpurs } from './pieces'
import type { Ground, Measure, Proposal, Relief, Request, Step } from './proposal'
import { outAndBack, type Network } from './route'
import { costing, driveTimes, surface, through } from './routing'
import { SPORTS, type Sport } from './sport'
import { centre, gapTo, missed, names, orders, REACH, rough, type Via } from './via'

/** Départs possibles : sur place, ou des parkings de secteurs à portée de voiture. */
async function starts(req: Request, signal: AbortSignal, onStep: Step): Promise<{ at: LonLat; name: string }[]> {
  if (!req.drive) return [{ at: req.from, name: '' }]
  onStep('Recherche des secteurs à portée de voiture…')
  const reach = await reachable(req.from, req.drive, signal)
  if (req.via?.length) {
    const at = centre(req.via)
    const found = (await spots('parking', around(at, 6000), signal)).filter((p) => inside(p.at, reach))
    const close = found.sort((a, b) => distance(a.at, at) - distance(b.at, at))
    if (close.length) return spread(close, 1500, 2).map((p) => ({ at: p.at, name: '' }))
    throw new Error(NO_LOT(req.via))
  }
  for (const zone of zonesIn(reach, req.date, false).slice(0, 4)) {
    const found = (await spots('parking', around(zone.at, 9000), signal)).filter((p) => inside(p.at, reach))
    const best = shuffle(found).sort((a, b) => Number(b.main) - Number(a.main))
    if (best.length) return spread(best, 1500, 2).map((p) => ({ at: p.at, name: zone.name }))
  }
  throw new Error(TOO_FAR)
}

/** Directions à essayer, les plus conformes au relief voulu d'abord : on compare le terrain à vol d'oiseau, sans chercher de chemin. */
async function bearings(at: LonLat, metres: number, sport: Sport, relief: Relief, ground: Ground, signal: AbortSignal): Promise<number[]> {
  const first = Math.random() * 30
  const all = Array.from({ length: 12 }, (_, i) => first + i * 30)
  const spaced = [0, 4, 8, 2, 6, 10].map((i) => all[i])
  // Les chemins sont plus nombreux là où le terrain monte qu'au fond des vallées bâties.
  const wanted = relief === 'any' && (ground === 'trail' || sport === 'trail') ? 'hilly' : relief
  if (wanted === 'any') return spaced
  const lines = all.map((b) => densify([at, ...circuit(at, metres, b), at], Math.max(100, metres / 100)))
  const eles = await elevations(lines.flat(), signal)
  let from = 0
  const gaps = lines.map((line) => {
    const z = eles.slice(from, (from += line.length)).filter((v) => v !== null)
    // Un chemin contourne les bosses : il monte environ deux fois moins que la ligne droite.
    return z.length < line.length ? Infinity : reliefGap(wanted, sport, { metres: line.at(-1)!.d, up: climb(z).up / 2, down: 0, hours: 0, top: null })
  })
  return all.map((b, i) => ({ b, gap: gaps[i] })).sort((a, b) => a.gap - b.gap).slice(0, 6).map((x) => x.b)
}

/** Les lieux demandés, au plus court, puis un crochet dans la direction donnée s'il reste de la distance. */
export function detour(from: LonLat, via: Via[], metres: number, bearing: number, loop: boolean): LonLat[] {
  const path = orders(via).reduce((a, b) => (rough(from, b, loop) < rough(from, a, loop) ? b : a)).map((v) => v.at)
  const left = metres - rough(from, path.map((at) => ({ at })), loop)
  return left < metres * 0.1 ? path : [...path, offset(path.at(-1)!, left / 2 / 1.3, bearing)]
}

type Try = { legs: LonLat[][]; track: LonLat[]; m: Measure; again: number; bearing: number; metres: number; place: string; from: LonLat; paved: number | null }

/** Une sortie à la journée, sauf à ski. */
export async function outings(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const { sport, goal, relief, ground, loop, via = [] } = req
  const network = SPORTS[sport].network as Network
  const cost = costing(sport, relief, ground)
  const places = await starts(req, signal, onStep)
  const guess = guessed(req)

  const attempt = async (place: (typeof places)[number], metres: number, bearing: number): Promise<Try | null> => {
    const plain = loop ? circuit(place.at, metres, bearing) : [offset(place.at, metres / 2 / 1.3, bearing)]
    const points = via.length ? detour(place.at, via, metres, bearing, loop) : plain
    const found = await through(loop ? [place.at, ...points, place.at] : [place.at, ...points], cost, signal, new Set(via.map((_, i) => i + 1)))
    // Départ loin de tout chemin : relier en ligne droite n'aurait pas de sens.
    if (!found || distance(found[0][0], place.at) > 400) return null
    if (via.some((v) => gapTo(joined(found), v.at) > 2 * REACH)) return null
    const legs = trimSpurs(found, new Set(via.keys()))
    const track = joined(loop ? legs : [...legs, legs[0].toReversed()])
    return { legs, track, m: await measure(track, sport, signal), again: loop ? repeated(track) : 0, bearing, metres, place: place.name, from: place.at, paved: null }
  }
  /** Tout sauf la durée, qu'un second essai corrige. */
  const shape = (t: Try) => 1.5 * t.again + 1.5 * reliefGap(relief, sport, t.m) + (t.paved === null || ground === 'any' ? 0 : 1.2 * (ground === 'road' ? 1 - t.paved : t.paved))
  const total = (t: Try) => (strict(goal) ? 3.5 : 2) * Math.abs(Math.log(ratio(goal, t.m))) + shape(t)

  // Les lieux demandés remplissent déjà la sortie : il n'y a qu'un chemin à essayer par départ.
  const COUNT = via.length && places.every((p) => detour(p.at, via, guess, 0, loop).length === via.length) ? places.length : 6
  onStep('Repérage du relief alentour…')
  const ways = await Promise.all(places.map(async (p) => {
    const all = await bearings(p.at, guess, sport, relief, ground, signal)
    if (!via.length) return all
    // Un crochet en mer fait expirer le serveur d'itinéraires, et la recherche entière avec lui.
    const heights = await elevations(all.map((b) => detour(p.at, via, guess, b, loop).at(-1)!).map(([lon, lat]) => ({ lon, lat })), signal)
    const dry = all.filter((_, i) => heights[i] !== null && heights[i] !== 0)
    return dry.length ? all.map((_, i) => dry[i % dry.length]) : all
  }))
  const start = (i: number, scale: number) => attempt(places[i % places.length], guess * scale, ways[i % places.length][Math.floor(i / places.length)])
  // Le premier essai corrige la taille des suivants.
  onStep('Essai de plusieurs parcours…')
  const correct = (t: Try) => Math.min(2, Math.max(0.5, 1 / ratio(goal, t.m)))
  const one = await start(0, 1)
  const more = await Promise.all(Array.from({ length: COUNT - 1 }, (_, i) => start(i + 1, one ? Math.sqrt(correct(one)) : 1)))
  const tries = [one, ...more].filter((t) => t !== null && fresh(t.track, req.seen)) as Try[]
  if (!tries.length) throw new Error(via.length ? `Aucun chemin trouvé par ${names(via)}. Essaie un autre départ ou un autre terrain.` : NONE)
  onStep('Ajustement des meilleurs…')
  const refined = tries.toSorted((a, b) => shape(a) - shape(b)).slice(0, 3).filter((t) => Math.abs(ratio(goal, t.m) - 1) > 0.07)
  const better = await Promise.all(refined.map((t) => attempt(places.find((p) => p.at === t.from)!, t.metres * correct(t), t.bearing)))
  tries.push(...better.filter((t) => t !== null && fresh(t.track, req.seen)) as Try[])
  tries.sort((a, b) => total(a) - total(b))
  if (ground !== 'any') {
    onStep('Vérification du terrain…')
    await Promise.all(tries.slice(0, 5).map(async (t) => (t.paved = await surface(t.track, cost, signal))))
    // Les essais non vérifiés passent après.
    tries.sort((a, b) => Number(a.paved === null) - Number(b.paved === null) || total(a) - total(b))
  }
  const kept: Try[] = []
  for (const t of tries) if (kept.length < 6 && kept.every((k) => common(t.track, k.track) < 0.7)) kept.push(t)
  // Une proposition bien pire que la première n'apporte rien.
  const good = kept.filter((t) => total(t) <= total(kept[0]) + 0.6)
  const drives = req.drive ? await driveTimes(req.from, good.map((t) => t.track[0]), signal) : []
  const out: Proposal[] = []
  for (const [i, t] of good.entries()) {
    const built = toPlan(t.legs, network)
    const back = loop ? built : { ...built, plan: outAndBack(built.plan), track: joined([built.track, built.track.toReversed()]) }
    const off = ratio(goal, t.m)
    const perKm = Math.round(t.m.up / (t.m.metres / 1000))
    out.push({
      ...back,
      name: via.length ? `Par ${names(via)}, ${comma(t.m.metres / 1000)} km` : `${loop ? 'Boucle' : 'Aller-retour'} ${t.place ? `${t.place}, ` : ''}${comma(t.m.metres / 1000)} km`,
      total: t.m,
      days: [],
      nights: [],
      paved: t.paved,
      trail: null,
      origin: 'new',
      date: req.date,
      drive: drives[i] ?? null,
      remarks: [
        ...sized(goal, off),
        reliefGap(relief, sport, t.m) > 0.15 && `Relief différent de ta demande : ${perKm} m de montée par km.`,
        t.again > 0.25 && `${Math.round(t.again * 100)} % du parcours se fait deux fois.`,
        ground === 'road' && t.paved !== null && t.paved < 0.8 && `Seulement ${Math.round(t.paved * 100)} % sur revêtement dur.`,
        ground === 'trail' && t.paved !== null && t.paved > 0.4 && `${Math.round(t.paved * 100)} % du parcours est goudronné.`,
        ground !== 'any' && t.paved === null && 'Le revêtement n’a pas pu être vérifié.',
        ...missed(t.track, via),
      ].filter((r) => r !== false),
    })
  }
  return out
}
