import { climb, densify, distance, simplify, type LonLat, type Sample } from './geo'
import type { Recorded } from './gpx'
import { times } from './schedule'
import { duration, standard, type Sport } from './sport'

/** Retour de sortie : ce que la montre a enregistré, face à l'estimation de Cairn pour le même parcours. */
const HOUR = 3600_000
/** Rester deux minutes dans un rayon de 20 m, c'est une pause : le GPS bouge toujours un peu, et à ski on monte lentement. */
const STILL = 20
const PAUSE = 2 * 60_000

/** Temps d'arrêt (ms). */
export function pauses(points: Recorded[]): number {
  let total = 0
  for (let i = 0; i < points.length - 1; ) {
    let j = i
    while (j + 1 < points.length && distance(points[i].at, points[j + 1].at) < STILL) j++
    // Montre en pause automatique : un long trou sans avancer compte aussi.
    const spent = points[j].time - points[i].time
    if (spent >= PAUSE) total += spent
    i = spent >= PAUSE ? j : i + 1
  }
  return total
}

/** Points nettoyés du bruit du GPS, à mesurer comme une trace dessinée. */
export const cleaned = (points: Recorded[]) => densify(simplify(points.map((p) => p.at), 5))

export type Review = { real: Times; expected: Times; /** Temps réel sur temps standard, sans pause. */ ratio: number; hours: number; start: number }
type Times = { moving: number; paused: number; top: number }

/** `line` : la même trace, avec ses altitudes. Null si elles manquent. Durées en ms ; `top` : du départ au point haut. */
export function review(points: Recorded[], line: Sample[], sport: Sport): Review | null {
  const at = times(line, sport)
  if (!at) return null
  const { up, down } = climb(line.flatMap((p) => (p.ele === null ? [] : [p.ele])))
  const metres = line.at(-1)!.d
  const high = line.reduce((best, p, i) => ((p.ele ?? -Infinity) > (line[best].ele ?? -Infinity) ? i : best), 0)
  const summit: LonLat = [line[high].lon, line[high].lat]
  const near = points.reduce((best, p) => (distance(p.at, summit) < distance(best.at, summit) ? p : best))
  const total = points.at(-1)!.time - points[0].time
  const paused = pauses(points)
  const moving = total - paused
  const guess = duration(sport, metres, up, down) * HOUR
  return {
    real: { moving, paused, top: near.time - points[0].time },
    expected: { moving: guess, paused: at.at(-1)! - guess, top: at[high] },
    ratio: moving / HOUR / standard(sport, metres, up, down),
    hours: moving / HOUR,
    start: points[0].time,
  }
}
