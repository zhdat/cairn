import { around, inside, layer, middle, polygonsOf, type Feature } from './areas'
import { distance, type LonLat } from './geo'
import { CANOPY, download, gently, LIDAR, lonLat, mercator } from './terrain'

/**
 * Où planter la tente, à côté d'un arrêt au bord du sentier. Le LiDAR HD de l'IGN donne le sol et la hauteur de la végétation au mètre
 * près : on y cherche des carrés plats, réguliers et dégagés, un par tente, puis on écarte l'eau, les chemins, les bâtiments et les cultures.
 * Il ne voit ni les cailloux, ni l'humidité, ni la clôture : la place se confirme sur le terrain.
 */
export type Camp = { at: LonLat; /** Mètres depuis le sentier, à vol d'oiseau. */ metres: number; /** Direction depuis le sentier. */ side: string; /** Pente moyenne (%). */ slope: number; tents: number }

/** Rayon de recherche (m) autour de l'arrêt, et côté de la grille en mailles de 1 m. */
const REACH = 150
export const SIDE = 2 * REACH
/** Côté (m) de l'emplacement d'une tente de deux ou trois places, avec de quoi en faire le tour. */
export const PITCH = 4
const MAX_SLOPE = 8
/** Creux ou bosse tolérés (m) par rapport à un sol parfaitement plan. */
const MAX_BUMP = 0.12
/** Au-dessus (m), ce n'est plus de l'herbe : buissons, arbres, blocs. */
const MAX_PLANT = 0.4
/** Les tentes d'un groupe tiennent dans ce rayon (m). */
const GROUP = 25

export type Pitch = { /** Centre, en mailles. */ c: number; r: number; slope: number }

/** Tous les emplacements plats et dégagés. `ground`, `plants` : `size` × `size` mailles de 1 m, du nord au sud. */
export function pitches(ground: Float32Array, plants: Float32Array, size = SIDE): Pitch[] {
  const out: Pitch[] = []
  const half = PITCH / 2
  const n = (PITCH + 1) ** 2
  // Somme des carrés des écarts au centre : la même pour tous les carrés.
  const spread = (PITCH + 1) * 2 * Array.from({ length: half }, (_, i) => (i + 1) ** 2).reduce((a, b) => a + b, 0)
  for (let r = half; r < size - half; r += 2)
    next: for (let c = half; c < size - half; c += 2) {
      let [sum, east, south] = [0, 0, 0]
      for (let y = -half; y <= half; y++)
        for (let x = -half; x <= half; x++) {
          const i = (r + y) * size + c + x
          const z = ground[i]
          // Une mesure absente ne vaut pas un sol dégagé.
          if (!(z > -1000) || !(plants[i] > -50) || plants[i] > MAX_PLANT) continue next
          sum += z
          east += x * z
          south += y * z
        }
      const [mean, gx, gy] = [sum / n, east / spread, south / spread]
      const slope = 100 * Math.hypot(gx, gy)
      if (slope > MAX_SLOPE) continue
      for (let y = -half; y <= half; y++)
        for (let x = -half; x <= half; x++) if (Math.abs(ground[(r + y) * size + c + x] - mean - gx * x - gy * y) > MAX_BUMP) continue next
      out.push({ c, r, slope })
    }
  return out
}

/** Vrai si l'on peut marcher tout droit de l'arrêt (le centre) à la tente sans franchir de ressaut ni de pente trop raide. */
export function walkable(ground: Float32Array, { c, r }: { c: number; r: number }, size = SIDE): boolean {
  const mid = size / 2
  const steps = Math.ceil(Math.hypot(c - mid, r - mid) / 5)
  let before = ground[mid * size + mid]
  for (let k = 1; k <= steps; k++) {
    const z = ground[Math.round(mid + ((r - mid) * k) / steps) * size + Math.round(mid + ((c - mid) * k) / steps)]
    if (!(Math.abs(z - before) <= 3)) return false
    before = z
  }
  return true
}

/** Le meilleur groupe de `tents` emplacements voisins : plats, et pas trop loin de l'arrêt. */
export function group(all: Pitch[], tents: number, size = SIDE): Pitch[] | null {
  const mid = size / 2
  const cost = (p: Pitch) => p.slope / MAX_SLOPE + Math.hypot(p.c - mid, p.r - mid) / REACH
  const sorted = all.map((p) => ({ p, v: cost(p) })).sort((a, b) => a.v - b.v).map((x) => x.p)
  for (const seed of sorted) {
    const kept = [seed]
    for (const p of sorted) {
      if (kept.length >= tents) break
      // Un mètre entre deux emplacements, pour les haubans et le passage.
      if (Math.hypot(p.c - seed.c, p.r - seed.r) <= GROUP && kept.every((k) => Math.max(Math.abs(k.c - p.c), Math.abs(k.r - p.r)) > PITCH)) kept.push(p)
    }
    if (kept.length >= tents) return kept
  }
  return null
}

const linesOf = ({ geometry: g }: Feature): LonLat[][] =>
  g?.type === 'LineString' ? [g.coordinates as LonLat[]] : g?.type === 'MultiLineString' ? (g.coordinates as LonLat[][]) : polygonsOf(g).flat()
