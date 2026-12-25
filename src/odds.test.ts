import { expect, it } from 'vitest'
import type { Bulletin } from './bra'
import { DEFAULTS } from './method'
import { ELEVATED, HIGH, pointRisks, relativeRisk, routeRisk, toIndex } from './odds'
import type { Exposure } from './terrain'

it('retrouve les courbes publiées de la figure 2', () => {
  // Raideur lue sur la figure, bien au-dessus de l'altitude limite : [niveau, raideur, risque relatif].
  for (const [level, slope, risk] of [[2, 34, 2.52], [2, 37.5, 6.73], [3, 25, 1], [3, 29, 2.52], [3, 32.5, 6.73], [3, 41, 50], [4, 27, 6.73]])
    expect(Math.abs(Math.log(relativeRisk(slope, level, 1000, 1) / risk))).toBeLessThan(0.35)
})
it('place les seuils à 1 et 2', () => {
  expect([toIndex(ELEVATED), toIndex(HIGH), toIndex(1e-6), toIndex(1e6)]).toEqual([1, 2, 0, 3])
})

const at = (slope: number, z: number | null, b?: Partial<Bulletin>, level: number | null = null) => {
  const e = { around: { slope, faces: [9, 0, 0, 0, 0, 0, 0, 0] } } as unknown as Exposure
  const bulletins = new Map(b ? [[1, { altitude: null, rose: [], ...b } as Bulletin]] : [])
  return pointRisks([{ lon: 0, lat: 0, d: 0, ele: z }], [e], [1], bulletins, { ...DEFAULTS, level })[0]
}
const risks = (...l: number[]) => l.map((level) => ({ level, later: null }))
it('suit le bulletin : niveau, altitude, orientation', () => {
  expect(at(35, 2500)).toBeNull()
  expect(at(35, 2500, { risks: risks(3) })!).toBeGreaterThan(at(35, 2500, { risks: risks(2) })!)
  expect(at(35, 2500, { risks: risks(3), rose: [4] })!).toBeLessThan(at(35, 2500, { risks: risks(3), rose: [0] })!)
  const two = { risks: risks(2, 3), altitude: 2200 }
  expect(at(35, 1500, two)!).toBeLessThan(at(35, 2199, two)!)
  // Jamais moins que le niveau donné pour le bas ; altitude inconnue : au plus haut.
  expect(at(35, 1500, two)!).toBeGreaterThanOrEqual(at(35, 1500, { risks: risks(2) })!)
  expect(at(35, null, two)!).toBeGreaterThan(at(35, 2300, two)!)
})
it("itinéraire : moyenne des 250 m les plus exposés, où qu'ils soient", () => {
  const samples = Array.from({ length: 101 }, (_, i) => ({ lon: 0, lat: 0, d: i * 10, ele: 0 }))
  const values = samples.map((_, i) => (i >= 20 && i < 30 ? 2 : i >= 60 && i < 75 ? 1 : 0))
  expect(routeRisk(samples, values)!.value).toBeCloseTo((100 * 2 + 150) / 250)
  expect(routeRisk(samples, values.map((v, i) => (i < 11 ? null : v)))!.missing).toBeCloseTo(105)
  expect(routeRisk(samples, values.map(() => null))).toBeNull()
})
