import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Webcams recensées par Camptocamp (CC BY-SA 3.0). Leur API refuse les autres sites : le serveur sert de relais. */
const API = 'https://api.camptocamp.org/waypoints'
const PAGE = 100
const FRESH = 7 * 86400_000
const RETRY = 10 * 60_000

export type Webcam = { id: number; name: string; lon: number; lat: number; ele: number | null; url: string }
type Store = { checked: string; webcams: Webcam[] }
type Reply = { status: number; type: string; body: string }
type Doc = {
  document_id: number
  elevation: number | null
  url?: string | null
  geometry: { geom: string | null } | null
  locales: { lang: string; title: string }[]
}

const R = 6378137
/** Une fiche sans position ou sans adresse web ne sert à rien. */
export function parseWebcam(d: Doc): Webcam | null {
  if (!d.geometry?.geom || !/^https?:\/\//.test(d.url ?? '')) return null
  const [x, y] = (JSON.parse(d.geometry.geom) as { coordinates: number[] }).coordinates
  const [lon, lat] = [(x / R) * (180 / Math.PI), (Math.atan(Math.sinh(y / R)) * 180) / Math.PI]
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) return null
  const title = (d.locales.find((l) => l.lang === 'fr') ?? d.locales[0])?.title ?? 'Webcam'
  return { id: d.document_id, name: title, lon, lat, ele: d.elevation ?? null, url: d.url! }
}

async function ask<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return (await res.json()) as T
}

async function collect(): Promise<Webcam[]> {
  const ids: number[] = []
  for (let total = 1; ids.length < total; ) {
    const page = await ask<{ total: number; documents: Doc[] }>(`${API}?wtyp=webcam&limit=${PAGE}&offset=${ids.length}`)
    if (!page.documents.length) break
    total = page.total
    ids.push(...page.documents.map((d) => d.document_id))
  }
  // L'adresse de la webcam n'est que dans sa fiche : trois à la fois, une fois par semaine.
  const out: Webcam[] = []
  let failed = 0
  const queue = [...new Set(ids)]
  await Promise.all(
    [0, 1, 2].map(async () => {
      for (let id = queue.pop(); id !== undefined; id = queue.pop())
        try {
          const cam = parseWebcam(await ask<Doc>(`${API}/${id}`))
          if (cam) out.push(cam)
        } catch {
          failed++
        }
    }),
  )
  if (!out.length || failed > ids.length / 10) throw new Error(`${failed} fiches illisibles sur ${ids.length}`)
  return out.sort((a, b) => a.id - b.id)
}

/** Liste gardée dans `file`, renouvelée chaque semaine. En cas de panne, l'ancienne sert encore. */
export function webcams(file: string): () => Promise<Reply> {
  let next = 0
  let running: Promise<void> | null = null
  const load = (): Store | null => {
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as Store
    } catch {
      return null // Absent ou abîmé : on le redemande.
    }
  }
  const refresh = async () => {
    next = Date.now() + RETRY
    try {
      const store: Store = { checked: new Date().toISOString(), webcams: await collect() }
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(`${file}.tmp`, JSON.stringify(store))
      renameSync(`${file}.tmp`, file)
    } catch (e) {
      console.warn(`Webcams : ${e instanceof Error ? e.message : e}`)
    }
  }
  return async () => {
    const old = load()
    if (Date.now() >= next && (!old || Date.now() - Date.parse(old.checked) > FRESH)) running ??= refresh().finally(() => (running = null))
    // Une liste périmée sert tout de suite, la nouvelle sera là la fois suivante.
    if (!old) await running
    const store = old ?? load()
    return store
      ? { status: 200, type: 'application/json', body: JSON.stringify(store.webcams) }
      : { status: 502, type: 'application/json', body: '{"reason":"upstream"}' }
  }
}
