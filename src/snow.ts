import type { LonLat } from './geo'

/** Images satellites Sentinel-2 récentes (10 m), servies sans clé par Microsoft Planetary Computer. */
const API = 'https://planetarycomputer.microsoft.com/api'
const COLLECTION = 'sentinel-2-l2a'
/** Au-delà, une image ne dit plus rien de la neige du moment. */
const WINDOW = 60
/** Un jour de passage du satellite : nuages annoncés (%), et part des alentours (0 à 1) que l'image couvre. */
export type Pass = { day: string; clouds: number; cover: number }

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

type Ring = number[][]
export type Scene = {
  properties: { datetime: string; 'eo:cloud_cover': number }
  /** Partie réellement photographiée : souvent un morceau seulement du carré, au bord du passage. */
  geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] }
}

const inside = (ring: Ring, [x, y]: LonLat) =>
  ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring[(i || ring.length) - 1]
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd
  }, false)
const covers = ({ geometry: g }: Scene, at: LonLat) =>
  (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(([outer, ...holes]) => inside(outer, at) && !holes.some((h) => inside(h, at)))

/** Rayon (km) autour du centre de la carte où l'image doit exister : ce qu'on voit d'un massif en 3D. */
const AROUND = 12
/** Points régulièrement espacés autour du centre, lui-même en premier. */
export function spotsAround([lon, lat]: LonLat): LonLat[] {
  const steps = [0, -1, -0.5, 0.5, 1]
  const [w, h] = [AROUND / (111.3 * Math.cos((lat * Math.PI) / 180)), AROUND / 111.3]
  return steps.flatMap((y) => steps.map((x): LonLat => [lon + x * w, lat + y * h]))
}

/** Regroupe les images par jour, du plus récent au plus ancien. Un jour sans image au premier point est écarté. */
export function byDay(scenes: Scene[], spots: LonLat[]): Pass[] {
  const days = new Map<string, Scene[]>()
  for (const scene of scenes) {
    const day = scene.properties.datetime.slice(0, 10)
    days.set(day, [...(days.get(day) ?? []), scene])
  }
  return [...days]
    .flatMap(([day, all]): Pass[] => {
      // Là où deux images se recouvrent, la moins nuageuse est affichée.
      const skies = spots.map((at) => Math.min(...all.filter((s) => covers(s, at)).map((s) => s.properties['eo:cloud_cover'])))
      if (skies[0] === Infinity) return []
      const seen = skies.filter((c) => c !== Infinity)
      return [{ day, clouds: seen.reduce((a, b) => a + b) / seen.length, cover: seen.length / spots.length }]
    })
    .sort((a, b) => b.day.localeCompare(a.day))
}

/** Passages des 60 derniers jours au-dessus d'un point et de ses alentours. */
export async function passes(at: LonLat, signal: AbortSignal): Promise<Pass[]> {
  const spots = spotsAround(at)
  const [lons, lats] = [spots.map((p) => p[0]), spots.map((p) => p[1])]
  const found = await post(
    '/stac/v1/search',
    {
      collections: [COLLECTION],
      bbox: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
      datetime: `${since(Date.now())}T00:00:00Z/..`,
      limit: 500,
      fields: { include: ['geometry', 'properties.datetime', 'properties.eo:cloud_cover'], exclude: ['assets', 'links'] },
    },
    signal,
  )
  return byDay(found.features, spots)
}

/**
 * Un jour de plus coûte autant que 1,5 % de nuages : une image un peu voilée mais récente l'emporte sur une vieille image nette.
 * Un trou dans l'image compte comme des nuages : on n'y voit rien non plus.
 */
export function best(days: Pass[], now: number): string | null {
  const score = (p: Pass) => p.clouds * p.cover + 100 * (1 - p.cover) + 1.5 * ((now - Date.parse(p.day)) / 86_400_000)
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
