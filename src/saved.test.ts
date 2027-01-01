import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { EMPTY } from './route'
import { PLAN_A, restore, saved, savedPlanA, STORE } from './saved'

const points = [[6, 45], [6.01, 45], [6.02, 45]]
const store = new Map<string, string>()
beforeEach(() => vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) }))
afterEach(() => (store.clear(), vi.unstubAllGlobals()))

test('une trace enregistrée revient telle quelle', () => {
  const t = restore({ name: 'Col', points, modes: ['foot', 'line'], sport: 'hike', follow: false, back: '17:30', date: '2027-02-01', linked: 'abc' })
  expect(t).toMatchObject({ name: 'Col', plan: { points, modes: ['foot', 'line'] }, sport: 'hike', follow: false, back: '17:30', date: '2027-02-01', linked: 'abc' })
})

test('ce qui manque ou ne se comprend pas prend une valeur sans risque', () => {
  const t = restore({ name: 'Ancienne', points, modes: ['foot'], sport: 'surf', back: '25:00', trek: { nights: [] }, marked: {}, linked: 3 })
  // Modes perdus : des lignes droites plutôt qu'un chemin supposé.
  expect(t).toMatchObject({ plan: { points, modes: ['line', 'line'] }, sport: 'ski', anyway: false, back: null, trek: null, marked: null, linked: null })
})

test('une trace sans nom ni points est refusée', () => {
  expect(restore({ points })).toBeNull()
  expect(restore({ name: 'Col' })).toBeNull()
})

test('première visite, ou enregistrement abîmé : rien de tracé', () => {
  expect(saved().plan).toBe(EMPTY)
  store.set(STORE, '{"name":')
  expect(saved()).toMatchObject({ name: '', plan: EMPTY, sport: 'ski' })
})

test('le plan A ne revient que complet', () => {
  expect(savedPlanA()).toBeNull()
  const a = { option: { name: 'A', sport: 'hike', track: points, back: null }, content: { name: 'A', points }, linked: null }
  store.set(PLAN_A, JSON.stringify(a))
  expect(savedPlanA()).toEqual(a)
  store.set(PLAN_A, JSON.stringify({ ...a, option: { ...a.option, track: [[6, 45], [999, 45]] } }))
  expect(savedPlanA()).toBeNull()
})
