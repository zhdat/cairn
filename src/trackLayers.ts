import type { LineLayerSpecification } from 'maplibre-gl'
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
