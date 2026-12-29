// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, expect, test, vi } from 'vitest'
import { parseBulletin } from './bra'
import { densify } from './geo'
import { dropTiles, keepTiles, tilesAlong } from './offline'
import { forget, inSeason, loadAll, opening, ordered, outdated, save, type Kept } from './trip'

const bulletin = parseBulletin(readFileSync('src/fixtures/belledonne.xml', 'utf8'))
const answers = [{ id: 8, name: 'Belledonne', bulletin }]
const day = bulletin.until.slice(0, 10)

test('un bulletin en cours ne déclenche rien', () => expect(outdated({ answers, start: `${day}T08:00` }, `${day}T09:00`)).toBeNull())
test('un bulletin dépassé est signalé, même pendant la sortie', () =>
  expect(outdated({ answers, start: `${day}T08:00` }, `${day}T23:59`)).toMatch(/^Bulletin périmé/))
test('un départ trop tardif pour le bulletin est signalé', () =>
  expect(outdated({ answers, start: '2099-01-01T08:00' }, `${day}T09:00`)).toMatch(/ne couvre pas/))
test('sans bulletin, une analyse de la veille est signalée', () =>
  expect(outdated({ answers: [], start: '2026-01-10T08:00' }, '2026-01-11T08:00')).toMatch(/^Analyse faite pour/))

/** Cache du navigateur, en mémoire. */
function store() {
  const all = new Map<string, Map<string, string>>()
  const url = (r: string | Request) => new URL(typeof r === 'string' ? r : r.url, 'https://cairn.test').href
  vi.stubGlobal('caches', {
    open: async (name: string) => {
      const box = all.get(name) ?? all.set(name, new Map()).get(name)!
      return {
        put: async (r: string, res: Response) => void box.set(url(r), await res.text()),
        match: async (r: string) => (box.has(url(r)) ? new Response(box.get(url(r))) : undefined),
        delete: async (r: string) => box.delete(url(r)),
        keys: async () => [...box.keys()].map((u) => ({ url: u })),
      }
    },
  })
  return all
}
afterEach(() => vi.unstubAllGlobals())
const plan = (id: string, start: string, role: Kept['role'] = 'goal') => ({ id, role, start, name: id, line: densify([[6, 45], [6.01, 45]]) }) as unknown as Kept

test('la sortie de l\'ancienne version est retrouvée, une seule fois', async () => {
  store()
  const { id: _, role: __, ...old } = plan('x', '2027-01-15T08:00')
  await (await caches.open('cairn-trip')).put('/sortie.json', new Response(JSON.stringify(old)))
  expect(await loadAll()).toMatchObject([{ id: 'ancienne', role: 'goal', name: 'x' }])
  expect(await loadAll()).toHaveLength(1)
})
test('plusieurs sorties, l\'objectif d\'abord ; en effacer une laisse les autres', async () => {
  store()
  for (const t of [plan('c', '2027-01-16T08:00'), plan('b', '2027-01-15T07:00', 'fallback'), plan('a', '2027-01-15T08:00')]) await save(t)
  expect((await loadAll()).map((t) => t.id)).toEqual(['a', 'b', 'c'])
  await forget('a', [])
  expect((await loadAll()).map((t) => t.id)).toEqual(['b', 'c'])
})
test('à l\'ouverture, la sortie du jour passe avant la dernière regardée', () => {
  const all = ordered([plan('sam', '2027-01-16T08:00'), plan('dim', '2027-01-17T08:00'), plan('repli', '2027-01-17T08:00', 'fallback')])
  expect(opening(all, 'sam', '2027-01-17')?.id).toBe('dim')
  expect(opening(all, 'repli', '2027-01-17')?.id).toBe('repli')
  expect(opening(all, 'dim', '2027-01-10')?.id).toBe('dim')
  expect(opening(all, null, '2027-01-10')?.id).toBe('sam')
  expect(opening([], null, '2027-01-10')).toBeUndefined()
})
test('la carte d\'un repli survit à la préparation de l\'objectif', async () => {
  const all = store()
  vi.stubGlobal('fetch', async () => new Response('tuile'))
  const [a, b] = [densify([[6, 45], [6.005, 45]]), densify([[6.3, 45.3], [6.305, 45.3]])]
  const signal = new AbortController().signal
  expect(await keepTiles(a, [], signal, () => {})).toBe(0)
  await keepTiles(b, [a], signal, () => {})
  const both = new Set([...tilesAlong(a), ...tilesAlong(b)]).size
  expect(all.get('cairn-tiles')!.size).toBe(both)
  await dropTiles([a])
  expect(all.get('cairn-tiles')!.size).toBe(tilesAlong(a).length)
})

test('en course et à vélo, pas d\'avalanche ; sport inconnu, on en parle', () => {
  const winter = { line: [{ lon: 6, lat: 45, d: 0, ele: 2000 }], start: '2027-01-15T08:00' }
  expect(inSeason({ ...winter, sport: 'run' })).toBe(false)
  expect(inSeason({ ...winter, sport: 'bike' })).toBe(false)
  expect(inSeason({ ...winter, sport: 'hike' })).toBe(true)
  expect(inSeason(winter)).toBe(true)
})
