import { useEffect, useMemo, useState } from 'react'
import { cutSimplify, distance, length, simplify, type LonLat } from './geo'

/** `line` : ligne droite ; `foot` : à pied, au plus simple ; `trail` : à pied, routes évitées ; `bike` : goudron ; `bikeAny` : goudron, sens uniques ignorés. */
export type Network = 'foot' | 'trail' | 'bike' | 'bikeAny'
export type Mode = 'line' | Network
/** Points posés par l'utilisateur ; modes[i] relie points[i] à points[i + 1]. */
export type Plan = { points: LonLat[]; modes: Mode[] }
/** `none` : aucun chemin raisonnable ; `error` : calcul impossible pour l'instant. */
export type Leg = { path: LonLat[]; state: 'ok' | 'pending' | 'none' | 'error'; /** Bouts en ligne droite entre le chemin et les points posés à l'écart. */ loose?: LonLat[][]; /** Bouts à contresens ; null : pas vérifié. */ against?: LonLat[][] | null }

/** Ce qui distingue un tracé d'un autre : des étapes ou un carnet ne valent que pour le leur. */
export const idOf = (points: LonLat[]) => points.map((p) => p.join()).join(' ')
export const EMPTY: Plan = { points: [], modes: [] }
export const straight = (points: LonLat[]): Plan => ({ points, modes: points.slice(1).map(() => 'line') })

export const add = (p: Plan, at: LonLat, mode: Mode): Plan => ({
  points: [...p.points, at],
  modes: p.points.length ? [...p.modes, mode] : [],
})
/** Déplace un point, et ceux qui sont exactement au même endroit (boucle, aller-retour). */
export function move(p: Plan, i: number, at: LonLat): Plan {
  const [lon, lat] = p.points[i]
  return { ...p, points: p.points.map((q) => (q[0] === lon && q[1] === lat ? at : q)) }
}
export const isLoop = ({ points: q }: Plan) => q.length > 2 && q[0][0] === q.at(-1)![0] && q[0][1] === q.at(-1)![1]
/** Insère un point sur le tronçon i - 1. */
export const insert = (p: Plan, i: number, at: LonLat): Plan => ({
  points: p.points.toSpliced(i, 0, at),
  modes: p.modes.toSpliced(i - 1, 1, p.modes[i - 1], p.modes[i - 1]),
})
export function remove(p: Plan, i: number): Plan {
  const points = p.points.toSpliced(i, 1)
  if (i === 0) return { points, modes: p.modes.slice(1) }
  if (i === p.points.length - 1) return { points, modes: p.modes.slice(0, -1) }
  const [a, b] = [p.modes[i - 1], p.modes[i]]
  return { points, modes: p.modes.toSpliced(i - 1, 2, a === 'line' ? b : a) }
}
export const reverse = (p: Plan): Plan => ({ points: p.points.toReversed(), modes: p.modes.toReversed() })
export const outAndBack = (p: Plan): Plan => ({
  points: [...p.points, ...p.points.slice(0, -1).reverse()],
  modes: [...p.modes, ...p.modes.toReversed()],
})
/** Passe les tronçons déjà calculés d'un réseau à l'autre ; les lignes droites restent. */
export const convert = (p: Plan, mode: Network): Plan => ({
  ...p,
  modes: p.modes.map((m) => (m === 'line' ? m : mode)),
})

