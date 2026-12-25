import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cellsIn } from '../src/parcours'
import { chain, follow, parcours, toParcours, type Relation } from './parcours'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cairn-'))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  rmSync(dir, { recursive: true })
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
/** Point sur une grille d'environ 100 m. */
const p = (x: number, y = 0): [number, number] => [6 + x / 1000, 45 + y / 1000]
const way = (...points: [number, number][]) => ({ type: 'way', role: '', geometry: points.map(([lon, lat]) => ({ lon, lat })) })
const relation = (tags: Record<string, string>, ...members: Relation['members'] & object): Relation => ({ id: 7, tags: { route: 'bicycle', name: 'Tour', ...tags }, members })

it('remet les tronçons bout à bout, quel que soit leur sens', () => {
  expect(chain([[p(1), p(0)], [p(1), p(2)], [p(3), p(2)]])).toEqual([[p(0), p(1), p(2), p(3)]])
  // Désordonnés.
  expect(chain([[p(0), p(1)], [p(2), p(3)], [p(1), p(2)]])[0]).toHaveLength(4)
})
it('suit une boucle avec son accès, à l’aller et au retour', () => {
  const loop = [p(1), p(2), p(2, 1), p(1, 1), p(1)]
  const { points, partial } = follow([[p(0), p(1)], loop])
  expect([points[0], points.at(-1), points.length, partial]).toEqual([p(0), p(0), 7, false])
})
it('comble un petit trou et signale un grand', () => {
  expect(follow([[p(0), p(5)], [p(6), p(9)]])).toEqual({ points: [p(0), p(5), p(6), p(9)], partial: false })
  expect(follow([[p(0), p(5)], [p(50), p(52)]])).toEqual({ points: [p(0), p(5)], partial: true })
})
it('écarte les variantes et coupe au bord du carré', () => {
  const cut = way(p(0), p(1))
  const r = relation({ distance: '12,5 km' }, { ...way(p(0), p(9)), role: 'alternative' }, { ...cut, geometry: [...cut.geometry, null, ...way(p(5), p(6)).geometry] })
  expect(toParcours(r)).toMatchObject({ kind: 'road', km: 12.5, lines: [[p(0), p(1)], [p(5), p(6)]] })
  expect(toParcours({ ...r, tags: { route: 'bicycle' } })).toBeNull()
})
it('garde une réponse sur disque, et refuse une adresse inconnue', async () => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ elements: [relation({}, way(p(0), p(1)))] }))
  vi.stubGlobal('fetch', f)
  const r = await parcours(dir)('route/12,90')
  expect(JSON.parse(gunzipSync(r.body as Buffer).toString())).toHaveLength(1)
  expect(String(f.mock.calls[0][1].body)).toContain(encodeURIComponent('45,6,45.5,6.5'))
  await parcours(dir)('route/12,90')
  // Reçu en entier avec la liste : le charger ne redemande rien.
  const whole = await parcours(dir)('r7')
  expect(JSON.parse(gunzipSync(whole.body as Buffer).toString())).toEqual({ name: 'Tour', points: [p(0), p(1)], partial: false })
  expect(f).toHaveBeenCalledTimes(1)
  for (const id of ['../x', 'route/1', 'r0', 'r1;out', '']) expect((await parcours(dir)(id)).status).toBe(400)
  // Loin de la France : rien à demander.
  expect((await parcours(dir)('route/60,90')).status).toBe(200)
  expect(f).toHaveBeenCalledTimes(1)
})
it('redemande en entier un parcours coupé par le bord du carré', async () => {
  const cut = way(p(0), p(1))
  const f = vi.fn(async () => Response.json({ elements: [relation({}, { ...cut, geometry: [...cut.geometry, null] })] }))
  vi.stubGlobal('fetch', f)
  await parcours(dir)('route/12,90')
  await parcours(dir)('r7')
  expect(f).toHaveBeenCalledTimes(2)
})
it('n’enregistre ni une panne ni un calcul interrompu', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', async () => Response.json({ elements: [], remark: 'runtime error: Query timed out' }))
  const r = parcours(dir)('trails')
  await vi.runAllTimersAsync()
  vi.useRealTimers()
  expect((await r).status).toBe(502)
  expect(readdirSync(dir)).toEqual([])
})
it('nomme un sentier par son numéro ou sa balise, et écarte ce qui n’est pas du vélo de route', () => {
  const named = (tags: Record<string, string>) => toParcours({ id: 1, tags, members: [way(p(0), p(1))] })?.name
  expect(named({ route: 'hiking', ref: 'Jaune 2' })).toBe('Sentier Jaune 2')
  expect(named({ route: 'hiking', 'osmc:symbol': 'red:white:red_bar' })).toBe('Sentier balisé : trait rouge')
  expect(named({ route: 'foot' })).toBeUndefined()
  expect(named({ route: 'bicycle', name: 'Boucle Provence Mines d’Énergies' })).toBeTruthy()
  for (const name of ['Ligne 3 - Sud', 'Liaison Cyclable Trets', 'Tour VTT', '']) expect(named({ route: 'bicycle', name })).toBeUndefined()
  expect(named({ route: 'mtb', name: 'Tour' })).toBeUndefined()
})
it('lit les circuits Geotrek, page après page, sans quitter le service', async () => {
  const trek = (id: number, practice: number) => ({ id, name: `T${id}`, length_2d: 11234, practice, geometry: { type: 'LineString', coordinates: [[...p(0), 900], [...p(1), 910]] } })
  const f = vi.fn(async (url: string) =>
    Response.json(url.includes('page=2') ? { next: 'https://ailleurs.example/x', results: [trek(2, 14), trek(3, 2)] } : { next: 'http://geotrek-admin.ecrins-parcnational.fr/api/v2/trek/?page=2', results: [trek(1, 8)] }))
  vi.stubGlobal('fetch', f)
  const get = parcours(dir)
  const list = JSON.parse(gunzipSync((await get('geotrek/0')).body as Buffer).toString())
  expect(list.map((x: { id: string; kind: string; km: number }) => [x.id, x.kind, x.km])).toEqual([['g0-1', 'trail', 11.2], ['g0-2', 'road', 11.2]])
  expect(JSON.parse(gunzipSync((await get('g0-1')).body as Buffer).toString())).toEqual({ name: 'T1', points: [p(0), p(1)], partial: false })
  expect(f).toHaveBeenCalledTimes(2)
  expect((await get('geotrek/9')).status).toBe(400)
})
it('ne fait pas attendre la carte derrière la liste nationale', async () => {
  vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => (String(init.body).includes('area') ? new Promise(() => {}) : Promise.resolve(Response.json({ elements: [] })))))
  const get = parcours(dir)
  void get('trails')
  expect((await get('sentier/10,86')).status).toBe(200)
})
it('demande les carrés visibles, le centre d’abord', () => {
  expect(cellsIn([5.6, 45.1, 6.2, 45.4])).toHaveLength(2)
  expect(cellsIn([5.1, 44.6, 6.4, 45.9])[0]).toBe('11,90')
  expect(cellsIn([-5, 42, 8, 51])).toHaveLength(16)
})
