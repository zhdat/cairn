import { expect, it } from 'vitest'
import { best, byDay, type Scene } from './snow'

const scene = (datetime: string, clouds: number): Scene => ({ properties: { datetime, 'eo:cloud_cover': clouds } })

it('regroupe les passages par jour, le plus récent en tête', () => {
  expect(
    byDay([
      scene('2026-12-02T10:44:21Z', 3),
      scene('2026-12-14T10:33:49Z', 84),
      scene('2026-12-14T10:43:41Z', 38),
      scene('2026-12-09T10:34:31Z', 57),
    ]),
  ).toEqual([
    { day: '2026-12-14', clouds: 38 },
    { day: '2026-12-09', clouds: 57 },
    { day: '2026-12-02', clouds: 3 },
  ])
})

it('préfère une image récente un peu voilée à une vieille image nette, et évite les ciels couverts', () => {
  const now = Date.parse('2026-12-24')
  const old = { day: '2026-10-28', clouds: 0 }
  const veiled = { day: '2026-12-01', clouds: 28 }
  const covered = { day: '2026-12-22', clouds: 100 }
  expect(best([covered, veiled, old], now)).toBe('2026-12-01')
  expect(best([covered, { day: '2026-12-02', clouds: 3 }, veiled], now)).toBe('2026-12-02')
  expect(best([], now)).toBeNull()
})
