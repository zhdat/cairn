import { offset } from './areas'
import { distance, simplify, type LonLat } from './geo'
import type { Proposal } from './proposal'
import { routeKey, type Mode } from './route'

/** Assembler et comparer des morceaux de trace. */

const same = (a: LonLat, b: LonLat) => a[0] === b[0] && a[1] === b[1]

/** Quatre côtés à peu près égaux : le cercle passe par le départ, et part dans la direction donnée. */
export function circuit(from: LonLat, metres: number, bearing: number): LonLat[] {
  // Carré inscrit de périmètre 4√2 r ; les chemins font environ 30 % de plus que la ligne droite.
  const r = metres / (4 * Math.SQRT2 * 1.3)
  const centre = offset(from, r, bearing)
  return [-90, 0, 90].map((turn) => offset(centre, r, bearing + turn))
}

/** Retire les culs-de-sac : là où l'on va jusqu'à un point de passage pour revenir aussitôt sur ses pas. `keep` : étapes voulues. */
export function trimSpurs(legs: LonLat[][], keep = new Set<number>()): LonLat[][] {
  const out = legs.map((l) => [...l])
  for (let i = 0; i + 1 < out.length; i++) {
    if (keep.has(i)) continue
    const [a, b] = [out[i], out[i + 1]]
    while (a.length > 2 && b.length > 2 && same(a.at(-2)!, b[1])) (a.pop(), b.shift())
  }
  return out
}

const pieces = (track: LonLat[]) => {
  const all = new Map<string, { metres: number; times: number }>()
  for (let i = 1; i < track.length; i++) {
    const id = [track[i - 1], track[i]].map((p) => p.map((v) => v.toFixed(5)).join()).sort().join('|')
    const old = all.get(id)
    if (old) old.times++
    else all.set(id, { metres: distance(track[i - 1], track[i]), times: 1 })
  }
  return all
}
/** Part de la trace parcourue une nouvelle fois : 0 pour une vraie boucle, 0,5 pour un aller-retour. */
export function repeated(track: LonLat[]): number {
  let [again, total] = [0, 0]
  for (const { metres, times } of pieces(track).values()) (again += metres * (times - 1), total += metres * times)
  return total ? again / total : 0
}
/** Une trace est comparée à toutes les autres : on ne la découpe qu'une fois. L'oublier libère ses morceaux. */
const cut = new WeakMap<LonLat[], ReturnType<typeof pieces>>()
function piecesOnce(track: LonLat[]) {
  const known = cut.get(track) ?? pieces(track)
  cut.set(track, known)
  return known
}
/** Part de `a` qui se trouve aussi dans `b`. */
export function common(a: LonLat[], b: LonLat[]): number {
  const other = piecesOnce(b)
  let [shared, total] = [0, 0]
  for (const [id, { metres }] of piecesOnce(a)) (total += metres, other.has(id) && (shared += metres))
  return total ? shared / total : 0
}

export const joined = (legs: LonLat[][]) => legs.flatMap((l, i) => (i ? l.slice(1) : l))

export const fresh = (track: LonLat[], seen: LonLat[][] = []) => seen.every((s) => common(track, s) < 0.7)

/** Trace modifiable : un point par étape, reliés par les chemins déjà trouvés. */
export function toPlan(legs: LonLat[][], mode: Mode): Pick<Proposal, 'plan' | 'routes' | 'track'> {
  const light = legs.map((l) => simplify(l, 1))
  const points = [light[0][0], ...light.map((l) => l.at(-1)!)]
  return {
    plan: { points, modes: light.map(() => mode) },
    routes: light.map((l, i) => [routeKey(points[i], points[i + 1], mode), l]),
    track: joined(light),
  }
}
