// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest'

type Props = Record<string, unknown>
let sent: Props[]
const script = () => document.querySelector<HTMLScriptElement>('script[data-website-id]')
/** Le script d'Umami arrive : il ajoute l'adresse complète, comme le vrai. */
const arrive = () => {
  Object.assign(window, { umami: { track: (build: (p: Props) => Props) => sent.push(build({ website: 'w', url: location.href, referrer: document.referrer })) } })
  script()!.onload!(new Event('load'))
}
const start = async (meta = true) => {
  if (meta) document.head.innerHTML = '<meta name="umami" data-script="https://stats.test/script.js" data-website="w">'
  const stats = await import('./stats')
  stats.startStats('telephone')
  return stats
}
beforeEach(() => {
  vi.resetModules()
  sent = []
  document.head.innerHTML = ''
  localStorage.clear()
  delete (window as { umami?: unknown }).umami
  history.replaceState(null, '', '/')
})

it("n'envoie jamais la clé contenue dans l'adresse", async () => {
  history.replaceState(null, '', '/?complet#sortie=abcdefghijkl.CLE')
  Object.defineProperty(document, 'referrer', { value: 'https://forum.test/sujet?id=3', configurable: true })
  await start()
  expect(script()!.dataset.autoTrack).toBe('false')
  arrive()
  expect(sent).toEqual([{ website: 'w', url: '/telephone', referrer: 'https://forum.test' }])
})
it("garde les actions faites avant l'arrivée du script", async () => {
  const { count } = await start()
  count('Création automatique', { sport: 'ski' })
  arrive()
  count('Import GPX')
  expect(sent.map((p) => [p.name, p.data])).toEqual([[undefined, undefined], ['Création automatique', { sport: 'ski' }], ['Import GPX', undefined]])
})
it('ne charge rien sans Umami ou après un refus', async () => {
  const { count } = await start(false)
  count('Import GPX')
  expect(script()).toBeNull()
  localStorage.setItem('cairn-sans-statistiques', '1')
  await start()
  expect(script()).toBeNull()
})
it('un refus arrête aussi la visite en cours', async () => {
  const { count, refuse } = await start()
  arrive()
  refuse(true)
  count('Export GPX')
  expect(sent).toHaveLength(1)
})
