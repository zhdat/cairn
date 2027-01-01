import { expect, it } from 'vitest'
import type { LonLat } from './geo'
import { detour } from './roadOutings'
import { gapTo, missed, names, rough, tours } from './via'

const at = (x: number, y = 0): LonLat => [6 + x / 1000, 45 + y / 1000]
const stop = (x: number, y = 0, weight = 0) => ({ at: at(x, y), weight })
const door = at(0)

it('passe par tous les lieux demandés, dans l’ordre le plus court', () => {
  const [a, b, c] = [stop(10), stop(20), stop(20, 10)]
  const all = tours(door, [b, c, a], [], 1000, true, 5)
  expect(all.length).toBeGreaterThan(0)
  for (const path of all) expect(new Set(path)).toEqual(new Set([a, b, c]))
  expect(rough(door, all[0], true)).toBeLessThanOrEqual(rough(door, [b, c, a], true))
})

it('ajoute un détour quand la sortie demandée est plus longue', () => {
  const [aim, lake] = [stop(10), stop(10, 15, 1)]
  const [best] = tours(door, [aim], [lake], rough(door, [aim, lake], true), true, 5)
  expect(best).toContain(aim)
  expect(best).toContain(lake)
  expect(tours(door, [aim], [lake], 500, true, 5)).toEqual([[aim]])
})

it('complète par un crochet à vélo et sur route', () => {
  const via = [{ name: 'Col', at: at(10) }]
  expect(detour(door, via, 1000, 0, true)).toEqual([at(10)])
  expect(detour(door, via, 20_000, 0, true)).toHaveLength(2)
})

it('dit quand la trace ne fait que frôler un lieu', () => {
  expect(gapTo([at(0), at(20)], at(10))).toBeLessThan(1)
  expect(missed([at(0), at(20)], [{ name: 'Col', at: at(10) }])).toEqual([])
  expect(missed([at(0), at(20)], [{ name: 'Grotte', at: at(10, 1) }])[0]).toContain('110 m de Grotte')
  expect(names([{ name: 'A', at: door }, { name: 'B', at: door }, { name: 'C', at: door }])).toBe('A, B et C')
})

it('préfère un détour conforme au relief voulu à un lieu plus remarquable', () => {
  const stop = (x: number, y: number, weight: number, high = false) => ({ at: [6 + x / 1000, 45 + y / 1000] as [number, number], weight, high })
  const [goal, peak, plain] = [stop(10, 0, 0), stop(5, 15, 2, true), stop(5, -15, 0)]
  const first = (away?: (path: (typeof goal)[]) => number) => tours([6, 45], [goal], [peak, plain], 5000, true, 1, away)[0]
  expect(first()).toContain(peak)
  expect(first((path) => (path.some((p) => p.high) ? 2 : 0))).toContain(plain)
})
