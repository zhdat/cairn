import { around, inside, offset, reachable, shuffle, spots, spread, wintry, zonesIn, type Polygons, type Spot } from './areas'
import { climb, densify, distance, length, simplify, type LonLat } from './geo'
import type { Camp } from './camp'
import { guideFor, type Guide } from './guide'
import { elevations } from './ign'
import { lots } from './parking'
import { loadRoute, routesIn } from './known'
import { racesNear } from './races'
import { COSTING, decode, outAndBack, routeKey, straight, valhalla, type Mode, type Network, type Plan } from './route'
import type { Rule } from './rules'
import { ideas, looks, place, sightsIn, suits, title, type Looks, type Mood, type Placed, type Sight } from './sights'
import { duration, SPORTS, type Sport } from './sport'
import { overview } from './terrain'
import { centre, gapTo, missed, names, orders, REACH, ring, rough, tours, type Via } from './via'
import { breathe, link, loadNetwork, nearest, tracing, waymarked, type Known, type Network as Trails, type Quality } from './trails'

/** Création automatique d'itinéraires : plusieurs essais, mesurés pour de vrai, puis les meilleurs. */

export type Relief = 'any' | 'flat' | 'hilly' | 'steep'
export type Ground = 'any' | 'road' | 'trail'
export type Goal = { hours: number } | { km: number }
export type Request = {
  sport: Sport
  from: LonLat
  goal: Goal
  relief: Relief
  ground: Ground
  loop: boolean
  /** Heures de route acceptées ; 0 : départ sur place. */
  drive: number
  /** Jour de la sortie (AAAA-MM-JJ). */
  date: string
  /** Traces déjà proposées, à ne pas redonner. */
  seen?: LonLat[][]
  /** Ce qu'on a envie de voir. */
  mood?: Mood
  /** Lieux par lesquels passer, dans n'importe quel ordre. */
  via?: Via[]
}

export type Measure = { metres: number; up: number; down: number; hours: number; top: number | null }
export type Night = {
  at: LonLat
  name: string
  ele: number | null
  rule: Rule
  /** Lac à côté. */
  lake: string | null
  /** Source, fontaine ou refuge le plus proche. */
  water: { name: string; metres: number } | null
  /** Place de tente repérée ; absente là où le terrain n'a pas pu être mesuré. */
  camp?: Camp
}
export type Proposal = {
  name: string
  plan: Plan
  /** Chemins déjà calculés du plan, pour ne pas les redemander. */
  routes: [string, LonLat[]][]
  track: LonLat[]
  total: Measure
  days: Measure[]
  nights: Night[]
  /** Part (0 à 1) sur revêtement dur ; null si on ne l'a pas mesurée. */
  paved: number | null
  /** `known` : itinéraire balisé ou répertorié qui existe déjà ; `new` : assemblé ici. */
  origin: 'known' | 'new'
  /** Balisage et part de route ; null hors des sorties sur sentiers. */
  trail: Quality | null
  /** Jour prévu (AAAA-MM-JJ). */
  date: string
  /** Trajet en voiture (h). */
  drive: number | null
  remarks: string[]
  /** Lieux où passe la trace, et mètres de crête ; absents hors des sentiers. */
  sights?: Sight[]
  ridge?: number
  /** Secteur, quand on y va en voiture. */
  place?: string
  guide?: Guide
}
export type Step = (text: string) => void

const same = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1]

/** Quatre côtés à peu près égaux : le cercle passe par le départ, et part dans la direction donnée. */
export function circuit(from: LonLat, metres: number, bearing: number): LonLat[] {
  // Carré inscrit de périmètre 4√2 r ; les chemins font environ 30 % de plus que la ligne droite.
  const r = metres / (4 * Math.SQRT2 * 1.3)
  const centre = offset(from, r, bearing)
  return [-90, 0, 90].map((turn) => offset(centre, r, bearing + turn))
}

