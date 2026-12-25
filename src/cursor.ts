import { Marker, type Map } from 'maplibre-gl'
import { useEffect, useSyncExternalStore, type RefObject } from 'react'
import type { LonLat } from './geo'

/**
 * Point de la trace parcouru sur le profil. Il change à chaque image : gardé hors de l'état de l'application, il ne redessine que son
 * repère sur le profil et celui de la carte.
 */
export type Cursor = { get(): number | null; set(i: number | null): void; subscribe(run: () => void): () => void }

export function createCursor(): Cursor {
  let at: number | null = null
  const runs = new Set<() => void>()
  return {
    get: () => at,
    set(i) {
      if (i === at) return
      at = i
      runs.forEach((run) => run())
    },
    subscribe(run) {
      runs.add(run)
      return () => void runs.delete(run)
    },
  }
}

export const useCursor = (c: Cursor) => useSyncExternalStore(c.subscribe, c.get)

/** Repère sur la carte. Un élément posé dessus, et non une couche : le déplacer ne redessine ni la carte ni le flou des panneaux. */
export function useCursorMark(map: RefObject<Map | null>, cursor: Cursor, line: { lon: number; lat: number }[]) {
  useEffect(() => {
    const element = document.createElement('div')
    element.className = 'cursor-mark'
    const marker = new Marker({ element, subpixelPositioning: true })
    let on = false
    const place = () => {
      const i = cursor.get()
      const p = i === null ? undefined : line[i]
      if (p) marker.setLngLat([p.lon, p.lat] satisfies LonLat)
      if (!!p === on) return
      on = !!p
      if (on) marker.addTo(map.current!)
      else marker.remove()
    }
    place()
    const stop = cursor.subscribe(place)
    return () => {
      stop()
      marker.remove()
    }
  }, [map, cursor, line])
}
