import type { LonLat } from './geo'

export const PLAN = 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2'
export const SLOPES = 'GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN'
export const tiles = (layer: string, format = 'image/png') =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${layer}&STYLE=normal` +
  `&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=${format}`

const ELEVATION = 'https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'
const BATCH = 2000
const cache = new Map<string, number | null>()
const key = (p: { lon: number; lat: number }) => `${p.lon.toFixed(6)}|${p.lat.toFixed(6)}`

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true })
  })

/** Altitudes IGN, dans l'ordre des points. null = pas de donnée à cet endroit. */
export async function elevations(
  points: { lon: number; lat: number }[],
  signal: AbortSignal,
): Promise<(number | null)[]> {
  const missing = [...new Map(points.map((p) => [key(p), p])).entries()].filter(([k]) => !cache.has(k))
  for (let i = 0; i < missing.length; i += BATCH) {
    const batch = missing.slice(i, i + BATCH)
    const body = JSON.stringify({
      lon: batch.map(([, p]) => p.lon.toFixed(6)).join('|'),
      lat: batch.map(([, p]) => p.lat.toFixed(6)).join('|'),
      resource: 'ign_rge_alti_wld',
      delimiter: '|',
      indent: 'false',
      measures: 'false',
      zonly: 'true',
    })
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(ELEVATION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
        signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      })
      if (res.ok) {
        const z: number[] = (await res.json()).elevations
        if (z?.length !== batch.length) throw new Error('Réponse altimétrique incomplète')
        // L'IGN renvoie -99999 hors couverture.
        batch.forEach(([k], j) => cache.set(k, z[j] > -1000 ? z[j] : null))
        break
      }
      if (attempt >= 3 || (res.status !== 429 && res.status < 500)) throw new Error(`Altimétrie IGN : HTTP ${res.status}`)
      await wait(1000 * 2 ** attempt, signal)
    }
  }
  return points.map((p) => cache.get(key(p)) ?? null)
}

export type Place = { label: string; at: LonLat }

export async function searchPlaces(q: string): Promise<Place[]> {
  const res = await fetch(`https://data.geopf.fr/geocodage/search?index=poi&limit=6&q=${encodeURIComponent(q)}`)
  if (!res.ok) throw new Error(`Recherche IGN : HTTP ${res.status}`)
  const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined
  const json: { features: { geometry: { coordinates: LonLat }; properties: Record<string, unknown> }[] } =
    await res.json()
  return json.features.map((f) => {
    const p = f.properties
    const name = first(p.toponym) ?? first(p.name) ?? q
    const where = [first(p.city), first(p.postcode)?.slice(0, 2)].filter((x) => x && x !== name)
    return { label: [name, ...where].join(', '), at: f.geometry.coordinates }
  })
}
