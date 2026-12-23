import { loadEnv, type Connect, type Plugin } from 'vite'
import { bulletin } from './bra.ts'

/** Le relais du bulletin, pour `vite` et `vite preview`. En production : `server/main.ts`. */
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
