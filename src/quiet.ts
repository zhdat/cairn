import type { Zone } from '../server/quiet'
import { index } from './clpa'

/** Zones sensibles pour la faune et espaces réglementés (Biodiv'Sports). */
export type { Zone }
export const QUIET_COLOR = '#0f766e'

let kept: Promise<Zone[]> | null = null
export function fetchQuiet(): Promise<Zone[]> {
  if (!kept) {
    kept = fetch('/api/quietude', { signal: AbortSignal.timeout(70_000) }).then((res) => {
      if (!res.ok) throw new Error(`Zones sensibles : HTTP ${res.status}`)
      return res.json()
    })
    kept.catch(() => (kept = null))
  }
  return kept
}

type Place = { lon: number; lat: number }
/** Zones dont l'emprise passe à moins d'environ 600 m de la trace. */
export function near(line: Place[], zones: Zone[]): Zone[] {
  const box = (points: Iterable<[number, number]>) => {
    const b = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of points) (b[0] = Math.min(b[0], x), b[1] = Math.min(b[1], y), b[2] = Math.max(b[2], x), b[3] = Math.max(b[3], y))
    return b
  }
  const t = box(line.map((p) => [p.lon, p.lat]))
  const pad = 0.008
  return zones.filter((z) => {
    const b = box([...z.areas.flatMap((a) => a[0] ?? []), ...z.lines.flat()])
    return b[0] <= t[2] + pad && b[2] >= t[0] - pad && b[1] <= t[3] + pad && b[3] >= t[1] - pad
  })
}

export const active = (z: Zone, date: string) => z.months.includes(Number(date.slice(5, 7)))

export type Crossing = { zone: Zone; /** Portions de la trace, en rangs de points. */ spans: { from: number; to: number }[]; metres: number }
/** Zones sensibles à cette date (AAAA-MM-JJ…) que la trace traverse ; les interdites d'abord. */
export function crossings(line: (Place & { d: number })[], zones: Zone[], date: string): Crossing[] {
  return near(line, zones)
    .filter((z) => active(z, date))
    .flatMap((zone) => {
      const inside = index(zone)
      const spans: Crossing['spans'] = []
      line.forEach((p, i) => {
        if (!inside(p.lon, p.lat)) return
        const last = spans.at(-1)
        if (last && last.to === i - 1) last.to = i
        else spans.push({ from: i, to: i })
      })
      return spans.length ? [{ zone, spans, metres: spans.reduce((s, { from, to }) => s + line[to].d - line[from].d, 0) }] : []
    })
    .sort((a, b) => Number(b.zone.closed) - Number(a.zone.closed) || b.metres - a.metres)
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
/** « de décembre à avril ». */
export function period(months: number[]): string {
  if (months.length === 12) return "toute l'année"
  const starts = months.filter((m) => !months.includes(m === 1 ? 12 : m - 1))
  return starts
    .map((from) => {
      let to = from
      while (months.includes((to % 12) + 1)) to = (to % 12) + 1
      const de = /^[ao]/.test(MONTHS[from - 1]) ? "d'" : 'de '
      return from === to ? `en ${MONTHS[from - 1]}` : `${de}${MONTHS[from - 1]} à ${MONTHS[to - 1]}`
    })
    .join(' et ')
}

export const quietData = (zones: Zone[]): GeoJSON.Feature[] =>
  zones.flatMap((z) => [
    ...(z.areas.length ? [{ type: 'Feature' as const, properties: { id: z.id }, geometry: { type: 'MultiPolygon' as const, coordinates: z.areas } }] : []),
    ...(z.lines.length ? [{ type: 'Feature' as const, properties: { id: z.id }, geometry: { type: 'MultiLineString' as const, coordinates: z.lines } }] : []),
  ])
