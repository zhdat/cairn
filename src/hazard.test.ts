import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Sample } from './geo'
import { judgedLines, passages, slopeClass } from './hazard'
import type { Verdict } from './method'
import { CELL, dense, exposureAt, Grid, N, relief, sector, slopeAt, type Exposure } from './terrain'
import { windLoading, type Weather } from './weather'

const LAT = 45
const cell = CELL * Math.cos((LAT * Math.PI) / 180)
const Y = Math.log(Math.tan(Math.PI / 4 + (LAT * Math.PI) / 360)) * 6378137
const r0 = Math.floor(Y / CELL)
/** Relief synthétique : z(est, nord) en mètres réels autour du point [0, 45]. */
function terrain(z: (e: number, n: number) => number): Grid {
  const g = new Grid()
  const ty0 = Math.floor(r0 / N)
  for (let tx = -1; tx <= 0; tx++)
    for (let ty = ty0 - 1; ty <= ty0 + 1; ty++) {
      const d = new Float32Array(N * N)
      for (let row = 0; row < N; row++)
        for (let col = 0; col < N; col++)
          d[row * N + col] = z((tx * N + col) * cell, (ty * N + (N - 1 - row) - r0) * cell)
      g.set(tx, ty, d)
    }
  return g
}
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)
const here = (g: Grid, woods?: Grid) => exposureAt(g, [0, LAT], woods)

describe('relief', () => {
  it('mesure pente et orientation', () => {
    const n = slopeAt(terrain((_, n) => 2000 - n * tan(35)), 0, r0, cell)
    expect(n.slope).toBeCloseTo(35, 1)
    expect(sector(n.aspect)).toBe(0)
    expect(sector(slopeAt(terrain((e) => 2000 - e * tan(20)), 0, r0, cell).aspect)).toBe(2)
    expect(sector(slopeAt(terrain((e, n) => 2000 + e + n), 0, r0, cell).aspect)).toBe(5)
  })
  it('repère une face raide au-dessus d’un replat', () => {
    // Replat, puis face à 38° au nord, tournée vers le sud
    const e = here(terrain((_, n) => 2000 + Math.max(0, n - 60) * tan(38)))
    expect(e.slope).toBeLessThan(30)
    expect(e.above & (1 << 4)).toBeTruthy()
    expect(e.top).toBeGreaterThan(2300)
  })
  it('ignore une face raide trop loin, en contrebas ou de l’autre côté d’une crête', () => {
    expect(here(terrain((_, n) => 2000 + Math.min(100, Math.max(0, n - 500)) * tan(38))).above).toBe(0)
    expect(here(terrain((_, n) => 2000 - Math.max(0, n - 60) * tan(38))).above).toBe(0)
    const ridge = (n: number) => (n < 300 ? n * tan(20) : 300 * tan(20) - Math.min(n - 300, 150) * tan(38))
    expect(here(terrain((_, n) => 2000 + Math.max(0, ridge(n)))).above).toBe(0)
  })
  it('signale un relief manquant au lieu de le croire plat', () => {
    expect(here(terrain((_, n) => (n > 200 ? -99999 : 2000)))).toMatchObject({ partial: true })
    expect(here(new Grid())).toMatchObject({ slope: null, partial: true })
  })
})

describe('forêt', () => {
  /** Arbres de 10 m partout où `tree` le dit ; colonnes et lignes de 3,5 m. */
  const heights = (tree: (c: number, r: number) => boolean, h = 10) =>
    new Float32Array(4 * N * N).map((_, i) => (tree(i % (2 * N), Math.floor(i / (2 * N))) ? h : 0))
  const at = (d: Float32Array) => d[100 * N + 100]
  it('ne retient que les forêts hautes, couvertes et sans trouée', () => {
    expect(at(dense(heights(() => true)))).toBe(1)
    expect(at(dense(heights(() => true, 3)))).toBe(0)
    expect(at(dense(heights((c, r) => (c + r) % 2 === 0)))).toBe(0)
    // Clairière d'une vingtaine de mètres : dense autour, pas au milieu.
    const gap = dense(heights((c, r) => Math.hypot(c - 201, r - 201) > 3))
    expect([at(gap), gap[100 * N + 110]]).toEqual([0, 1])
    // Hauteur inconnue : pas de forêt.
    expect(at(dense(new Float32Array(4 * N * N).fill(-99999)))).toBe(0)
  })
  it('ne compte pas de départ au-dessus en forêt dense, mais garde la pente traversée', () => {
    const face = terrain((_, n) => 2000 + Math.max(0, n - 60) * tan(38))
    const [woods, bare] = [terrain(() => 1), terrain(() => 0)]
    expect(here(face, woods)).toMatchObject({ above: 0, wood: true })
    expect(here(face, bare).above).toBe(here(face).above)
    expect(here(terrain((_, n) => 2000 - n * tan(35)), woods).slope).toBeCloseTo(35, 1)
    // Arbres non lus : comme sans forêt, et signalé.
    expect(here(face, new Grid())).toMatchObject({ above: here(face).above, wood: null })
  })
})

