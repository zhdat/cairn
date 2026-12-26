import { expect, test } from 'vitest'
import { crossings, near, period, quietData, type Zone } from './quiet'

const line = Array.from({ length: 101 }, (_, i) => ({ lon: 6 + i * 0.0005, lat: 45, d: i * 40 }))
const box = (w: number, e: number, s = 44.99, n = 45.01): Zone['areas'] => [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]]
const zone = (more: Partial<Zone>): Zone => ({ id: 1, name: 'Tétras', months: [12, 1, 2, 3, 4], closed: false, rules: [], url: null, areas: box(6.01, 6.02), lines: [], ...more })

test('trouve la portion traversée, à la bonne saison seulement', () => {
  const [c] = crossings(line, [zone({})], '2027-01-15')
  expect(c.metres).toBeGreaterThan(700)
  expect(c.metres).toBeLessThan(900)
  expect(line[c.spans[0].from].lon).toBeCloseTo(6.01, 3)
  expect(crossings(line, [zone({})], '2027-07-15')).toEqual([])
})
test('un aller-retour compte deux passages', () => {
  const back = [...line, ...line.slice(0, -1).reverse().map((p, i) => ({ ...p, d: 4000 + (i + 1) * 40 }))]
  expect(crossings(back, [zone({})], '2027-01-15')[0].spans).toHaveLength(2)
})
test('une zone voisine est gardée pour la carte, sans être traversée', () => {
  const beside = zone({ areas: box(6.01, 6.02, 45.003, 45.01) })
  expect(near(line, [beside, zone({ areas: box(7, 7.1) })])).toEqual([beside])
  expect(crossings(line, [beside], '2027-01-15')).toEqual([])
})
test('une zone interdite passe avant une plus longue', () =>
  expect(crossings(line, [zone({ areas: box(6, 6.04) }), zone({ id: 2, closed: true })], '2027-01-15').map((c) => c.zone.id)).toEqual([2, 1]))
test('écrit la période', () => {
  expect(period([1, 2, 3, 4, 12])).toBe('de décembre à avril')
  expect(period([4, 5, 6])).toBe("d'avril à juin")
  expect(period([5])).toBe('en mai')
  expect(period([1, 2, 6, 7])).toBe('de janvier à février et de juin à juillet')
  expect(period(Array.from({ length: 12 }, (_, i) => i + 1))).toBe("toute l'année")
})
test('dessine surfaces et lignes', () => expect(quietData([zone({ lines: [[[6, 45], [6.1, 45]]] })]).map((f) => f.geometry.type)).toEqual(['MultiPolygon', 'MultiLineString']))
