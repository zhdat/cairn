import type { CircleLayerSpecification, LineLayerSpecification } from 'maplibre-gl'
import type { LonLat } from './geo'
import type { Judged } from './hazard'

/** Vert et rouge ne diffèrent pas que par la teinte : le rouge est bien plus sombre. */
export const JUDGED_COLORS: Record<Judged['state'], string> = { ok: '#23a55a', far: '#f08c00', unknown: '#7d8a96', out: '#c4002f' }

/** Verdict de la méthode de réduction sur la trace, commun à l'ordinateur et au téléphone. Sans verdict, la trace reste bleue. */
export const JUDGED: LineLayerSpecification = {
  id: 'judged',
  type: 'line',
  source: 'judged',
  layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['match', ['get', 'state'], 'out', 3, 'unknown', 2, 'far', 1, 0] },
  paint: { 'line-color': ['match', ['get', 'state'], 'ok', JUDGED_COLORS.ok, 'far', JUDGED_COLORS.far, 'out', JUDGED_COLORS.out, JUDGED_COLORS.unknown], 'line-width': 5.5 },
}

export const judgedData = (judged: Judged[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: judged.map(({ state, line }) => ({ type: 'Feature', properties: { state }, geometry: { type: 'LineString', coordinates: line } })),
})

/** Itinéraires proposés, dessinés sans être chargés ; `shown` est l'indice de celui qu'on regarde. */
export type Previews = { tracks: LonLat[][]; shown: number }

const preview = (id: string, shown: boolean, color: string, width: number): LineLayerSpecification => ({
  id,
  type: 'line',
  source: 'previews',
  filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'shown'], shown]],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': width },
})
/** Les autres propositions restent visibles, en gris, sous celle qu'on regarde. */
export const PREVIEWS: (LineLayerSpecification | CircleLayerSpecification)[] = [
  preview('previews-others-casing', false, '#fff', 6),
  preview('previews-others', false, '#6b7c8d', 3.5),
  preview('previews-casing', true, '#fff', 9),
  preview('previews', true, '#1757ac', 5.5),
  {
    id: 'previews-start',
    type: 'circle',
    source: 'previews',
    filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-radius': 7, 'circle-color': '#1757ac', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 },
  },
]

export const previewData = (p: Previews | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: (p?.tracks ?? []).flatMap((track, i): GeoJSON.Feature[] => {
    const properties = { i, shown: i === p!.shown }
    const line: GeoJSON.Feature = { type: 'Feature', properties, geometry: { type: 'LineString', coordinates: track } }
    return properties.shown ? [line, { type: 'Feature', properties, geometry: { type: 'Point', coordinates: track[0] } }] : [line]
  }),
})
