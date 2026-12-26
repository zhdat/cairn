import { randomInt } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import { read } from './body.ts'

/**
 * Passage d'une trace de l'ordinateur au téléphone. Gardée en mémoire une journée, derrière un code impossible à deviner, et
 * chiffrée : la clé est dans le QR code, le serveur ne la voit pas.
 */
const LIFE = 24 * 3600_000
const MAX_BODY = 1_000_000
const MAX_COUNT = 100
/** Sans caractères qui se ressemblent. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

export type Reply = { status: number; body: string }
const reply = (status: number, value: unknown): Reply => ({ status, body: JSON.stringify(value) })

export function transfers(now = Date.now) {
  const kept = new Map<string, { until: number; body: string }>()
  const put = (text: string): Reply => {
    if (!/^[\w-]{38,}$/.test(text)) return reply(400, { error: 'Trace illisible' })
    for (const [id, t] of kept) if (t.until < now()) kept.delete(id)
    while (kept.size >= MAX_COUNT) kept.delete(kept.keys().next().value!)
    const id = Array.from({ length: 12 }, () => LETTERS[randomInt(LETTERS.length)]).join('')
    kept.set(id, { until: now() + LIFE, body: JSON.stringify({ data: text }) })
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
    const text = await read(req, MAX_BODY)
    return text === null ? reply(413, { error: 'Trace trop longue' }) : put(text)
  }
  return { put, get, handle }
}
