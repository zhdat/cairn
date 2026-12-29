import { useEffect, useMemo, useRef, useState } from 'react'
import { CLOSED_ZOOM, distinctPaths, fetchClosed, type ClosedPath } from './closed'
import { cellsIn, type Bounds } from './parcours'

const PER_DEGREE = 4

/** Sentiers interdits autour de la vue. Un secteur en échec est redemandé au mouvement de carte suivant. */
export function useClosed(on: boolean, view: { zoom: number; bounds: Bounds } | null) {
  const [loaded, setLoaded] = useState<Record<string, ClosedPath[] | 'error'>>({})
  const asked = useRef(new Set<string>())
  const near = on && !!view && view.zoom >= CLOSED_ZOOM
  const all = near ? cellsIn(view.bounds, PER_DEGREE).join(' ') : ''
  const wanted = useMemo(() => all.split(' ').filter(Boolean), [all])
  useEffect(() => {
    const t = setTimeout(() => {
      for (const id of wanted) {
        if (asked.current.has(id)) continue
        asked.current.add(id)
        fetchClosed(id)
          .then((lines) => setLoaded((old) => ({ ...old, [id]: lines })))
          .catch((e) => {
            console.error(e)
            asked.current.delete(id)
            setLoaded((old) => ({ ...old, [id]: 'error' }))
          })
      }
    }, 250)
    return () => clearTimeout(t)
  }, [wanted, view])
  return useMemo(() => {
    const cells = wanted.map((id): ClosedPath[] | 'error' | undefined => loaded[id])
    const paths = distinctPaths(cells.flatMap((c) => (Array.isArray(c) ? c : [])))
    return { paths, state: cells.includes('error') ? 'error' : cells.includes(undefined) ? 'loading' : 'ok' }
  }, [wanted, loaded])
}
