import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef } from 'react'
import type { LonLat } from './geo'
import { tiles } from './ign'
import { KNOWN } from './known'
import type { Leg } from './route'

maplibregl.setWorkerUrl(workerUrl)

export type Base = 'plan' | 'photo'
/** Portion à surveiller : `level` 0 = sous une pente raide, 1 à 4 = classe de pente IGN. */
export type Risk = { level: number; line: LonLat[] }
export type Choice = { at: LonLat; names: string[] }
type Props = {
  /** Points modifiables, tels qu'affichés. */
  points: LonLat[]
  legs: Leg[]
  /** Un clic sur la carte prolonge la trace. Déplacer un point reste possible dans tous les cas. */
  drawing: boolean
  selected: number | null
  base: Base
  slopes: number
  cursor: LonLat | null
  /** Cadrage demandé ; un nouvel objet déclenche le déplacement. */
  target: { points: LonLat[] } | null
  /** Largeur et hauteur (px) masquées par les panneaux. */
  inset: { left: number; bottom: number }
  risk: Risk[]
  /** Portions hors des limites de la méthode de réduction. */
  over: LonLat[][]
  /** Itinéraires connus et avalanches passées. */
  known: boolean
  past: boolean
  /** Itinéraires trouvés à l'endroit touché. */
  choice: Choice | null
  onLook(at: LonLat, radius: number): void
  onChoose(name: string, at: LonLat): void
  onLayerError(): void
  onAdd(p: LonLat): void
  onInsert(index: number, p: LonLat): void
  onMove(index: number, p: LonLat): void
  onSelect(index: number | null): void
  onLink(index: number): void
  onRemove(index: number): void
  onSlopeError(): void
  onSlopeLoading(loading: boolean): void
}

const ATTRIBUTION = '© <a href="https://geoservices.ign.fr">IGN</a> Géoplateforme'
const VIEW = 'cairn.view'
const CLPA =
  'https://mapsref.brgm.fr/wxs/georisques/risques?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857' +
  '&LAYERS=CLPA_limite_enquete,CLPA_interpretation,CLPA_temoignage&FORMAT=image/png&TRANSPARENT=true&WIDTH=512&HEIGHT=512&BBOX={bbox-epsg-3857}'
const LINES = ['line', 'line-unsure']

const trackData = (points: LonLat[], legs: Leg[], selected: number | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    ...legs.map((l, i) => ({
      type: 'Feature' as const,
      properties: { leg: i, sure: l.state === 'ok' },
      geometry: { type: 'LineString' as const, coordinates: l.path },
    })),
    ...points.map((p, i) => ({
      type: 'Feature' as const,
      properties: {
        i,
        role: i === selected ? 'selected' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'mid',
      },
      geometry: { type: 'Point' as const, coordinates: p },
    })),
  ],
})

const riskData = (risk: Risk[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: risk.map((r) => ({
    type: 'Feature',
    properties: { level: r.level },
    geometry: { type: 'LineString', coordinates: r.line },
  })),
})

function savedView(): { center: LonLat; zoom: number } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW) ?? '')
    if (Number.isFinite(v.zoom) && v.center.every(Number.isFinite)) return v
  } catch {
    // Première visite.
  }
  return { center: [6.4, 45.2], zoom: 7.5 }
}

