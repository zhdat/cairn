import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LonLat } from './geo'
import { add, build, convert, decode, EMPTY, findRoute, flatten, insert, isLoop, move, recall, remember, roadCost, outAndBack, plausible, remove, reverse, routeKey, wrongWay, type Plan } from './route'
import { duration, hours, modeFor } from './sport'

const [A, B, C]: LonLat[] = [[6, 45], [6.01, 45], [6.02, 45]]
const plan: Plan = { points: [A, B, C], modes: ['foot', 'line'] }

describe('édition', () => {
  it('garde un mode par tronçon', () => {
    const p = add(add(add(EMPTY, A, 'foot'), B, 'foot'), C, 'line')
    expect(p).toEqual(plan)
    expect(insert(p, 1, C).modes).toEqual(['foot', 'foot', 'line'])
    expect(remove(p, 0)).toEqual({ points: [B, C], modes: ['line'] })
    expect(remove(p, 1)).toEqual({ points: [A, C], modes: ['foot'] })
    expect(remove(p, 2)).toEqual({ points: [A, B], modes: ['foot'] })
    expect(remove(add(EMPTY, A, 'foot'), 0)).toEqual(EMPTY)
    expect(reverse(p).modes).toEqual(['line', 'foot'])
    expect(outAndBack(p)).toEqual({ points: [A, B, C, B, A], modes: ['foot', 'line', 'line', 'foot'] })
    expect(convert(p, 'bike').modes).toEqual(['bike', 'line'])
  })
})

describe('boucle', () => {
  it('relie un point existant et déplace les points superposés ensemble', () => {
    const loop = add(plan, plan.points[0], 'foot')
    expect([isLoop(plan), isLoop(loop)]).toEqual([false, true])
    const moved = move(loop, 0, [6.5, 45.5])
    expect(moved.points[0]).toEqual([6.5, 45.5])
    expect(moved.points[3]).toEqual([6.5, 45.5])
    expect(moved.points[1]).toEqual(B)
  })
})

describe('assemblage', () => {
  const near = (p: LonLat, dLat: number): LonLat => [p[0], p[1] + dLat]
  const path = (a: LonLat, b: LonLat): LonLat[] => [near(a, 0.0001), [(a[0] + b[0]) / 2, 45.002], near(b, 0.0001)]
  it('recale les points sur le chemin sans aller-retour parasite', () => {
    const p: Plan = { points: [A, B, C], modes: ['foot', 'foot'] }
    const known = new Map([[routeKey(A, B, 'foot'), path(A, B)], [routeKey(B, C, 'foot'), path(B, C)]])
    const { legs, shown } = build(p, known, new Set())
    expect(shown[1]).toEqual(near(B, 0.0001))
    expect(flatten(p.points, legs)).toHaveLength(5)
  })
  it('rejoint le point demandé avant une ligne droite, ou à une arrivée hors chemin', () => {
    const { legs, shown } = build(plan, new Map([[routeKey(A, B, 'foot'), path(A, B)]]), new Set())
    expect(shown[1]).toEqual(B)
    expect(legs[0].path.at(-1)).toEqual(B)
    const summit: LonLat[] = [A, near(B, 0.001)]
    const end = build({ points: [A, B], modes: ['foot'] }, new Map([[routeKey(A, B, 'foot'), summit]]), new Set())
    expect(end.legs[0].path.at(-1)).toEqual(B)
  })
  it('signale le bout en ligne droite vers un point loin du chemin, pas un simple recalage', () => {
    const end = (d: number) =>
      build({ points: [A, B], modes: ['foot'] }, new Map([[routeKey(A, B, 'foot'), [A, near(B, d)]]]), new Set()).legs[0].loose
    expect(end(0.001)).toEqual([[near(B, 0.001), B]])
    expect(end(0.0001)).toBeUndefined()
  })
  it('réutilise l’aller pour le retour à pied, pas à vélo', () => {
    const back = (m: 'foot' | 'bike') =>
      build({ points: [B, A], modes: [m] }, new Map([[routeKey(A, B, m), path(A, B)]]), new Set()).legs[0].state
    expect([back('foot'), back('bike')]).toEqual(['ok', 'pending'])
  })
  it('montre les contresens, et dit quand ils ne sont pas vérifiés', () => {
    const p: Plan = { points: [A, B], modes: ['bikeAny'] }
    const key = routeKey(A, B, 'bikeAny')
    const known = new Map([[key, path(A, B)]])
    const against = (wrong?: Map<string, LonLat[][]>) => build(p, known, new Set(), undefined, wrong).legs[0].against
    expect([against(), against(new Map([[key, []]])), against(new Map([[key, [[A, B]]]]))]).toEqual([null, [], [[A, B]]])
    expect(build({ ...p, points: [B, A] }, known, new Set()).legs[0].state).toBe('pending')
    expect(build({ ...p, modes: ['bike'] }, new Map([[routeKey(A, B, 'bike'), path(A, B)]]), new Set()).legs[0].against).toBeUndefined()
    // Gardés avec la trace, et retrouvés avec elle.
    remember([[key, [A, B], [[A, B]]]])
    expect(recall(p)).toEqual([[key, [A, B], [[A, B]]]])
  })
  it('distingue attente, échec et absence de chemin', () => {
    const state = (k: Map<string, 'none'>, f: Set<string>) => build(plan, k, f).legs[0].state
    const key = routeKey(A, B, 'foot')
    expect([state(new Map(), new Set()), state(new Map(), new Set([key])), state(new Map([[key, 'none']]), new Set())]).toEqual(['pending', 'error', 'none'])
  })
})