/** Retire les culs-de-sac : là où l'on va jusqu'à un point de passage pour revenir aussitôt sur ses pas. `keep` : étapes voulues. */
export function trimSpurs(legs: LonLat[][], keep = new Set<number>()): LonLat[][] {
  const out = legs.map((l) => [...l])
  for (let i = 0; i + 1 < out.length; i++) {
    if (keep.has(i)) continue
    const [a, b] = [out[i], out[i + 1]]
    while (a.length > 2 && b.length > 2 && same(a.at(-2)!, b[1])) (a.pop(), b.shift())
  }
  return out
}

const pieces = (track: LonLat[]) => {
  const all = new Map<string, { metres: number; times: number }>()
  for (let i = 1; i < track.length; i++) {
    const id = [track[i - 1], track[i]].map((p) => p.map((v) => v.toFixed(5)).join()).sort().join('|')
    const old = all.get(id)
    if (old) old.times++
    else all.set(id, { metres: distance(track[i - 1], track[i]), times: 1 })
  }
  return all
}
/** Part de la trace parcourue une nouvelle fois : 0 pour une vraie boucle, 0,5 pour un aller-retour. */
export function repeated(track: LonLat[]): number {
  let [again, total] = [0, 0]
  for (const { metres, times } of pieces(track).values()) (again += metres * (times - 1), total += metres * times)
  return total ? again / total : 0
}
/** Part de `a` qui se trouve aussi dans `b`. */
export function common(a: LonLat[], b: LonLat[]): number {
  const other = pieces(b)
  let [shared, total] = [0, 0]
  for (const [id, { metres }] of pieces(a)) (total += metres, other.has(id) && (shared += metres))
  return total ? shared / total : 0
}

const joined = (legs: LonLat[][]) => legs.flatMap((l, i) => (i ? l.slice(1) : l))

type Reply = { trip: { summary: { time: number }; legs: { shape: string }[] } }
/** Chemin par plusieurs points. `stops` : ceux où l'on s'arrête, et d'où l'on peut repartir en sens inverse. */
export async function through(points: LonLat[], costing: object, signal: AbortSignal, stops = new Set<number>()): Promise<LonLat[][] | null> {
  const r = await valhalla<Reply>('route', {
    locations: points.map(([lon, lat], i) => ({
      lon: Number(lon.toFixed(5)),
      lat: Number(lat.toFixed(5)),
      type: i === 0 || i === points.length - 1 || stops.has(i) ? 'break' : 'break_through',
    })),
    ...costing,
    directions_type: 'none',
  }, signal)
  const legs = r?.trip.legs.map((l) => decode(l.shape))
  return legs?.length === points.length - 1 && legs.every((l) => l.length > 1) ? legs : null
}

/** Trajets en voiture (h) vers plusieurs départs, en une question si possible ; null quand on ne sait pas. */
export async function driveTimes(from: LonLat, to: LonLat[], signal: AbortSignal): Promise<(number | null)[]> {
  const at = ([lon, lat]: LonLat) => ({ lon, lat })
  const attempt = async <T>(run: () => Promise<T | null>): Promise<T | null> => {
    try {
      return await run()
    } catch (e) {
      signal.throwIfAborted()
      console.warn(e)
      return null
    }
  }
  const table = await attempt(() => valhalla<{ sources_to_targets: { time: number | null }[][] }>('sources_to_targets', { sources: [at(from)], targets: to.map(at), costing: 'auto' }, signal))
  const out = to.map((_, i) => (table?.sources_to_targets[0][i]?.time ?? 0) / 3600 || null)
  // Le tableau renonce aux longs trajets : on les demande un par un. Deux départs voisins se valent.
  for (const [i, p] of to.entries()) {
    if (out[i] !== null) continue
    const twin = to.findIndex((q, j) => out[j] !== null && distance(p, q) < 3000)
    if (twin >= 0) out[i] = out[twin]
    else {
      const one = await attempt(() => valhalla<Reply>('route', { locations: [at(from), at(p)], costing: 'auto', directions_type: 'none' }, signal))
      out[i] = one ? one.trip.summary.time / 3600 : null
    }
  }
  return out
}
/** Un secteur à portée peut avoir des départs plus lointains : ils ne restent que faute de mieux. */
export function closeEnough(all: Proposal[], drive: number): Proposal[] {
  const close = all.filter((p) => p.drive === null || p.drive <= drive * 1.2)
  return close.length ? close : all
}
const fresh = (track: LonLat[], seen: LonLat[][] = []) => seen.every((s) => common(track, s) < 0.7)

