import { expect, it } from 'vitest'
import { range } from './range.ts'

it('lit la partie demandée', () => {
  expect(range('bytes=0-1', 100)).toEqual({ start: 0, end: 1 })
  expect(range('bytes=40-', 100)).toEqual({ start: 40, end: 99 })
  expect(range('bytes=40-900', 100)).toEqual({ start: 40, end: 99 })
  expect(range('bytes=-10', 100)).toEqual({ start: 90, end: 99 })
  expect(range('bytes=-900', 100)).toEqual({ start: 0, end: 99 })
})

it('refuse ce qui sort du fichier, et ignore ce qui n\'est pas compris', () => {
  expect(range('bytes=100-', 100)).toBeNull()
  expect(range('bytes=-0', 100)).toBeNull()
  for (const h of [undefined, '', 'bytes=-', 'bytes=0-1,5-6', 'bytes=9-3', 'lignes=1-2']) expect(range(h, 100)).toBeUndefined()
})
