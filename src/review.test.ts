// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'
import { parseRecord } from './gpx'
import type { Sample } from './geo'
import { pauses, review } from './review'

const T = Date.parse('2027-01-15T07:00:00Z')
// 4 km et 800 m de montée puis retour, un point toutes les 30 s ; une pause de 20 min en haut.
const line: Sample[] = Array.from({ length: 161 }, (_, i) => ({ lon: 6, lat: 45 + Math.min(i, 160 - i) * 0.00045, d: i * 50, ele: 1200 + 10 * Math.min(i, 160 - i) }))
const walked = (climbing: number, descending: number) => {
  let time = T
  return line.flatMap((p, i) => {
    const at: [number, number] = [p.lon, p.lat]
    if (i) time += (i <= 80 ? climbing : descending) * 1000
    const here = [{ at, time }]
    if (i === 80) for (let k = 0; k < 40; k++) here.push({ at: [6 + (k % 2) * 0.00005, p.lat], time: (time += 30_000) })
    return here
  })
}
beforeEach(() => {
  localStorage.clear()
  vi.resetModules()
})

test('ne compte comme pause qu\'un vrai arrêt', () => {
  expect(pauses(walked(90, 30)) / 60_000).toBeGreaterThanOrEqual(20)
  expect(pauses(walked(90, 30)) / 60_000).toBeLessThan(22)
  // 50 m en 100 s : lent, mais on avance.
  expect(pauses(walked(100, 30).filter((_, i) => i < 80))).toBe(0)
})
test('compare temps réel et estimation', () => {
  const r = review(walked(90, 30), line, 'ski')!
  expect((r.real.moving + r.real.paused) / 60_000).toBeCloseTo(80 * 1.5 + 80 * 0.5 + 20, 5)
  expect(r.real.top / 60_000).toBeCloseTo(120, 0)
  expect(r.expected.paused / r.expected.moving).toBeCloseTo(0.2, 3)
  expect(r.ratio).toBeCloseTo(r.real.moving / r.expected.moving, 5)
  expect(review(walked(90, 30), line.map((p) => ({ ...p, ele: null })), 'ski')).toBeNull()
})
test('le rythme appris change les durées, une sortie ne compte qu\'une fois', async () => {
  const s = await import('./sport')
  const base = s.duration('ski', 8000, 800, 800)
  expect(s.learn('ski', 1.5, 4, T)).toBe(true)
  expect(s.duration('ski', 8000, 800, 800)).toBeCloseTo(base * 1.5)
  expect(s.duration('hike', 8000, 800, 800)).toBe(s.standard('hike', 8000, 800, 800))
  expect(s.learn('ski', 1.5, 4, T)).toBe(false)
  s.learn('ski', 1, 4, T + 1)
  expect(s.paceOf('ski')!.factor).toBeCloseTo(1.25)
  // Relu après un redémarrage.
  vi.resetModules()
  const again = await import('./sport')
  expect(again.paceOf('ski')!.factor).toBeCloseTo(1.25)
  again.adopt('ski', { factor: 0.8, hours: 2 })
  expect(again.paceOf('ski')!.factor).toBeCloseTo(1.25)
  again.adopt('ski', { factor: 0.8, hours: 20 })
  expect(again.paceOf('ski')!.factor).toBe(0.8)
  again.forgetPace('ski')
  expect(again.duration('ski', 8000, 800, 800)).toBe(base)
})
test('un rythme abîmé est ignoré', async () => {
  localStorage.setItem('cairn.pace', '{"ski":{"factor":50,"hours":3}}')
  expect((await import('./sport')).paceOf('ski')).toBeUndefined()
})
test('lit les heures d\'un GPX, et refuse un itinéraire sans heures', () => {
  const gpx = (time: (i: number) => string) => `<gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><trkseg>${Array.from({ length: 12 }, (_, i) => `<trkpt lat="45" lon="${6 + i / 1000}">${time(i)}</trkpt>`).join('')}</trkseg></trk></gpx>`
  expect(parseRecord(gpx((i) => `<ele>1</ele><time>2027-01-15T07:00:${String(i).padStart(2, '0')}Z</time>`))).toHaveLength(12)
  expect(() => parseRecord(gpx(() => ''))).toThrow('pas d\'heures')
  expect(() => parseRecord('<gpx')).toThrow('valide')
})
