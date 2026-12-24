import { mkdtempSync, readdirSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cellsOf } from '../src/clpa'
import { CAP, load, zones } from './clpa'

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
const area = { type: 'Polygon', coordinates: [[[6.4, 45], [6.5, 45], [6.5, 45.1], [6.4, 45]]] }
const one = () => Response.json({ features: [{ geometry: area }] })
const read = (r: { body: string | Buffer }) => JSON.parse(gunzipSync(r.body as Buffer).toString())

it('ne perd aucune zone quand le service coupe à 500', async () => {
  const points = Array.from({ length: 1800 }, (_, i) => [6.4 + ((i % 60) + 0.5) / 400, 45 + (Math.floor(i / 60) + 0.5) / 200])
  vi.stubGlobal('fetch', async (url: string) => {
    const [s, w, n, e] = new URL(url).searchParams.get('BBOX')!.split(',').map(Number)
    const inside = points.filter(([x, y]) => x >= w && x <= e && y >= s && y <= n)
    return Response.json({ features: inside.slice(0, CAP).map((coordinates) => ({ geometry: { type: 'Point', coordinates } })) })
  })
  const found = await load('zont_alp', [6.4, 45, 6.6, 45.2])
  expect(new Set(found.map((f) => String(f.coordinates))).size).toBe(1800)
})
it('garde un carré sur disque, sans doublon', async () => {
  const f = vi.fn(async () => one())
  vi.stubGlobal('fetch', f)
  expect(read(await zones(dir)('32,225'))).toEqual({ areas: [area.coordinates], lines: [] })
  expect(f).toHaveBeenCalledTimes(4)
  await zones(dir)('32,225')
  expect(f).toHaveBeenCalledTimes(4)
})
it('n’enregistre pas un échec, et sert l’ancienne version pendant une panne', async () => {
  const f = vi.fn(async () => new Response('', { status: 500 }))
  vi.stubGlobal('fetch', f)
  expect((await zones(dir)('32,225')).status).toBe(502)
  expect(readdirSync(dir)).toEqual([])
  vi.stubGlobal('fetch', async () => one())
  await zones(dir)('32,225')
  utimesSync(join(dir, '32,225.json.gz'), 0, 0)
  vi.stubGlobal('fetch', f)
  expect(read(await zones(dir)('32,225')).areas).toHaveLength(1)
}, 10_000)
it('n’accepte une réponse vide que si le décompte est nul', async () => {
  const answer = (count: number) => async (url: string) => new Response(url.includes('RESULTTYPE=hits') ? `<x numberMatched="${count}"/>` : '')
  vi.stubGlobal('fetch', answer(0))
  expect(await load('lint_alp', [6.4, 45, 6.6, 45.2])).toEqual([])
  vi.stubGlobal('fetch', answer(12))
  await expect(load('lint_alp', [6.4, 45, 6.6, 45.2])).rejects.toThrow('réponse vide')
})
it('ne demande rien hors des massifs couverts', async () => {
  const f = vi.fn()
  vi.stubGlobal('fetch', f)
  expect(read(await zones(dir)('11,244')).areas).toEqual([])
  expect((await zones(dir)('../x')).status).toBe(400)
  expect(f).not.toHaveBeenCalled()
})
it('trouve les carrés d’une tuile', () => {
  expect(cellsOf(13, 4242, 2949)).toEqual(['32,224'])
  expect(cellsOf(9, 265, 184).length).toBeGreaterThan(8)
})
