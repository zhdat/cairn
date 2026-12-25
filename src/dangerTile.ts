import { covers, fetchBulletin, locate, type Answer, type Bulletin } from './bra'
import { CLEAR, FAR, NAMED, OUT, STRIDE, UNDER, UNKNOWN, WOODED, type Job } from './danger'
import type { LonLat } from './geo'
import type { Settings } from './method'
import { boundsOf } from './relief'
import { CELL, lonLat, N, REACH, SPAN, tile, woodland } from './terrain'

/** Carte du risque dessinée dans le navigateur. Les réglages sont dans l'adresse : les changer redemande tout. */
export type View = { settings: Settings; start: string }
export const DANGER = (v: View) => `danger://${encodeURIComponent(JSON.stringify(v))}/{z}/{x}/{y}`
/** De plus loin, il faudrait charger le relief de tout un massif. */
export const DANGER_ZOOMS = { minzoom: 13, maxzoom: 14 }
const SIZE = 512

export const COLORS: Record<number, [number, number, number, number]> = {
  [CLEAR]: [0, 0, 0, 0],
  [OUT]: [224, 67, 106, 175],
  [NAMED]: [142, 14, 62, 195],
  [UNDER]: [240, 120, 60, 95],
  [FAR]: [240, 160, 40, 45],
  [UNKNOWN]: [90, 100, 112, 110],
  [WOODED]: [224, 67, 106, 70],
}

/** Les mêmes couleurs, un entier par pixel. */
const PACKED: number[] = []
for (const [code, color] of Object.entries(COLORS)) PACKED[Number(code)] = new Uint32Array(Uint8Array.from(color).buffer)[0]

let last = 0
let worker: Worker | null = null
const asked = new Map<number, { done(codes: Uint8Array): void; fail(e: Error): void }>()
function compute(job: Job): Promise<Uint8Array> {
  if (!worker) {
    worker = new Worker(new URL('./danger.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ id: number; codes?: Uint8Array; error?: string }>) => {
      const p = asked.get(data.id)
      asked.delete(data.id)
      if (data.codes) p?.done(data.codes)
      else p?.fail(new Error(data.error))
    }
    worker.onerror = (e) => {
      for (const p of asked.values()) p.fail(new Error(e.message))
      asked.clear()
      worker = null
    }
  }
  return new Promise((done, fail) => {
    asked.set(++last, { done, fail })
    worker!.postMessage({ id: last, job }, [job.z.buffer, job.massifs.buffer, ...(job.wood ? [job.wood.buffer] : [])])
  })
}

const bulletins = new Map<number, { at: number; answer: Promise<Answer> }>()
/** Bulletin d'un massif, gardé 30 min ; un échec n'est gardé qu'une minute. */
export function bulletinOf(m: { id: number; name: string }): Promise<Answer> {
  const old = bulletins.get(m.id)
  if (old && Date.now() - old.at < 1800_000) return old.answer
  const entry = { at: Date.now(), answer: fetchBulletin(m, new AbortController().signal) }
  bulletins.set(m.id, entry)
  void entry.answer.then((a) => 'reason' in a && a.reason !== 'none' && (entry.at -= 1740_000))
  return entry.answer
}

async function block(tx: number, ty: number, { settings, start }: View): Promise<Uint8Array> {
  const cell = CELL * Math.cos((lonLat((tx + 0.5) * SPAN, (ty + 0.5) * SPAN)[1] * Math.PI) / 180)
  const margin = Math.ceil(REACH / cell) + 2
  const width = N + 2 * margin
  const z = new Float32Array(width * width)
  const wood = new Uint8Array(width * width)
  const around = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dy) => ({ dx, dy })))
  await Promise.all(
    around.map(async ({ dx, dy }) => {
      const [data, trees] = await Promise.all([tile(tx + dx, ty + dy), woodland(tx + dx, ty + dy)])
      // Recopie la partie utile du carré voisin ; les lignes de l'IGN vont du nord au sud.
      for (let r = Math.max(0, margin + dy * N); r < Math.min(width, margin + (dy + 1) * N); r++)
        for (let c = Math.max(0, margin + dx * N); c < Math.min(width, margin + (dx + 1) * N); c++) {
          const at = (N - 1 - (r - margin - dy * N)) * N + (c - margin - dx * N)
          const v = data[at]
          if (trees?.[at]) wood[r * width + c] = 1
          z[r * width + c] = v > -1000 ? v : NaN
        }
    }),
  )
  const coarse = Math.ceil(width / STRIDE)
  const points = Array.from({ length: coarse * coarse }, (_, i) => {
    const [c, r] = [(i % coarse) * STRIDE + STRIDE / 2, Math.floor(i / coarse) * STRIDE + STRIDE / 2]
    const [lon, lat] = lonLat(tx * SPAN + (c - margin) * CELL, ty * SPAN + (r - margin) * CELL)
    return { lon, lat }
  })
  const { each, massifs } = await locate(points)
  const answers = await Promise.all(massifs.map(bulletinOf))
  const valid = answers.flatMap((a): [number, Bulletin][] => ('bulletin' in a && covers(a.bulletin, start) === 'yes' ? [[a.id, a.bulletin]] : []))
  return compute({ z, width, margin, cell, massifs: Int32Array.from(each, (m) => m ?? -1), bulletins: valid, settings, wood })
}

