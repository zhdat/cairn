import { describe, expect, it } from 'vitest'
import { ascent, gradeClass, sliceLength } from './ascent'
import type { Sample } from './geo'

/** Trace d'un point tous les 20 m ; `ele` donne l'altitude selon la distance. */
const line = (length: number, ele: (d: number) => number | null): Sample[] =>
  Array.from({ length: length / 20 + 1 }, (_, i) => ({ lon: 6, lat: 45, d: i * 20, ele: ele(i * 20) }))

describe('profil détaillé', () => {
  it('découpe une montée au kilomètre, distances comptées depuis le pied', () => {
    // Plat 2 km, puis 5 km à 6 % et 3 km à 9 %.
    const all = line(10_000, (d) => 500 + (d < 2000 ? 0 : d < 7000 ? (d - 2000) * 0.06 : 300 + (d - 7000) * 0.09))
    const a = ascent(all, 100, 500, 20)!
    expect(a.length).toBe(8000)
    expect(a.slices).toHaveLength(8)
    expect(a.slices[0].from).toBe(0)
    a.slices.forEach((s, i) => expect(s.grade).toBeCloseTo(i < 5 ? 6 : 9))
    expect([a.start, a.end]).toEqual([500, 1070])
    expect(a.up).toBeCloseTo(570)
    expect(a.mean).toBeCloseTo(7.125)
    expect(a.steepest).toBeCloseTo(9)
  })
  it('accepte les deux points dans n’importe quel ordre', () => {
    const all = line(4000, (d) => d * 0.05)
    expect(ascent(all, 180, 20, 20)).toEqual(ascent(all, 20, 180, 20))
  })
  it('garde le signe d’une descente', () => {
    const a = ascent(line(6000, (d) => 1000 - d * 0.08), 0, 300, 20)!
    expect(a.mean).toBeCloseTo(-8)
    expect(a.steepest).toBeCloseTo(-8)
  })
  it('joint un reste trop court à la dernière tranche', () => {
    expect(ascent(line(6200, (d) => d * 0.05), 0, 310, 20)!.slices.at(-1)).toMatchObject({ from: 5000, to: 6200 })
    expect(ascent(line(6400, (d) => d * 0.05), 0, 320, 20)!.slices.at(-1)).toMatchObject({ from: 6000, to: 6400 })
  })
  it('ne devine pas la pente quand une altitude manque', () => {
    const a = ascent(line(6000, (d) => (d < 100 || (d > 2000 && d < 2200) ? null : d * 0.05)), 0, 300, 20)!
    expect(a.length).toBe(5900)
    expect(a.slices.some((s) => s.grade === null)).toBe(true)
    expect(ascent(line(6000, () => null), 0, 300, 20)).toBeNull()
  })
  it('refuse une portion trop courte', () => {
    expect(ascent(line(6000, (d) => d), 5, 10, 20)).toBeNull()
  })
  it('choisit la longueur des tranches selon la montée et la place', () => {
    expect([800, 1500, 4000, 14_000].map((l) => sliceLength(l, 24))).toEqual([100, 200, 500, 1000])
    expect(sliceLength(14_000, 9)).toBe(2000)
    expect(sliceLength(400_000, 9)).toBe(50_000)
  })
  it('classe les pentes', () => {
    expect([0, 3.9, 4, 7, -8, 12].map(gradeClass)).toEqual([0, 0, 1, 2, 2, 3])
  })
})
