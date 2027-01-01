import { afterEach, describe, expect, it, vi } from 'vitest'
import { inside, offset, zonesIn, type Polygons } from './areas'
import { sequences } from './bivouac'
import { ratio, reliefGap } from './fit'
import { circuit, common, repeated, toPlan, trimSpurs } from './pieces'
import { costing, pavedShare } from './routing'
import { distance, length, type LonLat } from './geo'
import { hourArea, protectedAreas, ruleAt, toEdge, type Area } from './rules'

const [A, B, C, D, X]: LonLat[] = [[6, 45], [6.01, 45], [6.01, 45.01], [6, 45.01], [6.02, 45]]
const square = (x: number, y: number, r: number): Polygons => [[[[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r], [x - r, y - r]]]]

describe('boucles', () => {
  it('forme un circuit de la longueur voulue, dans la direction voulue', () => {
    const all = [A, ...circuit(A, 10_000, 90), A]
    expect(length(all) * 1.3).toBeCloseTo(10_000, -2)
    expect(all.slice(1, 4).every((p) => p[0] >= A[0] - 1e-9)).toBe(true)
    expect(distance(A, offset(A, 1000, 200))).toBeCloseTo(1000, 0)
  })
  it('coupe les culs-de-sac aux points de passage, pas aux nuits', () => {
    const legs = [[A, B, X], [X, B, C], [C, D, A]]
    expect(trimSpurs(legs)).toEqual([[A, B], [B, C], [C, D, A]])
    expect(trimSpurs(legs, new Set([0]))).toEqual(legs)
  })
  it('mesure ce qui est parcouru deux fois', () => {
    expect(repeated([A, B, C, D, A])).toBe(0)
    expect(repeated([A, B, A])).toBeCloseTo(0.5)
    expect(common([A, B, C], [C, B])).toBeCloseTo(distance(B, C) / (distance(A, B) + distance(B, C)))
  })
  it('garde les chemins trouvés dans une trace modifiable', () => {
    const { plan, routes, track } = toPlan([[A, B], [B, C, D, A]], 'foot')
    expect(plan).toEqual({ points: [A, B, A], modes: ['foot', 'foot'] })
    expect(routes[1][1]).toEqual([B, C, D, A])
    expect(track).toEqual([A, B, C, D, A])
  })
})

describe('critères', () => {
  const m = (metres: number, up: number) => ({ metres, up, down: up, hours: 1.2, top: null })
  it('juge le relief et la durée', () => {
    expect(reliefGap('flat', 'run', m(10_000, 40))).toBe(0)
    expect(reliefGap('flat', 'run', m(10_000, 400))).toBeGreaterThan(1)
    expect(reliefGap('steep', 'hike', m(10_000, 900))).toBe(0)
    expect(reliefGap('hilly', 'hike', m(10_000, 20))).toBeGreaterThan(0)
    expect(ratio({ hours: 1 }, m(10_000, 0))).toBe(1.2)
    expect(ratio({ km: 20 }, m(10_000, 0))).toBe(0.5)
    expect(pavedShare([{ surface: 'paved_smooth', length: 3 }, { surface: 'dirt', length: 1 }])).toBe(0.75)
    expect(pavedShare([])).toBeNull()
  })
  it('n’envoie jamais sur un sentier alpin', () => {
    for (const sport of ['hike', 'trail', 'run'] as const)
      for (const ground of ['any', 'road', 'trail'] as const) {
        const { costing_options: o } = costing(sport, 'steep', ground) as { costing_options: { pedestrian: { max_hiking_difficulty: number } } }
        expect(o.pedestrian.max_hiking_difficulty).toBeLessThanOrEqual(3)
      }
  })
})

