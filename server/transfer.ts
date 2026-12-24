import { randomInt } from 'node:crypto'
import type { IncomingMessage } from 'node:http'

/** Passage d'une trace de l'ordinateur au téléphone. Gardée en mémoire une journée, derrière un code impossible à deviner. */
const LIFE = 24 * 3600_000
const MAX_BODY = 1_000_000
const MAX_COUNT = 100
/** Sans caractères qui se ressemblent. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

export type Reply = { status: number; body: string }
const reply = (status: number, value: unknown): Reply => ({ status, body: JSON.stringify(value) })

/** Ne garde que ce qui est attendu : le nom et des coordonnées valides. */
export function clean(text: string): { name: string; points: [number, number][] } | null {
  try {
    const { name, points } = JSON.parse(text)
    if (typeof name !== 'string' || !Array.isArray(points) || points.length < 2) return null
    const ok = points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85)
    return ok ? { name: name.slice(0, 200), points } : null
  } catch {
    return null
  }
}

async function read(req: IncomingMessage): Promise<string | null> {
  const parts: Buffer[] = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > MAX_BODY) return null
    parts.push(part)
  }
  return Buffer.concat(parts).toString('utf8')
}

export function transfers(now = Date.now) {
  const kept = new Map<string, { until: number; body: string }>()
  const put = (text: string): Reply => {
    const trace = clean(text)
    if (!trace) return reply(400, { error: 'Trace illisible' })
    for (const [id, t] of kept) if (t.until < now()) kept.delete(id)
    while (kept.size >= MAX_COUNT) kept.delete(kept.keys().next().value!)
    const id = Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
    kept.set(id, { until: now() + LIFE, body: JSON.stringify(trace) })
    return reply(200, { id })
  }
  const get = (id: string): Reply => {
    const found = kept.get(id)
    return found && found.until >= now() ? { status: 200, body: found.body } : reply(404, { error: 'Code expiré' })
  }
  /** `id` : ce qui suit `/api/transfer/`, vide pour un dépôt. */
  const handle = async (req: IncomingMessage, id: string): Promise<Reply> => {
    if (req.method === 'GET') return get(id)
    if (req.method !== 'POST' || id) return reply(405, { error: 'Méthode refusée' })
    const text = await read(req)
    return text === null ? reply(413, { error: 'Trace trop longue' }) : put(text)
  }
  return { put, get, handle }
}
