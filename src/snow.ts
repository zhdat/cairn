import type { LonLat } from './geo'

/** Images satellites Sentinel-2 récentes (10 m), servies sans clé par Microsoft Planetary Computer. */
const API = 'https://planetarycomputer.microsoft.com/api'
const COLLECTION = 'sentinel-2-l2a'
/** Au-delà, une image ne dit plus rien de la neige du moment. */
const WINDOW = 60
/** Un jour de passage du satellite, avec la part de nuages (%) la plus basse annoncée. */
export type Pass = { day: string; clouds: number }

const since = (now: number) => new Date(now - WINDOW * 86_400_000).toISOString().slice(0, 10)

async function post(path: string, body: unknown, signal?: AbortSignal) {
  const limit = AbortSignal.timeout(20_000)
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, limit]) : limit,
  })
  if (!res.ok) throw new Error(`Images satellites : HTTP ${res.status}`)
  return res.json()
}

export type Scene = { properties: { datetime: string; 'eo:cloud_cover': number } }

/** Regroupe les images par jour, du plus récent au plus ancien. */
export function byDay(scenes: Scene[]): Pass[] {
  const days = new Map<string, number>()
  for (const { properties: p } of scenes) {
    const day = p.datetime.slice(0, 10)
    days.set(day, Math.min(days.get(day) ?? 100, p['eo:cloud_cover']))
  }
  return [...days].map(([day, clouds]) => ({ day, clouds })).sort((a, b) => b.day.localeCompare(a.day))
}

/** Passages des 60 derniers jours au-dessus d'un point. */
export async function passes([lon, lat]: LonLat, signal: AbortSignal): Promise<Pass[]> {
  const found = await post(
    '/stac/v1/search',
    {
      collections: [COLLECTION],
      intersects: { type: 'Point', coordinates: [lon, lat] },
      datetime: `${since(Date.now())}T00:00:00Z/..`,
      limit: 200,
      fields: { include: ['properties.datetime', 'properties.eo:cloud_cover'], exclude: ['assets', 'links', 'geometry'] },
    },
    signal,
  )
  return byDay(found.features)
}

/** Un jour de plus coûte autant que 1,5 % de nuages : une image un peu voilée mais récente l'emporte sur une vieille image nette. */
export function best(days: Pass[], now: number): string | null {
  const score = (p: Pass) => p.clouds + 1.5 * ((now - Date.parse(p.day)) / 86_400_000)
  return days.length ? days.reduce((a, b) => (score(b) < score(a) ? b : a)).day : null
}

export type SnowUrls = { colors: string; infra: string }
const mosaics = new Map<string, Promise<SnowUrls>>()

/**
 * Adresse des tuiles d'un seul jour. Jamais de montage entre dates : compléter avec une image d'avant les chutes
 * montrerait des versants sans neige.
 */
export function snowTiles(day: string): Promise<SnowUrls> {
  let url = mosaics.get(day)
  if (!url) {
    const at = (op: string, value: string) => ({ op, args: [{ property: 'datetime' }, value] })
    const args = [at('>=', `${day}T00:00:00Z`), at('<=', `${day}T23:59:59Z`)]
    url = post('/data/v1/mosaic/register', {
      collections: [COLLECTION],
      'filter-lang': 'cql2-json',
      filter: { op: 'and', args },
      sortby: [{ field: 'eo:cloud_cover', direction: 'asc' }],
    }).then(({ searchid }: { searchid: string }) => {
      // Les bandes brutes, exposées pour la neige : l'image toute prête du satellite la brûle en blanc uni.
      const tiles = (bands: string[], look: string) =>
        `${API}/data/v1/mosaic/${searchid}/tiles/WebMercatorQuad/{z}/{x}/{y}@2x.webp?collection=${COLLECTION}&` +
        `${bands.map((b) => `assets=${b}&asset_bidx=${b}%7C1`).join('&')}&nodata=0&resampling=bilinear&${look}`
      return {
        colors: tiles(['B04', 'B03', 'B02'], 'rescale=1000,12500&color_formula=gamma%20RGB%202'),
        infra: tiles(['B11'], 'rescale=1000,11000'),
      }
    })
    mosaics.set(day, url)
    url.catch(() => mosaics.delete(day))
  }
  return url
}
