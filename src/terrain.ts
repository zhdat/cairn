import type { LonLat } from './geo'

/** Grille de relief IGN en Web Mercator : 10 m projetés, soit environ 7 m réels en montagne. */
export const CELL = 10
export const N = 256
export const SPAN = CELL * N
const EARTH = 6378137
const MAX_TILES = 90

/** Distance horizontale maximale à laquelle on cherche une pente raide au-dessus de la trace. */
export const REACH = 700
/** Angle minimal entre la zone de départ et la trace : en dessous, on suppose que l'avalanche s'arrête avant. */
export const RUNOUT = Math.tan((25 * Math.PI) / 180)
export const STEEP = 30
/** Seuils de raideur des méthodes de réduction. */
const CLASSES = [STEEP, 35, 40]
const RAYS = 64
/**
 * En deçà, une pente raide au-dessus fait partie de la pente où l'on se trouve : rayon qui correspond le mieux à ce que des experts
 * regardent au risque 3 (Schmudlach et al., 2018, repris par Degraeuwe et al., ISSW 2024).
 */
export const NEARBY = 70
/** Rayon de la pente à considérer pour l'indice de risque (Degraeuwe et al., 2024). */
const AROUND = 40

export const SECTORS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']
/** « N, NE, E » */
export const sectorNames = (s: number[]) => s.map((i) => SECTORS[i]).join(', ')
/** Secteur (0 = N, 1 = NE…) d'une direction en degrés. */
export const sector = (deg: number) => Math.round((((deg % 360) + 360) % 360) / 45) % 8

export const mercator = ([lon, lat]: LonLat): [number, number] => [
  (lon * Math.PI * EARTH) / 180,
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * EARTH,
]

export const lonLat = (x: number, y: number): LonLat => [
  (x / EARTH) * (180 / Math.PI),
  (Math.atan(Math.sinh(y / EARTH)) * 180) / Math.PI,
]

/** Colonnes vers l'est, lignes vers le nord. NaN = altitude inconnue. */
export class Grid {
  private tiles = new Map<string, Float32Array>()
  set(tx: number, ty: number, data: Float32Array) {
    this.tiles.set(`${tx},${ty}`, data)
  }
  at(c: number, r: number): number {
    const tx = Math.floor(c / N)
    const ty = Math.floor(r / N)
    if (tx !== this.tx || ty !== this.ty) {
      this.tx = tx
      this.ty = ty
      this.tile = this.tiles.get(`${tx},${ty}`)
    }
    const z = this.tile?.[(N - 1 - (r - ty * N)) * N + (c - tx * N)]
    return z === undefined || z <= -1000 ? NaN : z
  }
  private tx = NaN
  private ty = NaN
  private tile: Float32Array | undefined
}

/** Pente (degrés) et orientation du versant (degrés, 0 = nord) par la méthode de Horn. */
export function slopeAt(g: Grid, c: number, r: number, cell: number): { slope: number; aspect: number } {
  const nw = g.at(c - 1, r + 1)
  const n = g.at(c, r + 1)
  const ne = g.at(c + 1, r + 1)
  const w = g.at(c - 1, r)
  const e = g.at(c + 1, r)
  const sw = g.at(c - 1, r - 1)
  const s = g.at(c, r - 1)
  const se = g.at(c + 1, r - 1)
  const dx = (ne + 2 * e + se - nw - 2 * w - sw) / (8 * cell)
  const dy = (nw + 2 * n + ne - sw - 2 * s - se) / (8 * cell)
  return {
    slope: (Math.atan(Math.hypot(dx, dy)) * 180) / Math.PI,
    aspect: ((Math.atan2(-dx, -dy) * 180) / Math.PI + 360) % 360,
  }
}

