import { expect, it } from 'vitest'
import type { Bulletin } from './bra'
import type { Sample } from './geo'
import { applies, locateKeys, MOST, placeOf, propose, zone } from './keyPoints'
import type { Exposure } from './terrain'

const e = (x: Partial<Exposure> = {}): Exposure =>
  ({ slope: 20, aspect: 0, own: [], above: 0, over: [], top: null, near: null, here: 18, hollow: 0, area: 0, partial: false, ...x })
const bra = (x: Partial<Bulletin>) => ({ altitude: null, rose: [], ...x }) as Bulletin
const samples: Sample[] = Array.from({ length: 200 }, (_, i) => ({ lon: 6 + i * 0.00025, lat: 45, d: i * 19.7, ele: 2000 }))

it('suit les limites MRD et MRE, bornes comprises', () => {
  const at = (level: number, slope: number) => zone({ level, slope })
  expect([at(1, 39), at(1, 40), at(1, 48)]).toEqual(['ok', 'care', 'care'])
  expect([at(2, 34), at(2, 35), at(2, 40)]).toEqual(['ok', 'care', 'out'])
  expect([at(3, 29), at(3, 30), at(3, 35)]).toEqual(['ok', 'care', 'out'])
  expect([at(4, 20), at(4, 30), at(5, 10)]).toEqual(['care', 'out', 'out'])
})
it("élargit la zone regardée quand le risque monte : la flèche va à droite et peut monter", () => {
  const x = e({ slope: 32, here: 27, above: 1, top: 2300, whole: [38, 41] })
  const place = (level: number, later: number | null) => placeOf(2000, x, bra({ risks: [{ level, later }] }), null)
  expect(place(1, null)?.now).toEqual({ level: 1, slope: 27, under: false })
  expect(place(2, 3)).toEqual({ now: { level: 2, slope: 32, under: false }, later: { level: 3, slope: 38, under: true } })
  expect(place(3, 4)?.later.slope).toBe(41)
  // Une baisse annoncée n'est pas suivie.
  expect(place(3, 2)?.later.level).toBe(3)
})
it('prend le niveau du haut de la pente qui domine', () => {
  const b = bra({ altitude: 2200, risks: [{ level: 2, later: null }, { level: 3, later: null }] })
  expect(placeOf(2000, e({ above: 1, top: 2300, whole: [36, 36] }), b, null)?.now).toEqual({ level: 3, slope: 36, under: true })
  expect(placeOf(2000, e(), b, null)?.now.level).toBe(2)
})
it('ne place rien sans niveau ni relief, et suit un niveau forcé', () => {
  expect(placeOf(2000, e(), undefined, null)).toBeNull()
  expect(placeOf(2000, e({ slope: null }), undefined, 2)).toBeNull()
  expect(placeOf(2000, e(), undefined, 2)).toMatchObject({ now: { level: 2 }, later: { level: 2 } })
})
it('propose les points les plus exposés, espacés, une seule fois sur un aller-retour', () => {
  const run = (line: Sample[], slope: (i: number) => number) => {
    const all = line.map((_, i) => e({ slope: slope(i) }))
    return locateKeys(propose(line, all, all.map((x) => placeOf(2000, x, undefined, 2))), line)
  }
  const many = run(samples, (i) => (i === 100 ? 44 : 33))
  expect(many).toHaveLength(MOST)
  expect(many.map((k) => k.i)).toContain(100)
  expect(run(samples, () => 25)).toEqual([])
  const back = [...samples, ...samples.toReversed()].map((p, i) => ({ ...p, d: i * 19.7 }))
  expect(run(back, (i) => (i === 50 || i === 349 ? 42 : 10))).toHaveLength(1)
})
it('garde la liste corrigée tant que la trace passe par là', () => {
  const mine = { anchor: [6, 45] as [number, number], keys: [{ at: [6.02, 45.0001] as [number, number], name: 'Verrou' }, { at: [6.01, 45.1] as [number, number], name: 'Quitté' }] }
  expect(locateKeys(mine.keys, samples)).toMatchObject([{ name: 'Verrou', i: 80, key: 0 }])
  expect(applies(mine, samples)).toBe(true)
  expect(applies({ ...mine, keys: [] }, samples)).toBe(true)
  expect(applies(mine, samples.map((p) => ({ ...p, lat: 46 })))).toBe(false)
})
