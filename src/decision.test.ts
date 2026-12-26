import { expect, test } from 'vitest'
import { decisionMarks, decisions, limitAt, MOST_DECISIONS } from './decision'
import type { Sample } from './geo'
import { passages } from './hazard'
import type { Verdict } from './method'
import { schedule } from './schedule'
import type { Exposure } from './terrain'

/** Montée régulière, un point tous les 20 m. */
const line: Sample[] = Array.from({ length: 401 }, (_, i) => ({ lon: 6, lat: 45 + i * 0.00018, d: i * 20, ele: 1200 + i * 2 }))
const flat = { slope: 10, aspect: 0, above: 0, partial: false } as Exposure
const terrain = (...steep: [from: number, to: number, slope: number][]) => line.map((_, i): Exposure => {
  const s = steep.find(([a, b]) => i >= a && i <= b)
  return s ? { ...flat, slope: s[2] } : flat
})
const find = (e: Exposure[], v: Verdict[] | null = null, l = line) => decisions(l, e, passages(l, e, []), v)

test("on s'arrête avant le passage, hors des pentes", () => {
  const e = terrain([100, 110, 36])
  // Juste avant, une pente trop forte pour s'y arrêter, puis un endroit dominé.
  for (let i = 95; i < 100; i++) e[i] = { ...flat, slope: 27 }
  const [d, ...rest] = find(e)
  expect(rest).toHaveLength(0)
  expect(d).toMatchObject({ i: 94, calm: true })
  expect(d.passage).toMatchObject({ from: 100, to: 110, slope: 36 })
})
test('sans répit entre deux passages, une seule décision, pour le plus sévère', () => {
  const found = find(terrain([100, 110, 32], [111, 115, 27], [116, 120, 41]))
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({ i: 99, passage: { slope: 41 } })
})
test('un passage dès le départ se décide au départ', () => expect(find(terrain([0, 10, 35]))[0]).toMatchObject({ i: 0, calm: false }))
test('le verdict compte plus que la raideur, et la liste reste courte', () => {
  const e = terrain([50, 52, 45], [100, 102, 44], [150, 152, 43], [200, 202, 42], [250, 252, 31])
  const verdicts = line.map((_, i): Verdict => (i >= 250 && i <= 252 ? 'reported' : 'ok'))
  const found = find(e, verdicts)
  expect(found).toHaveLength(MOST_DECISIONS)
  expect(found.map((d) => d.passage.slope)).toEqual([45, 44, 43, 31])
})
test('au retour par le même chemin, pas de seconde décision', () => {
  const back = [...line, ...line.slice(0, -1).reverse()].map((p, i) => ({ ...p, d: i * 20 }))
  const e = terrain([100, 110, 36])
  expect(find([...e, ...e.slice(0, -1).reverse()], null, back)).toHaveLength(1)
})
test('la limite laisse le temps de finir, et part dans le GPX', () => {
  const plan = schedule(line, 'ski', '2027-01-15T08:00', '15:00')!
  const found = find(terrain([100, 110, 36]))
  const limit = limitAt(plan, found[0].i)!
  expect(limit + plan.at.at(-1)! - plan.at[found[0].i]).toBe(plan.limit)
  expect(limitAt(plan, plan.pivot)).toBe(plan.turn)
  expect(limitAt(null, 0)).toBeNull()
  expect(decisionMarks(found, line, plan)[0].name).toMatch(/^Décision 1, \d+ h \d+ au plus tard : pente raide, 36°/)
})
