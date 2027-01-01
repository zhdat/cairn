import { describe, expect, it } from 'vitest'
import { GROUND, groundOf, isClosed, kindOf, toCell, type Element } from '../server/chemins'
import type { LonLat } from './geo'
import { avalancheSeason, daysTo, inDays, tooFar } from './season'
import { avoidClimbs, build, cellsOf, explore, link, nearest, tracing, waymarked } from './trails'

const at = (x: number, y = 0): LonLat => [6 + x / 1000, 45 + y / 1000]
const way = (id: number, tags: Record<string, string>, ...points: LonLat[]): Element => ({ type: 'way', id, tags, geometry: points.map(([lon, lat]) => ({ lon, lat })) })
const [A, B, UP, FAR] = [at(0), at(10), at(5, 4), at(5, -5)]
// De A à B : tout droit par la route, un GR au nord, un sentier non balisé au sud, plus long.
const cell = toCell([
  way(1, { highway: 'residential' }, A, B),
  way(2, { highway: 'path' }, A, UP, B),
  way(3, { highway: 'path' }, A, FAR, B),
  way(4, { highway: 'path', sac_scale: 'alpine_hiking' }, A, at(5, 1), B),
  { type: 'relation', id: 9, tags: { route: 'hiking', network: 'nwn', ref: 'GR 5' }, members: [{ type: 'way', ref: 2 }] },
])
const net = build([cell, cell])
const [a, b] = [A, B].map((p) => nearest(net, p, 50)!)

describe('chemins', () => {
  it('écarte les voies fermées et les sentiers alpins', () => {
    expect(kindOf({ highway: 'path' })).toBe(0)
    expect(kindOf({ highway: 'path', sac_scale: 'demanding_alpine_hiking' })).toBeNull()
    expect(kindOf({ highway: 'track', access: 'private' })).toBeNull()
    expect(kindOf({ highway: 'track', access: 'private', foot: 'yes' })).toBe(1)
    expect(kindOf({ highway: 'tertiary', surface: 'asphalt' })).toBe(3)
    expect(cell.ways.map((w) => w.id)).toEqual([1, 2, 3])
    expect([{ highway: 'path', access: 'no' }, { highway: 'track', foot: 'no' }].map((t) => isClosed(t as unknown as Record<string, string>))).toEqual([true, true])
    expect([{ highway: 'path' }, { highway: 'path', access: 'no', foot: 'yes' }, { highway: 'service', access: 'private' }].map((t) => isClosed(t as unknown as Record<string, string>))).toEqual([false, false, false])
  })
  it('suit le GR plutôt que la route, même plus long', () => {
    const { legs, quality } = link(net, [a, b], 5000)!
    expect(legs[0]).toContainEqual(UP)
    expect(quality).toEqual({ marked: 1, road: 0, rough: 0, unsure: 0, names: ['GR 5'] })
  })
  it('lit l’état du terrain, et ne prend pas un sentier sans description pour un bon sentier', () => {
    const of = (t: Record<string, string>) => groundOf({ highway: 'path', ...t })
    expect(of({})).toBe(GROUND.unknown)
    expect(of({ name: 'Sentier' })).toBe(GROUND.unknown)
    expect(of({ highway: 'track' })).toBe(GROUND.smooth)
    expect(of({ sac_scale: 'mountain_hiking', trail_visibility: 'good' })).toBe(GROUND.fair)
    expect(of({ trail_visibility: 'good' })).toBe(GROUND.fair)
    expect(of({ highway: 'track', smoothness: 'horrible' })).toBe(GROUND.rough)
    expect([{ overgrown: 'yes' }, { trail_visibility: 'bad', surface: 'ground' }, { obstacle: 'vegetation' }].map((t) => of(t as unknown as Record<string, string>))).toEqual([4, 4, 4])
    expect(of({ overgrown: 'no', surface: 'ground' })).toBe(GROUND.smooth)
  })
  it('en courant, préfère un bon chemin plus long à un sentier douteux', () => {
    const go = (running: boolean, tags: Record<string, string>) => {
      const n = build([toCell([way(1, { highway: 'path', ...tags }, A, B), way(2, { highway: 'track' }, A, UP, B)])], undefined, undefined, running)
      const { legs, quality } = link(n, [A, B].map((p) => nearest(n, p, 50)!), 5000)!
      return { long: legs[0].some((p) => p.join() === UP.join()), quality }
    }
    expect(go(true, {}).long).toBe(true)
    expect(go(false, {})).toMatchObject({ long: false, quality: { unsure: 1, rough: 0 } })
    expect(go(true, { sac_scale: 'hiking' }).long).toBe(false)
    expect(go(false, { overgrown: 'yes' }).long).toBe(true)
  })
  it('contourne une bosse quand on veut du plat', () => {
    const over = (weight: number) => {
      const n = build([toCell([way(1, { highway: 'path' }, A, at(5)), way(2, { highway: 'path' }, at(5), B), way(3, { highway: 'path' }, A, UP, B)])])
      avoidClimbs(n, (p) => (p.lon === at(5)[0] && p.lat === at(5)[1] ? 200 : 100), weight)
      return link(n, [A, B].map((p) => nearest(n, p, 50)!), 5000)!.legs[0].some((p) => p.join() === at(5).join())
    }
    expect([over(0), over(12)]).toEqual([true, false])
  })
  it('en courant, ne vise un sentier douteux qu’à défaut', () => {
    const cells = [toCell([way(1, { highway: 'path' }, at(0), at(1)), way(2, { highway: 'track' }, at(3), at(4))])]
    const aim = (running: boolean, metres: number, sure = true) => {
      const n = build(cells, undefined, undefined, running)
      return n.nodes[nearest(n, at(1), metres, { sure })!]
    }
    expect([aim(false, 500), aim(true, 500), aim(true, 100)]).toEqual([at(1), at(3), at(1)])
    // Un lieu demandé reste où il est.
    expect(aim(true, 500, false)).toEqual(at(1))
  })
  it('revient par un autre chemin quand il y en a un', () => {
    const { legs } = link(net, [a, b, a], 5000)!
    expect(legs[1]).toContainEqual(FAR)
  })
  it('laisse de côté ce qui est hors du secteur', () => {
    expect(build([cell], [5.9, 45.003, 6.1, 45.1]).edges.every((e) => e.marked)).toBe(true)
  })
  it('ne compte pas deux fois un chemin reçu avec deux carrés, et respecte la limite', () => {
    expect(new Set(net.edges.map((e) => e.path.join())).size).toBe(net.edges.length)
    expect(explore(net, a, 100).cost[b]).toBe(Infinity)
    expect(link(net, [a, b], 100)).toBeNull()
    expect(cellsOf([6.1, 45.1, 6.3, 45.2])).toEqual(['24,180', '25,180'])
  })
})

