import { expect, it } from 'vitest'
import { index } from './clpa'
import type { Sample } from './geo'
import type { Exposure } from './terrain'
import { onFoot, rings, typical } from './typical'

const e = (x: Partial<Exposure>): Exposure =>
  ({ slope: 20, aspect: 0, own: [], above: 0, over: [], top: null, near: null, here: 20, hollow: 0, area: 0, partial: false, ...x })
const samples = Array.from({ length: 60 }, (_, i) => ({ lon: 6, lat: 45, d: i * 20, ele: 2000 })) as Sample[]

it('gradue le terrain avalancheux sans le bulletin', () => {
  expect(typical(e({}), true)).toBe(0)
  expect(typical(e({ slope: 45, area: 0.05 }), false)).toBe(0) // talus
  expect(typical(e({ slope: 32, area: 3 }), false)).toBe(1)
  expect(typical(e({ slope: 37, area: 3 }), false)).toBe(2)
  expect(typical(e({ slope: 37, area: 3, hollow: 3 }), false)).toBe(3)
  expect(typical(e({ slope: 37, area: 3 }), true)).toBe(3)
  expect(typical(e({ slope: 37, area: 3, wood: true }), false)).toBe(0) // forêt dense
  expect(typical(e({ slope: 37, area: 3, wood: true }), true)).toBe(3) // déjà avalanchée
  expect(typical(e({ above: 1 }), true)).toBe(1) // sous une pente, dans une zone connue
})
it('garde les points les plus typiques, bien espacés', () => {
  const grades = samples.map((_, i) => (i === 10 ? 3 : i > 4 && i < 40 ? 1 : 0))
  const r = rings(samples, grades, samples.map(() => 35))
  expect(r).toContainEqual({ i: 10, grade: 3 })
  r.slice(1).forEach((x, k) => expect(samples[x.i].d - samples[r[k].i].d).toBeGreaterThanOrEqual(400))
})
it('repère les passages à pied, réunit les proches et ignore les trop courts', () => {
  const steep = [5, 6, 7, 10, 11, 30]
  expect(onFoot(samples, samples.map((_, i) => e({ here: steep.includes(i) ? 42 : 30 })))).toEqual([{ from: 5, to: 11 }])
  expect(onFoot(samples, samples.map(() => e({ here: 36 })))).toEqual([])
  expect(onFoot(samples, samples.map(() => e({ here: 36, hollow: -4 })))).toHaveLength(1)
})
it('situe un point dans les zones connues, trous exclus, et près des couloirs', () => {
  const square = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]]
  const known = index({ areas: [[square(0, 1), square(0.4, 0.6)]], lines: [[[2, 0], [2, 1]]] })
  expect([known(0.2, 0.2), known(0.5, 0.5), known(1.5, 0.5), known(2.0002, 0.5), known(2.001, 0.5)]).toEqual([true, false, false, true, false])
})