export type Exposure = {
  /** Pente la plus raide à moins de 15 m environ ; null si le relief est inconnu. */
  slope: number | null
  aspect: number
  /** Pente la plus raide à moins de 15 m environ, pour chaque secteur (0 = aucune). */
  own: number[]
  /** Orientations (masque de secteurs) des pentes raides qui dominent ce point ; 0 = aucune trouvée. */
  above: number
  /** Raideur atteinte dans chaque secteur (0, 30, 35 ou 40) par celles qui sont proches (`NEARBY`) ou grandes (`WIDE`). */
  over: number[]
  /** Idem pour les autres : petites et à distance. Absent des sorties d'une ancienne version, où `over` les compte toutes. */
  far?: number[]
  /** Raideur (degrés) des pentes qui dominent : proches ou grandes, puis toutes ; 0 = aucune. Absent des sorties d'une ancienne version. */
  whole?: [number, number]
  /** Raideur dépassée par 15 % du terrain à moins de 40 m, et orientations (nombre de mailles de plus de 25° par secteur). */
  around?: { slope: number; faces: number[] } | null
  /** Altitude maximale de ces pentes ; null si aucune. */
  top: number | null
  /** Distance horizontale (m) de la plus proche de ces pentes ; null si aucune. */
  near: number | null
  /** Pente au point même, sans marge ; null si inconnue. */
  here: number | null
  /** Creux (m) en travers de la pente, à une vingtaine de mètres de part et d'autre : positif en couloir, négatif sur une arête. */
  hollow: number
  /** Surface raide d'un seul tenant autour du point (ha), comptée jusqu'à `WIDE`. */
  area: number
  /** Le relief manque dans une partie des alentours. */
  partial: boolean
  /** Forêt dense au point même ; null si la hauteur des arbres n'a pas pu être lue. Absent des sorties d'une ancienne version. */
  wood?: boolean | null
}

/** Au-delà, une pente raide est « grande » : inutile de la mesurer plus loin. */
export const WIDE = 3

/** Surface raide reliée aux mailles voisines du point. */
function steepArea(g: Grid, c0: number, r0: number, cell: number): number {
  const cap = Math.ceil((WIDE * 10_000) / (cell * cell))
  const seen = new Set<number>()
  const open: [number, number][] = []
  const visit = (c: number, r: number) => {
    // Numéro unique dans un carré de 4096 mailles centré sur le point.
    const id = (c - c0 + 2048) * 4096 + (r - r0 + 2048)
    if (seen.has(id) || !(slopeAt(g, c, r, cell).slope >= STEEP)) return
    seen.add(id)
    open.push([c, r])
  }
  for (let dc = -2; dc <= 2; dc++) for (let dr = -2; dr <= 2; dr++) if (dc * dc + dr * dr <= 5) visit(c0 + dc, r0 + dr)
  for (let i = 0; i < open.length && seen.size < cap; i++) {
    const [c, r] = open[i]
    visit(c + 1, r)
    visit(c - 1, r)
    visit(c, r + 1)
    visit(c, r - 1)
  }
  return Math.min(WIDE, (seen.size * cell * cell) / 10_000)
}

type Patch = { big: boolean }
const patches = new WeakMap<Grid, Map<string, Patch>>()

/** Pente raide d'un seul tenant, hors forêt dense, qui contient cette maille. Grande dans le doute, si le relief manque au bord. */
function patchOf(g: Grid, c: number, r: number, cell: number, woods?: Grid): Patch {
  let known = patches.get(g)
  if (!known) patches.set(g, (known = new Map()))
  const old = known.get(`${c},${r}`)
  if (old) return old
  const cap = Math.ceil((WIDE * 10_000) / (cell * cell))
  const patch = { big: false }
  const seen = new Set([`${c},${r}`])
  const open = [[c, r]]
  for (let i = 0; i < open.length && !patch.big; i++)
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, y] = [open[i][0] + dc, open[i][1] + dr]
      const id = `${x},${y}`
      if (seen.has(id)) continue
      const { slope } = slopeAt(g, x, y, cell)
      if (Number.isNaN(slope)) patch.big = true
      if (!(slope >= STEEP) || woods?.at(x, y) === 1) continue
      seen.add(id)
      open.push([x, y])
      if (seen.size >= cap) patch.big = true
    }
  for (const id of seen) known.set(id, patch)
  return patch
}

/** Terrain à moins de `AROUND` mètres ; null si une partie manque. */
function aroundAt(g: Grid, c0: number, r0: number, cell: number): Exposure['around'] {
  const reach = Math.round(AROUND / cell)
  const slopes: number[] = []
  const faces = new Array<number>(8).fill(0)
  for (let dc = -reach; dc <= reach; dc++)
    for (let dr = -reach; dr <= reach; dr++) {
      if (dc * dc + dr * dr > reach * reach) continue
      const s = slopeAt(g, c0 + dc, r0 + dr, cell)
      if (Number.isNaN(s.slope)) return null
      slopes.push(s.slope)
      if (s.slope > 25) faces[sector(s.aspect)]++
    }
  slopes.sort((a, b) => a - b)
  return { slope: slopes[Math.floor(0.85 * (slopes.length - 1))], faces }
}

