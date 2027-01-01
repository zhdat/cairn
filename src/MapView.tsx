import * as maplibregl from 'maplibre-gl'
import { memo, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Compass } from './compass'
import { foldSources } from './sourcesNote'
import { useCursorMark } from './cursor'
import type { LonLat } from './geo'
import { camIcon, caveIcon } from './mapIcons'
import { watchLoading } from './mapLoading'
import { watchPointer } from './mapPointer'
import type { MapProps } from './mapProps'
import './mapProtocols'
import { mapStyle } from './mapStyle'
import type { Bounds } from './parcours'
import { REPORT_LAYER, reportIcon } from './reports'
import { addArrows, SHOWN_PREVIEW } from './trackLayers'
import { useMapData } from './useMapData'
import { useMapMarkers } from './useMapMarkers'
import { useMapScene } from './useMapScene'

const VIEW = 'cairn.view'

function savedView(): { center: LonLat; zoom: number } {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW) ?? '')
    if (Number.isFinite(v.zoom) && v.center.every(Number.isFinite)) return v
  } catch {
    // Première visite.
  }
  return { center: [6.4, 45.2], zoom: 7.5 }
}

export const MapView = memo(function MapView(props: MapProps) {
  const box = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const latest = useRef(props)
  latest.current = props
  const [slot] = useState(() => {
    const el = document.createElement('div')
    el.className = 'maplibregl-ctrl maplibregl-ctrl-group rail'
    return el
  })

  useEffect(() => {
    const map = new maplibregl.Map({
      container: box.current!,
      ...savedView(),
      maxZoom: 18.5,
      // À plat, la carte tourne à la souris mais ne s'incline pas : l'inclinaison est réservée à la 3D.
      touchPitch: false,
      maxPitch: 0,
      attributionControl: { compact: true },
      style: mapStyle(),
    })
    mapRef.current = map
    foldSources(map)
    map.touchZoomRotate.disableRotation()
    map.keyboard.disableRotation()
    // En bas, chaque contrôle se place au-dessus des précédents.
    map.addControl(new maplibregl.ScaleControl(), 'bottom-right')
    map.addControl(
      new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }),
      'bottom-right',
    )
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    map.addControl(new Compass(), 'bottom-right')
    map.addControl({ onAdd: () => slot, onRemove: () => slot.remove() }, 'bottom-right')

    map.once('style.load', () => {
      addArrows(map, 'track', ['has', 'whole'], 'vertices')
      addArrows(map, 'previews', SHOWN_PREVIEW, 'previews-start')
      map.addImage('cave', caveIcon(), { pixelRatio: 2 })
      // De loin, celles qui se chevauchent sont omises : il y en a plus de dix mille.
      map.addLayer({ id: 'caves', type: 'symbol', source: 'caves', layout: { 'icon-image': 'cave', 'icon-allow-overlap': ['step', ['zoom'], false, 13, true] } }, 'vertices')
      map.addImage('webcam', camIcon(), { pixelRatio: 2 })
      map.addLayer({ id: 'webcams', type: 'symbol', source: 'webcams', layout: { 'icon-image': 'webcam', 'icon-allow-overlap': true } }, 'vertices')
      map.addImage('danger-mark', reportIcon(true), { pixelRatio: 2 })
      map.addImage('info-mark', reportIcon(false), { pixelRatio: 2 })
      map.addLayer(REPORT_LAYER as maplibregl.SymbolLayerSpecification, 'vertices')
    })

    const stopPointer = watchPointer(map, latest)

    map.on('moveend', () => {
      localStorage.setItem(VIEW, JSON.stringify({ center: map.getCenter().toArray(), zoom: map.getZoom() }))
    })
    const view = () => latest.current.onView(map.getCenter().toArray() as LonLat, map.getZoom(), map.getBounds().toArray().flat() as Bounds)
    map.on('moveend', view)
    view()
    // Certains pilotes graphiques (Mali sous Linux) affichent parfois l'image avant d'avoir tout dessiné : un halo manque
    // le temps d'une image. Envoyer les commandes dès la fin du dessin l'évite, sans attendre le résultat.
    const gl = map.getCanvas().getContext('webgl2')
    map.on('render', () => gl?.flush())
    const stopLoading = watchLoading(map, latest)
    return () => {
      stopPointer()
      stopLoading()
      map.remove()
    }
  }, [])

  const { parting, drawing, placing, cursor, line, target } = props
  useMapData(mapRef, props)
  useMapScene(mapRef, props, latest)
  useMapMarkers(mapRef, props, latest)
  useEffect(() => {
    if (!drawing) mapRef.current!.getCanvas().style.cursor = placing ? 'crosshair' : ''
  }, [drawing, placing, parting])
  // Sur téléphone, les sources dépliées couvriraient la trace à toucher.
  useEffect(() => {
    const el = mapRef.current!.getContainer()
    if (parting && el.clientWidth < 900) el.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
  }, [parting])
  useCursorMark(mapRef, cursor, line)
  useEffect(() => {
    if (!target?.points.length) return
    const bounds = new maplibregl.LngLatBounds()
    target.points.forEach((p) => bounds.extend(p))
    const map = mapRef.current!
    const { clientWidth, clientHeight } = map.getContainer()
    const left = Math.min(latest.current.inset.left, clientWidth * 0.55)
    const hidden = Math.min(latest.current.inset.bottom, clientHeight * 0.55)
    // Sur téléphone, les sources dépliées cacheraient le passage : elles se replient, comme quand on déplace la carte.
    if (target.close && clientWidth < 900) map.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')
    // Inclinée, la carte déborde du cadre calculé à plat.
    const spare = map.getPitch() > 0 ? 45 : 0
    map.fitBounds(bounds, {
      padding: { top: 80 + spare, left: left + 50 + spare, right: latest.current.inset.right + 70 + spare, bottom: hidden + 40 + (clientHeight > 700 ? 2.5 : 1) * spare },
      maxZoom: target.close ? 15.7 : 14,
      bearing: map.getBearing(),
      duration: target.close ? 900 : 600,
    })
  }, [target])

  return (
    <>
      <div ref={box} className="map" />
      {createPortal(props.controls, slot)}
    </>
  )
})
