import { expect, test } from 'vitest'
import { densify, type LonLat } from './geo'
import { around, follow, spotsNear } from './where'

const A: LonLat = [6, 45]
const B: LonLat = [6.02, 45]
const line = densify([A, B, A])
const middle: LonLat = [6.01, 45.0001]

test('un aller-retour donne deux endroits possibles', () => {
  const spots = spotsNear(line, middle)
  expect(spots).toHaveLength(2)
  expect(spots[0].away).toBeLessThan(25)
})

test('le retour est choisi une fois le sommet atteint', () => {
  const spots = spotsNear(line, middle)
  expect(follow(line, spots, 0)).toBe(spots[0])
  expect(follow(line, spots, line.at(-1)!.d / 2)).toBe(spots[1])
})

test('au demi-tour, un seul endroit', () => expect(spotsNear(line, B)).toHaveLength(1))

test('passage en cours, puis suivant', () => {
  const [p, q] = [{ from: 10, to: 15 }, { from: 30, to: 40 }]
  expect(around(line, [p, q], 12, 30)).toMatchObject({ here: p, next: q })
  expect(around(line, [p, q], 5, 30)).toMatchObject({ here: undefined, next: p })
  expect(around(line, [p, q], 9, 30).here).toBe(p)
  expect(around(line, [p, q], 50, 30)).toMatchObject({ here: undefined, next: undefined })
})
