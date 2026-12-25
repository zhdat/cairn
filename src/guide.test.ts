import { describe, expect, it } from 'vitest'
import { signOf, toCell, type Element } from '../server/chemins'
import { clean } from '../server/transfer'
import { densify, type LonLat } from './geo'
import { direction, follow, guideFor, portions, sunset, upcoming, widen, type Outing } from './guide'
import { place, type Sight } from './sights'
import { build, link, nearest } from './trails'

const at = (x: number, y = 0): LonLat => [6 + x / 1000, 45 + y / 1000]
const way = (id: number, tags: Record<string, string>, ...points: LonLat[]): Element => ({ type: 'way', id, tags: { highway: 'path', ...tags }, geometry: points.map(([lon, lat]) => ({ lon, lat })) })
// Vers l'est par le GR, puis au nord par un chemin nommé, puis à l'ouest sans nom, avec une bifurcation.
const [A, B, C, D, E] = [at(0), at(10), at(10, 8), at(4, 8), at(4, 14)]
const net = build([toCell([
  way(1, {}, A, B), way(2, { name: 'Chemin des Crêtes', highway: 'track' }, B, C), way(3, {}, C, D), way(4, {}, D, E), way(5, {}, D, at(-2, 8)), way(6, {}, B, at(14)), way(7, {}, C, at(14, 8)),
  { type: 'relation', id: 9, tags: { route: 'hiking', ref: 'GR 5', network: 'nwn' }, members: [{ type: 'way', ref: 1 }, { type: 'way', ref: 6 }] },
])])
const sight: Sight = { kind: 'summit', name: 'le Pic', at: C, ele: 1204, weight: 1 }
const [top] = place(net, [sight])
const track = link(net, [A, E].map((p) => nearest(net, p, 30)!), 9000)!.legs.flat()
const base: Outing = { net, track, back: false, ele: () => 500, sights: [top], waters: [{ at: at(5, 0.3), name: 'Source Vive' }], hours: 4, top: 1500, date: '2027-07-15' }

describe('carnet de route', () => {
  it('retrouve tous les tronçons suivis', () => {
    const pieces = follow(net, track)
    expect(pieces.every((p) => p.edge)).toBe(true)
    expect([pieces[0].from, pieces.at(-1)!.to]).toEqual([0, track.length - 1])
  })
  it('dit quels chemins suivre, où tourner et ce qu’on croise', () => {
    const { marks } = guideFor(base)
    expect(marks.map((m) => m.text)).toEqual([
      'Pars en suivant le GR 5 (balisage blanc et rouge) sur 800 m.',
      'À gauche, prends « Chemin des Crêtes » sur 900 m.',
      'Le Pic (≈ 1204 m)',
      expect.stringMatching(/^À gauche, prends un sentier sur 1,1 km/),
      'Au croisement, à droite.',
      'Retour au départ.',
    ])
    expect(upcoming(marks, 300)!.mark).toBe(marks[1])
    expect(upcoming(marks, marks.at(-1)!.d + 100)).toBeNull()
    expect(guideFor({ ...base, back: true }).marks.at(-1)!.text).toMatch(/^Demi-tour/)
  })
  it('relie chaque repère à sa portion de trace', () => {
    const { marks } = guideFor(base)
    const line = densify(track, 25)
    const spans = portions(marks, line)
    const ends = spans.map(({ from, to }) => [line[from].d, line[to].d])
    const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(30)
    // GR, puis chemin nommé jusqu'au sentier suivant : les portions s'enchaînent.
    near(ends[0][0], 0)
    near(ends[0][1], marks[1].d)
    near(ends[1][1], marks[3].d)
    expect(spans[2].from).toBe(spans[2].to)
    expect(spans[3].to).toBe(line.length - 1)
    near(ends[4][0], marks[4].d)
    expect(widen({ from: 0, to: 0 }, 9)).toEqual({ from: 0, to: 1 })
    // Aller-retour : l'aller reste dans la première moitié, le retour est la seconde.
    const both = densify([...track, ...track.toReversed().slice(1)], 25)
    const there = portions(guideFor({ ...base, back: true }).marks, both)
    const half = both.at(-1)!.d / 2
    expect(there.slice(0, -1).every((p) => both[p.to].d <= half + 30)).toBe(true)
    near(both[there.at(-1)!.from].d, half)
    expect(there.at(-1)!.to).toBe(both.length - 1)
  })
  it('donne des conseils de saison', () => {
    const summer = guideFor(base).tips.join('\n')
    expect(summer).toContain('Source Vive (km 0,4)')
    expect(summer).toContain('3 L par personne')
    expect(summer).toContain('Troupeaux')
    expect(summer).not.toContain('chasse')
    const autumn = guideFor({ ...base, date: '2027-11-15', waters: [] }).tips.join('\n')
    expect(autumn).toContain('chasse')
    expect(autumn).toContain('Aucun point d’eau')
  })
  it('nomme les virages et le balisage', () => {
    expect([0, -40, 90, -170].map(direction)).toEqual(['tout droit', 'légèrement à gauche', 'à droite', 'en épingle à gauche'])
    expect(signOf({ ref: 'GR 98' })).toBe('blanc et rouge')
    expect(signOf({ ref: 'GR Pays 2013' })).toBe('jaune et rouge')
    expect(signOf({ name: 'Boucle', 'osmc:symbol': 'yellow:white:yellow_bar' })).toBe('jaune')
    expect(signOf({ name: 'Boucle' })).toBeNull()
  })
  it('calcule le coucher du soleil', () => {
    // Marseille : 21 h 21 le 21 juin, 17 h 05 le 21 décembre, à quelques minutes près.
    expect(Math.abs(sunset([5.37, 43.3], '2027-06-21')!.getTime() - Date.parse('2027-06-21T19:22:00Z'))).toBeLessThan(5 * 60_000)
    expect(Math.abs(sunset([5.37, 43.3], '2027-12-21')!.getTime() - Date.parse('2027-12-21T16:06:00Z'))).toBeLessThan(5 * 60_000)
  })
  it('voyage jusqu’au téléphone, sauf s’il est abîmé', () => {
    const trace = { name: 'x', points: track }
    const guide = guideFor({ ...base, nights: [{ at: C, name: 'Lac', camp: { at: at(10, 8.5), metres: 56, side: 'au nord', slope: 2, tents: 3 } }] })
    expect(guide.marks.find((m) => m.kind === 'night')).toMatchObject({ text: 'Nuit 1 : Lac. Place pour 3 tentes à environ 60 m du sentier, au nord.', aside: at(10, 8.5) })
    expect(clean(JSON.stringify({ ...trace, guide }))!.guide).toEqual(guide)
    expect(clean(JSON.stringify({ ...trace, guide: { marks: [{ d: 'x' }], tips: [] } }))).toEqual(trace)
  })
})