/** Distance, dénivelé et durée réels. Sans altitude, rien n'est proposé : le dénivelé serait faux. */
export async function measure(track: LonLat[], sport: Sport, signal: AbortSignal): Promise<Measure> {
  const line = densify(track, Math.max(25, length(track) / 900))
  const eles = (await elevations(line, signal)).filter((z) => z !== null)
  if (eles.length < line.length / 2) throw new Error('Altitudes inconnues dans ce secteur.')
  const { up, down } = climb(eles)
  const metres = line.at(-1)!.d
  return { metres, up, down, hours: duration(sport, metres, up, down), top: eles.reduce((a, b) => Math.max(a, b)) }
}

/** Mesure grossière, sur le relief du secteur : de quoi trier les essais avant de mesurer les meilleurs. */
export function sketch(track: LonLat[], sport: Sport, ele: Awaited<ReturnType<typeof overview>>): Measure | null {
  const line = densify(track, Math.max(60, length(track) / 300))
  const eles = line.map(ele).filter((z) => z !== null)
  if (eles.length < line.length * 0.9) return null
  const metres = line.at(-1)!.d
  const { up, down } = climb(eles)
  return { metres, up, down, hours: duration(sport, metres, up, down), top: eles.reduce((a, b) => Math.max(a, b)) }
}

/** Trace modifiable : un point par étape, reliés par les chemins déjà trouvés. */
export function toPlan(legs: LonLat[][], mode: Mode): Pick<Proposal, 'plan' | 'routes' | 'track'> {
  const light = legs.map((l) => simplify(l, 1))
  const points = [light[0][0], ...light.map((l) => l.at(-1)!)]
  return {
    plan: { points, modes: light.map(() => mode) },
    routes: light.map((l, i) => [routeKey(points[i], points[i + 1], mode), l]),
    track: joined(light),
  }
}

const RISE: Record<Sport, [flat: number, steep: number]> = { ski: [0, 0], hike: [12, 45], trail: [12, 45], run: [8, 25], bike: [6, 14] }
/** Écart au relief voulu : 0 si c'est bon, davantage à mesure qu'on s'en éloigne. Montée en mètres par kilomètre. */
export function reliefGap(relief: Relief, sport: Sport, { metres, up }: Measure): number {
  const rise = up / (metres / 1000)
  const [flat, steep] = RISE[sport]
  if (relief === 'flat') return Math.max(0, rise - flat) / steep
  if (relief === 'steep') return Math.max(0, steep - rise) / steep
  if (relief === 'hilly') return (Math.max(0, flat - rise) + Math.max(0, rise - steep)) / steep
  return 0
}

/** Distance que représente la demande. La montée supposée dépend du relief voulu. */
function guessed({ sport, goal, relief }: Request): number {
  const [flat, steep] = RISE[sport]
  const rise = relief === 'flat' ? flat / 2 : relief === 'steep' ? steep : (flat + steep) / 2
  return 'km' in goal ? goal.km * 1000 : (goal.hours / duration(sport, 1000, rise, rise)) * 1000
}
/** Une distance choisie au kilomètre près se respecte mieux qu'une durée, qui n'est qu'estimée. */
const strict = (goal: Goal) => 'km' in goal
const sized = (goal: Goal, r: number) => {
  const slack = strict(goal) ? 1.1 : 1.2
  return [r > slack && 'Plus long que demandé.', r < 2 - slack && 'Plus court que demandé.']
}

/** Rapport entre le résultat et la demande : 1 si c'est exact. */
export const ratio = (goal: Goal, m: Measure) => ('hours' in goal ? m.hours / goal.hours : m.metres / 1000 / goal.km)

