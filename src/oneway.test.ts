import { expect, it } from 'vitest'
import { densify, length, type LonLat } from './geo'
import { cleanWrong, coming, lighten, partsOn, track, type Wrong } from './oneway'
import type { Leg } from './route'
import { clean } from './transfer'

const at = (i: number): LonLat => [6 + i * 0.001, 45]
/** Rue montée à contresens entre les points 1 et 3, puis redescendue dans le bon sens. */
const go: Leg = { path: [at(0), at(1), at(2), at(3), at(4)], state: 'ok', against: [[at(1), at(2), at(3)]] }
const back: Leg = { path: [...go.path].reverse(), state: 'ok', against: [] }
const step = length([at(0), at(1)])

it('situe un contresens à l’aller, pas au retour par la même rue', () => {
  const { points, wrong } = track([at(0), at(4), at(0)], [go, back])
  // Points alignés allégés, sauf les bouts du contresens.
  expect(points).toEqual([at(0), at(1), at(3), at(4), at(0)])
  expect(wrong!.sure).toBe(true)
  expect(wrong!.spans).toHaveLength(1)
  expect(wrong!.spans[0][0]).toBeCloseTo(step, 3)
  expect(wrong!.spans[0][1]).toBeCloseTo(3 * step, 3)
})
it('réunit un contresens coupé par un point, et compte les tronçons précédents', () => {
  const cut: Leg[] = [{ path: [at(0), at(1), at(2)], state: 'ok', against: [[at(1), at(2)]] }, { path: [at(2), at(3), at(4)], state: 'ok', against: [[at(2), at(3)]] }]
  const { spans } = track([at(0), at(2), at(4)], cut).wrong!
  expect(spans).toHaveLength(1)
  expect(spans[0][1] - spans[0][0]).toBeCloseTo(2 * step, 3)
})
it('ne dit rien quand les sens uniques sont respectés, et avoue ce qui n’est pas vérifié', () => {
  expect(track([at(0), at(4)], [{ path: go.path, state: 'ok' }]).wrong).toBeUndefined()
  expect(track([at(0), at(4)], [go, { ...back, against: null }]).wrong).toMatchObject({ sure: false, spans: [[expect.anything(), expect.anything()]] })
})
it('retrouve le contresens sur la trace du téléphone, même enregistrée à nouveau', () => {
  const sent = track([at(0), at(4), at(0)], [go, back])
  const line = densify(clean({ name: 'a', ...sent })!.points)
  const [[a, b]] = partsOn(line, sent.wrong!)
  expect([line[a].lon, line[b].lon]).toEqual([expect.closeTo(6.001, 6), expect.closeTo(6.003, 6)])
  const again = lighten(line.map((p): LonLat => [p.lon, p.lat]), partsOn(line, sent.wrong!), true)
  expect(again.wrong.spans[0][0]).toBeCloseTo(sent.wrong!.spans[0][0], 1)
  expect(again.wrong.spans[0][1]).toBeCloseTo(sent.wrong!.spans[0][1], 1)
})
it('annonce le contresens avant, pendant, puis plus rien', () => {
  const w: Wrong = { spans: [[500, 600], [1000, 1100]], sure: true }
  expect([100, 300, 490, 550, 601, 1200].map((d) => coming(w, d, 20))).toEqual([null, { gap: 200, left: 100 }, { gap: 0, left: 100 }, { gap: 0, left: 50 }, null, null])
})
it('écarte des contresens mal formés', () => {
  for (const bad of [null, 3, {}, { spans: [[1]] }, { spans: [[5, 2]] }, { spans: [['a', 'b']] }, { spans: [[-1, 2]] }]) expect(cleanWrong(bad)).toBeUndefined()
  expect(clean({ name: 'a', points: [at(0), at(1)], wrong: { spans: [[1, 2]], sure: true, x: 1 } })!.wrong).toEqual({ spans: [[1, 2]], sure: true })
})
