import { distance, type LonLat } from './geo'
import { insert, routeKey, type Leg, type Mode, type Plan, type Route } from './route'

/** Endroit de la trace. `d` : distance depuis le départ (m) ; `vertex` : c'est un point posé, sinon un endroit entre deux, sur le segment `seg` du tronçon. */
export type Spot = { at: LonLat; d: number; leg: number; seg: number; vertex: number | null }
/** `first` : début touché ; plusieurs endroits si la trace repasse au même point. */
export type Picked = { first: Spot[] } | { from: Spot; to: Spot }
/** Portion la plus courte (m) : en dessous, les deux bouts se confondent. */
const SHORTEST = 10

const same = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1]

/** Bouts en ligne droite, hors du chemin, au début et à la fin d'un tronçon. */
const looseEnds = ({ path, loose = [] }: Leg) => ({ start: loose.filter((l) => same(l[0], path[0])), end: loose.filter((l) => same(l.at(-1)!, path.at(-1)!)) })

/** Se cale sur un point posé à moins de `snap` mètres le long de la trace, ou quand le tronçon ne se coupe pas là. */
function settle(leg: Leg, i: number, seg: number, at: LonLat, d: number, start: number, end: number, snap: number): Spot {
  const { path } = leg
  const loose = looseEnds(leg)
  const off = (loose.start.length > 0 && seg === 0) || (loose.end.length > 0 && seg === path.length - 2)
  const first = d - start <= end - d
  if (off || leg.state !== 'ok' || Math.min(d - start, end - d) <= snap)
    return first ? { at: path[0], d: start, leg: i, seg, vertex: i } : { at: path.at(-1)!, d: end, leg: i, seg, vertex: i + 1 }
  return { at, d, leg: i, seg, vertex: null }
}

