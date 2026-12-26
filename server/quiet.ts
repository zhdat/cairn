import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Reply } from './bra.ts'

/** Zones sensibles pour la faune et espaces réglementés de Biodiv'Sports (LPO), pour les activités à terre. */
const API =
  'https://biodiv-sports.fr/api/v2/sensitivearea/?format=json&language=fr&period=ignore&practices=1&page_size=1000&fields=id,name,period,info_url,rules,geometry'
const FRESH = 7 * 86400_000
const RETRY = 10 * 60_000

type Point = [number, number]
export type Zone = {
  id: number
  name: string
  /** Mois sensibles, de 1 à 12. */
  months: number[]
  /** Accès à pied interdit. */
  closed: boolean
  rules: string[]
  url: string | null
  areas: Point[][][]
  lines: Point[][]
}
type Shape = { type: string; coordinates?: unknown; geometries?: Shape[] }
type Doc = { id: number; name: string; period: boolean[] | null; info_url?: string | null; rules?: { code?: string; name?: string }[]; geometry: Shape | null }

/** Au mètre près : un tiers de moins à envoyer. */
const round = (points: Point[]) => points.map(([x, y]): Point => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5])
function shapes(g: Shape | null): Pick<Zone, 'areas' | 'lines'> {
  const c = g?.coordinates
  switch (g?.type) {
    case 'Polygon': return { areas: [(c as Point[][]).map(round)], lines: [] }
    case 'MultiPolygon': return { areas: (c as Point[][][]).map((p) => p.map(round)), lines: [] }
    case 'LineString': return { areas: [], lines: [round(c as Point[])] }
    case 'MultiLineString': return { areas: [], lines: (c as Point[][]).map(round) }
    case 'GeometryCollection': {
      const all = (g.geometries ?? []).map(shapes)
      return { areas: all.flatMap((s) => s.areas), lines: all.flatMap((s) => s.lines) }
    }
    default: return { areas: [], lines: [] }
  }
}
export function parseZone(d: Doc): Zone | null {
  const { areas, lines } = shapes(d.geometry)
  if (!areas.length && !lines.length) return null
  // Sans période connue, la zone compte toute l'année.
  const known = d.period?.length === 12 && d.period.some(Boolean) ? d.period : Array<boolean>(12).fill(true)
  return {
    id: d.id,
    name: d.name.trim() || 'Zone sensible',
    months: known.flatMap((on, i) => (on ? [i + 1] : [])),
    closed: !!d.rules?.some((r) => r.code === 'PEDESTRIAN-FORBIDDEN'),
    rules: (d.rules ?? []).flatMap((r) => (r.name ? [r.name] : [])),
    url: /^https?:\/\//.test(d.info_url ?? '') ? d.info_url! : null,
    areas,
    lines,
  }
}

async function collect(): Promise<Zone[]> {
  const out: Zone[] = []
  for (let url: string | null = API, pages = 0; url; pages++) {
    if (pages > 20 || new URL(url).host !== new URL(API).host) throw new Error('suite de la liste illisible')
    const res: Response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const page = (await res.json()) as { next: string | null; results: Doc[] }
    out.push(...page.results.flatMap((d) => parseZone(d) ?? []))
    url = page.next
  }
  if (!out.length) throw new Error('liste vide')
  return out
}

/** Liste gardée dans `file`, renouvelée chaque semaine. En cas de panne, l'ancienne sert encore. */
export function quiet(file: string): () => Promise<Reply> {
  let next = 0
  let running: Promise<void> | null = null
  const load = (): { body: Buffer; age: number } | null => {
    try {
      const body = readFileSync(file)
      gunzipSync(body)
      return { body, age: Date.now() - statSync(file).mtimeMs }
    } catch {
      return null // Absent ou abîmé : on le redemande.
    }
  }
  const refresh = async () => {
    next = Date.now() + RETRY
    try {
      const body = gzipSync(JSON.stringify(await collect()))
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(`${file}.tmp`, body)
      renameSync(`${file}.tmp`, file)
    } catch (e) {
      console.warn(`Biodiv'Sports : ${e instanceof Error ? e.message : e}`)
    }
  }
  return async () => {
    const old = load()
    if (Date.now() >= next && (!old || old.age > FRESH)) running ??= refresh().finally(() => (running = null))
    // Une liste périmée sert tout de suite, la nouvelle sera là la fois suivante.
    if (!old) await running
    const kept = old ?? load()
    return kept
      ? { status: 200, type: 'application/json', body: kept.body, encoding: 'gzip' }
      : { status: 502, type: 'application/json', body: '{"reason":"upstream"}' }
  }
}
