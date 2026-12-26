// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parseBulletin } from './bra'
import { facts, riskOn } from './days'
import type { Outlook } from './weather'

const time = Array.from({ length: 24 * 6 }, (_, i) => new Date(Date.parse('2027-01-10T00:00Z') + i * 3600_000).toISOString().slice(0, 16))
const flat = (v: number) => time.map((): number | null => v)
const w = (): Outlook => ({ time, code: flat(1), wind: flat(10), gusts: flat(20), snow: flat(0.5), rain: flat(0), temperature: flat(-5), freezing: flat(1500) })

test('garde le pire des heures de sortie, et la neige des trois jours d\'avant', () => {
  const o = w()
  const at = time.indexOf('2027-01-13T10:00')
  o.wind[at] = 65
  o.code[at] = 95
  // Après le retour : sans effet.
  o.gusts[at + 10] = 120
  expect(facts(o, '2027-01-13T08:00', 5.5)).toEqual({ code: 95, wind: 65, gusts: 20, snow: 3, fresh: 36, rain: 0, freezing: [1500, 1500] })
})
test('une donnée manquante est inconnue, pas nulle', () => {
  const o = w()
  o.wind[time.indexOf('2027-01-13T09:00')] = null
  expect(facts(o, '2027-01-13T08:00', 4)).toMatchObject({ wind: null, gusts: 20 })
  expect(facts(o, '2027-01-12T08:00', 4)!.fresh).toBeNull()
  expect(facts(o, '2027-01-15T22:00', 4)!.wind).toBeNull()
  expect(facts(o, '2027-02-01T08:00', 4)).toBeNull()
})

const bulletin = parseBulletin(readFileSync('src/fixtures/belledonne.xml', 'utf8'))
const line = [{ lon: 6, lat: 45.2, d: 0, ele: 2300 }]
const answers = [{ id: 8, name: 'Belledonne', bulletin }]
const day = bulletin.until.slice(0, 10)
test('risque du bulletin, tendance, puis inconnu', () => {
  expect(riskOn(`${day}T08:00`, line, [8], answers)).toMatchObject({ trend: false })
  const next = { ...bulletin, next: { day: '2099-01-01', level: 4, text: '' } }
  expect(riskOn('2099-01-01T08:00', line, [8], [{ ...answers[0], bulletin: next }])).toEqual({ level: 4, trend: true })
  expect(riskOn('2099-01-02T08:00', line, [8], [{ ...answers[0], bulletin: next }])).toBeNull()
  expect(riskOn(`${day}T08:00`, line, [null], [])).toBeNull()
  // Un massif sans bulletin : on ne montre pas le seul niveau connu.
  expect(riskOn(`${day}T08:00`, line, [8], [...answers, { id: 9, name: 'Autre', reason: 'upstream' }])).toBeNull()
})
