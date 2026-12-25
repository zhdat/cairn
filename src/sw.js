// Garde l'application sur le téléphone, pour qu'elle s'ouvre sans réseau. Les cartes et la sortie sont gardées par la page.
// Les deux constantes sont remplies à la construction (vite.config.ts) : une nouvelle version relance l'installation.
// oxlint-disable-next-line no-unused-vars -- changer cette ligne suffit à changer le fichier
const VERSION = '__VERSION__'
const FILES = ['__FILES__']
const STORE = 'cairn-app'

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(STORE)
      .then((c) => c.addAll(FILES.map((f) => new Request(f, f.startsWith('/assets/') ? {} : { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  )
})
self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(STORE)
      for (const req of await cache.keys()) if (!FILES.includes(new URL(req.url).pathname)) await cache.delete(req)
      await self.clients.claim()
    })(),
  )
})
self.addEventListener('fetch', (e) => {
  const { origin, pathname } = new URL(e.request.url)
  if (e.request.method !== 'GET' || origin !== location.origin || !FILES.includes(pathname)) return
  // Le téléphone d'abord : en montagne, un réseau faible ferait attendre longtemps pour rien.
  e.respondWith(caches.open(STORE).then(async (c) => (await c.match(pathname)) ?? fetch(e.request)))
})