export function costing(sport: Sport, relief: Relief, ground: Ground): object {
  const hills = relief === 'flat' ? { use_hills: 0 } : relief === 'steep' ? { use_hills: 1 } : {}
  if (sport === 'bike') {
    const base = COSTING.bike.costing_options.bicycle
    // Sans précision, un vélo reste sur le goudron, comme quand on trace à la main.
    const off = { bicycle_type: 'Mountain', use_roads: 0.1, avoid_bad_surfaces: 0, use_ferry: 0 }
    return { costing: 'bicycle', costing_options: { bicycle: { ...(ground === 'trail' ? off : base), ...hills } } }
  }
  const walk = sport === 'trail' || ground === 'trail' ? COSTING.trail.costing_options.pedestrian : COSTING.foot.costing_options.pedestrian
  const road = ground === 'road' ? { use_tracks: 0, walkway_factor: 2, sidewalk_factor: 1 } : {}
  // Rien au-delà de T3 : un itinéraire proposé sans que personne l'ait relu ne doit pas passer en terrain alpin.
  return { costing: 'pedestrian', costing_options: { pedestrian: { ...walk, ...road, max_hiking_difficulty: ground === 'road' || sport === 'run' ? 1 : 3, ...hills } } }
}

type Edge = { surface?: string; length: number }
export function pavedShare(edges: Edge[]): number | null {
  const total = edges.reduce((sum, e) => sum + e.length, 0)
  const hard = edges.reduce((sum, e) => sum + (e.surface?.startsWith('paved') ? e.length : 0), 0)
  return total ? hard / total : null
}
async function surface(track: LonLat[], cost: object, signal: AbortSignal): Promise<number | null> {
  try {
    const r = await valhalla<{ edges?: Edge[] }>('trace_attributes', {
      shape: simplify(track, 3).map(([lon, lat]) => ({ lon, lat })),
      ...cost,
      shape_match: 'map_snap',
      filters: { attributes: ['edge.surface', 'edge.length'], action: 'include' },
    }, signal)
    return r?.edges ? pavedShare(r.edges) : null
  } catch (e) {
    signal.throwIfAborted()
    console.error(e)
    return null
  }
}

export const comma = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
export const trailRemarks = ({ road, marked }: Quality) => [
  road > 0.12 && `${Math.round(road * 100)} % du parcours se fait sur route.`,
  marked < 0.35 && 'Peu de sentiers balisés : prévois de quoi t’orienter.',
]
/** Sorties calculées sur les sentiers balisés plutôt que par le serveur d'itinéraires. */
export const onTrails = (sport: Sport, ground: Ground) => (sport === 'hike' || sport === 'trail' ? ground !== 'road' : sport === 'run' && ground === 'trail')
const NONE = 'Aucun itinéraire trouvé ici. Essaie une autre durée, un autre terrain ou un autre départ.'
const NO_LOT = (via: Via[]) => `Aucun parking connu près de ${names(via)} à cette distance en voiture. Augmente le temps de route.`
export const TOO_FAR = 'Aucun secteur connu à cette distance en voiture. Augmente le temps de route, ou pars d’ici.'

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