type Found = LonLat[] | 'none'
/** Chemin calculé, gardé avec la trace, et ses bouts à contresens s'ils ont été cherchés. */
export type Route = [key: string, path: LonLat[], against?: LonLat[][]]
const id = (p: LonLat) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`
export const routeKey = (a: LonLat, b: LonLat, mode: Mode) => `${mode}|${id(a)}|${id(b)}`

/** À pied, le retour reprend exactement l'aller ; à vélo, les sens interdits comptent. */
function lookup(known: Map<string, Found>, a: LonLat, b: LonLat, mode: Mode): Found | undefined {
  const hit = known.get(routeKey(a, b, mode))
  if (hit || mode === 'bike' || mode === 'bikeAny') return hit
  const back = known.get(routeKey(b, a, mode))
  return Array.isArray(back) ? back.toReversed() : back
}

/** Au-delà (m), rejoindre le chemin n'est plus un simple recalage : on le montre. */
const LOOSE = 25

/** Tronçons à dessiner, et position affichée de chaque point (recalé sur le chemin s'il y a lieu). */
export function build(plan: Plan, known: Map<string, Found>, failed: Set<string>, draft?: Map<string, LonLat[]>, wrong?: Map<string, LonLat[][]>): { legs: Leg[]; shown: LonLat[] } {
  const { points, modes } = plan
  const legs = modes.map((mode, i): Leg => {
    const [a, b] = [points[i], points[i + 1]]
    if (mode === 'line') return { path: [a, b], state: 'ok' }
    const r = lookup(known, a, b, mode)
    if (Array.isArray(r)) return { path: r, state: 'ok', ...(mode === 'bikeAny' && { against: wrong?.get(routeKey(a, b, mode)) ?? null }) }
    const state = r === 'none' ? 'none' : failed.has(routeKey(a, b, mode)) ? 'error' : 'pending'
    return { path: draft?.get(routeKey(a, b, mode)) ?? [a, b], state }
  })
  const routed = (i: number) => modes[i] !== undefined && modes[i] !== 'line' && legs[i].state === 'ok'
  const shown = points.map((p, i) => {
    const before = i > 0
    const after = i < modes.length
    if (!before && !after) return p
    if ((before && !routed(i - 1)) || (after && !routed(i))) return p
    const at = before ? legs[i - 1].path.at(-1)! : legs[i].path[0]
    // Départ ou arrivée à l'écart du chemin (un sommet, par exemple) : on garde le point demandé.
    return before && after ? at : distance(at, p) <= LOOSE ? at : p
  })
  legs.forEach((l, i) => {
    if (!routed(i)) return
    const path = [...l.path]
    const ends: LonLat[][] = [[shown[i], path[0]], [path.at(-1)!, shown[i + 1]]]
    if (id(path[0]) !== id(shown[i])) path.unshift(shown[i])
    if (id(path.at(-1)!) !== id(shown[i + 1])) path.push(shown[i + 1])
    l.path = path
    const loose = ends.filter(([a, b]) => distance(a, b) > LOOSE)
    if (loose.length) l.loose = loose
  })
  return { legs, shown }
}

/** Trace complète, sans point répété à la jonction des tronçons. */
export function flatten(points: LonLat[], legs: Leg[]): LonLat[] {
  if (!legs.length) return points
  const out = [legs[0].path[0]]
  for (const l of legs)
    for (const p of l.path) if (p[0] !== out.at(-1)![0] || p[1] !== out.at(-1)![1]) out.push(p)
  return out.length > 1 ? out : points
}

/** Format « encoded polyline » de Valhalla (6 décimales). */
export function decode(s: string): LonLat[] {
  const out: LonLat[] = []
  let [i, lat, lon] = [0, 0, 0]
  const next = () => {
    let [shift, value, byte] = [0, 0, 0]
    do {
      byte = s.charCodeAt(i++) - 63
      value |= (byte & 31) << shift
      shift += 5
    } while (byte >= 32)
    return value & 1 ? ~(value >> 1) : value >> 1
  }
  while (i < s.length) {
    lat += next()
    lon += next()
    out.push([lon / 1e6, lat / 1e6])
  }
  return out
}

const API = 'https://valhalla1.openstreetmap.de'
const ROAD_BIKE = { bicycle_type: 'Road', use_roads: 0.6, avoid_bad_surfaces: 0.9, use_ferry: 0 }
export const COSTING = {
  foot: { costing: 'pedestrian', costing_options: { pedestrian: { max_hiking_difficulty: 6, use_ferry: 0 } } },
  trail: {
    costing: 'pedestrian',
    costing_options: {
      pedestrian: { max_hiking_difficulty: 6, use_ferry: 0, use_tracks: 1, walkway_factor: 0.2, sidewalk_factor: 3 },
    },
  },
  bike: { costing: 'bicycle', costing_options: { bicycle: ROAD_BIKE } },
  bikeAny: { costing: 'bicycle', costing_options: { bicycle: { ...ROAD_BIKE, ignore_oneways: true } } },
}
/** Écart maximal (m) entre un point posé et le chemin trouvé. */
const SNAP = 250

/** Refuse un chemin qui part trop loin des points demandés ou fait un détour absurde. */
export function plausible(path: LonLat[], a: LonLat, b: LonLat): boolean {
  if (path.length < 2 || distance(path[0], a) > SNAP || distance(path.at(-1)!, b) > SNAP) return false
  return length(path) <= distance(a, b) * 6 + 2000
}

type Call = (path: string, body: object) => Promise<Response>

/** Longueur ressentie d'une variante : un kilomètre de route y compte triple, un passage T3 double, au-delà ou impraticable triple. */
export function roadCost(edges: { use?: string; length: number; sac_scale?: number; surface?: string }[]): number {
  const off = new Set(['footway', 'path', 'track', 'steps', 'pedestrian', 'bridleway', 'mountain_bike'])
  const weight = ({ use = '', sac_scale = 0, surface }: (typeof edges)[number]) => (!off.has(use) || sac_scale > 3 || surface === 'impassable' ? 3 : sac_scale === 3 ? 2 : 1)
  return edges.reduce((sum, e) => sum + e.length * weight(e), 0)
}

type Way = { forward?: boolean; traversability?: string; begin_shape_index: number; end_shape_index: number }
/** Bouts parcourus à contresens, en indices de points. Valhalla donne le sens permis à vélo, et le nôtre, par rapport au tracé de la rue dans OpenStreetMap. */
export function wrongWay(edges: Way[]): [from: number, to: number][] {
  const out: [number, number][] = []
  for (const { forward = false, traversability, begin_shape_index: from, end_shape_index: to } of edges) {
    if (traversability !== (forward ? 'backward' : 'forward')) continue
    const last = out.at(-1)
    if (last?.[1] === from) last[1] = to
    else out.push([from, to])
  }
  return out
}

export async function findRoute(
  a: LonLat, b: LonLat, mode: Network, signal: AbortSignal,
  { onDraft, onAgainst, pause = async () => {} }: { onDraft?(path: LonLat[]): void; onAgainst?(parts: LonLat[][]): void; pause?(): Promise<void> } = {},
): Promise<Found> {
  const call: Call = (path, body) =>
    fetch(`${API}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
    })
  const at = ([lon, lat]: LonLat) => ({ lon: Number(lon.toFixed(5)), lat: Number(lat.toFixed(5)) })
  const res = await call('route', {
    locations: [at(a), at(b)],
    ...COSTING[mode],
    directions_type: 'none',
    ...(mode === 'trail' && { alternates: 2 }),
  })
  // Valhalla répond 400 quand il n'y a pas de chemin (codes 171 : rien à proximité, 44x : aucun itinéraire).
  if (res.status === 400) {
    const { error_code: code } = await res.json()
    if (code === 171 || (code >= 440 && code < 450)) return 'none'
    throw new Error(`Itinéraire : erreur ${code}`)
  }
  if (!res.ok) throw new Error(`Itinéraire : HTTP ${res.status}`)
  const json = await res.json()
  const shapes: unknown[] = [json, ...(json.alternates ?? [])].map((r) => r.trip?.legs?.[0]?.shape)
  if (typeof shapes[0] !== 'string') throw new Error('Itinéraire illisible')
  const options = shapes
    .filter((s) => typeof s === 'string')
    .map((shape) => ({ shape, path: decode(shape) }))
    .filter((o) => plausible(o.path, a, b))
  if (!options.length) return 'none'
  if (mode === 'bikeAny') {
    const [{ shape, path }] = options
    onDraft?.(simplify(path, 1))
    try {
      await pause()
      const r = await call('trace_attributes', {
        encoded_polyline: shape,
        ...COSTING.bikeAny,
        shape_match: 'edge_walk',
        filters: { attributes: ['edge.forward', 'edge.traversability', 'edge.begin_shape_index', 'edge.end_shape_index'], action: 'include' },
      })
      const edges = r.ok ? (await r.json()).edges : null
      if (edges?.length) {
        // Les bouts à contresens restent des morceaux exacts du chemin : on les y retrouve pour les envoyer au téléphone.
        const parts = wrongWay(edges)
        const { points, at } = cutSimplify(path, parts.flat(), 1)
        onAgainst?.(parts.map(([from, to]) => points.slice(at.get(from), at.get(to)! + 1)))
        return points
      }
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
    }
    return simplify(path, 1)
  }
  if (options.length === 1) return simplify(options[0].path, 1)

  // Trail : on garde la variante qui emprunte le moins de route et de passages difficiles.
  onDraft?.(simplify(options[0].path, 1))
  let best = { cost: Infinity, path: options[0].path }
  for (const o of options) {
    try {
      await pause()
      const r = await call('trace_attributes', {
        encoded_polyline: o.shape,
        ...COSTING.trail,
        shape_match: 'walk_or_snap',
        filters: { attributes: ['edge.use', 'edge.length', 'edge.sac_scale', 'edge.surface'], action: 'include' },
      })
      const edges = r.ok ? (await r.json()).edges : null
      const cost = edges?.length ? roadCost(edges) : Infinity
      if (cost < best.cost) best = { cost, path: o.path }
    } catch (e) {
      signal.throwIfAborted()
      console.error(e)
    }
  }
  return simplify(best.path, 1)
}

