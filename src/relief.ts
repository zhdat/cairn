import { download, gently, LIDAR } from './terrain'

/** Relief de la vue 3D, préparé dans le navigateur à partir des altitudes IGN. */
export const RELIEF = 'relief://{z}/{x}/{y}'
/** 256 mailles par tuile : environ 7 m réels au zoom 14, 3,5 m au zoom 15. */
export const RELIEF_ZOOM = 15
/** Même relief en tuiles de 512 mailles pour l'ombrage de la neige : moins de 1 m par maille au zoom 16. */
export const SHADE = 'shade://{z}/{x}/{y}'
export const SHADE_ZOOM = 16
export const SHADE_SIZE = 512
const SIZE = 256
const HALF = Math.PI * 6378137
/** Moins fine que le LiDAR, mais sans trou, y compris du côté italien ou espagnol des crêtes. */
const WORLD = 'ELEVATION.ELEVATIONGRIDCOVERAGE'
/** De plus loin, le LiDAR n'apporte rien de visible. Au zoom 12, le relief mondial répète déjà une maille sur deux : des marches d'escalier. */
const LIDAR_FROM = 12
/** Aucun terrain français n'est plus bas : en dessous, c'est une absence de donnée. */
const LOWEST = -20

export function boundsOf(z: number, x: number, y: number): [number, number, number, number] {
  const span = (2 * HALF) / 2 ** z
  return [x * span - HALF, HALF - (y + 1) * span, (x + 1) * span - HALF, HALF - y * span]
}

/**
 * Remplace les trous de `fine` par `coarse`. Au bord d'un trou, l'IGN mélange altitudes et absence de donnée,
 * ce qui creuserait des puits : les deux mailles voisines sont remplacées aussi.
 */
export function patch(fine: Float32Array, coarse: Float32Array, size: number): Float32Array {
  const out = fine.slice()
  fine.forEach((v, i) => {
    if (v > LOWEST) return
    const [c, r] = [i % size, Math.floor(i / size)]
    for (let y = Math.max(0, r - 2); y <= Math.min(size - 1, r + 2); y++)
      for (let x = Math.max(0, c - 2); x <= Math.min(size - 1, c + 2); x++) out[y * size + x] = coarse[y * size + x]
  })
  return out
}

/** Bordure de 2 mailles attendue par MapLibre, qui la remplit lui-même avec les tuiles voisines. */
const EDGE = 2

/** Altitudes au format « terrarium » lu par MapLibre, bordure comprise. Sans donnée : niveau de la mer. */
export function encode(z: Float32Array, size: number): Uint8ClampedArray<ArrayBuffer> {
  const wide = size + 2 * EDGE
  const out = new Uint8ClampedArray(wide * wide * 4)
  // Boucles simples : jusqu'à 262 144 mailles par tuile, sur le fil qui anime la carte.
  for (let r = 0, i = 0; r < size; r++)
    for (let c = 0, o = 4 * ((r + EDGE) * wide + EDGE); c < size; c++, i++, o += 4) {
      const v = z[i]
      const h = Math.round(((v > LOWEST ? v : 0) + 32768) * 256)
      out[o] = h >> 16
      out[o + 1] = (h >> 8) & 255
      out[o + 2] = h & 255
      out[o + 3] = 255
    }
  return out
}

/** Altitudes d'un carré : le LiDAR vu de près, ses trous bouchés par le relief mondial. */
export function filled(z: number, box: [number, number, number, number], signal: AbortSignal, size: number): Promise<Float32Array> {
  return gently(async () => {
    const first = await download(z >= LIDAR_FROM ? LIDAR : WORLD, box, signal, size)
    if (z < LIDAR_FROM || first.every((v) => v > LOWEST)) return first
    return patch(first, await download(WORLD, box, signal, size), size)
  })
}

const recent = new Map<string, Promise<Float32Array>>()
/** Altitudes d'une tuile, partagées un moment : l'ombrage et la neige reconstituée demandent souvent les mêmes. */
export function heights(z: number, x: number, y: number, size: number): Promise<Float32Array> {
  const key = `${z}/${x}/${y}/${size}`
  let found = recent.get(key)
  if (!found) {
    found = filled(z, boundsOf(z, x, y), new AbortController().signal, size)
    recent.set(key, found)
    found.catch(() => recent.delete(key))
    if (recent.size > 60) recent.delete(recent.keys().next().value!)
  }
  return found
}

const pixels = new WeakMap<object, ImageData>()

/**
 * Les altitudes ne passent jamais par un canvas : contre le pistage, certains navigateurs (Brave, Firefox renforcé…)
 * brouillent les pixels qu'on y relit, et une seule unité de rouge vaut 256 m. L'image rendue ici est une étiquette vide ;
 * MapLibre demande ensuite ses pixels à `readRelief`.
 */
export async function reliefTile(z: number, x: number, y: number, signal: AbortSignal, size = SIZE): Promise<HTMLImageElement> {
  signal.throwIfAborted()
  const data = size === SHADE_SIZE ? await heights(z, x, y, size) : await filled(z, boundsOf(z, x, y), signal, size)
  const label = new Image()
  pixels.set(label, new ImageData(encode(data, size), size + 2 * EDGE, size + 2 * EDGE))
  return label
}

/** Remplace la lecture d'image de la source de relief. */
export async function readRelief(label: object): Promise<ImageData> {
  const data = pixels.get(label)
  if (!data) throw new Error('Tuile de relief inconnue')
  return data
}