/** Combien de propositions de chaque sorte. */
const EACH = 4
/** Rando et trail : balades balisées qui existent déjà, et parcours inédits assemblés sur les sentiers du secteur. */
async function assembled(req: Request, within: Promise<Polygons> | null, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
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
  type Found = { legs: LonLat[][]; track: LonLat[]; quality: Quality; m: Measure; again: number; bearing: number; metres: number; place: string; known: string | null; looks: Looks; world: World }
  type World = { net: Trails; ele: Awaited<ReturnType<typeof overview>>; waters: Spot[] }
  const score = (t: Found) =>
    (strict(goal) ? 6 : 3.5) * Math.abs(Math.log(ratio(goal, t.m))) + 1.5 * t.again + 1.5 * reliefGap(relief, sport, t.m) + 4 * t.quality.road - 0.9 * t.quality.marked - t.looks.value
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
    // Une distance précise passe avant les beaux endroits.
    const exact = strict(goal) ? mine.filter((t) => off(t) < close) : []
    if (exact.length) mine.splice(0, mine.length, ...exact)
    const kept: Found[] = []
    for (const t of mine) if (kept.length < EACH && score(t) <= score(mine[0]) + 1 && [...others, ...kept].every((k) => common(t.track, k.track) < 0.7)) kept.push(t)
    return kept
  }
  const load = (zone: (typeof zones)[number]) => {
    const wide = reach ? 12_000 : size
    const height = overview(zone.at, wide + 3000, signal)
    return Promise.all([
      loadNetwork(zone.at, wide, signal), reach ? spots('parking', around(zone.at, wide), signal) : [], height,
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
      .map((k) => ({ k, rank: near(k) + 2 * k.quality.road + Math.random() * 0.3 })).sort((a, b) => a.rank - b.rank)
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
        const blind = left < 500 ? [] : ring(mid, left / 2.7, 8, Math.random() * 45).flatMap((p): Goal[] => {
          const node = nearest(net, p, Math.max(300, left * 0.1))
          return node === null || node === door || goals.includes(node) ? [] : [{ at: net.nodes[node], weight: 0, node, aim: false }]
        })
        const extras = [...spread(seenOn, 200, 18), ...blind]
        // La première série dit de combien les chemins d'ici rallongent la ligne droite ; la seconde vise juste.
        let aimed = guess
        for (const round of [0, 1]) {
          const over: number[] = []
          for (const path of tours(from, wanted, extras, aimed, loop, reach ? 6 : 14)) {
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
    for (const { door, stops } of ideas(net, doors, placed, ele, share, guess, loop, mood, reach ? 14 : 24)) accept(await assemble(loop ? [door, ...stops, door] : [door, ...stops], new Set([0, 1, 2, 3]), guess, 0))

    // Secteur sans lieu remarquable accessible : des boucles au jugé, notées de la même façon.
    const attempt = async (door: number, metres: number, bearing: number): Promise<Found | null> => {
      const at = net.nodes[door]
      const wide = Math.max(400, metres * 0.12)
      const via = (loop ? circuit(at, metres, bearing) : [offset(at, metres / 2 / 1.4, bearing)]).map((p) => nearest(net, p, wide))
      const stops = via.filter((n) => n !== null)
      return stops.length < via.length ? null : assemble(loop ? [door, ...stops, door] : [door, ...stops], new Set(), metres, bearing)
    }
    const first = Math.random() * 360
    const count = all.filter((t) => t.known === null && t.place === zone.name && off(t) < close).length >= 5 ? 0 : reach ? 8 : 14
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
    const good = (known: boolean) => pick(known).filter((t) => off(t) < close && suits(t.looks, mood) && t.looks.value > 0.8 && t.quality.road < 0.15 && t.quality.marked > 0.4).length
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
        ...trailRemarks(t.quality),
        ...missed(t.track, via),
      ].filter((x) => x !== false),
    }
  })
  return closeEnough(out, req.drive)
}

/** Les lieux demandés, au plus court, puis un crochet dans la direction donnée s'il reste de la distance. */
export function detour(from: LonLat, via: Via[], metres: number, bearing: number, loop: boolean): LonLat[] {
  const path = orders(via).reduce((a, b) => (rough(from, b, loop) < rough(from, a, loop) ? b : a)).map((v) => v.at)
  const left = metres - rough(from, path.map((at) => ({ at })), loop)
  return left < metres * 0.1 ? path : [...path, offset(path.at(-1)!, left / 2 / 1.3, bearing)]
}

