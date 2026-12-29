import type { LineLayerSpecification } from 'maplibre-gl'
import { cutSimplify, distance, type LonLat } from './geo'
import type { Leg } from './route'

/** Contresens à vélo, en mètres depuis le départ : une rue peut se prendre dans le bon sens à l'aller, pas au retour. */
export type Wrong = { spans: [from: number, to: number][]; /** Faux si une partie de la trace n'a pas pu être vérifiée. */ sure: boolean }

export const AGAINST_PAINT: LineLayerSpecification['paint'] = { 'line-color': '#c62828', 'line-width': 5.5 }

/** Trace allégée sans perdre les bouts des contresens (`parts`, indices de points) : leurs distances restent justes. */
export function lighten(points: LonLat[], parts: [number, number][], sure: boolean): { points: LonLat[]; wrong: Wrong } {
  const { points: light, at } = cutSimplify(points, parts.flat())
  const d = [0]
  for (let i = 1; i < light.length; i++) d.push(d[i - 1] + distance(light[i - 1], light[i]))
  return { points: light, wrong: { spans: parts.map(([a, b]) => [d[at.get(a)!], d[at.get(b)!]]), sure } }
}

/** Trace à envoyer ou à garder, avec ses contresens ; sans eux si les sens uniques sont respectés. */
export function track(points: LonLat[], legs: Leg[]): { points: LonLat[]; wrong?: Wrong } {
  const same = (a: LonLat | undefined, b: LonLat) => a?.[0] === b[0] && a[1] === b[1]
  const flat: LonLat[] = []
  const parts: [number, number][] = []
  let sure = true
  for (const l of legs) {
    const at = l.path.map((p) => (same(flat.at(-1), p) ? flat.length : flat.push(p)) - 1)
    if (l.against === null) sure = false
    let next = 0
    for (const part of l.against ?? []) {
      const from = l.path.findIndex((_, i) => i >= next && part.every((p, k) => same(l.path[i + k], p)))
      if (from < 0) {
        sure = false
        continue
      }
      next = from + part.length - 1
      const last = parts.at(-1)
      if (last?.[1] === at[from]) last[1] = at[next]
      else parts.push([at[from], at[next]])
    }
  }
  const { points: light, wrong } = lighten(flat.length > 1 ? flat : points, parts, sure)
  return { points: light, ...(legs.some((l) => l.against !== undefined) && { wrong }) }
}

/** Contresens reçus d'ailleurs ; ignorés s'ils n'ont pas la forme attendue. */
export function cleanWrong(value: unknown): Wrong | undefined {
  const w = value as Partial<Wrong> | null | undefined
  if (!Array.isArray(w?.spans) || w.spans.length > 5000) return undefined
  const ok = w.spans.every((s) => Array.isArray(s) && s.length === 2 && s.every(Number.isFinite) && s[0] >= 0 && s[0] <= s[1])
  return ok ? { spans: w.spans.map(([a, b]) => [a, b]), sure: w.sure === true } : undefined
}

type Point = { lon: number; lat: number; d: number }
/** Premier et dernier point de chaque contresens sur la trace, au mètre près. */
export const partsOn = (line: Point[], { spans }: Wrong): [number, number][] =>
  spans.flatMap(([from, to]): [number, number][] => {
    const a = line.findIndex((p) => p.d >= from - 1)
    const b = line.findLastIndex((p) => p.d <= to + 1)
    return a >= 0 && b > a ? [[a, b]] : []
  })

/** Contresens où l'on se trouve (à `margin` mètres près), avec ce qu'il en reste, ou le prochain à moins de `reach` mètres. */
export function coming({ spans }: Wrong, d: number, margin: number, reach = 300): { gap: number; left: number } | null {
  const s = spans.find(([from, to]) => to > d && from - d < reach)
  if (!s) return null
  const gap = s[0] - d
  return { gap: gap <= margin ? 0 : gap, left: s[1] - Math.max(d, s[0]) }
}
