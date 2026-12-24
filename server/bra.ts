const API = 'https://public-api.meteofrance.fr/public/DPBRA/v1/massif/BRA'
const FRESH = 10 * 60_000
/** Un échec est gardé peu de temps : le relais public ne doit pas pouvoir épuiser le quota de la clé. */
const RETRY = 20_000
export type Reply = { status: number; type: string; body: string | Buffer; encoding?: 'gzip' }

const cache = new Map<string, { until: number; reply: Promise<Reply> }>()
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

/** Bulletin d'un massif (`8` : XML, `8.pdf` : PDF), demandé à Météo-France sans jamais exposer la clé au navigateur. */
export async function bulletin(id: string, key: string | undefined): Promise<Reply> {
  if (!/^[1-9]\d?(\.pdf)?$/.test(id)) return problem(400, 'massif')
  const known = cache.get(id)
  if (known && Date.now() < known.until) return known.reply
  if (!key) return problem(503, 'key-missing')
  if (expired(key)) return problem(503, 'key-expired')
  const entry = { until: Infinity, reply: ask(id, key) }
  cache.set(id, entry)
  const reply = await entry.reply
  entry.until = Date.now() + (reply.status === 200 ? FRESH : RETRY)
  return reply
}

/** Météo-France échoue parfois sans raison : un second essai suffit en général. */
async function ask(id: string, key: string): Promise<Reply> {
  const [massif, format = 'xml'] = id.split('.')
  const signal = AbortSignal.timeout(12_000)
  for (let left = 1; ; left--) {
    try {
      const res = await fetch(`${API}?id-massif=${massif}&format=${format}`, { headers: { apikey: key }, signal })
      if (res.status === 401 || res.status === 403) return problem(503, 'key-refused')
      if (res.status === 404) return problem(404, 'none')
      const body = res.ok ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0)
      if (format === 'pdf' && body.subarray(0, 5).toString() === '%PDF-') return { status: 200, type: 'application/pdf', body }
      if (format === 'xml' && body.includes('<BULLETINS_NEIGE_AVALANCHE')) return { status: 200, type: 'application/xml; charset=utf-8', body: body.toString() }
      console.warn(`Bulletin ${id} : réponse ${res.status} inattendue`)
    } catch (e) {
      console.warn(`Bulletin ${id} : ${e instanceof Error ? e.message : e}`)
    }
    if (!left || signal.aborted) return problem(502, 'upstream')
    await new Promise((r) => setTimeout(r, 500))
  }
}
