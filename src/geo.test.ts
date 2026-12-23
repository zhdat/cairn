// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { climb, densify, distance, gradients, length, simplify, type LonLat } from './geo'
import { parseGpx, toGpx } from './gpx'

describe('geo', () => {
  it('mesure un degré de latitude', () => {
    expect(distance([6, 45], [6, 46])).toBeCloseTo(111195, -1)
  })
  it('densifie sans perdre les points ni la longueur', () => {
    const pts: LonLat[] = [[6, 45], [6.01, 45], [6.01, 45.01]]
    const s = densify(pts)
    expect(s.at(-1)!.d).toBeCloseTo(length(pts), 3)
    for (const [lon, lat] of pts) expect(s.some((p) => p.lon === lon && p.lat === lat)).toBe(true)
    for (let i = 1; i < s.length; i++) expect(s[i].d - s[i - 1].d).toBeLessThanOrEqual(20.01)
  })
  it('cumule le dénivelé en ignorant le bruit', () => {
    expect(climb([100, 102, 99, 101, 100])).toEqual({ up: 0, down: 0 })
    expect(climb([100, 150, 148, 200, 120, 123, 110])).toEqual({ up: 100, down: 90 })
    expect(climb([200, 100, 200])).toEqual({ up: 100, down: 100 })
    expect(climb([])).toEqual({ up: 0, down: 0 })
  })
  it('calcule une pente constante et propage les trous', () => {
    const s = Array.from({ length: 50 }, (_, i) => ({ lon: 0, lat: 0, d: i * 20, ele: i * 4 as number | null }))
    for (const g of gradients(s)) expect(g).toBeCloseTo(20)
    s[25].ele = null
    expect(gradients(s).some((g) => g === null)).toBe(true)
  })
  it('simplifie en gardant les virages', () => {
    const pts: LonLat[] = [[6, 45], [6.005, 45], [6.01, 45], [6.01, 45.01]]
    expect(simplify(pts)).toEqual([pts[0], pts[2], pts[3]])
  })
})

describe('gpx', () => {
  it('fait un aller-retour export/import', () => {
    const xml = toGpx('Col <A> & "B"', [
      { lon: 6.1, lat: 45.1, d: 0, ele: 1200.44 },
      { lon: 6.2, lat: 45.2, d: 1, ele: null },
    ])
    expect(xml.match(/<ele>/g)).toHaveLength(1)
    expect(parseGpx(xml)).toEqual({ name: 'Col <A> & "B"', points: [[6.1, 45.1], [6.2, 45.2]], segments: 1 })
  })
  it('refuse un fichier invalide ou vide', () => {
    expect(() => parseGpx('bonjour')).toThrow()
    expect(() => parseGpx('<gpx/>')).toThrow('Aucune trace')
  })
})
