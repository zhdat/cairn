import { useEffect, useMemo, useRef, useState } from 'react'
import type { Kind, Parcours, Whole } from '../server/parcours'

export type { Kind, Parcours, Whole }

/** Ouest, sud, est, nord en degrés. */
export type Bounds = [number, number, number, number]
const PER_DEGREE = 2
/** De plus loin, il faudrait charger tous les parcours d'une région ; les sentiers sont bien plus nombreux. */
const ZOOM = { sentier: 10.5, route: 9.5 }
/** Sources Geotrek du serveur (`GEOTREK`). */
export const SOURCES = [0, 1, 2, 3, 4].map((i) => `geotrek/${i}`)

export const PATHS: Record<Kind, { label: string; color: string }> = {
  trail: { label: 'Trail', color: '#0f766e' },
  path: { label: 'Sentier balisé', color: '#92400e' },
  road: { label: 'Vélo de route', color: '#4338ca' },
}

/** Carrés visibles, d'un demi-degré par défaut, du plus proche du centre au plus lointain. */
export function cellsIn([west, south, east, north]: Bounds, per = PER_DEGREE, most = 16): string[] {
  const [x, y] = [((west + east) / 2) * per - 0.5, ((south + north) / 2) * per - 0.5]
  const out: [number, number][] = []
  for (let c = Math.floor(west * per); c <= Math.floor(east * per); c++)
    for (let r = Math.floor(south * per); r <= Math.floor(north * per); r++) out.push([c, r])
  return out.sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y)).slice(0, most).map((c) => c.join())
}

async function get<T>(id: string): Promise<T> {
  // Overpass est souvent saturé : le serveur réessaie, ce qui peut prendre deux minutes.
  const res = await fetch(`/api/parcours/${id}`, { signal: AbortSignal.timeout(150_000) })
  if (!res.ok) throw new Error(`Parcours : HTTP ${res.status}`)
  return res.json()
}
export const loadParcours = (id: string) => get<Whole>(id)

type Loaded = Parcours[] | 'loading' | 'error'
export type ParcoursState = 'far' | 'loading' | 'error' | 'ok'

/** Parcours à montrer. Chaque morceau s'affiche dès qu'il arrive ; `retry` redemande ceux qui ont échoué. */
export function useParcours(trail: boolean, bike: boolean, view: { zoom: number; bounds: Bounds } | null): {
  shown: Parcours[]; trail: ParcoursState; bike: ParcoursState; retry(): void
} {
  const [loaded, setLoaded] = useState<Record<string, Loaded>>({})
  const asked = useRef(new Set<string>())
  const near = (kind: keyof typeof ZOOM) => !!view && view.zoom >= ZOOM[kind]
  const cells = (kind: keyof typeof ZOOM) => (near(kind) ? cellsIn(view!.bounds).map((c) => `${kind}/${c}`) : [])
  const trails = trail ? ['trails', ...SOURCES, ...cells('sentier')] : []
  const rides = bike ? [...SOURCES, ...cells('route')] : []
  const all = [...new Set([...trails, ...rides])].join(' ')
  // Une adresse par morceau : la liste ne change que si la vue en découvre un autre.
  const wanted = useMemo(() => all.split(' ').filter(Boolean), [all])
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    // Un court répit : traverser la France d'un geste ne doit pas tout demander.
    const t = setTimeout(() => {
      for (const id of wanted) {
        if (asked.current.has(id)) continue
        asked.current.add(id)
        const set = (v: Loaded) => setLoaded((all) => ({ ...all, [id]: v }))
        set('loading')
        get<Parcours[]>(id).then(set, (e) => {
          console.error(e)
          asked.current.delete(id)
          set('error')
        })
      }
    }, 400)
    return () => clearTimeout(t)
  }, [wanted, attempt])
  const shown = useMemo(
    () =>
      wanted
        .flatMap((id) => (Array.isArray(loaded[id]) ? loaded[id] : []))
        .filter((p) => (p.kind === 'road' ? bike : trail))
        // Les parcours de trail passent au-dessus des sentiers.
        .sort((a, b) => Number(b.kind === 'path') - Number(a.kind === 'path')),
    [wanted, loaded, trail, bike],
  )
  const state = (ids: string[]): ParcoursState =>
    ids.some((id) => loaded[id] === 'error') ? 'error' : ids.every((id) => Array.isArray(loaded[id])) ? 'ok' : 'loading'
  return {
    shown,
    trail: near('sentier') ? state(trails) : 'far',
    bike: near('route') ? state(rides) : 'far',
    retry: () => setAttempt(attempt + 1),
  }
}