const known = new Map<string, Found>()
/** Première proposition, montrée pendant la comparaison des variantes. */
const draft = new Map<string, LonLat[]>()
/** Bouts à contresens des chemins connus ; absent : pas vérifié. */
const wrong = new Map<string, LonLat[][]>()
export const remember = (routes: Route[]) =>
  routes.forEach(([k, path, against]) => {
    known.set(k, path)
    if (Array.isArray(against)) wrong.set(k, against)
  })
/** Chemins calculés de ce tracé, pour les retrouver sans réseau au prochain lancement. */
export const recall = (plan: Plan): Route[] =>
  plan.modes.flatMap((mode, i): Route[] => {
    const path = mode === 'line' ? undefined : lookup(known, plan.points[i], plan.points[i + 1], mode)
    const key = routeKey(plan.points[i], plan.points[i + 1], mode)
    const against = wrong.get(key)
    return Array.isArray(path) ? [against ? [key, path, against] : [key, path]] : []
  })

let lastCall = 0
/** Usage raisonnable du serveur public : une requête par seconde au plus. */
async function turn(signal: AbortSignal) {
  // Le tour est réservé d'avance : plusieurs calculs lancés ensemble se suivent au lieu de partir d'un coup.
  const mine = Math.max(Date.now(), lastCall + 1000)
  lastCall = mine
  const wait = mine - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  signal.throwIfAborted()
}

