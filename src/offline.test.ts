import { afterEach, expect, test, vi } from 'vitest'
import { densify } from './geo'
import { download, tilesAlong } from './offline'

const line = densify([[5.98, 45.13], [6.02, 45.16]])

test('garde les deux cartes, du plus large au plus serré, sans doublon', () => {
  const keys = tilesAlong(line)
  expect(new Set(keys).size).toBe(keys.length)
  expect(keys[0]).toMatch(/^plan\/5\//)
  expect(keys.some((k) => k.startsWith('slopes/16/'))).toBe(true)
  expect(keys.length).toBeLessThan(600)
})

test('une trace trop longue perd les zooms serrés, pas des morceaux', () => {
  const keys = tilesAlong(densify([[2, 45], [6, 45]]), 600, 500)
  expect(keys.length).toBeLessThanOrEqual(500)
  const far = Math.max(...keys.map((k) => Number(k.split('/')[1])))
  expect(far).toBeLessThan(16)
  expect(far).toBeGreaterThan(8)
})

afterEach(() => (vi.unstubAllGlobals(), vi.useRealTimers()))
const answers = (...status: number[]) => {
  vi.useFakeTimers()
  const get = vi.fn(async () => new Response('', { status: status.shift() }))
  vi.stubGlobal('fetch', get)
  return get
}

test('un 404 passager est redemandé', async () => {
  answers(404, 200)
  const res = download('x', new AbortController().signal)
  await vi.runAllTimersAsync()
  expect((await res)?.ok).toBe(true)
})

test('un 404 qui dure veut dire que la carte s\'arrête là', async () => {
  const get = answers(404, 404, 404)
  const res = download('x', new AbortController().signal)
  await vi.runAllTimersAsync()
  expect(await res).toBeNull()
  expect(get).toHaveBeenCalledTimes(3)
})
