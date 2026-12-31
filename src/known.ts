import { length, type LonLat } from './geo'
import { elevations } from './ign'

/** Traces de randonnée hivernale de la Fondation Petzl, diffusées par l'IGN. */
export const KNOWN = 'TRACES.RANDO.HIVERNALE'
const WFS =
  'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326' +
  `&TYPENAMES=${KNOWN}:traces_rando_hivernale`

export type Part = { path: LonLat[]; name: string; tricky: boolean }

async function ask(query: string): Promise<Part[]> {
  const res = await fetch(`${WFS}&${query}`, { signal: AbortSignal.timeout(12_000) })
  if (!res.ok) throw new Error(`Traces IGN : HTTP ${res.status}`)
  const json: { features: { geometry: { coordinates: LonLat[] }; properties: { nom_de_la_trace: string; passage_delicat: boolean } }[] } =
    await res.json()
  return json.features.map((f) => ({
    path: f.geometry.coordinates,
    name: f.properties.nom_de_la_trace,
    tricky: f.properties.passage_delicat,
  }))
}

export type Trace = { path: LonLat[]; tricky: boolean }

/** Tracés d'un secteur, sans leurs noms : `routesNear` les donne quand on en touche un. */
export async function tracesIn(bounds: number[]): Promise<Trace[]> {
  const res = await fetch(`${WFS}&PROPERTYNAME=the_geom,passage_delicat&COUNT=5000&BBOX=${bounds.join()},EPSG:4326`, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`Traces IGN : HTTP ${res.status}`)
  const json: { numberMatched: number; features: { geometry: { coordinates: LonLat[] }; properties: { passage_delicat: boolean } }[] } = await res.json()
  if (json.numberMatched > json.features.length) throw new Error('Traces IGN : secteur incomplet')
  return distinct(json.features.map((f) => ({ path: f.geometry.coordinates, tricky: f.properties.passage_delicat })))
}

/** Un morceau partagé par plusieurs itinéraires est livré autant de fois, parfois à l'envers. Délicat pour un seul, il le reste. */
export function distinct(traces: Trace[]): Trace[] {
  const all = new Map<string, Trace>()
  for (const t of traces) {
    const [x, y] = t.path.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0])
    const id = `${t.path.length}|${x.toFixed(5)}|${y.toFixed(5)}`
    if (t.tricky || !all.has(id)) all.set(id, t)
  }
  return [...all.values()]
}