/** Creux en travers de la pente au point donné. */
function hollowAt(g: Grid, c: number, r: number, aspect: number): number {
  const a = ((aspect + 90) * Math.PI) / 180
  const [dc, dr] = [Math.round(3 * Math.sin(a)), Math.round(3 * Math.cos(a))]
  const h = (g.at(c + dc, r + dr) + g.at(c - dc, r - dr)) / 2 - g.at(c, r)
  return Number.isNaN(h) ? 0 : h
}

/** `woods` : 1 en forêt dense, 0 ailleurs, NaN si inconnu. Aucun départ n'y est compté au-dessus du point. */
export function exposureAt(g: Grid, p: LonLat, woods?: Grid): Exposure {
  const [x, y] = mercator(p)
  const cell = CELL * Math.cos((p[1] * Math.PI) / 180)
  const c0 = Math.floor(x / CELL)
  const r0 = Math.floor(y / CELL)
  let slope = -1
  let aspect = 0
  let partial = false
  const own = new Array<number>(8).fill(0)
  for (let dc = -2; dc <= 2; dc++)
    for (let dr = -2; dr <= 2; dr++) {
      if (dc * dc + dr * dr > 5) continue
      const s = slopeAt(g, c0 + dc, r0 + dr, cell)
      if (Number.isNaN(s.slope)) partial = true
      else {
        own[sector(s.aspect)] = Math.max(own[sector(s.aspect)], s.slope)
        if (s.slope > slope) ({ slope, aspect } = s)
      }
    }

  // Rayons autour du point. Une pente raide compte si elle est tournée vers le point et si le
  // terrain reste sous la ligne d'énergie qui part d'elle (une crête intermédiaire la masque).
  let above = 0
  const hits = CLASSES.map(() => 0)
  const seen: { slope: number; to: number; d: number; patch: Patch }[] = []
  let top = -Infinity
  let near = Infinity
  const steps = Math.floor(REACH / cell)
  for (let k = 0; k < RAYS; k++) {
    const a = (k / RAYS) * 2 * Math.PI
    const [sx, sy] = [Math.sin(a), Math.cos(a)]
    const back = ((k / RAYS) * 360 + 180) % 360
    let line = g.at(c0, r0)
    for (let i = 1; i <= steps; i++) {
      const c = c0 + Math.round(sx * i)
      const r = r0 + Math.round(sy * i)
      const z = g.at(c, r)
      if (Number.isNaN(z) || Number.isNaN(line)) {
        partial = true
        break
      }
      const energy = z - i * cell * RUNOUT
      if (energy < line - 2) continue
      line = Math.max(line, energy)
      if (i < 3) continue // déjà compté comme pente traversée
      const s = slopeAt(g, c, r, cell)
      const off = Math.abs(((s.aspect - back + 540) % 360) - 180)
      if (s.slope >= STEEP && off <= 45 && woods?.at(c, r) !== 1) {
        CLASSES.forEach((c, k) => s.slope >= c && hits[k]++)
        top = Math.max(top, z)
        near = Math.min(near, i * cell)
        above |= 1 << sector(s.aspect)
        seen.push({ slope: s.slope, to: sector(s.aspect), d: i * cell, patch: patchOf(g, c, r, cell, woods) })
      }
    }
  }
  // Quelques cellules isolées sont du bruit (talus, rocher).
  const real = hits[0] >= 6
  const close = new Set(seen.filter((s) => s.patch.big || s.d <= NEARBY).map((s) => s.patch))
  /** Raideur par secteur ; une classe vue par moins de 6 mailles est du bruit. */
  const steepest = (kept: typeof seen) => {
    const out = new Array<number>(8).fill(0)
    const count = CLASSES.map((c) => kept.filter((s) => s.slope >= c).length)
    for (const s of kept) out[s.to] = Math.max(out[s.to], CLASSES.findLast((c, k) => s.slope >= c && count[k] >= 6) ?? 0)
    return out
  }
  const strong = steepest(seen.filter((s) => close.has(s.patch)))
  // Tout ce qui est vu, moins ce qui compte déjà : trop peu de mailles d'une grande face restent signalées, sans disparaître.
  const far = steepest(seen).map((slope, k) => (slope > strong[k] ? slope : 0))
  /** La sixième maille la plus raide : au-dessus, c'est peut-être du bruit. */
  const sixth = (kept: typeof seen) => kept.map((s) => s.slope).sort((a, b) => b - a)[5] ?? 0
  const center = slopeAt(g, c0, r0, cell)
  return {
    slope: slope < 0 ? null : slope, aspect, own, partial,
    above: real ? above : 0, over: strong, far, whole: [sixth(seen.filter((s) => close.has(s.patch))), sixth(seen)], top: real ? top : null, near: real ? near : null,
    here: Number.isNaN(center.slope) ? null : center.slope,
    hollow: hollowAt(g, c0, r0, center.aspect),
    around: aroundAt(g, c0, r0, cell),
    area: slope >= STEEP ? steepArea(g, c0, r0, cell) : 0,
    ...(woods && { wood: Number.isNaN(woods.at(c0, r0)) ? null : woods.at(c0, r0) === 1 }),
  }
}

