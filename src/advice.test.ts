import { describe, expect, it } from 'vitest'
import { advise, type Day, type Snow } from './advice'
import type { Facts } from './days'

const fine: Facts = { code: 1, wind: 10, gusts: 20, snow: 0, fresh: 0, rain: 0, freezing: [1500, 1500] }
const days = (...list: { f?: Partial<Facts> | null; risk?: number; snowy?: boolean }[]): Day[] =>
  list.map(({ f = {}, risk, snowy = false }, day) => ({ day, start: `2027-01-1${day}T08:00`, f: f && { ...fine, ...f }, snowy, risk: risk ? { level: risk, trend: false } : null }))
const none: Snow = { state: 'none' }
const over: Snow = { state: 'over', text: 'MRD : renoncer' }
const ask = (d: Day[], chosen = 0, snow: Snow = none) => advise(d, chosen, snow, null, 4, '2027-01-10T06:00')!

describe('conseil sur le jour de départ', () => {
  it('déconseille, dit pourquoi et montre un autre jour', () => {
    const a = ask(days({}, { f: { gusts: 82, rain: 4 } }, {}), 1)
    expect(a).toMatchObject({ tone: 'against', text: 'Je te déconseille de partir demain.', why: 'Rafales à 80 km/h.', other: { day: 0, text: "Aujourd'hui paraît plus favorable." } })
  })
  it('la pluie seule ne fait pas déconseiller', () => {
    expect(ask(days({ f: { rain: 3 } }))).toMatchObject({ tone: 'mixed', text: "Aujourd'hui n'est pas idéal.", why: '3 mm de précipitations.', other: null })
  })
  it('ne montre pas un jour déjà commencé ou sans prévision', () => {
    expect(advise(days({}, { f: { gusts: 90 } }, { f: null }), 1, none, null, 4, '2027-01-10T09:00')!.other).toBeNull()
  })
  it('trop de risque : seul un jour au niveau connu et plus bas est montré', () => {
    expect(ask(days({ snowy: true, risk: 4 }, { snowy: true }), 0, over)).toMatchObject({ tone: 'against', other: null, note: expect.stringContaining('autre itinéraire') })
    expect(ask(days({ snowy: true, risk: 4 }, { snowy: true, risk: 4 }), 0, over).other).toBeNull()
    expect(ask(days({ snowy: true, risk: 4 }, { snowy: true, risk: 2 }), 0, over).other!.text).toContain('risque d\'avalanche 2 annoncé, à vérifier')
  })
  it('une tendance au niveau de renoncement suffit à déconseiller', () => {
    expect(ask(days({ snowy: true, risk: 4 }, { snowy: true }), 0, { state: 'unknown' })).toMatchObject({ tone: 'against', why: "Risque d'avalanche 4 annoncé.", other: null })
  })
  it('un beau jour au risque inconnu le dit', () => {
    expect(ask(days({ snowy: true, risk: 2, f: { code: 95 } }, { snowy: true }), 0, { state: 'within', text: 'x' }).other!.text).toMatch(/^Côté météo, demain .* n'est pas encore connu/)
  })
  it('se tait pendant le calcul, et ne se prononce pas sans données', () => {
    expect(ask(days({}), 0, { state: 'waiting' })).toBeNull()
    expect(ask(days({ f: { wind: null } })).text).toBe("Je ne peux pas me prononcer pour aujourd'hui : vent sans prévision.")
    expect(ask(days({ snowy: true }), 0, { state: 'unknown' }).tone).toBe('unknown')
  })
  it('n\'écrit jamais « sûr » ni « OK », et ne parle pas d\'avalanche quand elle est impossible', () => {
    for (const a of [ask(days({})), ask(days({ f: { gusts: 90 } }, {})), ask(days({ f: null }))]) expect(JSON.stringify(a)).not.toMatch(/\bsûre?\b|\bok\b|avalanche|neige/i)
  })
  it('le pire des deux modèles compte pour le jour choisi', () => {
    const brief = { icon: '', sky: '', code: 3, low: 0, high: 0, gusts: 75, rain: 0, snow: 0, missing: false }
    expect(advise(days({}), 0, none, brief, 4, '2027-01-10T06:00')).toMatchObject({ tone: 'against', why: 'Rafales à 75 km/h selon un des deux modèles météo.' })
  })
})
