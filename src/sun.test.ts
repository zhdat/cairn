import { expect, it } from 'vitest'
import { daylight, lit, parisTime, sculpt, shadeTile, sunAt, type Heights } from './sun'

it('place le soleil comme les éphémérides', () => {
  // Au méridien de Greenwich, midi vrai du solstice d'hiver : 90 - 45 - 23,44 degrés.
  const noon = sunAt(Date.parse('2026-12-21T11:58:00Z'), 0, 45)
  expect(noon.altitude).toBeCloseTo(21.56, 0)
  expect(Math.abs(noon.azimuth - 180)).toBeLessThan(1)
  expect(sunAt(Date.parse('2026-06-21T12:02:00Z'), 0, 45).altitude).toBeCloseTo(68.44, 0)
  expect(sunAt(Date.parse('2026-03-20T07:00:00Z'), 0, 45).azimuth).toBeLessThan(110)
  expect(sunAt(Date.parse('2026-03-20T17:00:00Z'), 0, 45).azimuth).toBeGreaterThan(250)
})

it('suit l’heure française, été comme hiver', () => {
  expect(new Date(parisTime('2026-12-25', 600)).toISOString()).toBe('2026-12-25T09:00:00.000Z')
  expect(new Date(parisTime('2026-07-01', 600)).toISOString()).toBe('2026-07-01T08:00:00.000Z')
  const [from, to] = daylight('2026-12-25', 6.4, 45.2)
  expect(from).toBeGreaterThan(8 * 60)
  expect(to).toBeLessThan(17 * 60)
})

/** Plat à 1000 m, avec un mur de 200 m de haut entre x = 500 et x = 540. */
const wall = (size: number, cell: number, west: number, north: number): Heights => ({
  size, cell, west, north,
  z: Float32Array.from({ length: size * size }, (_, i) => {
    const x = west + ((i % size) + 0.5) * cell
    return x > 500 && x < 540 ? 1200 : 1000
  }),
})
const near = wall(256, 10, -1280, 1280)
const far = wall(256, 100, -12800, 12800)
const maps = [{ map: near, to: 600 }, { map: far, to: 10000 }]
const low = { azimuth: 90, altitude: 30 }

it('projette une ombre de la bonne longueur, du bon côté', () => {
  const at = (x: number, sun = low) => lit(maps, 1, sun, x, 0)
  // 200 m à 30 degrés : 346 m d'ombre.
  expect(at(300)).toBe(0)
  expect(at(50)).toBe(1)
  expect(at(700)).toBe(1)
  expect(at(300, { azimuth: 270, altitude: 30 })).toBe(1)
  expect(at(300, { azimuth: 90, altitude: 60 })).toBe(1)
})

it('allonge l’ombre selon l’échelle de la projection', () => {
  // À 60 degrés de latitude, 346 m réels font 693 m projetés.
  expect(lit(maps, 0.5, low, 0, 0)).toBe(0)
})

it('assombrit l’ombre et laisse sans voile ce qui est inconnu', () => {
  const out = shadeTile(near, [{ map: far, to: 10000 }], 64, 1, low)
  const alpha = (x: number) => out[4 * (64 * 128 + (x + 640) / 10) + 3]
  expect(alpha(300)).toBeGreaterThan(140)
  expect(alpha(0)).toBeLessThan(20)
  const none = { ...near, z: new Float32Array(256 * 256).fill(-99999) }
  expect(shadeTile(none, [{ map: far, to: 10000 }], 64, 1, low).every((v) => v === 0)).toBe(true)
})

it('creuse les couloirs, relève les crêtes et ignore une pente régulière', () => {
  const map = (f: (x: number) => number): Heights => ({ size: 96, cell: 5, west: 0, north: 0, z: Float32Array.from({ length: 96 * 96 }, (_, i) => f((i % 96) - 48)) })
  const mid = (f: (x: number) => number) => sculpt(map(f), 32, 5)[16 * 32 + 16]
  expect(mid((x) => 2000 + 5 * x)).toBeCloseTo(0, 5)
  expect(mid((x) => 2000 + 4 * Math.abs(x))).toBeLessThan(-0.3)
  expect(mid((x) => 2000 - 4 * Math.abs(x))).toBeGreaterThan(0.3)
  // Une donnée absente à côté ne creuse pas un puits.
  expect(mid((x) => (x > 5 ? -99999 : 2000))).toBeCloseTo(0, 5)
})
