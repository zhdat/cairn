import { describe, expect, it } from 'vitest'
import { group, pitches, toLine, walkable } from './camp'

const SIZE = 60
const grid = (f: (c: number, r: number) => number) => Float32Array.from({ length: SIZE * SIZE }, (_, i) => f(i % SIZE, Math.floor(i / SIZE)))
const bare = grid(() => 0)
/** Versant à 30 %, avec un replat de `w` × `h` mètres au milieu. */
const shelf = (w: number, h: number) => grid((c, r) => (Math.abs(c - 30) <= w / 2 && Math.abs(r - 30) <= h / 2 ? 1000 : 1000 + (c - 30) * 0.3 + (c < 30 ? -3 : 3)))

describe('places de tente', () => {
  it('mesure la pente et refuse ce qui penche trop', () => {
    const gentle = pitches(grid((c) => 1000 + c * 0.05), bare, SIZE)
    expect(gentle.length).toBeGreaterThan(500)
    expect(gentle[0].slope).toBeCloseTo(5, 1)
    expect(pitches(grid((c, r) => 1000 + c * 0.07 + r * 0.07), bare, SIZE)).toEqual([])
  })
  it('refuse les bosses, les buissons, les arbres et les mesures absentes', () => {
    expect(pitches(grid((c, r) => 1000 + ((c + r) % 2) * 0.4), bare, SIZE)).toEqual([])
    expect(pitches(grid(() => 1000), grid(() => 0.8), SIZE)).toEqual([])
    expect(pitches(grid(() => 1000), grid(() => -9999), SIZE)).toEqual([])
    expect(pitches(grid(() => -9999), bare, SIZE)).toEqual([])
    // Un seul buisson n'interdit que ce qui le touche.
    const around = pitches(grid(() => 1000), grid((c, r) => (c === 30 && r === 30 ? 2 : 0)), SIZE)
    expect(around.length).toBeGreaterThan(500)
    expect(around.some((p) => Math.abs(p.c - 30) <= 2 && Math.abs(p.r - 30) <= 2)).toBe(false)
  })
  it('adapte la place au nombre de tentes, sans les superposer', () => {
    const small = pitches(shelf(6, 6), bare, SIZE)
    expect(group(small, 1, SIZE)).toHaveLength(1)
    expect(group(small, 4, SIZE)).toBeNull()
    const kept = group(pitches(shelf(24, 24), bare, SIZE), 6, SIZE)!
    expect(kept).toHaveLength(6)
    for (const a of kept) for (const b of kept) if (a !== b) expect(Math.max(Math.abs(a.c - b.c), Math.abs(a.r - b.r))).toBeGreaterThan(4)
  })
  it('ne fait pas franchir une barre pour rejoindre la tente', () => {
    const cliff = grid((c) => (c < 40 ? 1000 : 1010))
    expect(walkable(cliff, { c: 36, r: 30 }, SIZE)).toBe(true)
    expect(walkable(cliff, { c: 50, r: 30 }, SIZE)).toBe(false)
  })
  it('mesure la distance à un chemin', () => {
    expect(toLine([6, 45.001], [[5.99, 45], [6.01, 45]])).toBeCloseTo(111.2, 0)
  })
})
