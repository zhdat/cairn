import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { bra } from './server/vite.ts'

/** Écrit `sw.js` avec la liste des fichiers à garder sur le téléphone. */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => f.startsWith('assets/') && !/\.(woff|jpg|map)$|\/decouvrir-/.test(f))
      const source = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', new Date().toISOString())
        .replace("['__FILES__']", JSON.stringify(['/', '/manifest.webmanifest', '/icon-192.png', ...files.map((f) => `/${f}`)]))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({ plugins: [react(), bra(), offline()], build: { rolldownOptions: { input: ['index.html', 'decouvrir.html'] } } })
