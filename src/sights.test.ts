import { describe, expect, it } from 'vitest'
import { toCell, type Element } from '../server/chemins'
import { densify, type LonLat } from './geo'
import { hooks, ideas, looks, place, suits, summary, title, type Sight } from './sights'
import { build, link } from './trails'

const at = (x: number, y = 0): LonLat => [6 + x / 1000, 45 + y / 1000]
const way = (id: number, highway: string, ...points: LonLat[]): Element => ({ type: 'way', id, tags: { highway }, geometry: points.map(([lon, lat]) => ({ lon, lat })) })
const sight = (kind: Sight['kind'], name: string, p: LonLat, weight = 1): Sight => ({ kind, name, at: p, ele: 0, weight })
const flat = () => 0
// Un carré de sentiers d'environ 1 km de côté, avec une route au sud.
const [P, Q, R, T, MID] = [at(0), at(12), at(12, 9), at(0, 9), at(6, 9)]
const net = () => build([toCell([way(1, 'path', P, at(0, 4.5), T), way(2, 'path', T, at(3, 9), MID, at(9, 9), R), way(3, 'path', R, at(12, 4.5), Q), way(4, 'residential', Q, at(6), P)])])

describe('lieux', () => {
  it('fait un nœud du point de sentier le plus proche, sans changer le réseau par ailleurs', () => {
    const n = net()
    const before = n.edges.reduce((s, e) => s + e.metres, 0)
    const [top] = place(n, [sight('summit', 'Pic', at(6, 9.3))])
    expect(n.nodes[top.node]).toEqual(MID)
    expect(n.edges.reduce((s, e) => s + e.metres, 0)).toBeCloseTo(before)
    n.from.forEach((own, i) => own.forEach((k) => expect([n.edges[k].a, n.edges[k].b]).toContain(i)))
    n.edges.forEach((e, k) => (expect(n.from[e.a]).toContain(k), expect(n.nodes[e.a]).toEqual(e.path[0]), expect(n.nodes[e.b]).toEqual(e.path.at(-1))))
  })
  it('oublie un sommet sans chemin et un col où passe une route, et ne garde qu’une fois un lieu en double', () => {
    expect(place(net(), [sight('summit', 'Loin', at(6, 5)), sight('pass', 'Col routier', at(6))])).toEqual([])
    expect(place(net(), [sight('lake', 'Lac', MID), sight('lake', 'Lac', at(6, 9.2))])).toHaveLength(1)
  })
})

it('propose une boucle qui passe par les beaux endroits, de la longueur voulue', () => {
  const n = net()
  const placed = place(n, [sight('summit', 'Pic', MID, 1.5), sight('waterfall', 'Cascade', at(12, 4.5))])
  const door = n.nodes.findIndex((p) => p.join() === P.join())
  // Tour complet : environ 3,9 km.
  const all = ideas(n, [door], placed, flat, (metres) => metres / 3900, 3900, true, 'any', 10, () => 0.5)
  const both = all.find((i) => i.stops.length === 2)!
  expect(new Set(both.stops)).toEqual(new Set(placed.map((s) => s.node)))
  const track = link(n, [door, ...both.stops, door], 9000)!.legs.flat()
  const seen = looks(track, placed, n, flat, 'any', true)
  expect(seen.sights.map((s) => s.name)).toEqual(['Pic', 'Cascade'])
  expect([suits(seen, 'water'), suits(seen, 'heritage')]).toEqual([true, false])
  expect(looks(track, placed, n, flat, 'water', true).sights[0].name).toBe('Cascade')
  expect(ideas(n, [door], placed, flat, (metres) => metres / 40_000, 3900, true, 'any', 10)).toEqual([])
})

it('reconnaît une crête', () => {
  const line = [at(0), at(20)]
  const crest = ({ lat }: { lat: number }) => 1000 - Math.abs(lat - 45) * 40_000
  expect(looks(line, [], net(), crest, 'any', false).ridge).toBeGreaterThan(1400)
  expect(looks(line, [], net(), flat, 'any', false).ridge).toBe(0)
})

it('compte un crochet pour rien, pas un détour vers un lieu ni la fermeture d’une boucle', () => {
  const hook = densify([at(0), at(10), at(10, 3), at(10.2, 3), at(10.2), at(20)], 50)
  const z = hook.map(() => 0)
  expect(hooks(hook, z, new Set())).toBeGreaterThan(500)
  const top = hook.find((p) => p.lat > 45.0028)!
  expect(hooks(hook, z, new Set([`${top.lon},${top.lat}`]))).toBeLessThan(200)
  const loop = densify([at(0), at(6), at(6, 4), at(0, 4), at(0)], 50)
  expect(hooks(loop, loop.map(() => 0), new Set())).toBe(0)
})

it('résume et nomme', () => {
  const sights = [sight('summit', 'le Sirac', at(0)), sight('summit', 'Bosse', at(1)), sight('waterfall', '', at(30)), sight('pass', 'Col Vert', at(40))]
  expect(summary({ sights, ridge: 1840 })).toBe('2 sommets, 1 col, 1 cascade, 1,8 km de crête')
  expect(title(sights)).toBe('Le Sirac et Col Vert')
  expect(title([])).toBe('')
})
