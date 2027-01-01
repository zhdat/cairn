// Serveur de production : fichiers de dist/ et relais du bulletin. Sans dépendance, lancé par `node server/main.ts`.
import { spawn } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { brotliCompressSync, constants, gzipSync } from 'node:zlib'
import { accounts, legalFrom } from './accounts.ts'
import { history } from './avalanches.ts'
import { bulletin } from './bra.ts'
import { zones } from './clpa.ts'
import { lieux } from './lieux.ts'
import { GEOTREK, parcours } from './parcours.ts'
import { quiet } from './quiet.ts'
import { range } from './range.ts'
import { robots, shareTags, siteOrigin, sitemap, videoTags } from './share.ts'
import { umamiTag } from './stats.ts'
import { transfers } from './transfer.ts'
import { webcams } from './webcams.ts'

const DIST = join(import.meta.dirname, '../dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
}
// Compressés une fois pour toutes ; images et polices le sont déjà.
const pack = (body: Buffer) => ({
  br: brotliCompressSync(body, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } }),
  gzip: gzipSync(body),
})
const origin = siteOrigin(process.env.ORIGIN)
// Ce que le serveur ajoute à l'en-tête de chaque page.
const heads: Record<string, string> = {
  'index.html': shareTags(origin, '/') + videoTags(origin),
  'carte.html': shareTags(origin, '/carte') + umamiTag(process.env),
}
// Tout est lu au démarrage : seuls ces chemins exacts peuvent être servis.
const files = new Map(
  readdirSync(DIST, { recursive: true, encoding: 'utf8' })
    .filter((f) => statSync(join(DIST, f)).isFile())
    .map((f) => {
      const raw = readFileSync(join(DIST, f))
      const body = heads[f] ? Buffer.from(raw.toString().replace('</head>', () => `${heads[f]}</head>`)) : raw
      const packed = /\.(html|js|css|svg|json|webmanifest)$/.test(f) ? pack(body) : undefined
      return ['/' + f, { type: TYPES[extname(f)] ?? 'application/octet-stream', body, packed }]
    }),
)
files.set('/', files.get('/index.html')!)
files.set('/carte', files.get('/carte.html')!)
// Ancienne adresse de l'accueil, déjà partagée.
files.set('/decouvrir', files.get('/index.html')!)
if (origin) {
  files.set('/robots.txt', { type: 'text/plain; charset=utf-8', body: Buffer.from(robots(origin)), packed: undefined })
  files.set('/sitemap.xml', { type: 'application/xml; charset=utf-8', body: Buffer.from(sitemap(origin)), packed: undefined })
}

// Le flux ne garde que 20 avalanches : il faut le relever même quand personne ne visite le site.
const DATA = process.env.DATA_DIR ?? 'data'
const avalanches = history(join(DATA, 'avalanches.json'))
void avalanches()
setInterval(() => void avalanches(), 61 * 60_000).unref()

const clpa = zones(join(DATA, 'clpa'))
const cams = webcams(join(DATA, 'webcams.json'))
const calm = quiet(join(DATA, 'quietude.json.gz'))

const paths = parcours(join(DATA, 'parcours'))
const named = lieux(() => paths('lieux'))
// Les listes nationales prennent près d'une minute : prêtes d'avance, et renouvelées une fois par mois.
const refresh = () =>
  ['trails', 'lieux', ...GEOTREK.map((_, i) => `geotrek/${i}`)].forEach(async function load(id) {
    if ((await paths(id)).status !== 200) setTimeout(() => void load(id), 600_000).unref()
  })
refresh()
setInterval(refresh, 24 * 3600_000).unref()

// Chemins de France : un programme à part les installe puis les renouvelle une fois par mois, sans ralentir le site.
let installing = false
const install = () => {
  if (installing) return
  installing = true
  spawn(process.execPath, [join(import.meta.dirname, 'sentiers.ts')], { stdio: 'inherit' })
    .on('error', (e) => console.warn(`Sentiers : ${e.message}`))
    .on('close', () => (installing = false))
}
// Pas dès le démarrage : une mise en ligne ratée ne doit rien télécharger.
setTimeout(install, 300_000).unref()
setInterval(install, 6 * 3600_000).unref()

const transfer = transfers()

