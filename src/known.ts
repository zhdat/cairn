import type { LonLat } from './geo'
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

/** Noms des itinéraires qui passent à moins de `radius` degrés de latitude. */
export async function routesNear([lon, lat]: LonLat, radius: number): Promise<string[]> {
  const w = radius / Math.cos((lat * Math.PI) / 180)
  const parts = await ask(`COUNT=200&BBOX=${lon - w},${lat - radius},${lon + w},${lat + radius},EPSG:4326`)
  return [...new Set(parts.map((p) => p.name))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'))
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

/** Montée d'un itinéraire, de son extrémité la plus basse à la plus haute, par la variante la plus courte. */
export async function loadRoute(name: string, at: LonLat): Promise<{ points: LonLat[]; tricky: boolean }> {
  const parts = await ask(`COUNT=1000&CQL_FILTER=${encodeURIComponent(`nom_de_la_trace='${name.replaceAll("'", "''")}'`)}`)
  if (!parts.length) throw new Error('Trace IGN introuvable')
  const kept = connected(parts, at)
  const nodes = [...new Map(kept.flatMap((p) => [p.path[0], p.path.at(-1)!]).map((p) => [key(p), p])).values()]
  const ele = await elevations(nodes.map(([lon, lat]) => ({ lon, lat })), AbortSignal.timeout(20_000))
  const known = nodes.flatMap((p, i) => (ele[i] === null ? [] : [{ p, z: ele[i] }]))
  if (known.length < 2) throw new Error('Altitudes inconnues sur cette trace')
  const low = known.reduce((a, b) => (b.z < a.z ? b : a))
  const high = known.reduce((a, b) => (b.z > a.z ? b : a))
  return join(kept, low.p, high.p)
}
