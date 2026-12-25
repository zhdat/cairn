/** Position du soleil et ombres portées par le relief. Tout est calculé, rien n'est lu sur les images. */
export type Sun = { /** Degrés depuis le nord, vers l'est. */ azimuth: number; /** Degrés au-dessus de l'horizon. */ altitude: number }

const RAD = Math.PI / 180

/** Précision : une fraction de degré, bien assez pour des ombres. `time` en millisecondes UTC. */
export function sunAt(time: number, lon: number, lat: number): Sun {
  const days = time / 86_400_000 - 10957.5
  const anomaly = (357.5291 + 0.98560028 * days) * RAD
  const center = (1.9148 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD
  const ecliptic = anomaly + center + (102.9372 + 180) * RAD
  const tilt = 23.4397 * RAD
  const declination = Math.asin(Math.sin(tilt) * Math.sin(ecliptic))
  const ascension = Math.atan2(Math.sin(ecliptic) * Math.cos(tilt), Math.cos(ecliptic))
  const hour = (280.16 + 360.9856235 * days + lon) * RAD - ascension
  const phi = lat * RAD
  return {
    azimuth: (Math.atan2(Math.sin(hour), Math.cos(hour) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi)) / RAD + 540) % 360,
    altitude: Math.asin(Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hour)) / RAD,
  }
}

const PARIS = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'medium' })
/** Instant UTC (ms) d'un jour AAAA-MM-JJ et d'une minute de la journée, à l'heure française. */
export function parisTime(day: string, minute: number): number {
  const asked = Date.parse(`${day}T00:00:00Z`) + minute * 60_000
  // L'heure affichée à Paris donne le décalage, d'été ou d'hiver.
  const shown = Date.parse(`${PARIS.format(asked - 3600_000).replace(' ', 'T')}Z`)
  return asked - (shown - (asked - 3600_000))
}

/** En dessous, les ombres couvrent presque tout et le calcul ne vaut plus rien. */
const LOWEST_SUN = 3
export const STEP = 15
/** Premier et dernier quart d'heure (minutes depuis minuit) où le soleil est assez haut. */
export function daylight(day: string, lon: number, lat: number): [number, number] {
  const up: number[] = []
  for (let m = 0; m < 1440; m += STEP) if (sunAt(parisTime(day, m), lon, lat).altitude >= LOWEST_SUN) up.push(m)
  return [up[0], up[up.length - 1]]
}

/** Carré d'altitudes, du nord au sud, en mètres Web Mercator. */
export type Heights = { z: Float32Array; size: number; west: number; north: number; cell: number }

/** Altitude entre les mailles ; -Infinity hors du carré ou sans donnée. */
function height({ z, size, west, north, cell }: Heights, x: number, y: number): number {
  const c = (x - west) / cell - 0.5
  const r = (north - y) / cell - 0.5
  const c0 = Math.floor(c)
  const r0 = Math.floor(r)
  if (c0 < 0 || r0 < 0 || c0 + 1 >= size || r0 + 1 >= size) return -Infinity
  const i = r0 * size + c0
  const [a, b, d, e] = [z[i], z[i + 1], z[i + size], z[i + size + 1]]
  if (!(a > -100 && b > -100 && d > -100 && e > -100)) return -Infinity
  const u = c - c0
  const v = r - r0
  return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v
}

/** Aucun relief ne dépasse le mont Blanc : un rayon plus haut est libre. */
const TOP = 4820
/** Largeur (en tangente) du passage de l'ombre à la lumière. */
const SOFT = 0.02
const smooth = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/**
 * Part de soleil direct (0 à 1) au point (x, y). Chaque relief sert jusqu'à sa portée (mètres projetés), du plus fin au plus lointain.
 * Le changement dépend de la distance seule : deux tuiles voisines s'accordent donc à leur bord.
 */
export type Reach = { map: Heights; to: number }
export function lit(maps: Reach[], scale: number, sun: Sun, x: number, y: number): number {
  const rise = Math.tan(sun.altitude * RAD) * scale
  const [dx, dy] = [Math.sin(sun.azimuth * RAD), Math.cos(sun.azimuth * RAD)]
  const from = height(maps[0].map, x, y)
  if (from === -Infinity) return 1
  let clear = SOFT
  for (let d = 2 * maps[0].map.cell, k = 0; ; ) {
    while (k < maps.length && d >= maps[k].to) k++
    if (k === maps.length) break
    const { map } = maps[k]
    const ray = from + rise * d
    if (ray > TOP) break
    const z = height(map, x + dx * d, y + dy * d)
    clear = Math.min(clear, (ray - z) / (d * scale))
    if (clear < -SOFT) return 0
    d += Math.max(map.cell * (k ? 0.7 : 1), d * 0.03)
  }
  return smooth(-SOFT, SOFT, clear)
}

