import { loadEnv, type Connect, type Plugin } from 'vite'

const API = 'https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA'
const FRESH = 10 * 60_000
export type Reply = { status: number; type: string; body: string }

const cache = new Map<string, { at: number; reply: Reply }>()
const problem = (status: number, reason: string): Reply => ({
  status,
  type: 'application/json',
  body: JSON.stringify({ reason }),
})

/** Les clés Météo-France contiennent leur date d'expiration. */
function expired(key: string): boolean {
  try {
    const { exp } = JSON.parse(Buffer.from(key.split('.')[1], 'base64').toString())
    return typeof exp === 'number' && exp * 1000 < Date.now()
  } catch {
    return false
  }
}

/** Bulletin XML d'un massif, demandé à Météo-France sans jamais exposer la clé au navigateur. */
export async function bulletin(id: string, key: string | undefined): Promise<Reply> {
  if (!/^\d{1,2}$/.test(id)) return problem(400, 'massif')
  const known = cache.get(id)
  if (known && Date.now() - known.at < FRESH) return known.reply
  if (!key) return problem(503, 'key-missing')
  if (expired(key)) return problem(503, 'key-expired')
  try {
    const res = await fetch(`${API}?id-massif=${id}&format=xml`, {
      headers: { apikey: key },
      signal: AbortSignal.timeout(12_000),
    })
    if (res.status === 401 || res.status === 403) return problem(503, 'key-refused')
    if (res.status === 404) return problem(404, 'none')
    const body = res.ok ? await res.text() : ''
    if (!body.includes('<BULLETINS_NEIGE_AVALANCHE')) return problem(502, 'upstream')
    const reply = { status: 200, type: 'application/xml; charset=utf-8', body }
    cache.set(id, { at: Date.now(), reply })
    return reply
  } catch {
    return problem(502, 'upstream')
  }
}

export function bra(): Plugin {
  const use = (middlewares: Connect.Server, mode: string, dir: string) =>
    void middlewares.use('/api/bra/', async (req, res) => {
      const id = (req.url ?? '').replace(/^\/|\?.*$/g, '')
      const r = await bulletin(id, loadEnv(mode, dir, 'METEOFRANCE_').METEOFRANCE_API_KEY)
      res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': 'no-store' }).end(r.body)
    })
  return {
    name: 'bra',
    configureServer: (s) => use(s.middlewares, s.config.mode, s.config.root),
    configurePreviewServer: (s) => use(s.middlewares, s.config.mode, s.config.root),
  }
}
