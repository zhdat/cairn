import { expect, test, vi } from 'vitest'
import { createCursor } from './cursor'

test('prévient seulement quand le point change', () => {
  const c = createCursor()
  const run = vi.fn()
  const stop = c.subscribe(run)
  c.set(null)
  expect(run).not.toHaveBeenCalled()
  c.set(4)
  c.set(4)
  expect(c.get()).toBe(4)
  expect(run).toHaveBeenCalledTimes(1)
  stop()
  c.set(null)
  expect(run).toHaveBeenCalledTimes(1)
  expect(c.get()).toBeNull()
})