/** Parcours de trail publiés par d'autres, mesurés comme les nôtres. */
async function races(req: Request, within: Promise<Polygons> | null, signal: AbortSignal): Promise<Proposal[]> {
  const { sport, from, goal, relief, loop, seen, mood = 'any', via = [] } = req
  const reach = await within
  const metres = guessed(req) / (loop ? 1 : 2)
  // Pour une durée, la distance n'est qu'une supposition : on en mesure de plus variées.
  const found = await racesNear({ from, inReach: reach && ((p) => inside(p, reach)), metres, spread: strict(goal) ? 0.25 : 0.6 }, loop, 10, signal)
  const off = (m: Measure) => Math.abs(Math.log(ratio(goal, m)))
  const measured: ((typeof found)[number] & { way: LonLat[]; m: Measure })[] = []
  // Une à la fois : l'altimétrie de l'IGN refuse les rafales, et les sentiers assemblés s'en servent en même temps.
  for (const r of found) {
    const track = loop ? r.track : joined([r.track, r.track.toReversed()])
    if (!fresh(track, seen) || via.some((v) => gapTo(track, v.at) > 100)) continue
    try {
      measured.push({ ...r, track, way: r.track, m: await measure(track, sport, signal) })
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
    }
  }
  const best = measured.filter((r) => off(r.m) < 0.25 && reliefGap(relief, sport, r.m) < 0.3).sort((a, b) => off(a.m) - off(b.m))
  const kept: ((typeof best)[number] & { sights: Sight[] })[] = []
  for (const r of best) {
    if (kept.length >= EACH) break
    // Le même parcours est parfois publié par deux sources.
    if (kept.some((k) => k.name === r.name || common(r.track, k.track) >= 0.7)) continue
    const [xs, ys] = [r.way.map((p) => p[0]), r.way.map((p) => p[1])]
    const [low, high] = [(v: number[]) => v.reduce((a, b) => Math.min(a, b)), (v: number[]) => v.reduce((a, b) => Math.max(a, b))]
    const all = await sightsIn([low(xs), low(ys), high(xs), high(ys)], () => null, signal).catch((e) => (signal.throwIfAborted(), console.error(e), [] as Sight[]))
    const sights = all.filter((s) => gapTo(r.way, s.at) < 70).sort((a, b) => b.weight - a.weight)
    // Les crêtes ne sont pas mesurées ici : dans le doute, le parcours reste.
    if (mood === 'ridge' || suits({ sights, ridge: 0, value: 0, peak: 0 }, mood)) kept.push({ ...r, sights })
  }
  const drives = req.drive ? await driveTimes(from, kept.map((r) => r.way[0]), signal) : []
  return closeEnough(kept.map((r, i): Proposal => {
    const count = Math.min(4, r.way.length - 1)
    const marks = Array.from({ length: count + 1 }, (_, k) => Math.round((k * (r.way.length - 1)) / count))
    const built = toPlan(marks.slice(1).map((to, k) => r.way.slice(marks[k], to + 1)), SPORTS[sport].network)
    return {
      ...(loop ? built : { ...built, plan: outAndBack(built.plan), track: joined([built.track, built.track.toReversed()]) }),
      name: r.name, total: r.m, days: [], nights: [], paved: null, origin: 'known', trail: null, date: req.date, drive: drives[i] ?? null, sights: r.sights, place: r.by,
      remarks: [
        ...sized(goal, ratio(goal, r.m)),
        !req.drive && r.away > 150 && `Le parcours commence à ${comma(r.away / 1000)} km de ton départ, à vol d’oiseau.`,
        r.m.top !== null && r.m.top > 1800 && wintry(req.date) && `Monte à ${Math.round(r.m.top)} m : neige probable à cette date.`,
        ...missed(r.track, via),
      ].filter((x) => x !== false),
    }
  }), req.drive)
}

/** Sentiers assemblés ici et, en trail, parcours déjà publiés, en tête. */
async function trailOutings(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const within = req.drive ? reachable(req.from, req.drive, signal) : null
  if (req.sport !== 'trail' && req.sport !== 'run') return assembled(req, within, signal, onStep)
  const [known, made] = await Promise.allSettled([races(req, within, signal), assembled(req, within, signal, onStep)])
  signal.throwIfAborted()
  if (known.status === 'rejected') console.error(known.reason)
  const first = known.status === 'fulfilled' ? known.value : []
  if (made.status === 'rejected') {
    if (!first.length) throw made.reason
    console.error(made.reason)
    return first
  }
  const all = [...first, ...made.value.filter((p) => first.every((r) => common(p.track, r.track) < 0.7))]
  if (!strict(req.goal)) return all
  // Une distance précise : avec assez de choix, ce qui s'en écarte trop disparaît.
  const right = all.filter((p) => Math.abs(Math.log(ratio(req.goal, p.total))) < 0.12)
  return right.length >= 3 ? right : all
}

type Try = { legs: LonLat[][]; track: LonLat[]; m: Measure; again: number; bearing: number; metres: number; place: string; from: LonLat; paved: number | null }

