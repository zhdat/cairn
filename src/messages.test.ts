import { expect, test } from 'vitest'
import type { Sample } from './geo'
import { alarmFor, field, heightAt, outingText, readField, sms, sosText, type Here } from './messages'
import { schedule } from './schedule'

const line: Sample[] = Array.from({ length: 161 }, (_, i) => ({ lon: 6, lat: 45 + Math.min(i, 160 - i) * 0.00045, d: i * 50, ele: 1200 + 10 * Math.min(i, 160 - i) }))
const here: Here = { at: [6.0001, 45], accuracy: 8.4, time: Date.parse('2027-01-15T13:04:00Z'), ele: 1262 }

test('la position envoyée aux secours est complète, latitude d\'abord', () => {
  const text = sosText(here, 1203)
  expect(text).toContain('à 14 h 04 : 45.00000, 6.00010 (à 8 m près), altitude environ 1200 m')
  expect(text).toContain('maps?q=45.00000,6.00010')
  expect(sosText(here, null)).not.toContain('altitude')
})
test('l\'altitude vient de la carte près de la trace, sinon du GPS', () => {
  expect(heightAt(here, line)).toBe(1200)
  expect(heightAt({ ...here, at: [6.01, 45] }, line)).toBe(1262)
  expect(heightAt({ ...here, at: [6.01, 45], ele: null }, line)).toBeNull()
})
test('le SMS garde accents et retours à la ligne', () => expect(decodeURIComponent(sms('114', 'é\n&').split('body=')[1])).toBe('é\n&'))
test('le message à un proche dit où, quand, et quand s\'inquiéter', () => {
  const start = '2027-01-15T08:00'
  const plan = schedule(line, 'ski', start)!
  const alarm = alarmFor(plan)
  expect(alarm - plan.end).toBeGreaterThanOrEqual(2 * 3600_000)
  expect(alarm - plan.end).toBeLessThan(2.5 * 3600_000)
  const text = outingText({ name: 'Col', sport: 'ski', line, start, plan, alarm, note: ' Avec Lou. ' })
  expect(text).toContain('Col, 8 km, point haut 2000 m')
  expect(text).toContain('Départ : vendredi 15 janvier vers 8 h 00, ici : https://www.google.com/maps?q=45.00000,6.00000')
  expect(text).toMatch(/\nAvec Lou\.\nSans nouvelles de moi vendredi 15 janvier à 14 h 30/)
  expect(outingText({ name: 'Col', sport: 'ski', line, start, plan, alarm, note: '', others: [{ name: 'Forêt', line }] })).toContain('Si je change de plan : Forêt, au départ de https://')
  // Plusieurs jours : pas d'heure de retour inventée.
  expect(outingText({ name: '', sport: 'hike', line, start, plan: null, alarm, note: '' })).not.toContain('Retour prévu')
})
test('l\'heure d\'un champ se relit à l\'identique, été comme hiver', () => {
  for (const v of ['2027-01-15T14:30', '2027-07-15T23:30']) expect(field(readField(v))).toBe(v)
})
