import { expect, it } from 'vitest'
import { best, byDay, spotsAround, type Scene } from './snow'

/** Image couvrant les longitudes de 5 à `east`. */
const scene = (datetime: string, clouds: number, east = 7): Scene => ({
  properties: { datetime, 'eo:cloud_cover': clouds },
  geometry: { type: 'Polygon', coordinates: [[[5, 44], [east, 44], [east, 46], [5, 46], [5, 44]]] },
})
const spots = spotsAround([6, 45])

it('regroupe les passages par jour, le plus récent en tête', () => {
  expect(
    byDay([
      scene('2026-12-02T10:44:21Z', 3),
      scene('2026-12-14T10:33:49Z', 84),
      scene('2026-12-14T10:43:41Z', 38),
      scene('2026-12-09T10:34:31Z', 57),
    ], spots),
  ).toEqual([
    { day: '2026-12-14', clouds: 38, cover: 1 },
    { day: '2026-12-09', clouds: 57, cover: 1 },
    { day: '2026-12-02', clouds: 3, cover: 1 },
  ])
})

it('préfère une image récente un peu voilée à une vieille image nette, et évite les ciels couverts', () => {
  const now = Date.parse('2026-12-24')
  const old = { day: '2026-10-28', clouds: 0, cover: 1 }
  const veiled = { day: '2026-12-01', clouds: 28, cover: 1 }
  const covered = { day: '2026-12-22', clouds: 100, cover: 1 }
  expect(best([covered, veiled, old], now)).toBe('2026-12-01')
  expect(best([covered, { day: '2026-12-02', clouds: 3, cover: 1 }, veiled], now)).toBe('2026-12-02')
  expect(best([], now)).toBeNull()
})

it('mesure la part des alentours couverte, et écarte un jour sans image au centre', () => {
  const [half, ...rest] = byDay([scene('2026-12-14T10:33:49Z', 10, 6.01), scene('2026-12-09T10:34:31Z', 5, 5.99)], spots)
  expect(rest).toEqual([])
  expect(half.cover).toBeCloseTo(0.6)
  // Deux images du même jour se complètent ; la moins nuageuse compte là où elles se recouvrent.
  const [both] = byDay([scene('2026-12-14T10:33:49Z', 10, 6.01), scene('2026-12-14T10:43:49Z', 40)], spots)
  expect(both).toEqual({ day: '2026-12-14', clouds: 22, cover: 1 })
})

it('préfère une image entière à une image plus récente mais coupée', () => {
  const now = Date.parse('2026-12-24')
  expect(best([{ day: '2026-12-12', clouds: 2, cover: 0.55 }, { day: '2026-12-02', clouds: 5, cover: 1 }], now)).toBe('2026-12-02')
})
