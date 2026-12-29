import * as maplibregl from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef } from 'react'
import { CLOSED_LAYER, closedCard, closedData, type ClosedPath } from './closed'
import { useCursorMark, type Cursor } from './cursor'
import type { LonLat } from './geo'
import type { Judged } from './hazard'
import { QUIET_COLOR, quietData, type Zone } from './quiet'
import { KEPT, keptTile, MAX_ZOOM } from './offline'
import { AGAINST_PAINT } from './oneway'
import { addArrows, JUDGED, judgedData, previewData, PREVIEWS, SHOWN_PREVIEW, type Previews } from './trackLayers'
import { REPORT_LAYER, reportFeatures, reportIcon, type Report } from './reports'
import type { Fix } from './usePosition'

maplibregl.setWorkerUrl(workerUrl)
maplibregl.addProtocol('kept', async ({ url }, abort) => ({ data: await keptTile(url, abort.signal) }))

const data = (features: GeoJSON.Feature[] = []): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features })
const path = (coordinates: LonLat[], properties = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } })
const point = (coordinates: LonLat, properties = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates } })
/** Cercle d'incertitude du GPS. */
function circle([lon, lat]: LonLat, radius: number): GeoJSON.Feature {
  const dy = radius / 111_195
  const dx = dy / Math.cos((lat * Math.PI) / 180)
  const ring = Array.from({ length: 49 }, (_, i) => [lon + dx * Math.cos((i * Math.PI) / 24), lat + dy * Math.sin((i * Math.PI) / 24)])
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }
}

type Props = {
  line: LonLat[]
  judged: Judged[]
  /** Passage choisi, à faire ressortir ; vide si aucun. */
  spot: LonLat[]
  /** Traces des autres sorties du même jour. */
  others?: LonLat[][]
  /** Points de décision, numérotés dans l'ordre. */
  stops?: LonLat[]
  /** Places de tente et parking. */
  asides: { at: LonLat; park: boolean }[]
  slopes: boolean
  /** Zones sensibles pour la faune. */
  quiet: Zone[]
  /** Sentiers interdits au public. */
  closed?: ClosedPath[]
  /** À vélo, bouts de la trace à contresens. */
  against?: LonLat[][]
  /** Signalements des utilisateurs, et jour de la sortie. */
  reports?: Report[]
  day?: string
  /** Le prochain toucher choisit l'endroit d'un signalement. */
  placing?: boolean
  onPlace?(at: LonLat): void
  onReport?(id: string): void
  fix: Fix | null
  /** La carte reste centrée sur la position. */
  following: boolean
  /** Point montré en parcourant le profil. */
  cursor: Cursor
  /** Points du profil, dans le même ordre. */
  points: { lon: number; lat: number }[]
  /** Cadrage demandé ; un nouvel objet déclenche le déplacement. */
  target: { points: LonLat[] } | null
  /** Hauteur (px) masquée par le volet. */
  bottom: number
  /** Itinéraires proposés, à comparer avant d'en choisir un. */
  previews?: Previews
  onPreview?(i: number): void
  onDrag(): void
}

