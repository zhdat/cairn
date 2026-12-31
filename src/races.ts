import { distance, length, type LonLat } from './geo'
import { SOURCES, type Parcours, type Whole } from './parcours'

/** Parcours de trail qui existent déjà (OpenStreetMap, Geotrek), à proposer dans la création automatique. */

export type Race = { name: string; by: string; closed: boolean; track: LonLat[]; /** Mètres entre le départ demandé et celui du parcours. */ away: number }
/** Une boucle dont les bouts sont plus loin l'un de l'autre n'en est pas une. */
const SHUT = 150
/** Sans voiture, distance (m) acceptée jusqu'au parcours. */
export const WALK_IN = 3000

const ask = async <T>(id: string, signal: AbortSignal): Promise<T> => {
  const res = await fetch(`/api/parcours/${id}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) })
  if (!res.ok) throw new Error(`Parcours : HTTP ${res.status}`)
  return res.json()
}
/** Une source en panne ne prive que de ses parcours. */
async function orNone<T>(run: Promise<T>, none: T, signal: AbortSignal): Promise<T> {
  try {
    return await run
  } catch (e) {
    signal.throwIfAborted()
    console.error(e)
    return none
  }
}

const ends = ({ lines }: Parcours) => [lines[0][0], lines.at(-1)!.at(-1)!]
/** Longueur annoncée, sinon mesurée sur le tracé allégé. */
const metresOf = (p: Parcours) => (p.km ? p.km * 1000 : p.lines.reduce((s, l) => s + length(l), 0))

/**
 * Parcours à essayer, les plus proches de la longueur voulue d'abord. `from` : départ à pied ; `inReach` : à portée de voiture.
 * `metres` : longueur voulue, aller seul s'il faut revenir par le même chemin.
 */
export function likely(all: Parcours[], { from, inReach, metres, spread }: { from: LonLat; inReach: ((p: LonLat) => boolean) | null; metres: number; spread: number }, random = Math.random): Parcours[] {
  return all
    .filter((p) => p.kind === 'trail' && p.lines.length > 0)
    .filter((p) => (inReach ? ends(p).some(inReach) : p.lines.some((l) => l.some((q) => distance(q, from) < WALK_IN))))
    .map((p) => ({ p, gap: Math.abs(Math.log(metresOf(p) / metres)) }))
    .filter((x) => x.gap < spread)
    // Un peu de hasard : la même demande ne redonne pas toujours les mêmes.
    .map((x) => ({ ...x, rank: x.gap + random() * spread * 0.3 }))
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.p)
}

/** Trace prête à suivre depuis le départ demandé ; null si elle ne convient pas. `walk` : départ à pied, une boucle se prend alors au plus près. */
export function toRace({ name, points, partial }: Whole, by: string, loop: boolean, from: LonLat, walk: boolean): Race | null {
  if (partial || points.length < 5) return null
  const closed = distance(points[0], points.at(-1)!) < SHUT
  if (closed !== loop) return null
  let track: LonLat[] = points
  if (walk && closed) {
    const near = points.reduce((best, p, i) => (distance(p, from) < distance(points[best], from) ? i : best), 0)
    track = near ? [...points.slice(near), ...points.slice(0, near + 1)] : points
  } else if (walk && distance(points.at(-1)!, from) < distance(points[0], from)) track = points.toReversed()
  const away = distance(track[0], from)
  return walk && away > WALK_IN ? null : { name, by, closed, track, away }
}

export async function racesNear(where: { from: LonLat; inReach: ((p: LonLat) => boolean) | null; metres: number; spread: number }, loop: boolean, max: number, signal: AbortSignal): Promise<Race[]> {
  const lists = await Promise.all(['trails', ...SOURCES].map((id) => orNone(ask<Parcours[]>(id, signal), [], signal)))
  const found = await Promise.all(likely(lists.flat(), where).slice(0, max).map(async (p) => {
    const whole = await orNone(ask<Whole>(p.id, signal), null, signal)
    return whole && toRace(whole, p.by, loop, where.from, !where.inReach)
  }))
  return found.filter((r) => r !== null)
}
