export type LonLat = [lon: number, lat: number]
/** Point de la trace rééchantillonnée. `ele` vaut null si l'altitude est inconnue. */
export type Sample = { lon: number; lat: number; d: number; ele: number | null }

const R = 6371008.8
const rad = Math.PI / 180

export function distance(a: LonLat, b: LonLat): number {
  const s =
    Math.sin(((b[1] - a[1]) * rad) / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(((b[0] - a[0]) * rad) / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

export function length(points: LonLat[]): number {
  let total = 0
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i])
  return total
}

/** Ajoute des points intermédiaires (environ tous les 20 m) en conservant les points d'origine. */
export function densify(points: LonLat[], step = Math.max(20, length(points) / 4000)): Omit<Sample, 'ele'>[] {
  if (!points.length) return []
  const out = [{ lon: points[0][0], lat: points[0][1], d: 0 }]
  let d = 0
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1], points[i]]
    const leg = distance(a, b)
    const n = Math.max(1, Math.ceil(leg / step))
    for (let k = 1; k <= n; k++) {
      const t = k / n
      out.push({ lon: a[0] + (b[0] - a[0]) * t, lat: a[1] + (b[1] - a[1]) * t, d: d + leg * t })
    }
    d += leg
  }
  return out
}

/** Dénivelés cumulés ; les oscillations sous `threshold` mètres (bruit du relief) sont ignorées. */
export function climb(eles: number[], threshold = 5): { up: number; down: number } {
  let up = 0
  let down = 0
  if (!eles.length) return { up, down }
  let pivot = eles[0]
  let lo = eles[0]
  let hi = eles[0]
  let dir = 0
  for (const e of eles) {
    if (dir === 0) {
      lo = Math.min(lo, e)
      hi = Math.max(hi, e)
      if (e - lo >= threshold) [dir, pivot, hi] = [1, lo, e]
      else if (hi - e >= threshold) [dir, pivot, lo] = [-1, hi, e]
    } else if (dir === 1) {
      if (e > hi) hi = e
      else if (hi - e >= threshold) {
        up += hi - pivot
        ;[dir, pivot, lo] = [-1, hi, e]
      }
    } else {
      if (e < lo) lo = e
      else if (e - lo >= threshold) {
        down += pivot - lo
        ;[dir, pivot, hi] = [1, lo, e]
      }
    }
  }
  if (dir === 1) up += hi - pivot
  if (dir === -1) down += pivot - lo
  return { up, down }
}

/** Pente de la trace (%), lissée sur environ `window` mètres autour de chaque point. */
export function gradients(samples: Sample[], window = 100): (number | null)[] {
  let a = 0
  let b = 0
  const last = samples.length - 1
  return samples.map((s) => {
    while (a < last && samples[a].d < s.d - window / 2) a++
    while (b < last && samples[b].d < s.d + window / 2) b++
    const [p, q] = [samples[a], samples[b]]
    if (p.ele === null || q.ele === null || q.d - p.d < 1) return null
    return ((q.ele - p.ele) / (q.d - p.d)) * 100
  })
}

/** Douglas-Peucker : allège une trace importée sans s'en écarter de plus de `tolerance` mètres. */
export function simplify(points: LonLat[], tolerance = 2): LonLat[] {
  if (points.length < 3) return points
  const k = Math.cos(points[0][1] * rad)
  const xy = points.map(([lon, lat]) => [lon * rad * R * k, lat * rad * R])
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [i, j] = stack.pop()!
    const [ax, ay] = xy[i]
    const [dx, dy] = [xy[j][0] - ax, xy[j][1] - ay]
    const l2 = dx * dx + dy * dy
    let max = tolerance
    let at = -1
    for (let m = i + 1; m < j; m++) {
      const [px, py] = [xy[m][0] - ax, xy[m][1] - ay]
      const t = l2 ? Math.min(1, Math.max(0, (px * dx + py * dy) / l2)) : 0
      const dist = Math.hypot(px - t * dx, py - t * dy)
      if (dist > max) [max, at] = [dist, m]
    }
    if (at > 0) {
      keep[at] = 1
      stack.push([i, at], [at, j])
    }
  }
  return points.filter((_, i) => keep[i])
}

/** Allège une trace en gardant les points d'indices `cuts` ; `at` donne leur nouvelle place. */
export function cutSimplify(points: LonLat[], cuts: number[], tolerance = 2): { points: LonLat[]; at: Map<number, number> } {
  const ends = [...new Set([0, ...cuts, points.length - 1])].sort((a, b) => a - b)
  const out = points.slice(0, 1)
  const at = new Map([[0, 0]])
  for (let i = 1; i < ends.length; i++) {
    out.push(...simplify(points.slice(ends[i - 1], ends[i] + 1), tolerance).slice(1))
    at.set(ends[i], out.length - 1)
  }
  return { points: out, at }
}