/** Carte du téléphone : lire la trace et s'y situer, sans rien modifier. */
export function PhoneMap(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const latest = useRef(props)
  latest.current = props
  useEffect(() => {
    const raster = (tiles: string, minzoom: number) => ({
      type: 'raster' as const, tiles: [tiles], tileSize: 256, minzoom, maxzoom: MAX_ZOOM,
    })
    const geojson = () => ({ type: 'geojson' as const, data: data(), tolerance: 0 })
    const steady = { 'raster-fade-duration': 0 }
    const map = new maplibregl.Map({
      container: box.current!,
      center: [6.4, 45.2],
      zoom: 6.5,
      maxZoom: 17.5,
      dragRotate: false,
      touchPitch: false,
      // « © IGN » est affiché par Phone.tsx, au-dessus du volet.
      attributionControl: false,
      style: {
        version: 8,
        sources: {
          plan: raster(KEPT('plan'), 5), slopes: raster(KEPT('slopes'), 11),
          quiet: geojson(), closed: geojson(), against: geojson(), others: geojson(), track: geojson(), spot: geojson(), judged: geojson(), previews: geojson(), ends: geojson(), reports: geojson(), accuracy: geojson(), here: geojson(),
        },
        layers: [
          { id: 'blank', type: 'background', paint: { 'background-color': '#dfe5e9' } },
          { id: 'plan', type: 'raster', source: 'plan', paint: steady },
          { id: 'slopes', type: 'raster', source: 'slopes', layout: { visibility: 'none' }, paint: { ...steady, 'raster-opacity': 0.45 } },
          { id: 'quiet', type: 'fill', source: 'quiet', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': QUIET_COLOR, 'fill-opacity': 0.25 } },
          { id: 'quiet-edge', type: 'line', source: 'quiet', paint: { 'line-color': QUIET_COLOR, 'line-width': 2, 'line-dasharray': [3, 1.5] } },
          CLOSED_LAYER,
          // Même halo que sur ordinateur, sous la trace et ses couleurs.
          ...[['#fff', 38], ['#00b0f0', 30]].map(([color, width], i): maplibregl.LineLayerSpecification => ({
            id: `spot-${i}`,
            type: 'line',
            source: 'spot',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': color as string, 'line-width': width as number },
          })),
          { id: 'others-casing', type: 'line', source: 'others', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 6 } },
          { id: 'others', type: 'line', source: 'others', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#6b7c8d', 'line-width': 3.5 } },
          { id: 'casing', type: 'line', source: 'track', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#fff', 'line-width': 9 } },
          { id: 'line', type: 'line', source: 'track', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1757ac', 'line-width': 5 } },
          JUDGED,
          { id: 'against', type: 'line', source: 'against', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: AGAINST_PAINT },
          ...PREVIEWS,
          {
            id: 'ends', type: 'circle', source: 'ends',
            paint: { 'circle-radius': 7, 'circle-color': ['case', ['==', ['get', 'start'], true], '#1757ac', ['==', ['get', 'park'], true], '#00a3e0', ['==', ['get', 'park'], false], '#1f8a4c', '#191919'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 },
          },
          { id: 'accuracy', type: 'fill', source: 'accuracy', paint: { 'fill-color': '#00b0f0', 'fill-opacity': 0.18 } },
          { id: 'here-casing', type: 'circle', source: 'here', paint: { 'circle-radius': 14, 'circle-color': '#fff' } },
          { id: 'here', type: 'circle', source: 'here', paint: { 'circle-radius': 10, 'circle-color': '#00a3e0', 'circle-stroke-color': '#06324a', 'circle-stroke-width': 2 } },
        ],
      },
    })
    mapRef.current = map
    map.touchZoomRotate.disableRotation()
    map.once('style.load', () => {
      addArrows(map, 'track', ['==', ['geometry-type'], 'LineString'], 'ends')
      addArrows(map, 'previews', SHOWN_PREVIEW, 'previews-start')
      map.addImage('danger-mark', reportIcon(true), { pixelRatio: 2 })
      map.addImage('info-mark', reportIcon(false), { pixelRatio: 2 })
      map.addLayer(REPORT_LAYER as maplibregl.SymbolLayerSpecification, 'accuracy')
    })
    map.on('dragstart', () => latest.current.onDrag())
    map.on('click', ({ point: { x, y }, lngLat }) => {
      const { previews, onPreview, placing, onPlace, onReport } = latest.current
      if (placing) return onPlace?.(lngLat.toArray() as LonLat)
      if (!previews && map.getLayer('reports')) {
        const [told] = map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ['reports'] })
        if (told) return onReport?.(told.properties.id)
        const [shut] = map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ['closed'] })
        if (shut) new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false }).setLngLat(lngLat).setDOMContent(closedCard()).addTo(map)
      }
      if (!previews || !map.getLayer('previews-others')) return
      const [other] = map.queryRenderedFeatures([[x - 16, y - 16], [x + 16, y + 16]], { layers: ['previews-others'] })
      if (other) onPreview?.(other.properties.i)
    })
    const gl = map.getCanvas().getContext('webgl2')
    map.on('render', () => gl?.flush())
    return () => map.remove()
  }, [])

  const { asides, quiet, closed, against, line, judged, spot, slopes, fix, following, cursor, points, target, bottom, previews, reports, day, others, stops } = props
  const whenReady = (fn: (map: maplibregl.Map) => void) => {
    const map = mapRef.current!
    if (map.getLayer('here')) {
      // Rien à renvoyer : React prendrait le résultat pour une fonction de nettoyage.
      fn(map)
      return
    }
    const run = () => fn(map)
    map.once('style.load', run)
    return () => void map.off('style.load', run)
  }
  const set = (id: string, features: GeoJSON.Feature[]) => whenReady((m) => (m.getSource(id) as maplibregl.GeoJSONSource).setData(data(features)))
  useEffect(() => set('track', line.length ? [path(line)] : []), [line])
  useEffect(() => set('others', (others ?? []).map((l) => path(l))), [others])
  useEffect(() => set('ends', line.length ? [point(line.at(-1)!, { start: false }), point(line[0], { start: true }), ...asides.map(({ at, park }) => point(at, { park }))] : []), [line, asides])
  useEffect(() => whenReady((m) => (m.getSource('judged') as maplibregl.GeoJSONSource).setData(judgedData(judged))), [judged])
  useEffect(() => set('quiet', quietData(quiet)), [quiet])
  useEffect(() => set('closed', closedData(closed ?? [])), [closed])
  useEffect(() => set('against', (against ?? []).map((l) => path(l))), [against])
  useEffect(() => set('reports', reportFeatures(reports ?? [], day ?? '')), [reports, day])
  useEffect(() => set('spot', spot.length ? [path(spot)] : []), [spot])
  useEffect(() => whenReady((m) => (m.getSource('previews') as maplibregl.GeoJSONSource).setData(previewData(previews ?? null))), [previews])
  useEffect(() => {
    const markers = (stops ?? []).map((at, i) => {
      const tag = document.createElement('div')
      tag.className = 'key-mark'
      tag.textContent = `${i + 1}`
      return new maplibregl.Marker({ element: tag }).setLngLat(at).addTo(mapRef.current!)
    })
    return () => markers.forEach((m) => m.remove())
  }, [stops])
  useCursorMark(mapRef, cursor, points)
  useEffect(() => set('here', fix ? [point(fix.at)] : []), [fix])
  useEffect(() => set('accuracy', fix && fix.accuracy > 15 ? [circle(fix.at, fix.accuracy)] : []), [fix])
  useEffect(() => whenReady((m) => void m.setLayoutProperty('slopes', 'visibility', slopes ? 'visible' : 'none')), [slopes])

  const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500
  // Le volet déplié ne doit pas laisser la carte sans place.
  const hidden = () => Math.min(latest.current.bottom, innerHeight * 0.55)
  useEffect(() => {
    if (!following || !fix) return
    const map = mapRef.current!
    map.easeTo({ center: fix.at, zoom: Math.max(map.getZoom(), 14.5), padding: { top: 60, bottom: hidden(), left: 0, right: 0 }, duration })
  }, [following, fix, bottom])
  useEffect(() => {
    if (!target?.points.length) return
    const bounds = new maplibregl.LngLatBounds()
    target.points.forEach((p) => bounds.extend(p))
    const map = mapRef.current!
    // Une marge laissée par le suivi s'ajouterait à celle-ci.
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 })
    map.fitBounds(bounds, { padding: { top: 70, bottom: hidden() + 30, left: 40, right: 60 }, maxZoom: 15.5, duration })
  }, [target])

  return <div ref={box} className="map" />
}