/** Distance (m) d'un point à une ligne brisée. */
export function toLine([lon, lat]: LonLat, line: LonLat[]): number {
  const k = Math.cos((lat * Math.PI) / 180)
  let best = Infinity
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = [(line[i - 1][0] - lon) * k, line[i - 1][1] - lat]
    const [dx, dy] = [(line[i][0] - lon) * k - ax, line[i][1] - lat - ay]
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy))
  }
  return best * 111_195
}

/** Ce qui rend un endroit plat impropre, et la distance (m) à garder. */
const AVOID: { type: string; metres(p: Record<string, unknown>): number | null }[] = [
  { type: 'BDTOPO_V3:surface_hydrographique', metres: () => 15 },
  { type: 'BDTOPO_V3:troncon_hydrographique', metres: (p) => (p.position_par_rapport_au_sol === '0' ? 15 : null) },
  // Un chemin est plat et dégagé, mais on n'y dort pas.
  { type: 'BDTOPO_V3:troncon_de_route', metres: (p) => (p.nature === 'Sentier' ? 5 : /^(Chemin|Route empierrée|Escalier)$/.test(String(p.nature)) ? 10 : 50) },
  { type: 'BDTOPO_V3:batiment', metres: () => 30 },
  { type: 'BDTOPO_V3:equipement_de_transport', metres: () => 20 },
  // Registre des cultures déclarées : seuls les alpages et les prairies permanentes (17 et 18) restent possibles.
  { type: 'RPG.LATEST:parcelles_graphiques', metres: (p) => (['17', '18'].includes(String(p.code_group)) ? null : 5) },
]

const SIDES = ['au nord', 'au nord-est', 'à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest']

/** Direction de `b` vue depuis `a`. */
export function sideOf(a: LonLat, b: LonLat): string {
  const turn = (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI
  return SIDES[Math.round((turn + 360) / 45) % 8]
}

/** Sol et végétation au mètre près autour d'un point ; null là où le LiDAR n'est pas encore publié. */
async function closeUp(at: LonLat, signal: AbortSignal) {
  const [x, y] = mercator(at)
  // Un mètre au sol est plus long en Web Mercator.
  const scale = 1 / Math.cos((at[1] * Math.PI) / 180)
  const half = REACH * scale
  const box: [number, number, number, number] = [x - half, y - half, x + half, y + half]
  const [ground, plants] = await Promise.all([LIDAR, CANOPY].map((l) => gently(() => download(l, box, signal, SIDE))))
  const missing = (all: Float32Array, low: number) => all.reduce((n, v) => n + Number(!(v > low)), 0) > all.length / 2
  if (missing(ground, -1000) || missing(plants, -50)) return null
  return { ground, plants, place: (p: { c: number; r: number }) => lonLat(x + (p.c + 0.5 - REACH) * scale, y - (p.r + 0.5 - REACH) * scale) }
}

/** Le meilleur endroit pour `tents` tentes autour de `stop` ; null s'il n'y en a pas, `unknown` là où le LiDAR n'est pas encore publié. `allowed` : règle à la place exacte. */
export async function campNear(stop: LonLat, tents: number, allowed: (at: LonLat) => boolean, signal: AbortSignal): Promise<Camp | null | 'unknown'> {
  const view = await closeUp(stop, signal)
  if (!view) return 'unknown'
  const { ground, plants, place } = view
  const flat = pitches(ground, plants).filter((p) => Math.hypot(p.c - REACH, p.r - REACH) <= REACH && walkable(ground, p))
  if (!group(flat, tents)) return null
  const avoid = (await Promise.all(AVOID.map(async ({ type, metres }) =>
    (await layer(type, around(stop, REACH + 50), signal, { whole: true })).flatMap((f) => {
      const keep = metres(f.properties)
      return keep === null ? [] : [{ keep, polygons: polygonsOf(f.geometry), lines: linesOf(f), at: f.geometry?.type === 'Point' ? middle(f.geometry) : null }]
    })))).flat()
  const fine = flat.filter((p) => {
    const at = place(p)
    return avoid.every((a) => !inside(at, a.polygons) && a.lines.every((l) => toLine(at, l) >= a.keep) && !(a.at && distance(at, a.at) < a.keep))
  })
  const kept = group(fine, tents)
  if (!kept) return null
  const mean = (f: (p: Pitch) => number) => kept.reduce((s, p) => s + f(p), 0) / kept.length
  // L'emplacement le plus au milieu : le centre du groupe pourrait tomber dans un buisson.
  const [c, r] = [mean((p) => p.c), mean((p) => p.r)]
  const best = kept.reduce((a, p) => (Math.hypot(p.c - c, p.r - r) < Math.hypot(a.c - c, a.r - r) ? p : a))
  if (!kept.every((p) => allowed(place(p)))) return null
  return { at: place(best), metres: distance(stop, place(best)), side: sideOf(stop, place(best)), slope: mean((p) => p.slope), tents }
}
