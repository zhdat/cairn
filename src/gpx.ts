import type { LonLat, Sample } from './geo'

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function toGpx(name: string, samples: Sample[], places: { name: string; at: LonLat }[] = []): string {
  const marks = places.map((p) => `  <wpt lat="${p.at[1].toFixed(6)}" lon="${p.at[0].toFixed(6)}"><name>${esc(p.name)}</name></wpt>\n`).join('')
  const pts = samples.map(
    (s) =>
      `      <trkpt lat="${s.lat.toFixed(6)}" lon="${s.lon.toFixed(6)}">` +
      (s.ele === null ? '' : `<ele>${s.ele.toFixed(1)}</ele>`) +
      '</trkpt>',
  )
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Cairn" xmlns="http://www.topografix.com/GPX/1/1">
${marks}  <trk>
    <name>${esc(name)}</name>
    <trkseg>
${pts.join('\n')}
    </trkseg>
  </trk>
</gpx>
`
}

/** Plusieurs traces dans un seul fichier, sans altitudes. */
export function toGpxAll(traces: { name: string; points: LonLat[]; places?: { name: string; at: LonLat }[] }[]): string {
  const at = ([lon, lat]: LonLat) => `lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"`
  const marks = traces.flatMap((t) => t.places ?? []).map((p) => `  <wpt ${at(p.at)}><name>${esc(p.name)}</name></wpt>\n`)
  const tracks = traces.map((t) => `  <trk>\n    <name>${esc(t.name)}</name>\n    <trkseg>\n${t.points.map((p) => `      <trkpt ${at(p)}></trkpt>\n`).join('')}    </trkseg>\n  </trk>\n`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Cairn" xmlns="http://www.topografix.com/GPX/1/1">\n${marks.join('')}${tracks.join('')}</gpx>\n`
}

export function parseGpx(xml: string): { name: string | null; points: LonLat[]; segments: number } {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error("Ce fichier n'est pas un GPX valide.")
  const all = (tag: string) => [...doc.getElementsByTagNameNS('*', tag)]
  const nodes = all('trkpt').length ? all('trkpt') : all('rtept')
  const points = nodes
    .map((n): LonLat => [parseFloat(n.getAttribute('lon') ?? ''), parseFloat(n.getAttribute('lat') ?? '')])
    .filter(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 85)
  if (points.length < 2) throw new Error('Aucune trace trouvée dans ce fichier.')
  const holder = all('trk')[0] ?? all('rte')[0]
  const name = [...(holder?.children ?? [])].find((c) => c.localName === 'name')?.textContent?.trim()
  const segments = all('trkseg').filter((s) => s.getElementsByTagNameNS('*', 'trkpt').length).length
  return { name: name || null, points, segments: Math.max(1, segments) }
}

export type Recorded = { at: LonLat; time: number }
/** Trace enregistrée par une montre : les points qui ont une heure, dans l'ordre. */
export function parseRecord(xml: string): Recorded[] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) throw new Error("Ce fichier n'est pas un GPX valide.")
  const points = [...doc.getElementsByTagNameNS('*', 'trkpt')].flatMap((n): Recorded[] => {
    const [lon, lat] = [parseFloat(n.getAttribute('lon') ?? ''), parseFloat(n.getAttribute('lat') ?? '')]
    const time = Date.parse([...n.children].find((c) => c.localName === 'time')?.textContent?.trim() ?? '')
    return Math.abs(lon) <= 180 && Math.abs(lat) <= 85 && Number.isFinite(time) ? [{ at: [lon, lat], time }] : []
  })
  const ordered = points.filter((p, i) => !i || p.time > points[i - 1].time)
  if (ordered.length < 10) throw new Error("Ce GPX ne contient pas d'heures : prends celui enregistré par ta montre, pas celui de l'itinéraire.")
  return ordered
}