describe('étapes', () => {
  // 0 : parking ; 1 et 2 à 5 h de tout ; 3 trop loin.
  const I = Infinity
  const times = [[I, 5, 5, 20], [5, I, 5, 20], [5, 5, I, 20], [20, 20, 20, I]]
  it('enchaîne des nuits à la bonne distance et revient au départ sans refaire le même chemin', () => {
    const [best] = sequences(times, [1, 2, 3], 3, 5, true)
    expect([...best.nights].sort()).toEqual([1, 2])
    expect(best.vias).toEqual([null, null, null])
    expect(best.cost).toBeCloseTo(0)
  })
  it('préfère un détour à un aller-retour quand on veut une boucle', () => {
    const near = [[I, 5, 2.5], [5, I, 3.4], [2.5, 3.4, I]]
    expect(sequences(near, [1, 2], 2, 5, true)[0].vias).not.toEqual([null, null])
    expect(sequences(near, [1, 2], 2, 5, false)[0].vias).toEqual([null, null])
  })
  it('ne propose rien quand tout est trop loin', () => {
    expect(sequences(times, [3], 2, 5, false)).toEqual([])
  })
})

describe('réglementation du bivouac', () => {
  const area = (id: string): Area => ({ id, name: id, polygons: square(6, 45.6, 0.1) })
  const at: LonLat = [6, 45.6]
  const status = (id: string, date = '2027-07-20') => ruleAt(at, date, [area(id)], []).status
  it('applique la règle de chaque espace, et évite ceux qu’il ne connaît pas', () => {
    expect(ruleAt(at, '2027-07-20', [], []).status).toBe('free')
    expect(status('FR3300010')).toBe('no')
    expect(status('FR3300005')).toBe('hour')
    expect(status('FR3600074')).toBe('limited')
    expect(status('FR3699999')).toBe('unknown')
    expect(status('FR3600136')).toBe('no')
    expect(status('FR3600136', '2027-09-10')).toBe('limited')
  })
  it('garde la règle la plus stricte quand deux espaces se superposent', () => {
    expect(ruleAt(at, '2027-07-20', [area('FR3300010'), area('FR3600074')], []).status).toBe('no')
  })
  it('n’accepte la Vanoise que contre un refuge gardé de la liste, en saison', () => {
    const hut = (name: string, main = true) => [{ kind: 'hut' as const, name, at, main }]
    const v = [area('FR3300001')]
    expect(ruleAt(at, '2027-07-20', v, []).status).toBe('no')
    expect(ruleAt(at, '2027-07-20', v, hut('Refuge de la Femma')).status).toBe('hut')
    expect(ruleAt(at, '2027-07-20', v, hut('Refuge de la Femma', false)).status).toBe('no')
    expect(ruleAt(at, '2027-07-20', v, hut('Refuge du Col de la Vanoise')).status).toBe('no')
    expect(ruleAt(at, '2027-11-20', v, hut('Refuge de la Femma')).status).toBe('no')
  })
  it('mesure la distance à la limite', () => {
    expect(hourArea(at, [area('FR3300005')])?.id).toBe('FR3300005')
    expect(toEdge(at, square(6, 45.6, 0.1))).toBeCloseTo(0.1 * Math.cos((45.6 * Math.PI) / 180) * 111_195, -2)
  })
})

describe('espaces protégés', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('échoue si une couche manque, au lieu de croire la zone libre', async () => {
    vi.stubGlobal('fetch', async (url: string) => new Response(url.includes('rnn') ? '' : '{"features":[]}', { status: url.includes('rnn') ? 400 : 200 }))
    await expect(protectedAreas([6, 45, 6.1, 45.1], new AbortController().signal)).rejects.toThrow()
  })
})

describe('secteurs', () => {
  it('ne garde que ceux à portée, la haute montagne en dernier l’hiver', () => {
    const alps = square(6, 45.2, 0.6)
    expect(inside([6, 45.2], alps)).toBe(true)
    expect(inside([7, 45.2], alps)).toBe(false)
    const zones = zonesIn(alps, '2027-01-10', false)
    expect(zones.length).toBeGreaterThan(3)
    expect(zones[0].high).toBeFalsy()
    expect(zones.at(-1)!.high).toBe(true)
    expect(zonesIn(alps, '2027-08-10', true).every((z) => z.lakes)).toBe(true)
  })
})
