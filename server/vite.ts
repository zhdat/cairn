import { loadEnv, type Connect, type Plugin } from 'vite'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { accounts } from './accounts.ts'
import { history } from './avalanches.ts'
import { bulletin } from './bra.ts'
import { zones } from './clpa.ts'
import { lieux } from './lieux.ts'
import { parcours } from './parcours.ts'
import { quiet } from './quiet.ts'
import { transfers } from './transfer.ts'
import { webcams } from './webcams.ts'

/** Les relais du bulletin et des avalanches signalées, pour `vite` et `vite preview`. En production : `server/main.ts`. */
export function bra(): Plugin {
  const mount = (middlewares: Connect.Server, mode: string, dir: string) => {
    const avalanches = history(join(dir, 'data/avalanches.json'))
    middlewares.use('/api/avalanches', async (_, res) => {
      const r = await avalanches()
      res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': 'no-store' }).end(r.body)
    })
    // À la première demande : ni les tests ni la construction n'ont besoin de la base.
    let users: ReturnType<typeof accounts> | undefined
    const open = () => {
      mkdirSync(join(dir, 'data'), { recursive: true })
      return accounts(join(dir, 'data/comptes.db'), { legal: { controller: 'Développement', contact: 'contact@example.fr', host: 'cet ordinateur' } })
    }
    middlewares.use('/api/account/', async (req, res) => {
      const r = await (users ??= open()).handle(req, (req.url ?? '').replace(/^\/|\?.*$/g, ''))
      res.writeHead(r.status, { ...r.headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(r.body)
    })
    const transfer = transfers()
    middlewares.use('/api/transfer', async (req, res) => {
      const r = await transfer.handle(req, (req.url ?? '').replace(/^\/|\?.*$/g, ''))
      res.writeHead(r.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(r.body)
    })
    const cams = webcams(join(dir, 'data/webcams.json'))
    middlewares.use('/api/webcams', async (_, res) => {
      const r = await cams()
      res.writeHead(r.status, { 'Content-Type': r.type }).end(r.body)
    })
    const calm = quiet(join(dir, 'data/quietude.json.gz'))
    middlewares.use('/api/quietude', async (_, res) => {
      const r = await calm()
      res.writeHead(r.status, { 'Content-Type': r.type, ...(r.encoding && { 'Content-Encoding': r.encoding }) }).end(r.body)
    })
    const clpa = zones(join(dir, 'data/clpa'))
    middlewares.use('/api/clpa/', async (req, res) => {
      const r = await clpa((req.url ?? '').replace(/^\/|\?.*$/g, ''))
      res.writeHead(r.status, { 'Content-Type': r.type, ...(r.encoding && { 'Content-Encoding': r.encoding }) }).end(r.body)
    })
    const paths = parcours(join(dir, 'data/parcours'))
    middlewares.use('/api/parcours/', async (req, res) => {
      const r = await paths((req.url ?? '').replace(/^\/|\?.*$/g, ''))
      res.writeHead(r.status, { 'Content-Type': r.type, ...(r.encoding && { 'Content-Encoding': r.encoding }) }).end(r.body)
    })
    const named = lieux(() => paths('lieux'))
    middlewares.use('/api/lieux/', async (req, res) => {
      const r = await named((req.url ?? '').replace(/^\/|\?.*$/g, ''))
      res.writeHead(r.status, { 'Content-Type': r.type }).end(r.body)
    })
    middlewares.use('/api/bra/', async (req, res) => {
      const id = (req.url ?? '').replace(/^\/|\?.*$/g, '')
      const r = await bulletin(id, loadEnv(mode, dir, 'METEOFRANCE_').METEOFRANCE_API_KEY)
      res.writeHead(r.status, { 'Content-Type': r.type, 'Cache-Control': 'no-store' }).end(r.body)
    })
  }
  return {
    name: 'bra',
    configureServer: (s) => mount(s.middlewares, s.config.mode, s.config.root),
    configurePreviewServer: (s) => mount(s.middlewares, s.config.mode, s.config.root),
  }
}
