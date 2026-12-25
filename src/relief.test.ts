import { expect, it } from 'vitest'
import { boundsOf, encode, patch } from './relief'

it('place les tuiles comme la carte', () => {
  const [w, s, e, n] = boundsOf(1, 1, 0)
  expect([w, s]).toEqual([0, 0])
  expect(e).toBeCloseTo(20037508.34, 1)
  expect(n).toBeCloseTo(20037508.34, 1)
})

it('bouche les trous du LiDAR et leurs bords faussés', () => {
  const fine = new Float32Array(100).fill(2000)
  fine[0] = -99999
  fine[1] = -640
  fine[2] = 900
  const z = patch(fine, new Float32Array(100).fill(1990), 10)
  expect(Array.from(z.slice(0, 5))).toEqual([1990, 1990, 1990, 1990, 2000])
  expect(z[99]).toBe(2000)
  expect(Math.min(...z)).toBe(1990)
})

it('code les altitudes au format terrarium', () => {
  const c = encode(new Float32Array([4807.5, 0, -99999, 812.25]), 2)
  expect(c.length).toBe(6 * 6 * 4)
  const read = (col: number, row: number) => {
    const o = 4 * ((row + 2) * 6 + col + 2)
    return c[o] * 256 + c[o + 1] + c[o + 2] / 256 - 32768
  }
  expect([read(0, 0), read(1, 0), read(0, 1), read(1, 1)]).toEqual([4807.5, 0, 0, 812.25])
})
