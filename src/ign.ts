import { distance, type LonLat } from './geo'
import { matchLieux } from './lieux'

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

const SHOWN = 6
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

/** Sommets, cols, grottes, communes et adresses, chez l'IGN et dans OpenStreetMap. L'IGN note les deux index à part : sans correction, des rues homonymes passent devant les sommets. */
export async function searchPlaces(q: string): Promise<Place[]> {
  // Ne pas passer lat/lon : l'IGN écarte alors les lieux lointains, même le Mont Blanc.
  const [res, more] = await Promise.all([fetch(`https://data.geopf.fr/geocodage/search?index=address,poi&limit=20&q=${encodeURIComponent(q)}`), matchLieux(q)])
  if (!res.ok) throw new Error(`Recherche IGN : HTTP ${res.status}`)
  const first = (v: unknown) => (Array.isArray(v) ? v[0] : v) as string | undefined
  const json: { features: { geometry: { coordinates: LonLat }; properties: Record<string, unknown> }[] } =
    await res.json()
  const ranked = json.features
    .map(({ geometry, properties: p }) => {
      const name = first(p.toponym) ?? first(p.name) ?? q
      const where = [first(p.city), first(p.postcode)?.slice(0, 2)].filter((x) => x && x !== name)
      const address = p._type === 'address'
      const rank = Number(p.score) - (address && p.type !== 'housenumber' ? 0.1 : 0)
      return { label: [name, ...where].join(', '), at: geometry.coordinates, address, rank }
    })
    .sort((a, b) => b.rank - a.rank)
  // Une commune est dans les deux index. Deux lacs du même nom dans une commune restent, eux, distincts.
  const known = ranked.filter((p, i) => !p.address || !ranked.slice(0, i).some((o) => o.label === p.label))
  // Un nom exact d'OpenStreetMap passe après un nom exact de l'IGN, mais avant une rue qui y ressemble.
  const added = more
    .filter((m) => !known.some((p) => !p.address && distance(p.at, m.at) < 500 && plain(p.label).startsWith(plain(m.name))))
    .map((m) => ({ label: [m.name, m.where].filter(Boolean).join(', '), at: m.at, rank: 0.85 * m.score }))
  return [...known, ...added]
    .sort((a, b) => b.rank - a.rank)
    .slice(0, SHOWN)
    .map(({ label, at }) => ({ label, at }))
}
