import type { CircleLayerSpecification, FilterSpecification, LineLayerSpecification, Map, SymbolLayerSpecification } from 'maplibre-gl'
import type { LonLat } from './geo'
import type { Judged } from './hazard'

/** Vert et rouge ne diffèrent pas que par la teinte : le rouge est bien plus sombre. */
export const JUDGED_COLORS: Record<Judged['state'], string> = { ok: '#23a55a', far: '#f08c00', reported: '#7a4100', unknown: '#7d8a96', out: '#c4002f' }

/** Verdict de la méthode de réduction sur la trace, commun à l'ordinateur et au téléphone. Sans verdict, la trace reste bleue. */
export const JUDGED: LineLayerSpecification = {
  id: 'judged',
  type: 'line',
  source: 'judged',
  layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ['match', ['get', 'state'], 'out', 4, 'unknown', 3, 'reported', 2, 'far', 1, 0] },
  paint: { 'line-color': ['match', ['get', 'state'], 'ok', JUDGED_COLORS.ok, 'far', JUDGED_COLORS.far, 'reported', JUDGED_COLORS.reported, 'out', JUDGED_COLORS.out, JUDGED_COLORS.unknown], 'line-width': 5.5 },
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

/** Chevron blanc cerné de bleu nuit : lisible sur la trace bleue comme sur les couleurs du verdict. Il pointe vers la droite, sens de la ligne. */
function chevron(): ImageData {
  const canvas = Object.assign(document.createElement('canvas'), { width: 44, height: 44 })
  const ctx = canvas.getContext('2d')!
  ctx.lineCap = ctx.lineJoin = 'round'
  for (const [color, width] of [['#0b2545', 15], ['#fff', 7]] as const) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.beginPath()
    ctx.moveTo(16, 10)
    ctx.lineTo(29, 22)
    ctx.lineTo(16, 34)
    ctx.stroke()
  }
  return ctx.getImageData(0, 0, 44, 44)
}

/** Flèches de direction le long d'une ligne entière : sur des tronçons séparés, les plus courts n'en auraient pas. */
export function addArrows(map: Map, source: string, filter: FilterSpecification, before: string) {
  if (!map.hasImage('chevron')) map.addImage('chevron', chevron(), { pixelRatio: 2 })
  const layer: SymbolLayerSpecification = {
    id: `${source}-arrows`,
    type: 'symbol',
    source,
    filter,
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 90,
      'icon-image': 'chevron',
      'icon-size': 0.8,
      'icon-rotation-alignment': 'map',
      'icon-keep-upright': false,
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  }
  map.addLayer(layer, before)
}
export const SHOWN_PREVIEW: FilterSpecification = ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'shown'], true]]
