import { expect, test } from 'vitest'
import { locate } from './bra'
import { fetchMassifs, labelAt, massifData } from './massifs'

test('le nom de chaque massif est écrit chez lui', async () => {
  const all = await fetchMassifs()
  expect(all.length).toBeGreaterThan(30)
  const { each } = await locate(all.map(({ label: [lon, lat] }) => ({ lon, lat })))
  expect(each).toEqual(all.map((m) => m.id))
})

test('le nom évite le creux d\'un massif en U', () => {
  const [x, y] = labelAt({ polygons: [[[[0, 0], [3, 0], [3, 3], [2, 3], [2, 1], [1, 1], [1, 3], [0, 3], [0, 0]]]] })
  expect(x > 1 && x < 2 && y > 1).toBe(false)
})

test('un contour et un nom par massif', () => {
  const polygons: [number, number][][][] = [[[[0, 0], [1, 0], [1, 1], [0, 0]]]]
  const features = massifData([{ id: 8, name: 'Belledonne', polygons, label: [0.7, 0.3] }])
  expect(features.map((f) => f.geometry.type)).toEqual(['MultiPolygon', 'Point'])
  expect(features[1].properties).toEqual({ image: 'massif-8' })
})