export function useRoutes(plan: Plan) {
  const [version, setVersion] = useState(0)
  const [failed, setFailed] = useState(new Set<string>())
  useEffect(() => {
    const abort = new AbortController()
    void (async () => {
      for (const [i, mode] of plan.modes.entries()) {
        const [a, b] = [plan.points[i], plan.points[i + 1]]
        if (mode === 'line' || lookup(known, a, b, mode) || failed.has(routeKey(a, b, mode))) continue
        try {
          await turn(abort.signal)
          const key = routeKey(a, b, mode)
          const refresh = () => abort.signal.aborted || setVersion((v) => v + 1)
          const onDraft = (path: LonLat[]) => (draft.set(key, path), refresh())
          const onAgainst = (parts: LonLat[][]) => wrong.set(key, parts)
          known.set(key, await findRoute(a, b, mode, abort.signal, { onDraft, onAgainst, pause: () => turn(abort.signal) }))
          draft.delete(key)
          refresh()
        } catch (e) {
          if (abort.signal.aborted) return
          console.error(e)
          // Relance l'effet, qui passe au tronçon suivant.
          setFailed((f) => new Set(f).add(routeKey(a, b, mode)))
          return
        }
      }
    })()
    return () => abort.abort()
  }, [plan, failed])
  const built = useMemo(() => build(plan, known, failed, draft, wrong), [plan, version, failed])
  return { ...built, retry: () => setFailed(new Set()) }
}

/** Question au serveur d'itinéraires, à son tour. null : aucun chemin entre ces points. */
export async function valhalla<T>(path: string, body: object, signal: AbortSignal): Promise<T | null> {
  for (let attempt = 0; ; attempt++) {
    await turn(signal)
    const res = await fetch(`${API}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
    })
    if (res.ok) return (await res.json()) as T
    if (res.status === 400) {
      const { error_code: code } = await res.json()
      if (code === 171 || (code >= 440 && code < 450)) return null
      throw new Error(`Itinéraire : erreur ${code}`)
    }
    if (attempt >= 2 || (res.status !== 429 && res.status < 500)) throw new Error(`Itinéraire : HTTP ${res.status}`)
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)))
  }
}