/** Distances (m réels) où l'on compare un point à ses alentours : ravine, couloir, vallon. */
const AROUND = [12, 45, 160]

/**
 * Creux (négatif) ou crête (positif) en chaque maille, entre -1 et 1 : écart à l'altitude moyenne alentour, à plusieurs distances.
 * Une pente régulière vaut 0, quelle que soit sa raideur. `metres` : taille réelle d'une maille.
 */
export function sculpt({ z, size }: Heights, margin: number, metres: number): Float32Array {
  const n = size - 2 * margin
  const out = new Float32Array(n * n)
  // Sommes cumulées : le coût ne dépend pas de la distance. `count` écarte les mailles sans donnée.
  const wide = size + 1
  const sum = new Float64Array(wide * wide)
  const count = new Int32Array(wide * wide)
  for (let r = 0; r < size; r++)
    for (let c = 0, row = 0, known = 0; c < size; c++) {
      const v = z[r * size + c]
      if (v > -100) (row += v, known++)
      const i = (r + 1) * wide + c + 1
      sum[i] = sum[i - wide] + row
      count[i] = count[i - wide] + known
    }
  // Vu de loin, les petites distances tiennent dans une maille ; de tout près, les grandes sortent du carré.
  const radii = AROUND.map((m) => Math.round(m / metres)).filter((k) => k >= 1 && k <= margin)
  for (const k of radii)
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const [y, x] = [r + margin, c + margin]
        const v = z[y * size + x]
        if (!(v > -100)) continue
        const [a, b] = [(y - k) * wide, (y + k + 1) * wide]
        const [w, e] = [x - k, x + k + 1]
        const all = count[b + e] - count[a + e] - count[b + w] + count[a + w]
        const mean = (sum[b + e] - sum[a + e] - sum[b + w] + sum[a + w]) / all
        out[r * n + c] += Math.tanh((v - mean) / (k * metres * 0.18)) / AROUND.length
      }
  return out
}

const SHADOW = [22, 32, 54]
const GLOW = [255, 206, 156]

/** Voile à poser sur l'image : bleu à l'ombre, chaud sur les faces éclairées quand le soleil est bas. `near` déborde de `margin` mailles. */
export function shadeTile(near: Heights, further: Reach[], margin: number, scale: number, sun: Sun): Uint8ClampedArray<ArrayBuffer> {
  const { z, size, west, north, cell } = near
  const n = size - 2 * margin
  const out = new Uint8ClampedArray(n * n * 4)
  // Une maille de moins : l'interpolation lit aussi la suivante.
  const maps = [{ map: near, to: (margin - 1) * cell }, ...further]
  const [a, h] = [sun.altitude * RAD, sun.azimuth * RAD]
  const [sx, sy, sz] = [Math.sin(h) * Math.cos(a), Math.cos(h) * Math.cos(a), Math.sin(a)]
  const form = sculpt(near, margin, cell * scale)
  const warmth = 0.2 * (1 - smooth(5, 28, sun.altitude))
  for (let r = 0, o = 0; r < n; r++)
    for (let c = 0; c < n; c++, o += 4) {
      const i = (r + margin) * size + c + margin
      if (!(z[i] > -100)) continue
      const gx = (z[i + 1] - z[i - 1]) / (2 * cell * scale)
      const gy = (z[i - size] - z[i + size]) / (2 * cell * scale)
      const facing = (sz - gx * sx - gy * sy) / Math.hypot(gx, gy, 1)
      const direct = facing <= 0 ? 0 : lit(maps, scale, sun, west + (c + margin + 0.5) * cell, north - (r + margin + 0.5) * cell)
      // La lumière du ciel entre mal dans les creux, au soleil comme à l'ombre. Les crêtes ne s'éclaircissent qu'au soleil, et peu :
      // une arête rocheuse ne doit pas paraître enneigée.
      const shape = form[r * n + c]
      const dark = 0.6 * (1 - direct * smooth(-0.05, 0.6, facing)) + 0.32 * Math.max(0, -shape)
      const warm = direct * smooth(0, 0.7, facing) * (warmth + 0.14 * Math.max(0, shape))
      const all = dark + warm
      if (!(all > 0)) continue
      for (let k = 0; k < 3; k++) out[o + k] = (SHADOW[k] * dark + GLOW[k] * warm) / all
      out[o + 3] = 255 * all
    }
  return out
}