// Le LiDAR HD colle nettement mieux à la carte des pentes de l'IGN que l'ancien relief,
// qui ne sert qu'à combler les zones sans LiDAR.
export const LIDAR = 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'
const OLDER = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES'

export async function relief(tx: number, ty: number): Promise<Float32Array> {
  const [x, y] = [tx * SPAN, ty * SPAN]
  const box: Box = [x, y, x + SPAN, y + SPAN]
  const z = await download(LIDAR, box)
  if (z.every((v) => v > -1000)) return z
  const older = await download(OLDER, box)
  return z.map((v, i) => (v > -1000 ? v : older[i]))
}

/** Altitudes de tout un secteur en un téléchargement, à une trentaine de mètres près : de quoi trier des parcours, pas les mesurer. */
export async function overview(at: LonLat, metres: number, signal: AbortSignal): Promise<(p: { lon: number; lat: number }) => number | null> {
  const [x, y] = mercator(at)
  const half = metres / Math.cos((at[1] * Math.PI) / 180)
  const size = 1024
  const cell = (2 * half) / size
  const z = await gently(() => download(OLDER, [x - half, y - half, x + half, y + half], signal, size))
  return ({ lon, lat }) => {
    const [px, py] = mercator([lon, lat])
    const [c, r] = [(px - x + half) / cell - 0.5, (y + half - py) / cell - 0.5]
    const [c0, r0] = [Math.floor(c), Math.floor(r)]
    if (c0 < 0 || r0 < 0 || c0 + 1 >= size || r0 + 1 >= size) return null
    const four = [z[r0 * size + c0], z[r0 * size + c0 + 1], z[(r0 + 1) * size + c0], z[(r0 + 1) * size + c0 + 1]]
    if (four.some((v) => !(v > -1000))) return null
    const [u, v] = [c - c0, r - r0]
    return (four[0] * (1 - u) + four[1] * u) * (1 - v) + (four[2] * (1 - u) + four[3] * u) * v
  }
}

const cache = new Map<string, Promise<Float32Array>>()

/** L'IGN refuse les rafales : six téléchargements à la fois, les suivants attendent. */
const waiting: (() => void)[] = []
let busy = 0
export async function gently<T>(run: () => Promise<T>): Promise<T> {
  if (busy >= 6) await new Promise<void>((go) => waiting.push(go))
  else busy++
  try {
    return await run()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else busy--
  }
}

/** Relief d'un carré de 2560 m projetés, partagé par l'analyse de la trace et la carte du risque. */
export function tile(tx: number, ty: number): Promise<Float32Array> {
  const key = `${tx},${ty}`
  let t = cache.get(key)
  if (!t) {
    t = gently(() => relief(tx, ty))
    cache.set(key, t)
    t.catch(() => cache.delete(key))
    if (cache.size > 300) cache.delete(cache.keys().next().value!)
  }
  return t
}

/** Hauteur des arbres mesurée par le LiDAR HD. */
export const CANOPY = 'IGNF_LIDAR-HD_MNH_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93'
/** Un arbre plus bas peut être enseveli ou plier sous la neige. */
const TREE = 5
/**
 * Part du sol couverte à partir de laquelle la forêt retient le manteau. Les études situent l'effet vers 50 à 60 % de couvert, sans
 * trouée de plus de 15 à 25 m ; des départs ont été observés à 68 % : on se place au-dessus.
 */
export const DENSE = 0.7
/** Aucune forêt dense plus haut dans nos massifs : inutile de télécharger. */
const TREELINE = 2500

/** 1 en forêt dense, 0 ailleurs. `heights` : 2 × 2 mesures par maille ; chaque maille est jugée avec ses voisines, sur 20 m environ. */
export function dense(heights: Float32Array): Float32Array {
  const count = new Uint8Array(N * N)
  for (let r = 0; r < 2 * N; r++)
    for (let c = 0; c < 2 * N; c++) if (heights[r * 2 * N + c] >= TREE) count[(r >> 1) * N + (c >> 1)]++
  const out = new Float32Array(N * N)
  for (let r = 0; r < N; r++)
    for (let c = 0; c < N; c++) {
      let [trees, all] = [0, 0]
      for (let y = Math.max(0, r - 1); y <= Math.min(N - 1, r + 1); y++)
        for (let x = Math.max(0, c - 1); x <= Math.min(N - 1, c + 1); x++) (trees += count[y * N + x], all += 4)
      if (trees >= all * DENSE) out[r * N + c] = 1
    }
  return out
}