describe('source du relief', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('comble les trous du LiDAR avec l’ancien relief, sans toucher au reste', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      const lidar = url.includes('LIDAR')
      return new Response(new Float32Array(N * N).map((_, i) => (lidar ? (i === 0 ? -99999 : 100) : 200)))
    })
    const z = await relief(0, 0)
    expect([z[0], z[1]]).toEqual([200, 100])
  })
})

describe('passages', () => {
  const samples: Sample[] = Array.from({ length: 20 }, (_, i) => ({ lon: 0, lat: 0, d: i * 20, ele: 2000 + i }))
  const flat: Exposure = { slope: 10, aspect: 0, own: [], above: 0, over: [], top: null, near: null, here: null, hollow: 0, area: 0, partial: false }
  const steep: Exposure = { slope: 37, aspect: 45, own: [], above: 0, over: [], top: null, near: null, here: null, hollow: 0, area: 0, partial: false }
  it('regroupe les points proches et relie le vent au versant', () => {
    const e = samples.map((_, i) => ([3, 4, 6, 14].includes(i) ? steep : flat))
    const p = passages(samples, e, [1])
    expect(p.map((x) => [x.from, x.to])).toEqual([[3, 6], [14, 14]])
    expect(p[0]).toMatchObject({ kind: 'steep', slope: 37, aspects: [1], wind: true, low: 2003, high: 2006 })
    expect(passages(samples, e, [5])[0].wind).toBe(false)
  })
  it('distingue pente traversée et pente au-dessus', () => {
    const e = samples.map((_, i) => (i < 5 ? { ...flat, above: 1 << 4 } : i < 8 ? steep : flat))
    expect(passages(samples, e, []).map((x) => x.kind)).toEqual(['above', 'steep'])
  })
  it('classe comme la carte IGN', () => {
    expect([null, 29.9, 30, 35, 40, 45].map(slopeClass)).toEqual([0, 0, 1, 2, 3, 4])
  })
})

describe('vent', () => {
  const make = (speed: number, from: number): Weather => {
    const fill = (v: number) => new Array(100).fill(v)
    const h = { temperature: fill(0), snowfall: fill(0.5), precipitation: fill(0), gusts: fill(0), code: fill(0) }
    return { time: fill(0).map(String), low: h, high: h, wind: { altitude: 3000, speed: fill(speed), direction: fill(from) }, freezing: fill(0) }
  }
  it('charge les versants opposés à la provenance du vent', () => {
    expect(windLoading(make(50, 270), 80).sectors).toEqual([1, 2, 3])
    expect(windLoading(make(50, 0), 80).sectors).toEqual([3, 4, 5])
    expect(windLoading(make(50, 315), 80)).toMatchObject({ windy: 72, missing: 0, snow: 36 })
  })
  it('ne signale rien par vent faible, et compte les heures manquantes', () => {
    expect(windLoading(make(15, 270), 80).sectors).toEqual([])
    expect(windLoading(make(50, 270), 10).missing).toBe(62)
  })
})

it('découpe toute la trace par verdict, le moins favorable l’emportant entre deux points', () => {
  const line = [0, 1, 2, 3, 4, 5].map((lon) => ({ lon, lat: 45 }))
  const cut = (v: Verdict[]) => judgedLines(line, v).map((j) => [j.state, j.line[0][0], j.line.at(-1)![0]])
  expect(cut(['ok', 'ok', 'unknown', 'ok', 'ok', 'ok'])).toEqual([['ok', 0, 1], ['unknown', 1, 3], ['ok', 3, 5]])
  // Un seul point hors limites reste visible.
  expect(cut(['ok', 'ok', 'ok', 'slope', 'ok', 'ok'])).toEqual([['ok', 0, 2], ['out', 2, 4], ['ok', 4, 5]])
  expect(cut(['unknown', 'above', 'stop', 'slope', 'above', 'stop'])).toEqual([['out', 0, 5]])
  expect(judgedLines(line.slice(0, 1), ['ok'])).toEqual([])
})
