import { expect, it } from 'vitest'
import type { LonLat } from './geo'
import { connected, distinct, gap, join, type Part } from './known'

const part = (tricky: boolean, ...path: LonLat[]): Part => ({ path, name: 'x', tricky })
const [a, b, c, d]: LonLat[] = [[6, 45], [6.01, 45], [6.02, 45], [6.03, 45]]
const parts = [
  part(false, d, c),
  part(false, a, b),
  part(false, b, [6.015, 45.02], c), // variante longue
  part(true, c, [6.015, 45.001], b),
  part(true, b, [6.015, 45.001], c), // même morceau, livré deux fois
]

it('assemble les morceaux par la variante la plus courte', () => {
  const r = join(parts, a, d)
  expect(r.points).toEqual([a, b, [6.015, 45.001], c, d])
  expect(r.tricky).toBe(true)
})
it('ignore un itinéraire du même nom situé ailleurs', () => {
  const far = part(false, [2, 43], [2.01, 43])
  expect(connected([far, ...parts], [6.005, 45])).not.toContain(far)
  expect(connected([far, ...parts], [2, 43.001])).toEqual([far])
})
it('refuse un itinéraire coupé', () => expect(() => join([parts[0], parts[1]], a, d)).toThrow())
it('ne dessine qu\'une fois un morceau partagé, en gardant son passage délicat', () => {
  const path: LonLat[] = [a, b, c]
  const once = distinct([{ path, tricky: false }, { path: path.toReversed(), tricky: true }, { path, tricky: false }, { path: [c, d], tricky: false }])
  expect(once.map((t) => t.tricky)).toEqual([true, false])
})
it('mesure la distance au tracé, pas à son rectangle englobant', () => {
  const diagonal: LonLat[] = [[6, 45], [6.1, 45.1]]
  expect(gap(diagonal, [6.05, 45.05])).toBeLessThan(0.0001)
  expect(gap(diagonal, [6.09, 45.01])).toBeGreaterThan(0.04)
})
