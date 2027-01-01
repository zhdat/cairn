import { expect, it } from 'vitest'
import { latest, RECENT } from './recent'

const entry = (id: string, updated: number, distance = 1000) => ({ id, updated, distance, name: id, up: null })

it('met les plus récentes en tête, sans dépasser la limite', () => {
  const ids = latest([3, 9, 1, 7, 5, 8].map((t) => entry(`t${t}`, t))).map((e) => e.id)
  expect(ids).toEqual(['t9', 't8', 't7', 't5'])
  expect(ids).toHaveLength(RECENT)
})
it('laisse de côté une trace illisible', () => {
  expect(latest([entry('a', 1), entry('illisible', 2, 0)]).map((e) => e.id)).toEqual(['a'])
})
