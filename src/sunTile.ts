import type { SunJob } from './sun.worker'

/** Ombres du soleil à un instant donné, dessinées dans le navigateur. */
export const SUN = (time: number) => `sun://${time}/{z}/{x}/{y}`
/** 10 : le zoom du relief lointain. 16 : moins de 2 m réels par maille, pour des ombres nettes au pied des arêtes. */
export const SUN_ZOOMS = { minzoom: 10, maxzoom: 16 }

let last = 0
let worker: Worker | null = null
const asked = new Map<number, { done(image: ImageBitmap): void; fail(e: Error): void }>()

function compute(job: SunJob): Promise<ImageBitmap> {
  if (!worker) {
    worker = new Worker(new URL('./sun.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = ({ data }: MessageEvent<{ id: number; image?: ImageBitmap; error?: string }>) => {
      const p = asked.get(data.id)
      asked.delete(data.id)
      if (data.image) p?.done(data.image)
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
    worker!.postMessage({ id: last, job })
  })
}

export async function sunTile(time: number, z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap> {
  // Un court répit : pendant un déplacement rapide, les tuiles aussitôt abandonnées ne coûtent rien.
  await new Promise((r) => setTimeout(r, 120))
  signal.throwIfAborted()
  return compute({ time, z, x, y })
}
