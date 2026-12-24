import { distance, type LonLat } from './geo'

type Point = { lon: number; lat: number; d: number }
/** Endroit possible sur la trace : indice du point, et distance (m) qui en sépare. */
export type Spot = { i: number; away: number }

/** Au-delà, on n'est plus « sur » la trace : on ne dit pas ce qui vient ensuite. */
export const LOST = 300

/** Endroits de la trace proches d'une position : plusieurs quand elle repasse par là (aller-retour, boucle). */
export function spotsNear(line: Point[], at: LonLat): Spot[] {
  const away = line.map((p) => distance([p.lon, p.lat], at))
  const limit = away.reduce((a, b) => Math.min(a, b), Infinity) + 30
  const out: Spot[] = []
  let last = -Infinity
  away.forEach((a, i) => {
    if (a > limit) return
    const spot = out.at(-1)
    if (spot && line[i].d - last <= 200) {
      if (a < spot.away) Object.assign(spot, { i, away: a })
    } else out.push({ i, away: a })
    last = line[i].d
  })
  return out
}

/** Le premier endroit qui ne fait pas revenir en arrière. `reached` : distance déjà atteinte sur la trace. */
export const follow = (line: Point[], spots: Spot[], reached: number): Spot | undefined =>
  spots.find((s) => line[s.i].d >= reached - 150) ?? spots.at(-1)

/** Passage où l'on se trouve (à `margin` mètres près, le GPS étant imprécis), et le suivant. */
export function around<P extends { from: number; to: number }>(line: Point[], passages: P[], i: number, margin: number) {
  const d = line[i].d
  const inside = passages.find((p) => p.from <= i && p.to >= i)
  const here = inside ?? passages.find((p) => line[p.from].d <= d + margin && line[p.to].d >= d - margin)
  const next = passages.find((p) => p !== here && p.from > i)
  return { here, next, gap: next ? line[next.from].d - d : 0 }
}
