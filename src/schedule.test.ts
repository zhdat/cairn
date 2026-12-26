import { expect, test } from 'vitest'
import type { Sample } from './geo'
import { clock, progress, schedule, times } from './schedule'
import { duration } from './sport'

const HOUR = 3600_000
/** Trace vers le nord, un point tous les 50 m ; `ele` : altitude selon la distance. */
const trace = (metres: number, ele: (d: number) => number | null): Sample[] =>
  Array.from({ length: metres / 50 + 1 }, (_, i) => ({ lon: 6, lat: 45 + (i * 50) / 111_000, d: i * 50, ele: ele(i * 50) }))
// Aller-retour : 4 km et 800 m de montée, puis la même chose en descente.
const there = trace(8000, (d) => 1200 + 0.2 * Math.min(d, 8000 - d))
const day = '2027-01-15'

test('le total est la durée affichée, plus un cinquième de pauses', () => {
  const at = times(there, 'ski')!
  expect(at.at(-1)! / HOUR).toBeCloseTo(duration('ski', 8000, 800, 800) * 1.2, 5)
  expect(at.every((t, i) => i === 0 || t > at[i - 1])).toBe(true)
  // La montée prend plus de temps que la descente.
  expect(at[80]).toBeGreaterThan(at.at(-1)! * 0.6)
})
test('sans altitudes, ou sur plusieurs jours, pas d\'horaire', () => {
  expect(schedule(trace(8000, () => null), 'ski', `${day}T08:00`)).toBeNull()
  expect(schedule(trace(120_000, () => 500), 'hike', `${day}T08:00`)).toBeNull()
})
test('des altitudes manquantes n\'arrêtent pas le calcul', () =>
  expect(times(there.map((p, i) => (i % 3 ? p : { ...p, ele: null })), 'ski')!.every(Number.isFinite)).toBe(true))
test('partir du point haut à l\'heure limite fait finir une heure avant la nuit', () => {
  const p = schedule(there, 'ski', `${day}T08:00`)!
  expect(new Date(p.begin).toISOString()).toBe(`${day}T07:00:00.000Z`)
  expect([p.pivot, p.top, p.longBack]).toEqual([80, true, false])
  expect(p.turn! + p.at.at(-1)! - p.at[80]).toBeCloseTo(p.dusk! - HOUR, 0)
  expect(p.latest! + p.at.at(-1)!).toBeCloseTo(p.dusk! - HOUR, 0)
})
test('à plat, on décide à mi-parcours', () => {
  const p = schedule(trace(8000, () => 300), 'run', `${day}T08:00`)!
  expect([p.pivot, p.top]).toEqual([80, false])
})
test('une boucle au point haut tardif prévient que le retour est plus long', () =>
  expect(schedule(trace(10_000, (d) => 1000 + (d < 8000 ? d * 0.1 : (10_000 - d) * 0.4)), 'hike', `${day}T08:00`)!.longBack).toBe(true))
test('partir après le coucher du soleil ne donne pas d\'heure limite', () =>
  expect(schedule(there, 'ski', `${day}T20:00`)).toMatchObject({ dusk: null, turn: null }))

test('l\'heure de retour choisie avance le demi-tour, sauf si la nuit vient avant', () => {
  const at = (back: string, start = '08:00') => schedule(there, 'ski', `${day}T${start}`, back)!
  const early = at('13:00')
  expect(new Date(early.limit!).toISOString()).toBe(`${day}T12:00:00.000Z`)
  expect(early).toMatchObject({ chosen: true, turn: early.limit! - (early.at.at(-1)! - early.at[80]) })
  expect(progress(early, 120, early.limit!, early.limit!).alert).toBe('end')
  const none = schedule(there, 'ski', `${day}T08:00`)!
  // Trop tard, avant le départ ou illisible : la nuit décide.
  for (const back of ['07:00', 'x']) expect(at(back)).toEqual(none)
  expect(at('22:00')).toEqual({ ...none, capped: true })
  expect(at('23:00', '19:00')).toMatchObject({ dusk: null, chosen: true })
})
test('retard et alertes sur le terrain', () => {
  const p = schedule(there, 'ski', `${day}T08:00`)!
  const live = (i: number, t: number, now = t) => progress(p, i, t, now)
  const onTime = p.begin + p.at[40]
  expect(live(40, onTime)).toMatchObject({ delay: 0, alert: null })
  expect(live(40, onTime).end).toBeCloseTo(p.end, 0)
  expect(live(40, onTime + 0.5 * HOUR).delay).toBeCloseTo(0.5 * HOUR, 0)
  expect(live(40, p.turn! - 60_000).alert).toBe('late')
  // Position ancienne : l'heure limite passe quand même.
  expect(live(40, onTime, p.turn! + 1).alert).toBe('over')
  expect(live(80, p.turn! - 60_000)).toMatchObject({ pivot: null, alert: null })
  expect(live(80, p.turn! + 60_000).alert).toBe('end')
})
test('une heure limite s\'arrondit vers le bas', () => {
  const t = Date.parse(`${day}T12:04:00Z`)
  expect(clock(t)).toBe('13\u00a0h\u00a005')
  expect(clock(t, true)).toBe('13\u00a0h\u00a000')
})
