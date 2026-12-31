import { gzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { lieux, likeness, search, toLieux, words } from './lieux'

afterEach(() => vi.unstubAllGlobals())
const nodes: Parameters<typeof toLieux>[0] = [
  { id: 1, lon: 5.3635376, lat: 43.2151684, tags: { natural: 'saddle', mountain_pass: 'yes', name: 'Pas de la Demi-Lune', ele: '231' } },
  { id: 2, lon: 5.3635273, lat: 43.2151585, tags: { tourism: 'viewpoint', name: 'Pas de la Demi Lune' } },
  { id: 3, lon: 5.7, lat: 45.3, tags: { natural: 'cave_entrance', access: 'no' } },
  { id: 4, lon: 5.8, lat: 45.3, tags: { natural: 'peak' } },
]
const all = toLieux(nodes).map((lieu) => ({ lieu, words: words(lieu.name) }))

it('garde les grottes sans nom, pas les autres', () => {
  expect(toLieux(nodes).map((l) => [l.id, l.kind])).toEqual([[1, 'pass'], [2, 'view'], [3, 'cave']])
  expect(toLieux(nodes)[2]).toEqual({ id: 3, kind: 'cave', name: '', at: [5.7, 45.3], closed: true })
})

it('trouve un col sans tiret ni accent, une seule fois', () => {
  for (const q of ['pas de la demi lune', 'Pas de la Demi-Lune', 'pas demi lun']) expect(search(all, q).map((l) => l.id)).toEqual([1])
  expect(search(all, 'pas de la demi lune')[0].score).toBe(1)
  expect(search(all, 'demi lune de miel')).toEqual([])
  expect(likeness(words('col'), words('Col Vert'))).toBeLessThan(0.5)
})

it('répond par la commune, et survit à son absence', async () => {
  const ask = lieux(async () => ({ status: 200, type: 'application/json', body: gzipSync(JSON.stringify(toLieux(nodes))) }))
  vi.stubGlobal('fetch', async () => { throw new Error('panne') })
  expect(JSON.parse(String((await ask('cherche/demi%20lune')).body))[0].where).toBe('')
  vi.stubGlobal('fetch', async () => Response.json([{ nom: 'Marseille', codeDepartement: '13' }]))
  expect(JSON.parse(String((await ask('cherche/demi%20lune')).body))[0].where).toBe('Marseille, 13')
  expect(JSON.parse(String((await ask('grottes')).body))).toHaveLength(1)
  expect((await ask('cherche/%E0%A4%A')).status).toBe(400)
})
