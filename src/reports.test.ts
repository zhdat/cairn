import { afterEach, expect, test, vi } from 'vitest'
import { active, flush, meetings, over, publish, waiting, withReports, type Report } from './reports'

const at = (more: Partial<Report> = {}): Report => ({ id: 'a', kind: 'wet', lat: 45, lon: 6, day: '2026-01-10', seen: '2026-01-10', text: '', yes: 0, gone: 0, mine: false, voted: null, ...more })
// Trace d'ouest en est, un point tous les 200 m environ, 55 m au nord du signalement.
const line = [-2, -1, 0, 1, 2].map((k) => ({ lon: 6 + (k + 0.5) * 0.00255, lat: 45.0005 }))
const DATE = '2026-01-11T08:00'

test('un signalement compte quelques jours, et une confirmation le prolonge', () => {
  expect(active(at(), '2026-01-13T08:00')).toBe(true)
  expect(active(at(), '2026-01-14T08:00')).toBe(false)
  expect(active(at({ seen: '2026-01-12' }), '2026-01-14T08:00')).toBe(true)
  expect(active(at({ kind: 'rocks' }), '2026-02-01T08:00')).toBe(true)
})
test('un seul avis contraire ne suffit pas à l\'écarter', () => {
  expect(over(at({ gone: 1 }))).toBe(false)
  expect(over(at({ gone: 2, yes: 2 }))).toBe(false)
  expect(over(at({ gone: 2, yes: 1 }))).toBe(true)
})
test('trouve un signalement entre deux points espacés, et ignore ceux qui sont loin', () => {
  const [m] = meetings(line, [at()], DATE)
  expect(m.away).toBeCloseTo(55.6, 0)
  expect(m.hits.every((i) => i === 1 || i === 2)).toBe(true)
  expect(m.hits.length).toBeGreaterThan(0)
  expect(meetings(line, [at({ lat: 45.003 }), at({ seen: '2025-12-01' })], DATE)).toEqual([])
  expect(meetings([], [at()], DATE)).toEqual([])
})
test('un danger aggrave le verdict, jamais l\'inverse', () => {
  const met = [{ report: at(), hits: [0, 1, 2, 3, 4], i: 0, away: 0 }]
  expect(withReports(['ok', 'far', 'unknown', 'slope', 'stop'], met)).toEqual(['reported', 'reported', 'unknown', 'slope', 'stop'])
})
test('un manque de neige reste une information', () => {
  const met = [{ report: at({ kind: 'bare' }), hits: [0], i: 0, away: 0 }]
  expect(withReports(['ok'], met)).toEqual(['ok'])
})

const kept = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) })
afterEach(() => kept.clear())
const draft = { kind: 'wet' as const, lat: 45, lon: 6, day: '2026-01-10', text: '' }
test('sans réseau, le signalement attend puis part avec le même identifiant', async () => {
  kept.set('cairn.key', 'k')
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('hors ligne')))
  expect(await publish(draft)).toBe('waiting')
  const [{ id }] = waiting()
  await flush()
  expect(waiting()).toHaveLength(1)
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string) => (asked.push(url), new Response('{}')))
  expect(await flush()).toEqual({ sent: 1, refused: null })
  expect(asked).toEqual([`/api/account/reports/${id}`])
  expect(waiting()).toEqual([])
})
test('un signalement refusé n\'est pas renvoyé sans fin, une panne le garde', async () => {
  kept.set('cairn.key', 'k')
  vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('hors ligne')))
  await publish(draft)
  vi.stubGlobal('fetch', async () => new Response('{"error":"Panne"}', { status: 500 }))
  await flush()
  expect(waiting()).toHaveLength(1)
  vi.stubGlobal('fetch', async () => new Response('{"error":"Trop vieux"}', { status: 400 }))
  expect(await flush()).toEqual({ sent: 0, refused: 'Trop vieux' })
  expect(waiting()).toEqual([])
})
