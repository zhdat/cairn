import { describe, expect, it } from 'vitest'
import { parkOf, toCell, type Element } from '../server/chemins'
import { clean } from '../server/transfer'
import type { Spot } from './areas'
import type { LonLat } from './geo'
import { portions, upcoming } from './guide'
import { closestLot, lots, parkText, withPark } from './parking'
import { build } from './trails'

const at = (x: number, y = 0): LonLat => [6 + x / 1000, 45 + y / 1000]
const park = (p: LonLat, t: Record<string, string> = {}) => parkOf({ amenity: 'parking', ...t }, ...p)!
const ign = (p: LonLat, main = false): Spot => ({ kind: 'parking', name: 'IGN', at: p, main })
const way = (id: number, ...points: LonLat[]): Element => ({ type: 'way', id, tags: { highway: 'path' }, geometry: points.map(([lon, lat]) => ({ lon, lat })) })

describe('parkings', () => {
  it('lit accès, prix, places et genre', () => {
    expect(park(at(0), { fee: 'no', capacity: '30', name: 'Col', surface: 'gravel' })).toEqual({ at: [6000000, 45000000], name: 'Col', wild: true, fee: false, places: 30 })
    expect(park(at(0), { parking: 'lay_by' }).side).toBe(true)
    for (const t of [{ access: 'private' }, { access: 'customers' }, { parking: 'underground' }]) expect(park(at(0), t as unknown as Record<string, string>).closed).toBe(true)
    expect(parkOf({ amenity: 'cafe' }, 6, 45)).toBeNull()
  })
  it('écarte les privés et leur double, sans perdre ceux que seul l’IGN connaît', () => {
    const all = lots([park(at(0), { access: 'private' }), park(at(5))], [ign(at(0, 0.2)), ign(at(5, 0.2), true), ign(at(9))])
    expect(all.map((l) => [l.at[0], l.sure, l.main])).toEqual([[at(5)[0], true, true], [at(9)[0], false, false]])
  })
  it('choisit un parking relié au départ', () => {
    // Le parking au sud est le plus proche à vol d'oiseau, mais aucun chemin n'en part.
    const net = build([toCell([way(1, at(0), at(3)), way(2, at(0), at(0, 5))])])
    const found = closestLot(net, at(0), lots([park(at(0, -2.5)), park(at(3, 0.1))], []))!
    expect(found.lot!.at[0]).toBeCloseTo(6.003)
    expect(found.walk).toBeGreaterThan(230)
    expect(found.side).toBe('à l’ouest')
    expect(closestLot(net, at(0), lots([park(at(0, -2.5))], []))).toBeNull()
  })
  it('s’ajoute en tête du carnet et voyage jusqu’au téléphone', () => {
    const [lot] = lots([park(at(-2), { fee: 'no', capacity: '12', name: 'Parking du Col' })], [])
    const text = parkText({ at: lot.at, walk: 158, side: 'à l’est', lot }, 2)
    expect(text).toBe('Gare-toi à « Parking du Col » (gratuit, 12 places). Rejoins le départ à pied : environ 160 m, à l’est. La voiture y reste 2 nuits : vérifie que c’est permis.')
    expect(parkText({ at: lot.at, walk: 20, side: 'à l’est', lot: { ...lot, name: '', side: true, sure: false, fee: null, places: null } })).toBe('Gare-toi sur les places au bord de la route. Accès public à vérifier sur place. Le départ est juste à côté.')
    const guide = withPark({ tips: [], marks: [{ d: 0, at: at(0), kind: 'path', text: 'Pars.' }, { d: 700, at: at(9), kind: 'end', text: 'Fin.' }] }, at(0), { at: lot.at, walk: 158, side: 'à l’est', lot })
    expect(guide.marks.map((m) => m.kind)).toEqual(['park', 'path', 'end'])
    expect(upcoming(guide.marks, 0)!.mark.kind).toBe('path')
    expect(portions(guide.marks, [{ lon: 6, lat: 45, d: 0 }, { lon: 6.009, lat: 45, d: 700 }])[0]).toEqual({ from: 0, to: 0 })
    expect(clean(JSON.stringify({ name: 'x', points: [at(0), at(9)], guide }))!.guide).toEqual(guide)
  })
})
