import { boundsOf, filled } from './relief'
import { shadeTile, sunAt, type Heights } from './sun'
import { lonLat } from './terrain'

// Téléchargement et calcul hors du fil principal. Le relief est gardé : changer d'heure ne redemande rien.
const N = 256
const MARGIN = 128
/** Relief lointain : la tuile de ce zoom et ses huit voisines, soit au moins 27 km réels dans chaque direction. */
const FAR_ZOOM = 10
const FAR_SIZE = 768
/** Entre les deux, vu de près : sans lui, une crête à 500 m serait lue sur des mailles de 70 m. */
const MID_ZOOM = 13
const { signal } = new AbortController()

function keep(max: number, load: (z: number, x: number, y: number) => Promise<Heights>) {
  const kept = new Map<string, Promise<Heights>>()
  return (z: number, x: number, y: number) => {
    const key = `${z}/${x}/${y}`
    const p = kept.get(key) ?? load(z, x, y)
    // Remis en dernier : les plus anciens partent d'abord.
    kept.delete(key)
    kept.set(key, p)
    p.catch(() => kept.delete(key))
    if (kept.size > max) kept.delete(kept.keys().next().value!)
    return p
  }
}
/** Tuile agrandie de `more` fois sa largeur de chaque côté. */
async function square(z: number, x: number, y: number, more: number, size: number, detail: number): Promise<Heights> {
  const [w, s, e, n] = boundsOf(z, x, y)
  const extra = (e - w) * more
  return {
    z: await filled(detail, [w - extra, s - extra, e + extra, n + extra], signal, size),
    size,
    west: w - extra,
    north: n + extra,
    cell: (e - w + 2 * extra) / size,
  }
}
const near = keep(60, (z, x, y) => square(z, x, y, MARGIN / N, N + 2 * MARGIN, z))
const far = keep(9, (z, x, y) => square(z, x, y, 1, FAR_SIZE, z))

export type SunJob = { time: number; z: number; x: number; y: number }

async function draw({ time, z, x, y }: SunJob): Promise<ImageBitmap> {
  const up = z - FAR_ZOOM
  const over = z - MID_ZOOM
  const [a, m, b] = await Promise.all([near(z, x, y), over > 0 ? near(MID_ZOOM, x >> over, y >> over) : null, far(FAR_ZOOM, x >> up, y >> up)])
  const [w, s, e, n] = boundsOf(z, x, y)
  const [lon, lat] = lonLat((w + e) / 2, (s + n) / 2)
  const end = b.cell * (FAR_SIZE / 3 - 2)
  const further = [...(m ? [{ map: m, to: (MARGIN - 2) * m.cell }] : []), { map: b, to: end }]
  const pixels = shadeTile(a, further, MARGIN, Math.cos((lat * Math.PI) / 180), sunAt(time, lon, lat))
  return createImageBitmap(new ImageData(pixels, N, N))
}

self.onmessage = async ({ data: { id, job } }: MessageEvent<{ id: number; job: SunJob }>) => {
  try {
    const image = await draw(job)
    self.postMessage({ id, image }, { transfer: [image] })
  } catch (e) {
    self.postMessage({ id, error: String(e) })
  }
}