describe('itinéraires balisés entiers', () => {
  const route = (name: string, ...refs: number[]): Element => ({ type: 'relation', id: refs[0] * 100, tags: { route: 'hiking', name }, members: refs.map((ref) => ({ type: 'way', ref })) })
  const path = (id: number, ...p: LonLat[]) => way(id, { highway: 'path' }, ...p)
  const [P, Q, R, T] = [at(0), at(10), at(10, 10), at(0, 10)]
  const loop = [path(1, P, Q), path(2, R, Q), path(3, R, T), path(4, T, P)]
  const find = (elements: Element[], loaded?: [number, number, number, number]) => {
    const n = build([toCell(elements)], undefined, loaded)
    return waymarked(n).map((k) => ({ ...k, trace: tracing(n, k) }))
  }

  it('remet une boucle dans l’ordre, et la commence où l’on veut', () => {
    const n = build([toCell([...loop, route('Tour', 3, 1, 4, 2)])])
    const [k] = waymarked(n)
    expect(k).toMatchObject({ name: 'Tour', closed: true })
    for (const s of k.nodes.slice(0, -1).keys()) {
      const t = tracing(n, k, s)
      expect(t[0]).toEqual(n.nodes[k.nodes[s]])
      expect(t.at(-1)).toEqual(t[0])
      for (const c of [P, Q, R, T]) expect(t).toContainEqual(c)
    }
  })
  it('fait un petit accès à l’aller et au retour, et ignore un raccourci', () => {
    const [k] = find([...loop, path(5, P, at(-2)), route('Tour', 1, 2, 3, 4, 5)])
    expect(k.closed).toBe(true)
    expect(k.trace.filter((p) => p.join() === P.join())).toHaveLength(k.trace[0].join() === P.join() ? 3 : 2)
    const near = [at(10, 1), at(9)]
    const [short] = find([path(1, P, near[1], Q), path(2, R, near[0], Q), ...loop.slice(2), path(6, ...near), route('Tour', 1, 2, 3, 4, 6)])
    expect(short.closed).toBe(true)
  })
  it('garde une ligne, écarte ce qui est incomplet ou à choix multiples', () => {
    expect(find([...loop, route('Ligne', 1, 2)])[0]).toMatchObject({ closed: false })
    expect(find([...loop, route('Deux bouts', 1, 3)])).toEqual([])
    expect(find([...loop, path(7, P, R), route('Variantes', 1, 2, 3, 4, 7)])).toEqual([])
    expect(find([...loop, route('Coupé', 1, 2, 3, 4)], [5.9, 44.9, 6.005, 45.1])).toEqual([])
  })
})

describe('saison', () => {
  it('dépend du mois et de l’altitude', () => {
    expect(avalancheSeason('2027-07-15', 3500)).toBe(false)
    expect(avalancheSeason('2027-05-15', 1400)).toBe(false)
    expect(avalancheSeason('2027-05-15', 2600)).toBe(true)
    expect(avalancheSeason('2027-02-15T08:00', 1200)).toBe(true)
    expect(avalancheSeason('2027-05-15', null)).toBe(true)
  })
  it('compte les jours sans se tromper au changement d’heure', () => {
    expect(daysTo('2027-05-15', '2026-12-25')).toBe(141)
    expect(inDays(141, '2026-12-25')).toBe('2027-05-15')
    expect(tooFar('2026-12-28T08:00', '2026-12-25')).toBe(false)
    expect(tooFar('2026-12-29T08:00', '2026-12-25')).toBe(true)
  })
})