/** Une sortie à la journée, sauf à ski. */
async function outings(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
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

/**
 * À ski, seulement des itinéraires d'hiver déjà connus : les chemins d'été passent sous des pentes et dans des couloirs où aucun calcul
 * ne devrait envoyer quelqu'un.
 */
async function skiTours(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  let zones = [{ name: '', at: req.from }]
  if (req.drive) {
    onStep('Recherche des secteurs à portée de voiture…')
    zones = shuffle(zonesIn(await reachable(req.from, req.drive, signal), '', false).filter((z) => z.high)).slice(0, 4)
    if (!zones.length) throw new Error(TOO_FAR)
  }
  onStep('Recherche des itinéraires d’hiver connus…')
  const known = (await Promise.all(zones.map((z) => routesIn(around(z.at, 14_000), signal)))).flat()
  const gap = (m: Measure) => Math.abs(Math.log(ratio(req.goal, m)))
  const rough = ({ metres, up }: { metres: number; up: number }) => gap({ metres: 2 * metres, up, down: up, hours: duration('ski', 2 * metres, up, up), top: null })
  // Parmi ceux qui conviennent à peu près, au hasard : la même demande ne redonne pas toujours les mêmes.
  const likely = shuffle(known.filter((r) => r.up > 150 && rough(r) < 0.3)).slice(0, 10)
  const found: { name: string; points: LonLat[]; tricky: boolean; m: Measure }[] = []
  for (const [i, { name, at }] of likely.entries()) {
    onStep(`Vérification d’un itinéraire (${i + 1} sur ${likely.length})…`)
    try {
      const { points, tricky } = await loadRoute(name, at)
      const light = simplify(points)
      if (!fresh(light, req.seen)) continue
      found.push({ name, tricky, points: light, m: await measure([...light, ...light.toReversed().slice(1)], 'ski', signal) })
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
    }
  }
  const best = found.filter((f) => f.m.up > 100 && gap(f.m) < 0.45).sort((a, b) => gap(a.m) - gap(b.m)).slice(0, 6)
  if (!best.length) throw new Error('Aucun itinéraire d’hiver connu de cette durée dans le secteur. Change la durée, le départ ou le temps de route.')
  const drives = req.drive ? await driveTimes(req.from, best.map((b) => b.points[0]), signal) : []
  const out: Proposal[] = []
  for (const [i, { name, points, tricky, m }] of best.entries())
    out.push({
      name,
      plan: outAndBack(straight(points)),
      routes: [],
      track: [...points, ...points.toReversed().slice(1)],
      total: m,
      days: [],
      nights: [],
      paved: null,
      trail: null,
      origin: 'known',
      date: req.date,
      drive: drives[i] ?? null,
      remarks: ['Choisi pour sa durée, sans tenir compte du risque d’avalanche : lis la vigilance neige avant de décider.', tricky && 'Passage délicat signalé (glissade dangereuse, crevasses, séracs…).'].filter((r) => r !== false),
    })
  return closeEnough(out, req.drive)
}

/** À pied, un lieu trop lointain demanderait de charger les sentiers de tout un département. */
function tooSpread({ sport, from, drive, via = [] }: Request): string | null {
  if (!via.length) return null
  const [start, limit] = drive ? [centre(via), sport === 'bike' ? 40_000 : 8000] : [from, sport === 'bike' ? 80_000 : 14_000]
  const far = via.find((v) => distance(start, v.at) > limit)
  if (!far) return null
  return drive ? `${names(via)} : ces lieux sont trop éloignés les uns des autres pour une seule sortie.`
    : `${far.name} est à ${Math.round(distance(start, far.at) / 1000)} km du départ, à vol d’oiseau. Choisis un départ plus proche${sport === 'run' || sport === 'bike' ? '' : ', ou accepte un trajet en voiture'}.`
}

export function createOuting(req: Request, signal: AbortSignal, onStep: Step): Promise<Proposal[]> {
  const problem = tooSpread(req)
  if (problem) return Promise.reject(new Error(problem))
  return run(req, signal, onStep)
}
const run = (req: Request, signal: AbortSignal, onStep: Step) => (req.sport === 'ski' ? skiTours : onTrails(req.sport, req.ground) ? trailOutings : outings)(req, signal, onStep)