/** Distance d'un point au tracé, en degrés de latitude. */
export function gap(path: LonLat[], [lon, lat]: LonLat): number {
  const k = Math.cos((lat * Math.PI) / 180)
  const flat = path.map(([x, y]) => [(x - lon) * k, y - lat])
  let least = Math.hypot(flat[0][0], flat[0][1])
  for (let i = 1; i < flat.length; i++) {
    const [ax, ay] = flat[i - 1]
    const [dx, dy] = [flat[i][0] - ax, flat[i][1] - ay]
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
    least = Math.min(least, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return least
}

/** Noms des itinéraires qui passent à moins de `radius` degrés de latitude. */
export async function routesNear([lon, lat]: LonLat, radius: number): Promise<string[]> {
  const w = radius / Math.cos((lat * Math.PI) / 180)
  const parts = await ask(`COUNT=200&BBOX=${lon - w},${lat - radius},${lon + w},${lat + radius},EPSG:4326`)
  // L'IGN compare les rectangles englobants : une longue diagonale répondrait loin de son tracé.
  return [...new Set(parts.filter((p) => gap(p.path, [lon, lat]) <= radius).map((p) => p.name))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'))
}

const key = (p: LonLat) => p.join()

/**
 * Un itinéraire est livré en morceaux sans ordre, avec ses variantes. On garde ceux reliés au point touché `at`.
 */
export function connected(parts: Part[], at: LonLat): Part[] {
  const unique = [...new Map(parts.map((p) => [[key(p.path[0]), key(p.path.at(-1)!)].sort().join('|') + p.path.length, p])).values()]
  const k = Math.cos((at[1] * Math.PI) / 180)
  const near = (p: Part) => p.path.reduce((m, [x, y]) => Math.min(m, Math.hypot((x - at[0]) * k, y - at[1])), Infinity)
  const first = unique.reduce((a, b) => (near(b) < near(a) ? b : a))
  const nodes = new Set([key(first.path[0]), key(first.path.at(-1)!)])
  const kept = new Set([first])
  for (let size = 0; size !== kept.size; ) {
    size = kept.size
    for (const p of unique) {
      const ends = [key(p.path[0]), key(p.path.at(-1)!)]
      if (ends.some((e) => nodes.has(e))) (kept.add(p), ends.forEach((e) => nodes.add(e)))
    }
  }
  return [...kept]
}

/** Plus court chemin entre deux extrémités de morceaux. */
export function join(parts: Part[], from: LonLat, to: LonLat): { points: LonLat[]; tricky: boolean } {
  const size = (p: LonLat[]) => {
    let total = 0
    for (let i = 1; i < p.length; i++)
      total += Math.hypot((p[i][0] - p[i - 1][0]) * Math.cos((p[i][1] * Math.PI) / 180), p[i][1] - p[i - 1][1])
    return total
  }
  const edges = parts.flatMap((p) => [p, { ...p, path: p.path.toReversed() }]).map((p) => ({ ...p, size: size(p.path) }))
  const best = new Map([[key(from), { cost: 0, points: [from], tricky: false }]])
  const open = new Set(best.keys())
  while (open.size) {
    const node = [...open].reduce((a, b) => (best.get(b)!.cost < best.get(a)!.cost ? b : a))
    open.delete(node)
    const here = best.get(node)!
    if (node === key(to)) return here
    for (const e of edges) {
      if (key(e.path[0]) !== node) continue
      const end = key(e.path.at(-1)!)
      const cost = here.cost + e.size
      if (cost >= (best.get(end)?.cost ?? Infinity)) continue
      best.set(end, { cost, points: [...here.points, ...e.path.slice(1)], tricky: here.tricky || e.tricky })
      open.add(end)
    }
  }
  throw new Error('Trace IGN incomplète')
}

/** Du point le plus bas au plus haut, parmi les extrémités de morceaux ; null sans altitudes. */
function rise(kept: Part[], ele: Map<string, number | null>) {
  const nodes = kept.flatMap((p) => [p.path[0], p.path.at(-1)!]).flatMap((p) => {
    const z = ele.get(key(p))
    return z == null ? [] : [{ p, z }]
  })
  if (nodes.length < 2) return null
  return { low: nodes.reduce((a, b) => (b.z < a.z ? b : a)), high: nodes.reduce((a, b) => (b.z > a.z ? b : a)) }
}

/**
 * Itinéraires d'un secteur, avec leur longueur et leur dénivelé approchés, en deux requêtes. Un itinéraire coupé au bord du secteur
 * est sous-estimé : `loadRoute` donne les vraies valeurs.
 */
export async function routesIn(bounds: number[], signal: AbortSignal): Promise<{ name: string; at: LonLat; metres: number; up: number }[]> {
  const parts = await ask(`COUNT=2500&BBOX=${bounds.join()},EPSG:4326`)
  const groups = new Map<string, Part[]>()
  for (const p of parts) if (p.name) groups.set(p.name, [...(groups.get(p.name) ?? []), p])
  const named = [...groups].map(([name, own]) => {
    const at = own[0].path[own[0].path.length >> 1]
    return { name, at, kept: connected(own, at) }
  })
  const nodes = [...new Map(named.flatMap((r) => r.kept.flatMap((p) => [p.path[0], p.path.at(-1)!])).map((p) => [key(p), p])).values()]
  const z = await elevations(nodes.map(([lon, lat]) => ({ lon, lat })), signal)
  const ele = new Map(nodes.map((p, i) => [key(p), z[i]]))
  return named.flatMap(({ name, at, kept }) => {
    const ends = rise(kept, ele)
    if (!ends) return []
    try {
      return [{ name, at, metres: length(join(kept, ends.low.p, ends.high.p).points), up: ends.high.z - ends.low.z }]
    } catch {
      return []
    }
  })
}

/** Montée d'un itinéraire, de son extrémité la plus basse à la plus haute, par la variante la plus courte. */
export async function loadRoute(name: string, at: LonLat): Promise<{ points: LonLat[]; tricky: boolean }> {
  const parts = await ask(`COUNT=1000&CQL_FILTER=${encodeURIComponent(`nom_de_la_trace='${name.replaceAll("'", "''")}'`)}`)
  if (!parts.length) throw new Error('Trace IGN introuvable')
  const kept = connected(parts, at)
  const nodes = [...new Map(kept.flatMap((p) => [p.path[0], p.path.at(-1)!]).map((p) => [key(p), p])).values()]
  const ele = await elevations(nodes.map(([lon, lat]) => ({ lon, lat })), AbortSignal.timeout(20_000))
  const ends = rise(kept, new Map(nodes.map((p, i) => [key(p), ele[i]])))
  if (!ends) throw new Error('Altitudes inconnues sur cette trace')
  return join(kept, ends.low.p, ends.high.p)
}
