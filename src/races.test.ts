import { expect, it } from 'vitest'
import type { LonLat } from './geo'
import type { Parcours } from './parcours'
import { likely, toRace } from './races'

const at = (x: number, y = 0): LonLat => [6 + x / 1000, 45 + y / 1000]
const loop = [at(0), at(20), at(20, 20), at(0, 20), at(0)]
const p = (id: string, km: number, more: Partial<Parcours> = {}): Parcours => ({ id, name: id, kind: 'trail', km, by: '', lines: [loop], ...more })
const where = { from: at(0), inReach: null, metres: 13_000, spread: 0.25 }

it('garde les trails proches, de la bonne longueur', () => {
  const all = [p('juste', 13), p('voisin', 15), p('long', 25), p('sentier', 13, { kind: 'path' }), p('loin', 13, { lines: [[at(500), at(520)]] })]
  expect(likely(all, where, () => 0).map((x) => x.id)).toEqual(['juste', 'voisin'])
  expect(likely(all, { ...where, inReach: ([lon]) => lon > 6.4 }, () => 0).map((x) => x.id)).toEqual(['loin'])
})

it('prend la boucle au plus près, sans rien perdre', () => {
  const race = toRace({ name: 'T', points: loop, partial: false }, 'Parc', true, at(21, 20), true)!
  expect(race.track[0]).toEqual(at(20, 20))
  expect(race.track.at(-1)).toEqual(at(20, 20))
  expect(new Set(race.track.map(String))).toEqual(new Set(loop.map(String)))
  // En voiture, on part de l'endroit prévu.
  expect(toRace({ name: 'T', points: loop, partial: false }, 'Parc', true, at(21, 20), false)!.track).toEqual(loop)
})

it('écarte un parcours incomplet, ou une ligne quand on veut une boucle', () => {
  const line = loop.slice(0, 4).concat([at(-20, 40)])
  expect(toRace({ name: 'T', points: loop, partial: true }, '', true, at(0), true)).toBeNull()
  expect(toRace({ name: 'T', points: line, partial: false }, '', true, at(0), true)).toBeNull()
  expect(toRace({ name: 'T', points: line, partial: false }, '', false, at(-20, 41), true)!.track[0]).toEqual(at(-20, 40))
})