// Sans adresse du site, un défi de connexion ne pourrait pas être vérifié : les comptes restent fermés.
const users = accounts(join(DATA, 'comptes.db'), { legal: process.env.ORIGIN ? legalFrom(process.env) : null, origin: process.env.ORIGIN })
const tidy = async () => {
  try {
    users.clean()
    await users.save()
  } catch (e) {
    console.error('Comptes :', e)
  }
}
void tidy()
setInterval(() => void tidy(), 24 * 3600_000).unref()

const server = createServer(async (req, res) => {
  const path = (req.url ?? '/').split('?')[0]
  const send = (status: number, type: string, body: string | Buffer, cache = 'no-store', encoding?: string) =>
    res
      .writeHead(status, {
        'Content-Type': type,
        'Content-Length': Buffer.byteLength(body),
        'Cache-Control': cache,
        ...(encoding && { 'Content-Encoding': encoding }),
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        // Les moteurs de recherche ne gardent que les pages du site, et seulement s'il connaît son adresse.
        ...(!(origin && files.has(path)) && { 'X-Robots-Tag': 'noindex' }),
      })
      .end(req.method === 'HEAD' ? undefined : body)
  if (path.startsWith('/api/account/')) {
    const r = await users.handle(req, path.slice('/api/account/'.length)).catch((e) => {
      console.error('Comptes :', e)
      return { status: 500, body: '{"error":"Le serveur a eu un problème. Réessaie."}', headers: undefined }
    })
    for (const [k, v] of Object.entries(r.headers ?? {})) res.setHeader(k, v)
    return send(r.status, 'application/json', r.body)
  }
  if (/^\/api\/transfer(\/|$)/.test(path)) {
    const r = await transfer.handle(req, path.slice('/api/transfer/'.length))
    return send(r.status, 'application/json', r.body)
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', '')
  if (path === '/sante') return send(200, 'text/plain', 'ok')
  if (path.startsWith('/api/bra/')) {
    const r = await bulletin(path.slice('/api/bra/'.length), process.env.METEOFRANCE_API_KEY)
    return send(r.status, r.type, r.body)
  }
  if (path === '/api/avalanches') {
    const r = await avalanches()
    return send(r.status, r.type, r.body)
  }
  if (path === '/api/webcams') {
    const r = await cams()
    return send(r.status, r.type, r.body, r.status === 200 ? 'public, max-age=86400' : 'no-store')
  }
  if (path === '/api/quietude') {
    const r = await calm()
    return send(r.status, r.type, r.body, r.status === 200 ? 'public, max-age=86400' : 'no-store', r.encoding)
  }
  if (path.startsWith('/api/clpa/')) {
    const r = await clpa(path.slice('/api/clpa/'.length))
    return send(r.status, r.type, r.body, r.status === 200 ? 'public, max-age=86400' : 'no-store', r.encoding)
  }
  if (path.startsWith('/api/lieux/')) {
    const r = await named(path.slice('/api/lieux/'.length))
    return send(r.status, r.type, r.body, r.status === 200 ? 'public, max-age=86400' : 'no-store')
  }
  if (path.startsWith('/api/parcours/')) {
    const r = await paths(path.slice('/api/parcours/'.length))
    return send(r.status, r.type, r.body, r.status === 200 ? 'public, max-age=86400' : 'no-store', r.encoding)
  }
  const file = files.get(path)
  if (!file) return send(404, 'text/plain; charset=utf-8', 'Page introuvable')
  if (file.type === 'video/mp4') {
    res.setHeader('Accept-Ranges', 'bytes')
    const part = range(req.headers.range, file.body.length)
    if (part === null) return send(416, 'text/plain', '')
    if (part) res.setHeader('Content-Range', `bytes ${part.start}-${part.end}/${file.body.length}`)
    return send(part ? 206 : 200, file.type, part ? file.body.subarray(part.start, part.end + 1) : file.body, 'public, max-age=86400')
  }
  if (file.packed) res.setHeader('Vary', 'Accept-Encoding')
  const accepted = String(req.headers['accept-encoding'] ?? '')
  const encoding = file.packed && (['br', 'gzip'] as const).find((e) => new RegExp(`\\b${e}\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))`).test(accepted))
  send(200, file.type, encoding ? file.packed![encoding] : file.body, path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', encoding)
})
server.listen(Number(process.env.PORT ?? 3000))
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => server.close(() => process.exit()).closeAllConnections())
