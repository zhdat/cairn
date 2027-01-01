import { inside, type Massif } from './bra'
import type { LonLat } from './geo'

/** Délimitation des massifs (contours officiels Météo-France), dessinée sur la carte. */
export const MASSIF_COLOR = '#5a3e8c'
export type MassifArea = Massif & { /** Où écrire son nom. */ label: LonLat }

/** Découpage du cadre d'un massif pour y chercher la place du nom. */
const GRID = 20

/** Point intérieur le plus loin du contour. Le centre du cadre tomberait parfois chez le voisin. */
export function labelAt({ polygons }: Pick<Massif, 'polygons'>): LonLat {
  // Le plus grand morceau, à défaut de mieux : celui dont le contour a le plus de points.
  const [outer, ...holes] = polygons.reduce((a, b) => (b[0].length > a[0].length ? b : a))
  const [xs, ys] = [outer.map((p) => p[0]), outer.map((p) => p[1])]
  const [west, east, south, north] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180)
  const edges = [outer, ...holes].flat()
  let best: LonLat = outer[0]
  let room = -1
  for (let i = 1; i < GRID; i++) {
    for (let j = 1; j < GRID; j++) {
      const at: LonLat = [west + ((east - west) * i) / GRID, south + ((north - south) * j) / GRID]
      if (!inside(at, outer) || holes.some((h) => inside(at, h))) continue
      const free = Math.min(...edges.map(([x, y]) => Math.hypot((x - at[0]) * squeeze, y - at[1])))
      if (free > room) [best, room] = [at, free]
    }
  }
  return best
}

export async function fetchMassifs(): Promise<MassifArea[]> {
  const all = (await import('./massifs.json')).default as unknown as Massif[]
  return all.map((m) => ({ ...m, label: labelAt(m) }))
}

export const massifImage = (id: number) => `massif-${id}`
export const massifData = (massifs: MassifArea[]): GeoJSON.Feature[] =>
  massifs.flatMap((m) => [
    { type: 'Feature' as const, properties: {}, geometry: { type: 'MultiPolygon' as const, coordinates: m.polygons } },
    { type: 'Feature' as const, properties: { image: massifImage(m.id) }, geometry: { type: 'Point' as const, coordinates: m.label } },
  ])
