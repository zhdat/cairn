import { expect, test } from 'vitest'
import { MOOT, rows } from './compare'
import type { Settings } from './method'
import type { Trip } from './trip'

const line = Array.from({ length: 161 }, (_, i) => ({ lon: 6, lat: 45 + Math.min(i, 160 - i) * 0.00045, d: i * 50, ele: 1200 + 10 * Math.min(i, 160 - i) as number | null }))
const trip: Trip = { name: 'A', line, start: '2027-01-15T08:00', exposures: null, tooLong: false, known: null, quiet: null, each: line.map(() => null), answers: [], weather: null, missing: 0 }
const settings = { method: 'mre', level: null } as unknown as Settings
const at = (t: Trip, far = false) => Object.fromEntries(rows(t, 'ski', settings, null, far))

test('ce qui n\'a pas pu être vérifié est dit', () => {
  const r = at(trip)
  expect(r).toMatchObject({ Distance: '8 km', Avalanches: 'Non analysé', 'Passages raides': 'Non analysé', 'Zones sensibles': 'Non vérifié' })
  expect(r['Retour prévu']).toMatch(/^12/)
  expect(at({ ...trip, quiet: [] })['Zones sensibles']).toBe('Aucune connue')
  expect(at({ ...trip, line: line.map((p) => ({ ...p, ele: null })) })).toMatchObject({ Montée: 'Inconnue', 'Retour prévu': '–' })
})
test('un départ lointain ou hors saison ne donne pas de verdict', () => {
  expect(at(trip, true).Avalanches).toBe('À vérifier la veille')
  expect(at({ ...trip, start: '2027-08-15T08:00' }).Avalanches).toBe('Hors saison')
})
test('en course et à vélo, les avalanches sont sans objet', () => {
  for (const sport of ['run', 'bike'] as const)
    expect(Object.fromEntries(rows({ ...trip, sport }, sport, settings, null, false))).toMatchObject({ Avalanches: MOOT, 'Niveau de risque': MOOT, 'Passages raides': MOOT })
})