const canopies = new Map<string, Promise<Float32Array | null>>()
/** Forêt dense d'un carré, aux mêmes mailles que `tile`. null : pas de réponse, à traiter comme un terrain sans arbre. */
export function woodland(tx: number, ty: number): Promise<Float32Array | null> {
  const key = `${tx},${ty}`
  let t = canopies.get(key)
  if (!t) {
    t = tile(tx, ty).then((z) => {
      if (!z.some((v) => v > -1000 && v < TREELINE)) return new Float32Array(N * N)
      const [x, y] = [tx * SPAN, ty * SPAN]
      return gently(() => download(CANOPY, [x, y, x + SPAN, y + SPAN], undefined, 2 * N)).then(dense)
    }).catch((e) => {
      console.warn('Hauteur des arbres indisponible', e)
      canopies.delete(key)
      return null
    })
    canopies.set(key, t)
    if (canopies.size > 300) canopies.delete(canopies.keys().next().value!)
  }
  return t
}

/** Ouest, sud, est, nord en Web Mercator. */
type Box = [number, number, number, number]

/** Altitudes sur une grille de `size` × `size` mailles, du nord au sud. */
export async function download(layer: string, box: Box, signal?: AbortSignal, size = N): Promise<Float32Array> {
  const url =
    'https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&STYLES=&CRS=EPSG:3857' +
    `&LAYERS=${layer}&FORMAT=image/x-bil;bits=32&WIDTH=${size}&HEIGHT=${size}` +
    `&BBOX=${box}`
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    const limit = AbortSignal.timeout(10_000)
    let res: Response
    try {
      res = await fetch(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit })
    } catch (e) {
      // L'IGN laisse parfois une requête sans réponse : une nouvelle tentative suffit en général.
      if (attempt < 2 && (e as Error).name === 'TimeoutError') continue
      throw e
    }
    if (res.ok) {
      const data = await res.arrayBuffer()
      if (data.byteLength !== size * size * 4) throw new Error('Grille de relief IGN illisible')
      return new Float32Array(data)
    }
    // 429 : l'IGN demande de ralentir. On insiste davantage, une tuile perdue serait un trou dans l'analyse.
    if (attempt >= (res.status === 429 ? 5 : 2) || (res.status !== 429 && res.status < 500)) throw new Error(`Relief IGN : HTTP ${res.status}`)
    await new Promise((r) => setTimeout(r, Math.min(8000, 1000 * 2 ** attempt) * (0.75 + Math.random() / 2)))
  }
}

export class TooLong extends Error {}

/** Analyse chaque point. Rejette si une partie du relief n'a pas pu être téléchargée. */
export async function analyse(points: { lon: number; lat: number }[], signal: AbortSignal): Promise<Exposure[]> {
  const wanted = new Set<string>()
  for (const p of points) {
    const [x, y] = mercator([p.lon, p.lat])
    const m = REACH / Math.cos((p.lat * Math.PI) / 180) + 3 * CELL
    for (let tx = Math.floor((x - m) / SPAN); tx <= Math.floor((x + m) / SPAN); tx++)
      for (let ty = Math.floor((y - m) / SPAN); ty <= Math.floor((y + m) / SPAN); ty++) wanted.add(`${tx},${ty}`)
  }
  if (wanted.size > MAX_TILES) throw new TooLong()

  const grid = new Grid()
  const woods = new Grid()
  const queue = [...wanted]
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let key = queue.pop(); key; key = queue.pop()) {
        signal.throwIfAborted()
        const [tx, ty] = key.split(',').map(Number)
        const [z, wood] = await Promise.all([tile(tx, ty), woodland(tx, ty)])
        grid.set(tx, ty, z)
        if (wood) woods.set(tx, ty, wood)
      }
    }),
  )
  const out: Exposure[] = []
  for (const p of points) {
    // Rend la main régulièrement pour que la carte reste fluide.
    if (out.length % 100 === 0) {
      await new Promise((r) => setTimeout(r))
      signal.throwIfAborted()
    }
    out.push(exposureAt(grid, [p.lon, p.lat], woods))
  }
  return out
}
