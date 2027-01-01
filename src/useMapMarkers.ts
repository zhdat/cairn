import * as maplibregl from 'maplibre-gl'
import { useEffect } from 'react'
import type { MapProps } from './mapProps'
import type { MapRef } from './mapReady'

/** Étiquettes, épingle et menus posés sur la carte. */
export function useMapMarkers(mapRef: MapRef, props: MapProps, latest: { readonly current: MapProps }) {
  const { points, selected, retrace, nights, keys, park, found, choice } = props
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
    if (!retrace && (end[0] !== place[0] || end[1] !== place[1])) action("Relier l'arrivée ici", () => latest.current.onLink(selected))
    action('Supprimer', () => latest.current.onRemove(selected))
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 14, maxWidth: 'none', focusAfterOpen: false })
      .setLngLat(place)
      .setDOMContent(box)
      .addTo(mapRef.current!)
    return () => void popup.remove()
  }, [place?.[0], place?.[1], selected])
  // Une étiquette par nuit. Le doigt passe au travers : elle ne gêne ni la carte ni le tracé.
  useEffect(() => {
    const markers = nights.map((n, i) => {
      const tag = document.createElement('div')
      tag.className = 'night'
      tag.textContent = `Nuit ${i + 1}`
      return new maplibregl.Marker({ element: tag, anchor: 'bottom', offset: [0, -10] }).setLngLat(n.camp?.at ?? n.at).addTo(mapRef.current!)
    })
    return () => markers.forEach((m) => m.remove())
  }, [nights])
  useEffect(() => {
    const markers = keys.map((at, i) => {
      const tag = document.createElement('div')
      tag.className = 'key-mark'
      tag.textContent = `${i + 1}`
      return new maplibregl.Marker({ element: tag }).setLngLat(at).addTo(mapRef.current!)
    })
    return () => markers.forEach((m) => m.remove())
  }, [keys])
  useEffect(() => {
    if (!park) return
    const tag = document.createElement('div')
    tag.className = 'night park'
    tag.textContent = 'P'
    tag.title = 'Parking'
    const marker = new maplibregl.Marker({ element: tag }).setLngLat(park).addTo(mapRef.current!)
    return () => void marker.remove()
  }, [park])
  // Lieu recherché : une épingle et son nom, jusqu'à la recherche suivante.
  useEffect(() => {
    if (!found) return
    const pin = document.createElement('div')
    pin.className = 'pin'
    const name = document.createElement('span')
    name.textContent = found.label
    const close = document.createElement('button')
    close.textContent = '×'
    close.ariaLabel = close.title = 'Retirer le repère'
    close.onclick = (e) => (e.stopPropagation(), latest.current.onForget())
    name.append(close)
    const drop = document.createElement('i')
    pin.append(name, drop)
    const marker = new maplibregl.Marker({ element: pin, anchor: 'bottom' }).setLngLat(found.at).addTo(mapRef.current!)
    return () => void marker.remove()
  }, [found])
  // Itinéraires connus à l'endroit touché
  useEffect(() => {
    if (!choice) return
    const box = document.createElement('div')
    box.className = 'routes-menu'
    const title = document.createElement('p')
    title.textContent = 'Charger un itinéraire'
    box.append(title)
    for (const route of choice.routes) {
      const b = document.createElement('button')
      b.textContent = route.name
      if (route.note) b.append(Object.assign(document.createElement('small'), { textContent: route.note }))
      b.onclick = () => latest.current.onChoose(route, choice.at)
      box.append(b)
    }
    const popup = new maplibregl.Popup({ closeButton: false, maxWidth: '280px', focusAfterOpen: false })
      .setLngLat(choice.at)
      .setDOMContent(box)
      .addTo(mapRef.current!)
    return () => void popup.remove()
  }, [choice])
}