const blocks = new Map<string, Promise<Uint8Array>>()
function cached(tx: number, ty: number, view: View, key: string): Promise<Uint8Array> {
  const id = `${key}|${tx},${ty}`
  let p = blocks.get(id)
  if (!p) {
    p = block(tx, ty, view)
    blocks.set(id, p)
    p.catch(() => blocks.delete(id))
    // Un niveau encore inconnu peut arriver plus tard : rien n'est gardé au-delà de la durée d'un bulletin.
    setTimeout(() => blocks.get(id) === p && blocks.delete(id), 1800_000)
    if (blocks.size > 300) blocks.delete(blocks.keys().next().value!)
  }
  return p
}

export async function dangerTile(key: string, z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap> {
  const view = JSON.parse(decodeURIComponent(key)) as View
  const [west, , , north] = boundsOf(z, x, y)
  const pixel = (boundsOf(z, x, y)[2] - west) / SIZE
  const at = (i: number, from: number, way: number) => Math.floor((from + way * (i + 0.5) * pixel) / CELL)
  const cols = Array.from({ length: SIZE }, (_, i) => at(i, west, 1))
  const rows = Array.from({ length: SIZE }, (_, i) => at(i, north, -1))
  const span = (v: number[]) => {
    const [a, b] = [Math.floor(Math.min(v[0], v[SIZE - 1]) / N), Math.floor(Math.max(v[0], v[SIZE - 1]) / N)]
    return Array.from({ length: b - a + 1 }, (_, i) => a + i)
  }
  // Un court répit : pendant un déplacement rapide, les tuiles aussitôt abandonnées ne coûtent rien.
  await new Promise((r) => setTimeout(r, 120))
  signal.throwIfAborted()
  const parts = new Map<string, Uint8Array>()
  await Promise.all(
    span(cols).flatMap((tx) => span(rows).map(async (ty) => void parts.set(`${tx},${ty}`, await cached(tx, ty, view, key)))),
  )
  signal.throwIfAborted()
  const image = new ImageData(SIZE, SIZE)
  const pixels = new Uint32Array(image.data.buffer)
  for (let py = 0; py < SIZE; py++) {
    const ty = Math.floor(rows[py] / N)
    const row = (rows[py] - ty * N) * N
    for (let px = 0, tx = NaN, part: Uint8Array | undefined; px < SIZE; px++) {
      const at = Math.floor(cols[px] / N)
      if (at !== tx) part = parts.get(`${(tx = at)},${ty}`)
      pixels[py * SIZE + px] = PACKED[part![row + cols[px] - tx * N]]
    }
  }
  // Directement une image : passer par un PNG coûterait un codage puis un décodage.
  return createImageBitmap(image)
}

/** Massif et bulletin au centre de la carte, pour le volet des calques ; null hors des massifs suivis. */
export async function bulletinAt([lon, lat]: LonLat): Promise<Answer | null> {
  const { massifs } = await locate([{ lon, lat }])
  return massifs[0] ? bulletinOf(massifs[0]) : null
}
