import type { LineLayerSpecification } from 'maplibre-gl'
import type { Closed } from '../server/chemins'
import type { LonLat } from './geo'

/** Sentiers interdits au public d'après OpenStreetMap : le fond IGN les dessine sans le dire. */
export type ClosedPath = { id: number; path: LonLat[] }
/** De plus loin, les sentiers ne se distinguent pas. */
export const CLOSED_ZOOM = 12.5
export const CLOSED_LAYER: LineLayerSpecification = {
  id: 'closed', type: 'line', source: 'closed', minzoom: CLOSED_ZOOM,
  paint: { 'line-color': '#c62828', 'line-width': 3, 'line-dasharray': [2, 1.2] },
}
export const closedData = (closed: ClosedPath[]): GeoJSON.Feature[] =>
  closed.map((c) => ({ type: 'Feature', properties: { id: c.id }, geometry: { type: 'LineString', coordinates: c.path } }))

export function closedCard(): HTMLElement {
  const box = document.createElement('div')
  box.className = 'seen-card'
  const [name, text] = [document.createElement('b'), document.createElement('p')]
  name.textContent = 'Sentier interdit au public'
  text.textContent = "D'après OpenStreetMap : terrain militaire, propriété privée, zone protégée… Il n'y a pas toujours de panneau sur place. Renseigne-toi auprès du gestionnaire."
  box.append(name, text)
  return box
}

export function decodeClosed({ id, p }: Closed): ClosedPath {
  const path: LonLat[] = []
  let [x, y] = [0, 0]
  for (let i = 0; i < p.length; i += 2) path.push([(x += p[i]) / 1e6, (y += p[i + 1]) / 1e6])
  return { id, path }
}

/** Un sentier à cheval est entier dans chaque carré. */
export const distinctPaths = (paths: ClosedPath[]) => [...new Map(paths.map((c) => [c.id, c])).values()]

/** Sentiers interdits d'un quart de degré, « x,y ». */
export async function fetchClosed(cell: string): Promise<ClosedPath[]> {
  const res = await fetch(`/api/parcours/interdits/${cell}`, { signal: AbortSignal.timeout(20_000) })
  if (!res.ok) throw new Error(`Sentiers interdits : HTTP ${res.status}`)
  return ((await res.json()) as Closed[]).map(decodeClosed)
}

/** Ceux qui passent à moins de 1 à 2 km de la trace, pour les garder avec la sortie. */
export async function closedAlong(line: { lon: number; lat: number }[]): Promise<ClosedPath[]> {
  // Centièmes de degré de la trace, et leurs voisins.
  const around = new Set<string>()
  const cells = new Set<string>()
  for (const { lon, lat } of line)
    for (const dx of [-1, 0, 1])
      for (const dy of [-1, 0, 1]) {
        const [x, y] = [Math.floor(lon * 100) + dx, Math.floor(lat * 100) + dy]
        around.add(`${x},${y}`)
        cells.add(`${Math.floor(x / 25)},${Math.floor(y / 25)}`)
      }
  const all = await Promise.all([...cells].map(fetchClosed))
  return distinctPaths(all.flat()).filter((c) => c.path.some(([x, y]) => around.has(`${Math.floor(x * 100)},${Math.floor(y * 100)}`)))
}
