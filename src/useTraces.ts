import { useEffect, useMemo, useRef, useState } from 'react'
import { distinct, tracesIn, type Trace } from './known'
import { cellsIn, type Bounds } from './parcours'

/** De plus loin, l'image de l'IGN suffit, et il faudrait charger tout un massif. */
export const TRACES_ZOOM = 11
const PER_DEGREE = 4
const MOST = 24

export type Traces = { lines: Trace[]; /** Tout ce que montre la carte est chargé : l'image n'est plus utile. */ ready: boolean }

/** Itinéraires d'hiver en lignes nettes autour de la vue. Un secteur en échec est redemandé au mouvement de carte suivant. */
export function useTraces(on: boolean, view: { zoom: number; bounds: Bounds } | null): Traces {
  const [loaded, setLoaded] = useState<Record<string, Trace[]>>({})
  const asked = useRef(new Set<string>())
  const near = on && !!view && view.zoom >= TRACES_ZOOM
  const seen = near ? cellsIn(view.bounds, PER_DEGREE, Infinity) : []
  // Un peu au-delà des bords : un petit déplacement ne découvre pas de vide.
  const around = (): Bounds => {
    const [west, south, east, north] = view!.bounds
    const [x, y] = [(east - west) / 5, (north - south) / 5]
    return [west - x, south - y, east + x, north + y]
  }
  const all = near ? cellsIn(around(), PER_DEGREE, MOST).join(' ') : ''
  const wanted = useMemo(() => all.split(' ').filter(Boolean), [all])
  useEffect(() => {
    // Un court répit : traverser les Alpes d'un geste ne doit pas tout demander.
    const t = setTimeout(() => {
      for (const id of wanted) {
        if (asked.current.has(id)) continue
        asked.current.add(id)
        const [c, r] = id.split(',').map(Number)
        tracesIn([c, r, c + 1, r + 1].map((v) => v / PER_DEGREE)).then(
          (lines) => setLoaded((old) => ({ ...old, [id]: lines })),
          (e) => (console.error(e), asked.current.delete(id)),
        )
      }
    }, 250)
    return () => clearTimeout(t)
  }, [wanted, view])
  const lines = useMemo(() => distinct(wanted.flatMap((id) => loaded[id] ?? [])), [wanted, loaded])
  const ready = near && seen.every((id) => wanted.includes(id) && !!loaded[id])
  return useMemo(() => ({ lines, ready }), [lines, ready])
}