export function MapView(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const latest = useRef(props)
  latest.current = props

  useEffect(() => {
    const raster = (layer: string, maxzoom: number, format?: string) => ({
      type: 'raster' as const,
      tiles: [tiles(layer, format)],
      tileSize: 256,
      maxzoom,
      attribution: ATTRIBUTION,
    })
    const map = new maplibregl.Map({
      container: box.current!,
      ...savedView(),
      maxZoom: 18.5,
      dragRotate: false,
      pitchWithRotate: false,
      attributionControl: { compact: true },
      style: {
        version: 8,
        sources: {
          plan: raster('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 19),
          photo: raster('ORTHOIMAGERY.ORTHOPHOTOS', 19, 'image/jpeg'),
          slopes: raster('GEOGRAPHICALGRIDSYSTEMS.SLOPES.MOUNTAIN', 16),
          known: {
            ...raster(KNOWN, 16),
            minzoom: 6,
            attribution: 'Itinéraires d’hiver © <a href="https://www.petzl.com/fondation/s/?language=fr">Fondation Petzl</a>, IGN',
          },
          past: {
            type: 'raster',
            tiles: [CLPA],
            tileSize: 512,
            attribution: 'CLPA © <a href="https://www.avalanches.fr">INRAE</a>, <a href="https://www.georisques.gouv.fr">Géorisques</a>',
          },
          over: { type: 'geojson', data: riskData([]) },
          track: { type: 'geojson', data: trackData([], [], null), attribution: 'Itinéraires © OpenStreetMap' },
          risk: { type: 'geojson', data: riskData([]) },
          cursor: { type: 'geojson', data: trackData([], [], null) },
        },
        layers: [
          { id: 'plan', type: 'raster', source: 'plan' },
          { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' } },
          { id: 'slopes', type: 'raster', source: 'slopes' },
          { id: 'past', type: 'raster', source: 'past', minzoom: 10, layout: { visibility: 'none' }, paint: { 'raster-opacity': 0.75 } },
          { id: 'known', type: 'raster', source: 'known', layout: { visibility: 'none' } },
          {
            id: 'over',
            type: 'line',
            source: 'over',
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': '#c4002f', 'line-width': 18, 'line-opacity': 0.6 },
          },
          {
            id: 'casing',
            type: 'line',
            source: 'track',
            filter: ['has', 'leg'],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#fff', 'line-width': 7 },
          },
          {
            id: 'line',
            type: 'line',
            source: 'track',
            filter: ['==', ['get', 'sure'], true],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#1757ac', 'line-width': 4 },
          },
          {
            id: 'line-unsure',
            type: 'line',
            source: 'track',
            filter: ['==', ['get', 'sure'], false],
            paint: { 'line-color': '#1757ac', 'line-width': 4, 'line-dasharray': [2, 1.5] },
          },
          {
            id: 'risk-casing',
            type: 'line',
            source: 'risk',
            paint: { 'line-color': '#191919', 'line-width': 9 },
          },
          {
            id: 'risk',
            type: 'line',
            source: 'risk',
            paint: {
              'line-color': ['match', ['get', 'level'], 1, '#f6e500', 2, '#f77a1b', 3, '#f01010', 4, '#c987b9', '#ffffff'],
              'line-width': 5,
            },
          },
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
            id: 'cursor',
            type: 'circle',
            source: 'cursor',
            filter: ['has', 'role'],
            paint: {
              'circle-radius': 8,
              'circle-color': '#191919',
              'circle-stroke-color': '#fff',
              'circle-stroke-width': 3,
            },
          },
        ],
      },
    })
    mapRef.current = map
    map.touchZoomRotate.disableRotation()
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }),
      'top-right',
    )
    map.addControl(new maplibregl.ScaleControl(), 'bottom-right')

    const source = () => map.getSource('track') as maplibregl.GeoJSONSource
    /** Élément de la trace sous le pointeur, avec une marge adaptée au doigt. */
    const hit = (pt: { x: number; y: number }, layers: string[], margin: number) =>
      layers.every((l) => map.getLayer(l)) &&
      map
        .queryRenderedFeatures(
          [
            [pt.x - margin, pt.y - margin],
            [pt.x + margin, pt.y + margin],
          ],
          { layers },
        )
        .at(0)?.properties
    let margin = 5
    /** `pull` : on tire sur la ligne, ce qui y crée un point. */
    let drag: { i: number; at: LonLat; from: { x: number; y: number }; pull: boolean; moved: boolean } | null = null
    let swallowClick = false
    type Pointer = maplibregl.MapMouseEvent | maplibregl.MapTouchEvent

    const down = (e: Pointer) => {
      const touch = 'touches' in e.originalEvent
      margin = touch ? 16 : 6
      swallowClick = false
      drag = null
      if (touch && (e.originalEvent as TouchEvent).touches.length > 1) return
      if (!touch && (e.originalEvent as MouseEvent).button !== 0) return
      const { drawing, selected } = latest.current
      const start = { at: e.lngLat.toArray() as LonLat, from: e.point, moved: false }
      const v = hit(e.point, ['vertices'], margin)
      // Au doigt, hors tracé, il faut d'abord toucher le point : sinon on le déplacerait en bougeant la carte.
      if (v && (!touch || drawing || v.i === selected)) drag = { i: v.i, pull: false, ...start }
      const l = !v && !touch && hit(e.point, LINES, margin)
      if (l) drag = { i: l.leg + 1, pull: true, ...start }
      if (drag) e.preventDefault()
    }
    const preview = ({ i, at, pull }: NonNullable<typeof drag>) => {
      const { points, legs } = latest.current
      if (pull) {
        const bent: Leg[] = [
          { path: [points[i - 1], at], state: 'pending' },
          { path: [at, points[i]], state: 'pending' },
        ]
        return trackData(points.toSpliced(i, 0, at), legs.toSpliced(i - 1, 1, ...bent), i)
      }
      // Les points superposés (boucle, aller-retour) bougent ensemble.
      const together = points.map((q) => q[0] === points[i][0] && q[1] === points[i][1])
      const next = points.map((q, k) => (together[k] ? at : q))
      const near = legs.map((l, k): Leg =>
        together[k] || together[k + 1] ? { path: [next[k], next[k + 1]], state: 'pending' } : l,
      )
      return trackData(next, near, i)
    }
    const move = (e: Pointer) => {
      if (drag) {
        drag.at = e.lngLat.toArray() as LonLat
        if (Math.hypot(e.point.x - drag.from.x, e.point.y - drag.from.y) > 3) drag.moved = true
        if (drag.moved) source().setData(preview(drag))
      } else if (!('touches' in e.originalEvent)) {
        const { drawing } = latest.current
        const v = hit(e.point, ['vertices'], 6)
        const over = v ? (drawing ? 'pointer' : 'grab') : hit(e.point, LINES, 6) ? 'grab' : drawing ? 'crosshair' : ''
        map.getCanvas().style.cursor = over
      }
    }
    const up = () => {
      if (drag?.moved) {
        if (drag.pull) latest.current.onInsert(drag.i, drag.at)
        else latest.current.onMove(drag.i, drag.at)
        swallowClick = true
      }
      drag = null
    }
    map.on('mousedown', down)
    map.on('touchstart', down)
    map.on('mousemove', move)
    map.on('touchmove', move)
    window.addEventListener('mouseup', up)
    window.addEventListener('touchend', up)
    map.on('contextmenu', (e) => {
      const v = hit(e.point, ['vertices'], 10)
      if (v) latest.current.onSelect(v.i)
    })
    map.on('click', (e) => {
      if (swallowClick) {
        swallowClick = false
        return
      }
      const p = latest.current
      const at = e.lngLat.toArray() as LonLat
      const v = hit(e.point, ['vertices'], margin)
      if (p.drawing) {
        if (!v) return p.onAdd(at)
        const last = p.points.at(-1)!
        const here = p.points[v.i]
        // Le dernier point ne peut pas être relié à lui-même.
        return here[0] === last[0] && here[1] === last[1] ? p.onSelect(p.points.length - 1) : p.onLink(v.i)
      }
      if (v) return p.onSelect(v.i === p.selected ? null : v.i)
      const l = hit(e.point, LINES, margin)
      if (l) return p.onInsert(l.leg + 1, at)
      p.onSelect(null)
      if (p.known) p.onLook(at, Math.abs(map.unproject([e.point.x, e.point.y - 2 * margin]).lat - at[1]))
    })
    map.doubleClickZoom.disable()

    map.on('moveend', () => {
      localStorage.setItem(VIEW, JSON.stringify({ center: map.getCenter().toArray(), zoom: map.getZoom() }))
    })
    // Une tuile de pentes en attente ressemble à un terrain peu raide : on le signale.
    const pending = () => {
      if (map.getSource('slopes')) latest.current.onSlopeLoading(!map.isSourceLoaded('slopes'))
    }
    map.on('move', pending)
    map.on('sourcedata', pending)
    map.on('sourcedataloading', pending)
    map.on('idle', pending)
    map.on('error', (e) => {
      const { sourceId } = e as unknown as { sourceId?: string }
      if (sourceId === 'slopes') latest.current.onSlopeError()
      else if (sourceId === 'known' || sourceId === 'past') latest.current.onLayerError()
      else console.error(e.error)
    })
    return () => {
      window.removeEventListener('mouseup', up)
      window.removeEventListener('touchend', up)
      map.remove()
    }
  }, [])

  const { points, legs, selected, drawing, base, slopes, cursor, target, risk, over, known, past, choice } = props
  /** Applique une mise à jour dès que le style est prêt. */
  const whenReady = (fn: (map: maplibregl.Map) => void) => {
    const map = mapRef.current!
    if (map.getLayer('cursor')) {
      fn(map)
      return
    }
    const run = () => fn(map)
    map.once('style.load', run)
    return () => void map.off('style.load', run)
  }
  useEffect(
    () => whenReady((m) => (m.getSource('track') as maplibregl.GeoJSONSource).setData(trackData(points, legs, selected))),
    [points, legs, selected],
  )
  // Trace dense (GPX importé) : les points intermédiaires n'apparaissent qu'en zoomant.
  const dense = points.length > 60
  useEffect(
    () =>
      whenReady((m) => {
        const shown: maplibregl.ExpressionSpecification | number = dense ? ['step', ['zoom'], ['match', ['get', 'role'], 'mid', 0, 1], 13.5, 1] : 1
        m.setPaintProperty('vertices', 'circle-opacity', shown)
        m.setPaintProperty('vertices', 'circle-stroke-opacity', shown)
      }),
    [dense],
  )
  useEffect(() => {
    if (!drawing) mapRef.current!.getCanvas().style.cursor = ''
  }, [drawing])
  // Actions sur le point sélectionné
  const place = selected === null ? undefined : points[selected]
  useEffect(() => {
    if (!place || selected === null) return
    const box = document.createElement('div')
    box.className = 'point-menu'
    const action = (label: string, run: () => void) => {
      const b = document.createElement('button')
      b.textContent = label
      b.onclick = run
      box.append(b)
    }
    const end = latest.current.points.at(-1)!
    if (end[0] !== place[0] || end[1] !== place[1]) action("Relier l'arrivée ici", () => latest.current.onLink(selected))
    action('Supprimer', () => latest.current.onRemove(selected))
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, maxWidth: 'none', focusAfterOpen: false })
      .setLngLat(place)
      .setDOMContent(box)
      .addTo(mapRef.current!)
    return () => void popup.remove()
  }, [place?.[0], place?.[1], selected])
  useEffect(
    () =>
      whenReady((m) => {
        m.setLayoutProperty('plan', 'visibility', base === 'plan' ? 'visible' : 'none')
        m.setLayoutProperty('photo', 'visibility', base === 'photo' ? 'visible' : 'none')
        m.setLayoutProperty('slopes', 'visibility', slopes ? 'visible' : 'none')
        m.setPaintProperty('slopes', 'raster-opacity', slopes)
      }),
    [base, slopes],
  )
  useEffect(
    () => whenReady((m) => (m.getSource('risk') as maplibregl.GeoJSONSource).setData(riskData(risk))),
    [risk],
  )
  useEffect(
    () =>
      whenReady((m) => {
        m.setLayoutProperty('known', 'visibility', known ? 'visible' : 'none')
        m.setLayoutProperty('past', 'visibility', past ? 'visible' : 'none')
      }),
    [known, past],
  )
  useEffect(
    () =>
      whenReady((m) =>
        (m.getSource('over') as maplibregl.GeoJSONSource).setData(riskData(over.map((line) => ({ level: 0, line })))),
      ),
    [over],
  )
  // Itinéraires connus à l'endroit touché
  useEffect(() => {
    if (!choice) return
    const box = document.createElement('div')
    box.className = 'routes-menu'
    const title = document.createElement('p')
    title.textContent = choice.names.length ? 'Charger un itinéraire' : 'Aucun itinéraire connu ici'
    box.append(title)
    for (const name of choice.names) {
      const b = document.createElement('button')
      b.textContent = name
      b.onclick = () => latest.current.onChoose(name, choice.at)
      box.append(b)
    }
    const popup = new maplibregl.Popup({ closeButton: false, maxWidth: '280px', focusAfterOpen: false })
      .setLngLat(choice.at)
      .setDOMContent(box)
      .addTo(mapRef.current!)
    return () => void popup.remove()
  }, [choice])
  useEffect(
    () =>
      whenReady((m) =>
        (m.getSource('cursor') as maplibregl.GeoJSONSource).setData(trackData(cursor ? [cursor] : [], [], null)),
      ),
    [cursor],
  )
  useEffect(() => {
    if (!target?.points.length) return
    const bounds = new maplibregl.LngLatBounds()
    target.points.forEach((p) => bounds.extend(p))
    const map = mapRef.current!
    const { clientWidth, clientHeight } = map.getContainer()
    const left = Math.min(latest.current.inset.left, clientWidth * 0.55)
    const hidden = Math.min(latest.current.inset.bottom, clientHeight * 0.55)
    map.fitBounds(bounds, { padding: { top: 80, left: left + 50, right: 70, bottom: hidden + 40 }, maxZoom: 14, duration: 600 })
  }, [target])

  return <div ref={box} className="map" />
}
