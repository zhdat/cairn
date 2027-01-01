import type * as maplibregl from 'maplibre-gl'
import { CLOSED_LAYER } from './closed'
import { CLPA } from './clpa'
import { PLAN, SLOPES, tiles } from './ign'
import { KNOWN } from './known'
import { NOTHING, seenData, trackData } from './mapData'
import { MASSIF_COLOR } from './massifs'
import { AGAINST_PAINT } from './oneway'
import { QUIET_COLOR } from './quiet'
import { RELIEF, RELIEF_ZOOM, SHADE, SHADE_SIZE, SHADE_ZOOM } from './relief'
import { JUDGED, PREVIEWS } from './trackLayers'
import { TRACES_ZOOM } from './useTraces'

const ATTRIBUTION = '© <a href="https://geoservices.ign.fr">IGN</a> Géoplateforme'
/** Opacité d'un passage, réglée sans toucher aux données : les remplacer ferait clignoter le halo. */
const SHOWN: maplibregl.ExpressionSpecification = ['coalesce', ['feature-state', 'shown'], 0]
const PHOTO = 'ORTHOIMAGERY.ORTHOPHOTOS'
const PETZL = 'Itinéraires d’hiver © <a href="https://www.petzl.com/fondation/s/?language=fr">Fondation Petzl</a>, IGN'
/** Sans fondu : sur des calques transparents, il fait clignoter les tuiles une à une. */
export const STEADY = { 'raster-fade-duration': 0 }

const raster = (layer: string, maxzoom: number, format?: string) => ({
  type: 'raster' as const,
  tiles: [tiles(layer, format)],
  tileSize: 256,
  maxzoom,
  attribution: ATTRIBUTION,
})