describe('Valhalla', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('décode une géométrie', () => {
    expect(decode('_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI')).toEqual([[-120.2, 38.5], [-120.95, 40.7], [-126.453, 43.252]])
  })
  it('refuse détours absurdes et chemins éloignés', () => {
    expect(plausible([A, [6.005, 45.001], B], A, B)).toBe(true)
    expect(plausible([A, [6.2, 45.2], B], A, B)).toBe(false)
    expect(plausible([[6, 45.01], B], A, B)).toBe(false)
  })
  it('garde en trail la variante la moins routière, sans attendre pour montrer la première', async () => {
    const enc = (pts: LonLat[]) => {
      let out = '', lat = 0, lon = 0
      const put = (v: number) => {
        let n = v < 0 ? ~(v << 1) : v << 1
        while (n >= 32) (out += String.fromCharCode((32 | (n & 31)) + 63)), (n >>= 5)
        out += String.fromCharCode(n + 63)
      }
      for (const [x, y] of pts) {
        const [a, b] = [Math.round(y * 1e6), Math.round(x * 1e6)]
        put(a - lat), put(b - lon), ([lat, lon] = [a, b])
      }
      return out
    }
    const [road, path] = [enc([A, [6.005, 45.001], B]), enc([A, [6.005, 45.004], B])]
    const trip = (shape: string) => ({ trip: { legs: [{ shape }] } })
    let traceOk = true
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body))
      if (url.endsWith('/route')) return Response.json({ ...trip(road), alternates: [trip(path)] })
      if (!traceOk) return Response.json({}, { status: 500 })
      return Response.json({ edges: [{ use: body.encoded_polyline === road ? 'road' : 'path', length: 1 }] })
    })
    const drafts: LonLat[][] = []
    const go = () => findRoute(A, B, 'trail', new AbortController().signal, { onDraft: (p) => drafts.push(p) })
    expect((await go())[1]).toEqual([6.005, 45.004])
    expect(drafts[0][1]).toEqual([6.005, 45.001])
    traceOk = false
    expect((await go())[1]).toEqual([6.005, 45.001])
    expect(roadCost([{ use: 'road', length: 1 }, { use: 'track', length: 2 }, { length: 1 }])).toBe(8)
    expect(roadCost([{ use: 'path', length: 1, sac_scale: 2 }, { use: 'path', length: 1, sac_scale: 3 }, { use: 'path', length: 1, sac_scale: 4 }])).toBe(6)
  })
  it('repère les bouts à contresens et réunit ceux qui se suivent', () => {
    const edge = (i: number, forward: boolean, traversability: string) => ({ forward, traversability, begin_shape_index: i, end_shape_index: i + 1 })
    // Dans le bon sens, à contresens deux fois de suite (rue tracée dans un sens puis dans l'autre), puis à double sens.
    const edges = [edge(0, true, 'forward'), edge(1, false, 'forward'), edge(2, true, 'backward'), edge(3, false, 'both')]
    expect(wrongWay(edges)).toEqual([[1, 3]])
    expect(wrongWay([edge(0, false, 'backward')])).toEqual([])
  })
  it('n’ignore les sens uniques que sur demande, et garde le chemin si leur vérification échoue', async () => {
    const asked: any[] = []
    let ok = true
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      asked.push(JSON.parse(String(init.body)))
      if (url.endsWith('/route')) return Response.json({ trip: { legs: [{ shape: '_{rftA_g|hJ??_ibE_ibE' }] } })
      return ok ? Response.json({ edges: [{ forward: false, traversability: 'forward', begin_shape_index: 0, end_shape_index: 2 }] }) : Response.json({}, { status: 500 })
    })
    const near = decode('_{rftA_g|hJ??_ibE_ibE')
    const found: LonLat[][][] = []
    const go = (mode: 'bike' | 'bikeAny') => findRoute(near[0], near[2], mode, new AbortController().signal, { onAgainst: (p) => found.push(p) })
    await go('bike')
    expect([asked.length, asked[0].costing_options.bicycle.ignore_oneways, found]).toEqual([1, undefined, []])
    expect(Array.isArray(await go('bikeAny'))).toBe(true)
    expect([asked.length, asked[1].costing_options.bicycle.ignore_oneways, found.length]).toEqual([3, true, 1])
    ok = false
    expect(Array.isArray(await go('bikeAny'))).toBe(true)
    expect(found).toHaveLength(1)
  })
  it('sépare « pas de chemin » et panne', async () => {
    const go = () => findRoute(A, B, 'foot', new AbortController().signal)
    const reply = (status: number, body: object) => vi.stubGlobal('fetch', async () => Response.json(body, { status }))
    reply(400, { error_code: 171 })
    expect(await go()).toBe('none')
    reply(400, { error_code: 442 })
    expect(await go()).toBe('none')
    reply(400, { error_code: 100 })
    await expect(go()).rejects.toThrow()
    reply(429, {})
    await expect(go()).rejects.toThrow('429')
  })
})

it('ne propose les contresens qu’à vélo', () => {
  expect([modeFor('bike', true, false), modeFor('bike', true, true), modeFor('hike', true, true), modeFor('bike', false, true)]).toEqual(['bike', 'bikeAny', 'foot', 'line'])
})

it('estime une durée', () => {
  expect(duration('hike', 8000, 900, 0)).toBeCloseTo(4)
  expect(duration('ski', 8000, 800, 0)).toBeCloseTo(3)
  expect(duration('bike', 44000, 0, 0)).toBe(2)
  expect(duration('bike', 44000, 1100, 1100)).toBe(2.5)
  expect([hours(0.5), hours(1.99), hours(2.04)]).toEqual(['30 min', '2 h 00', '2 h 00'])
})
