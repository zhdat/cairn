import { offset } from './areas'
import { distance, length, type LonLat } from './geo'

/** Lieux par lesquels on veut passer : dans quel ordre, et avec quels détours pour remplir la demande. */

export type Via = { name: string; at: LonLat }
export const MOST_VIA = 3
/** Écart (m) entre un lieu demandé et le chemin qui en est le plus proche : au-delà, on n'y passe pas vraiment. */
export const REACH = 250
/** Les chemins font environ un tiers de plus que la ligne droite. */
const WINDING = 1.35

export const centre = (all: { at: LonLat }[]): LonLat => [0, 1].map((k) => all.reduce((s, v) => s + v.at[k], 0) / all.length) as LonLat
export const names = (via: Via[]) => via.map((v) => v.name).join(', ').replace(/, ([^,]*)$/, ' et $1')

export function orders<T>(all: T[]): T[][] {
  return all.length < 2 ? [all] : all.flatMap((x, i) => orders(all.filter((_, j) => j !== i)).map((rest) => [x, ...rest]))
}

export type Stop = { at: LonLat; /** Intérêt. */ weight: number }
/** Longueur estimée sur les chemins, retour compris. */
export const rough = (door: LonLat, path: { at: LonLat }[], loop: boolean) => {
  const there = length([door, ...path.map((p) => p.at), ...(loop ? [door] : [])])
  return there * WINDING * (loop ? 1 : 2)
}

/**
 * Suites de lieux depuis `door` : tous ceux de `via`, et jusqu'à deux d'`extras` pour approcher `metres`. Les plus prometteuses d'abord.
 * `away` : ce qui éloigne une suite de la demande, en plus de sa longueur (relief).
 */
export function tours<T extends Stop>(door: LonLat, via: T[], extras: T[], metres: number, loop: boolean, max: number, away: (path: T[], metres: number) => number = () => 0): T[][] {
  const far = (path: T[]) => rough(door, path, loop)
  const bases = orders(via).sort((a, b) => far(a) - far(b)).slice(0, 2)
  /** Au meilleur endroit de la suite. */
  const insert = (path: T[], x: T) =>
    Array.from({ length: path.length + 1 }, (_, i) => path.toSpliced(i, 0, x)).reduce((a, b) => (far(b) < far(a) ? b : a))
  const out = bases.flatMap((base) => {
    if (far(base) > metres * 0.95) return [base]
    const one = extras.map((x) => insert(base, x))
    const two = one.filter((p) => far(p) < metres * 0.8).flatMap((p) => extras.filter((x) => !p.includes(x)).map((x) => insert(p, x)))
    return [base, ...one, ...two]
  })
  const value = (path: T[]) => 2 * Math.abs(Math.log(far(path) / metres)) - 0.3 * path.reduce((s, x) => s + (via.includes(x) ? 0 : x.weight), 0) + away(path, far(path))
  const uses = new Map<T, number>()
  const done = new Set<string>()
  const kept: T[][] = []
  for (const { path } of out.map((path) => ({ path, rank: value(path) })).sort((a, b) => a.rank - b.rank)) {
    if (kept.length >= max) break
    const own = path.filter((x) => !via.includes(x))
    const id = path.map((x) => x.at.join()).join('|')
    // Pas toujours le même détour.
    if (done.has(id) || own.some((x) => (uses.get(x) ?? 0) >= 3)) continue
    done.add(id)
    for (const x of own) uses.set(x, (uses.get(x) ?? 0) + 1)
    kept.push(path)
  }
  return kept
}

/** Points au jugé autour d'un lieu, là où rien de remarquable n'est connu. */
export const ring = (at: LonLat, metres: number, count = 8, first = 0) => Array.from({ length: count }, (_, i) => offset(at, metres, first + (i * 360) / count))

/** Distance (m) de la trace à un lieu, sommets de la ligne compris entre deux points. */
export function gapTo(track: LonLat[], at: LonLat): number {
  const k = Math.cos((at[1] * Math.PI) / 180)
  const flat = (p: LonLat) => [(p[0] - at[0]) * k * 111_320, (p[1] - at[1]) * 111_320]
  let best = track.length ? distance(track[0], at) : Infinity
  for (let i = 1; i < track.length; i++) {
    const [[ax, ay], [bx, by]] = [flat(track[i - 1]), flat(track[i])]
    const [ux, uy] = [bx - ax, by - ay]
    const t = Math.max(0, Math.min(1, -(ax * ux + ay * uy) / (ux * ux + uy * uy || 1)))
    best = Math.min(best, Math.hypot(ax + t * ux, ay + t * uy))
  }
  return best
}
/** Un lieu frôlé sans y passer doit se dire. */
export const missed = (track: LonLat[], via: Via[]) =>
  via.flatMap((v) => {
    const metres = gapTo(track, v.at)
    return metres > 60 ? [`Passe à ${Math.round(metres / 10) * 10} m de ${v.name} : aucun chemin connu n'y mène.`] : []
  })