/** Point du segment le plus proche de `p`, et sa place entre 0 et 1. */
function project(a: LonLat, b: LonLat, p: LonLat): { at: LonLat; t: number } {
  const k = Math.cos((p[1] * Math.PI) / 180)
  const [dx, dy] = [(b[0] - a[0]) * k, b[1] - a[1]]
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.min(1, Math.max(0, ((p[0] - a[0]) * k * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], t }
}

/** Passages de la trace à moins de `reach` mètres de `at`, dans l'ordre. */
export function spotsNear(legs: Leg[], at: LonLat, reach: number): Spot[] {
  const out: Spot[] = []
  let best: { off: number; at: LonLat; d: number; leg: number; seg: number } | null = null
  const starts = [0]
  const keep = () => {
    if (best) out.push({ ...best, vertex: null })
    best = null
  }
  let d = 0
  legs.forEach(({ path }, leg) => {
    for (let seg = 0; seg < path.length - 1; seg++) {
      const size = distance(path[seg], path[seg + 1])
      const near = project(path[seg], path[seg + 1], at)
      const off = distance(near.at, at)
      if (off > reach) keep()
      else if (!best || off < best.off) best = { off, at: near.at, d: d + size * near.t, leg, seg }
      d += size
    }
    starts.push(d)
  })
  keep()
  const snap = Math.max(5, reach)
  return out.map((s) => settle(legs[s.leg], s.leg, s.seg, s.at, s.d, starts[s.leg], starts[s.leg + 1], snap))
}

/** Endroit à `goal` mètres du départ. */
export function spotAt(legs: Leg[], goal: number, snap = 15): Spot | null {
  let d = 0
  let last: Spot | null = null
  for (const [i, leg] of legs.entries()) {
    const start = d
    let hit: { seg: number; at: LonLat } | null = null
    for (let seg = 0; seg < leg.path.length - 1; seg++) {
      const [a, b] = [leg.path[seg], leg.path[seg + 1]]
      const size = distance(a, b)
      if (!hit && goal <= d + size) {
        const t = size ? Math.max(0, goal - d) / size : 0
        hit = { seg, at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
      }
      d += size
    }
    if (hit) return settle(leg, i, hit.seg, hit.at, Math.max(goal, start), start, d, snap)
    last = { at: leg.path.at(-1)!, d, leg: i, seg: leg.path.length - 2, vertex: i + 1 }
  }
  return last
}

/** Choix après avoir touché `spots` : le début, puis la fin ; ensuite, le bout le plus proche se déplace. */
export function choose(now: Picked | null, spots: Spot[]): Picked | null {
  if (!spots.length) return now
  if (!now) return { first: spots }
  const pair = (a: Spot, b: Spot): Picked | null => (Math.abs(a.d - b.d) < SHORTEST ? null : a.d < b.d ? { from: a, to: b } : { from: b, to: a })
  if ('first' in now) {
    // Sur un aller-retour, les deux bouts sont pris sur le même passage.
    const pairs = now.first.flatMap((a) => spots.map((b) => ({ gap: Math.abs(a.d - b.d), both: pair(a, b) })))
    return pairs.filter((p) => p.both).sort((a, b) => a.gap - b.gap)[0]?.both ?? { first: spots }
  }
  const moves = spots.flatMap((s) => [
    { gap: Math.abs(s.d - now.from.d), both: pair(s, now.to) },
    { gap: Math.abs(s.d - now.to.d), both: pair(now.from, s) },
  ])
  return moves.sort((a, b) => a.gap - b.gap)[0].both ?? now
}

/** Bouts à contresens de part et d'autre d'une coupure. */
function shareAgainst(path: LonLat[], parts: LonLat[][], seg: number, at: LonLat): [LonLat[][], LonLat[][]] {
  const [head, tail]: [LonLat[][], LonLat[][]] = [[], []]
  let from = 0
  for (const part of parts) {
    while (from < path.length && !part.every((p, k) => path[from + k] && same(p, path[from + k]))) from++
    const before = Math.max(0, seg + 1 - from)
    if (before >= part.length) head.push(part)
    else if (!before) tail.push(part)
    else {
      head.push([...part.slice(0, before), at])
      tail.push([at, ...part.slice(before)])
    }
  }
  return [head, tail]
}

type Cut = { plan: Plan; legs: Leg[]; /** Le point posé à cet endroit. */ i: number; /** Chemins à garder, pour que rien ne soit recalculé. */ routes: Route[] }
/** Pose un point à cet endroit sans rien changer au tracé : chaque moitié garde le chemin déjà trouvé. */
function cutAt(plan: Plan, legs: Leg[], { at, leg: k, seg, vertex }: Spot): Cut {
  if (vertex !== null) return { plan, legs, i: vertex, routes: [] }
  const leg = legs[k]
  const tidy = (path: LonLat[]) => path.filter((p, i) => !i || !same(p, path[i - 1]))
  const [head, tail] = [tidy([...leg.path.slice(0, seg + 1), at]), tidy([at, ...leg.path.slice(seg + 1)])]
  const loose = looseEnds(leg)
  const against = leg.against ? shareAgainst(leg.path, leg.against, seg, at) : [leg.against, leg.against]
  const half = (path: LonLat[], ends: LonLat[][], wrong: Leg['against']): Leg => ({ path, state: 'ok', ...(ends.length && { loose: ends }), ...(wrong !== undefined && { against: wrong }) })
  const mode = plan.modes[k]
  const route = (a: LonLat, b: LonLat, path: LonLat[], wrong: Leg['against']): Route => (wrong ? [routeKey(a, b, mode), path, wrong] : [routeKey(a, b, mode), path])
  return {
    plan: insert(plan, k + 1, at),
    legs: legs.toSpliced(k, 1, half(head, loose.start, against[0]), half(tail, loose.end, against[1])),
    i: k + 1,
    routes: mode === 'line' ? [] : [
      route(plan.points[k], at, loose.start.length ? head.slice(1) : head, against[0]),
      route(at, plan.points[k + 1], loose.end.length ? tail.slice(0, -1) : tail, against[1]),
    ],
  }
}

/** Isole une portion entre deux points posés, `from` et `to`. Le reste de la trace garde exactement son tracé. */
export function isolate(plan: Plan, legs: Leg[], from: Spot, to: Spot): { plan: Plan; from: number; to: number; routes: Route[] } {
  const end = cutAt(plan, legs, to)
  const start = cutAt(end.plan, end.legs, from)
  return { plan: start.plan, from: start.i, to: end.i + start.plan.points.length - end.plan.points.length, routes: [...end.routes, ...start.routes] }
}

/** Relie directement les deux bouts d'une portion ; `keep` : garder un tronçon même s'ils sont au même endroit. */
export function join({ points, modes }: Plan, from: number, to: number, mode: Mode, keep = false): Plan {
  if (!same(points[from], points[to])) return { points: points.toSpliced(from + 1, to - from - 1), modes: modes.toSpliced(from, to - from, mode) }
  if (keep) return { points: points.toSpliced(from + 1, to - from - 1), modes: modes.toSpliced(from, to - from, 'line') }
  return { points: points.toSpliced(from + 1, to - from), modes: modes.toSpliced(from, to - from) }
}
/** Ajoute un point de passage juste avant le point `i`. */
export const via = (p: Plan, i: number, at: LonLat, mode: Mode): Plan => ({ points: p.points.toSpliced(i, 0, at), modes: p.modes.toSpliced(i - 1, 1, mode, mode) })
export const only = (p: Plan, from: number, to: number): Plan => ({ points: p.points.slice(from, to + 1), modes: p.modes.slice(from, to) })
/** Retire une portion qui touche le départ ou l'arrivée. */
export const trim = (p: Plan, from: number, to: number): Plan => (from === 0 ? only(p, to, p.points.length - 1) : only(p, 0, from))