/** Sources et calques, du fond vers le dessus. */
export const mapStyle = (): maplibregl.StyleSpecification => ({
  version: 8,
  sources: {
    plan: raster(PLAN, 19),
    photo: raster(PHOTO, 19, 'image/jpeg'),
    // Vue de loin, quelques tuiles pour tout l'écran : elle évite des trous gris pendant que le détail arrive.
    'plan-far': raster(PLAN, 12),
    'photo-far': raster(PHOTO, 12, 'image/jpeg'),
    shade: { type: 'raster-dem', tiles: [SHADE], tileSize: SHADE_SIZE, minzoom: 12, maxzoom: SHADE_ZOOM, encoding: 'terrarium' },
    // Vue photo : la moitié de la taille d'affichage, donc deux fois plus de détails sur un écran fin.
    'photo-hd': { ...raster(PHOTO, 19, 'image/jpeg'), tileSize: 128 },
    'shade-hd': { type: 'raster-dem', tiles: [SHADE], tileSize: SHADE_SIZE / 2, minzoom: 12, maxzoom: SHADE_ZOOM + 1, encoding: 'terrarium' },
    // Pas plus fin : à 128, deux fois moins d'images par seconde (Mali-G720) pour une différence à peine visible.
    'relief-hd': { type: 'raster-dem', tiles: [SHADE], tileSize: 256, maxzoom: SHADE_ZOOM, encoding: 'terrarium', attribution: ATTRIBUTION },
    slopes: raster(SLOPES, 16),
    known: {
      ...raster(KNOWN, 16),
      minzoom: 6,
      attribution: PETZL,
    },
    traces: { type: 'geojson', data: NOTHING, attribution: PETZL },
    past: {
      type: 'raster',
      tiles: [CLPA],
      tileSize: 512,
      minzoom: 7,
      maxzoom: 15,
      attribution: 'CLPA © <a href="https://www.avalanches.fr">INRAE</a>, <a href="https://www.georisques.gouv.fr">Géorisques</a>',
    },
    quiet: { type: 'geojson', data: NOTHING, attribution: 'Zones sensibles © <a href="https://biodiv-sports.fr">Biodiv\'Sports</a> (LPO)' },
    massifs: { type: 'geojson', data: NOTHING, attribution: 'Massifs © <a href="https://www.data.gouv.fr">Météo-France</a>' },
    closed: { type: 'geojson', data: NOTHING, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
    relief: {
      type: 'raster-dem',
      tiles: [RELIEF],
      tileSize: 256,
      maxzoom: RELIEF_ZOOM,
      encoding: 'terrarium',
      attribution: ATTRIBUTION,
    },
    // Sans simplification, le halo, les couleurs et la trace restent superposés à tous les zooms.
    spots: { type: 'geojson', data: NOTHING, tolerance: 0 },
    seen: {
      type: 'geojson',
      data: seenData([]),
      attribution: 'Avalanches signalées © <a href="https://www.data-avalanche.org">data-avalanche.org</a>',
    },
    track: { type: 'geojson', data: trackData([], [], null), tolerance: 0, attribution: 'Itinéraires © OpenStreetMap' },
    judged: { type: 'geojson', data: NOTHING, tolerance: 0 },
    portion: { type: 'geojson', data: NOTHING, tolerance: 0 },
    walks: { type: 'geojson', data: NOTHING, tolerance: 0 },
    previews: { type: 'geojson', data: NOTHING },
    rings: { type: 'geojson', data: NOTHING },
    reports: { type: 'geojson', data: NOTHING },
    caves: { type: 'geojson', data: NOTHING, attribution: 'Grottes © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
    webcams: {
      type: 'geojson',
      data: NOTHING,
      attribution: 'Webcams © <a href="https://www.camptocamp.org">Camptocamp</a> (<a href="https://creativecommons.org/licenses/by-sa/3.0/deed.fr">CC BY-SA</a>)',
    },
    parcours: { type: 'geojson', data: NOTHING, attribution: 'Parcours © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, parcs et départements (<a href="https://geotrek.fr">Geotrek</a>)' },
  },
  layers: [
    // Visible là où l'image satellite manque : une photo d'été y ferait croire à l'absence de neige.
    { id: 'blank', type: 'background', paint: { 'background-color': '#c3cad1' } },
    { id: 'plan-far', type: 'raster', source: 'plan-far', paint: STEADY },
    { id: 'photo-far', type: 'raster', source: 'photo-far', layout: { visibility: 'none' }, paint: STEADY },
    { id: 'plan', type: 'raster', source: 'plan', paint: STEADY },
    { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' }, paint: STEADY },
    { id: 'photo-hd', type: 'raster', source: 'photo-hd', layout: { visibility: 'none' }, paint: STEADY },
    ...['shade', 'shade-hd'].map((id): maplibregl.HillshadeLayerSpecification => ({
      id,
      type: 'hillshade',
      source: id,
      minzoom: 13,
      layout: { visibility: 'none' },
      paint: {
        // Le soleil d'hiver au passage du satellite, vers 11 h 30 : les ombres s'accordent à celles de l'image.
        'hillshade-illumination-direction': 165,
        'hillshade-illumination-anchor': 'map',
        'hillshade-exaggeration': 0.45,
        'hillshade-shadow-color': '#1d2f4a',
        'hillshade-accent-color': '#1d2f4a',
        // Presque aucun éclaircissement : une face rocheuse nue paraîtrait enneigée.
        'hillshade-highlight-color': 'rgba(255, 255, 255, 0.08)',
      },
    })),
    { id: 'slopes', type: 'raster', source: 'slopes', paint: STEADY },
    { id: 'past', type: 'raster', source: 'past', layout: { visibility: 'none' }, paint: { ...STEADY, 'raster-opacity': 0.45 } },
    { id: 'quiet', type: 'fill', source: 'quiet', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': QUIET_COLOR, 'fill-opacity': 0.25 } },
    { id: 'quiet-edge', type: 'line', source: 'quiet', paint: { 'line-color': QUIET_COLOR, 'line-width': 2, 'line-dasharray': [3, 1.5] } },
    // Trait plein : deux massifs voisins ont le même bord, et des pointillés dessinés deux fois se combleraient.
    ...[['massifs-casing', '#fff', 2.5], ['massifs', MASSIF_COLOR, 1]].map(([id, color, width]): maplibregl.LineLayerSpecification => ({
      id: id as string,
      type: 'line',
      source: 'massifs',
      filter: ['!=', ['geometry-type'], 'Point'],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': color as string, 'line-width': ['interpolate', ['linear'], ['zoom'], 6, width as number, 12, (width as number) * 2.2] },
    })),
    { id: 'known', type: 'raster', source: 'known', layout: { visibility: 'none' }, paint: STEADY },
    // Comme sur l'image de l'IGN : même bleu, passages délicats en pointillés.
    ...[false, true].map((tricky): maplibregl.LineLayerSpecification => ({
      id: tricky ? 'traces-tricky' : 'traces',
      type: 'line',
      source: 'traces',
      minzoom: TRACES_ZOOM,
      filter: ['==', ['get', 'tricky'], tricky],
      layout: { visibility: 'none', 'line-cap': tricky ? 'butt' : 'round', 'line-join': 'round' },
      paint: { 'line-color': '#003dc4', 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.5, 16, 4], ...(tricky && { 'line-dasharray': [1.4, 1.1] }) },
    })),
    CLOSED_LAYER,
    ...(['parcours-casing', 'parcours'] as const).map((id): maplibregl.LineLayerSpecification => ({
      id,
      type: 'line',
      source: 'parcours',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': id === 'parcours' ? ['get', 'color'] : '#fff',
        'line-opacity': id === 'parcours' ? 0.9 : 0.75,
        'line-width': ['interpolate', ['linear'], ['zoom'], 6, id === 'parcours' ? 1.5 : 3, 13, id === 'parcours' ? 3.5 : 6.5],
      },
    })),
    // De loin, les noms qui se chevauchent sont omis.
    { id: 'massifs-names', type: 'symbol', source: 'massifs', filter: ['has', 'image'], layout: { 'icon-image': ['get', 'image'] } },
    {
      id: 'spot-casing',
      type: 'line',
      source: 'spots',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-width': 38, 'line-opacity': SHOWN },
    },
    {
      id: 'spot',
      type: 'line',
      source: 'spots',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#00b0f0', 'line-width': 30, 'line-opacity': SHOWN },
    },
    {
      id: 'portion',
      type: 'line',
      source: 'portion',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#00b0f0', 'line-width': 22, 'line-opacity': 0.75 },
    },
    {
      id: 'casing',
      type: 'line',
      source: 'track',
      filter: ['has', 'leg'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': '#fff', 'line-width': 9 },
    },
    {
      id: 'line',
      type: 'line',
      source: 'track',
      filter: ['has', 'leg'],
      layout: { 'line-cap': 'round' },
      paint: { 'line-color': '#1757ac', 'line-width': 5.5 },
    },
    JUDGED,
    // À vélo, ce qui se prend à contresens.
    {
      id: 'against',
      type: 'line',
      source: 'track',
      filter: ['has', 'against'],
      layout: { 'line-cap': 'round' },
      paint: AGAINST_PAINT,
    },
    // Itinéraire non trouvé : des coupures blanches laissent voir le verdict en dessous.
    {
      id: 'line-unsure',
      type: 'line',
      source: 'track',
      filter: ['==', ['get', 'sure'], false],
      paint: { 'line-color': '#fff', 'line-width': 6, 'line-dasharray': [1, 1.6] },
    },
    {
      id: 'walks',
      type: 'line',
      source: 'walks',
      minzoom: 11.5,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#fff', 'line-width': 3, 'line-dasharray': [0, 2.4] },
    },
    // Un anneau de plus par degré. Le liseré blanc les détache des pentes colorées.
    ...[1, 2, 3].flatMap((grade) =>
      [3.4, 1.6].map((width, k): maplibregl.CircleLayerSpecification => ({
        id: `ring-${grade}-${k}`,
        type: 'circle',
        source: 'rings',
        minzoom: 11.5,
        filter: ['>=', ['get', 'grade'], grade],
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 3 + 2 * grade, 15, 5 + 3.5 * grade],
          'circle-color': 'transparent',
          'circle-stroke-color': k ? '#3f4a55' : '#fff',
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, width * 0.6, 15, width],
        },
      })),
    ),
    {
      id: 'seen',
      type: 'circle',
      source: 'seen',
      layout: { 'circle-sort-key': ['-', ['get', 'age']] },
      paint: {
        'circle-radius': 8,
        'circle-color': ['match', ['get', 'age'], 0, '#7c2dd8', 1, '#0891b2', '#8a97a3'],
        'circle-stroke-color': '#fff',
        'circle-stroke-width': 2.5,
      },
    },
    ...PREVIEWS,
    {
      id: 'vertices',
      type: 'circle',
      source: 'track',
      filter: ['has', 'role'],
      paint: {
        'circle-radius': ['match', ['get', 'role'], 'mid', 4.5, 7],
        'circle-color': ['match', ['get', 'role'], 'selected', '#191919', 'mid', '#fff', '#1757ac'],
        'circle-stroke-color': ['match', ['get', 'role'], 'mid', '#1757ac', '#fff'],
        'circle-stroke-width': 2,
      },
    },
    {
      id: 'portion-ends',
      type: 'circle',
      source: 'portion',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: { 'circle-radius': 9, 'circle-color': '#00b0f0', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 },
    },
  ],
})
