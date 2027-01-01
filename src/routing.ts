import { distance, simplify, type LonLat } from './geo'
import type { Ground, Proposal, Relief } from './proposal'
import { COSTING, decode, valhalla } from './route'
import type { Sport } from './sport'

/** Questions au serveur d'itinéraires pour les sorties créées : chemins, trajets en voiture, revêtement. */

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
export async function surface(track: LonLat[], cost: object, signal: AbortSignal): Promise<number | null> {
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
