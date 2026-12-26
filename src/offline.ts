import { PLAN, SLOPES, tiles } from './ign'
import { gently } from './terrain'

/** Fonds de carte gardés sur le téléphone, le long de la trace. */
const LAYERS = { plan: PLAN, slopes: SLOPES }
export type Layer = keyof typeof LAYERS
export const KEPT = (l: Layer) => `kept://${l}/{z}/{x}/{y}`
export const MAX_ZOOM = 16
const MIN_ZOOM = { plan: 5, slopes: 11 }
const STORE = 'cairn-tiles'
/** Environ 150 Mo. Une trace très longue perd les zooms les plus serrés plutôt que des morceaux de carte. */
const MAX_TILES = 3000

/** Absent sans HTTPS : rien ne peut alors être gardé. */
export const canStore = () => 'caches' in window

function address(key: string): string {
  const [layer, z, x, y] = key.split('/')
  return tiles(LAYERS[layer as Layer]).replace('{z}', z).replace('{x}', x).replace('{y}', y)
}

/** Tuiles à garder : tout ce qui se trouve à moins de `margin` mètres de la trace, du plus large au plus serré. */
export function tilesAlong(line: { lon: number; lat: number }[], margin = 600, max = MAX_TILES): string[] {
  const out: string[] = []
  for (let z = MIN_ZOOM.plan; z <= MAX_ZOOM; z++) {
    const n = 2 ** z
    const found = new Set<string>()
    for (const { lon, lat } of line) {
      const rad = (lat * Math.PI) / 180
      const x = ((lon + 180) / 360) * n
      const y = ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n
      const m = (margin * n) / (40075016 * Math.cos(rad))
      for (let i = Math.floor(x - m); i <= Math.floor(x + m); i++)
        for (let j = Math.floor(y - m); j <= Math.floor(y + m); j++) found.add(`${z}/${i}/${j}`)
    }
    const layers = (Object.keys(LAYERS) as Layer[]).filter((l) => z >= MIN_ZOOM[l])
    if (out.length + found.size * layers.length > max) break
    for (const l of layers) for (const t of found) out.push(`${l}/${t}`)
  }
  return out
}

export async function download(url: string, signal: AbortSignal): Promise<Response | null> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    const res = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]) }).catch(() => null)
    signal.throwIfAborted()
    if (res?.ok) return res
    // Hors de la zone couverte (à l'étranger) : rien à garder. Mais l'IGN répond aussi 404 par erreur, d'où deux nouveaux essais.
    if (res && res.status !== 429 && res.status < 500 && attempt >= 2) return null
    if (attempt >= 3) throw new Error(`Carte IGN : ${res ? `HTTP ${res.status}` : 'pas de réponse'}`)
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt * (0.75 + Math.random() / 2)))
  }
}

type Line = { lon: number; lat: number }[]
/** Efface les tuiles dont aucune de ces traces n'a besoin. */
export async function dropTiles(lines: Line[]) {
  if (!canStore()) return
  const cache = await caches.open(STORE)
  const wanted = new Set(lines.flatMap((l) => tilesAlong(l)).map(address))
  for (const { url } of await cache.keys()) if (!wanted.has(url)) await cache.delete(url)
}

/** Télécharge les tuiles manquantes, et renvoie le nombre d'échecs. Seules restent celles de cette trace et des `others`. */
export async function keepTiles(line: Line, others: Line[], signal: AbortSignal, onProgress: (done: number, all: number) => void): Promise<number> {
  const urls = tilesAlong(line).map(address)
  if (!canStore()) return urls.length
  const cache = await caches.open(STORE)
  await dropTiles([line, ...others])
  const wanted = new Set(urls)
  const have = new Set((await cache.keys()).map((r) => r.url).filter((u) => wanted.has(u)))
  let done = have.size
  let failed = 0
  await Promise.all(
    urls
      .filter((u) => !have.has(u))
      .map((url) =>
        gently(async () => {
          try {
            const res = await download(url, signal)
            if (res) await cache.put(url, res)
          } catch (e) {
            signal.throwIfAborted()
            console.error(e)
            failed++
          }
          onProgress(++done, urls.length)
        }),
      ),
  )
  return failed
}

/** Tuile gardée sur le téléphone, sinon demandée au réseau. */
export async function keptTile(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
  const at = address(url.slice('kept://'.length))
  const hit = canStore() ? await (await caches.open(STORE)).match(at) : undefined
  const res = hit ?? (await fetch(at, { signal }))
  if (!res.ok) throw new Error(`Carte IGN : HTTP ${res.status}`)
  return res.arrayBuffer()
}

/** Attend que l'application elle-même soit gardée. Faux si ce n'est pas possible ici. */
export async function appKept(): Promise<boolean> {
  if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return false
  return Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 20_000))])
}

