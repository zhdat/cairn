import * as maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useEffect, useRef } from 'react'
import type { LonLat } from './geo'
import { tiles } from './ign'

maplibregl.setWorkerUrl(workerUrl)

export type Base = 'plan' | 'photo'
/** Portion à surveiller : `level` 0 = sous une pente raide, 1 à 4 = classe de pente IGN. */
export type Risk = { level: number; line: LonLat[] }
type Props = {
  points: LonLat[]
  editing: boolean
  selected: number | null
  base: Base
  slopes: number
  cursor: LonLat | null
  /** Cadrage demandé ; un nouvel objet déclenche le déplacement. */
  target: { points: LonLat[] } | null
  risk: Risk[]
  onAdd(p: LonLat): void
  onInsert(index: number, p: LonLat): void
  onMove(index: number, p: LonLat): void
  onSelect(index: number | null): void
  onSlopeError(): void
  onSlopeLoading(loading: boolean): void
}

const ATTRIBUTION = '© <a href="https://geoservices.ign.fr">IGN</a> Géoplateforme'
const VIEW = 'cairn.view'

const trackData = (points: LonLat[], selected: number | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    ...points.slice(1).map((p, i) => ({
      type: 'Feature' as const,
      properties: { leg: i },
      geometry: { type: 'LineString' as const, coordinates: [points[i], p] },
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
          track: { type: 'geojson', data: trackData([], null) },
          risk: { type: 'geojson', data: riskData([]) },
          cursor: { type: 'geojson', data: trackData([], null) },
        },
        layers: [
          { id: 'plan', type: 'raster', source: 'plan' },
          { id: 'photo', type: 'raster', source: 'photo', layout: { visibility: 'none' } },
          { id: 'slopes', type: 'raster', source: 'slopes' },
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
            filter: ['has', 'leg'],
            layout: { 'line-cap': 'round' },
            paint: { 'line-color': '#1757ac', 'line-width': 4 },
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
    const hit = (pt: { x: number; y: number }, layer: string, margin: number) =>
      map.getLayer(layer) &&
      map
        .queryRenderedFeatures(
          [
            [pt.x - margin, pt.y - margin],
            [pt.x + margin, pt.y + margin],
          ],
          { layers: [layer] },
        )
        .at(0)?.properties
    let margin = 5
    let drag: { i: number; at: LonLat; moved: boolean } | null = null
    let swallowClick = false

    const down = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      const touch = 'touches' in e.originalEvent
      margin = touch ? 16 : 5
      swallowClick = false
      if (touch && (e.originalEvent as TouchEvent).touches.length > 1) {
        drag = null
        return
      }
      if (!latest.current.editing) return
      const v = hit(e.point, 'vertices', margin)
      if (!v) return
      e.preventDefault()
      drag = { i: v.i, at: e.lngLat.toArray() as LonLat, moved: false }
    }
    const move = (e: maplibregl.MapMouseEvent | maplibregl.MapTouchEvent) => {
      if (drag) {
        drag.at = e.lngLat.toArray() as LonLat
        drag.moved = true
        source().setData(trackData(latest.current.points.with(drag.i, drag.at), drag.i))
      } else if (!('touches' in e.originalEvent)) {
        const { editing } = latest.current
        const over = editing && (hit(e.point, 'vertices', 5) ? 'grab' : hit(e.point, 'line', 5) ? 'copy' : 'crosshair')
        map.getCanvas().style.cursor = over || ''
      }
    }
    const up = () => {
      if (drag?.moved) {
        latest.current.onMove(drag.i, drag.at)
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
    map.on('click', (e) => {
      if (swallowClick) {
        swallowClick = false
        return
      }
      const p = latest.current
      if (!p.editing) return
      const at = e.lngLat.toArray() as LonLat
      const v = hit(e.point, 'vertices', margin)
      if (v) return p.onSelect(v.i === p.selected ? null : v.i)
      const l = hit(e.point, 'line', margin)
      if (l) return p.onInsert(l.leg + 1, at)
      p.onAdd(at)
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
      if ((e as unknown as { sourceId?: string }).sourceId === 'slopes') latest.current.onSlopeError()
      else console.error(e.error)
    })
    return () => {
      window.removeEventListener('mouseup', up)
      window.removeEventListener('touchend', up)
      map.remove()
    }
  }, [])

  const { points, selected, editing, base, slopes, cursor, target, risk } = props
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
    () => whenReady((m) => (m.getSource('track') as maplibregl.GeoJSONSource).setData(trackData(points, selected))),
    [points, selected],
  )
  useEffect(
    () =>
      whenReady((m) => {
        // Hors édition, seuls le départ et l'arrivée restent visibles.
        m.setFilter('vertices', editing ? ['has', 'role'] : ['in', ['get', 'role'], ['literal', ['start', 'end']]])
        if (!editing) m.getCanvas().style.cursor = ''
      }),
    [editing],
  )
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
      whenReady((m) =>
        (m.getSource('cursor') as maplibregl.GeoJSONSource).setData(trackData(cursor ? [cursor] : [], null)),
      ),
    [cursor],
  )
  useEffect(() => {
    if (!target?.points.length) return
    const bounds = new maplibregl.LngLatBounds()
    target.points.forEach((p) => bounds.extend(p))
    mapRef.current!.fitBounds(bounds, { padding: 50, maxZoom: 14, duration: 600 })
  }, [target])

  return <div ref={box} className="map" />
}
