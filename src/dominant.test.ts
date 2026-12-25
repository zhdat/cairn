import { expect, it } from 'vitest'
import { dangerMap, FAR, OUT, STRIDE, UNDER } from './danger'
import { DEFAULTS, judge, type Settings } from './method'
import { CELL, exposureAt, Grid, lonLat, N } from './terrain'

const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)
/** Versant sud à 20°, avec à 700 m au nord un ressaut à 37° de `wide` mètres de large et `high` mètres de long, qui s'adoucit sur les côtés. */
const hill = (wide: number, high: number) => (e: number, n: number) =>
  2000 + n * tan(20) + Math.min(high, Math.max(0, n - 700)) * (tan(37) - tan(20)) * Math.min(1, Math.max(0, 1 - (Math.abs(e - 1000) - wide / 2) / 200))
const at = (level: number, method: Settings['method'] = 'mrd'): Settings => ({ ...DEFAULTS, method, level })

function ground(z: ReturnType<typeof hill>) {
  const g = new Grid()
  // À l'équateur, une maille projetée mesure 10 m réels.
  for (const tx of [-1, 0, 1])
    for (const ty of [-1, 0, 1])
      g.set(tx, ty, new Float32Array(N * N).map((_, i) => z((tx * N + (i % N)) * CELL, (ty * N + N - 1 - Math.floor(i / N)) * CELL)))
  return g
}
const trace = (z: ReturnType<typeof hill>, n: number, s: Settings) => judge(2000, exposureAt(ground(z), lonLat(1005, n + 5)), undefined, s)
it('mesure la raideur des pentes qui dominent, grandes ou proches puis toutes', () => {
  const seen = (z: ReturnType<typeof hill>, n: number) => exposureAt(ground(z), lonLat(1005, n + 5)).whole!.map(Math.round)
  expect(seen(hill(500, 100), 580)).toEqual([37, 37])
  expect(seen(hill(100, 60), 580)).toEqual([0, 37])
})
function map(z: ReturnType<typeof hill>, n: number, s: Settings) {
  const codes = dangerMap({
    z: new Float32Array(N * N).map((_, i) => z((i % N) * CELL, Math.floor(i / N) * CELL)), width: N, margin: 0, cell: CELL,
    massifs: new Int32Array(Math.ceil(N / STRIDE) ** 2).fill(-1), bulletins: [], settings: s,
  })
  return codes[(n / CELL) * N + 100]
}

it('une petite pente ne met la trace hors limites que de près, une grande face aussi de loin', () => {
  const small = hill(100, 60)
  const face = hill(500, 100)
  // Au bord amont, la pente traversée elle-même dépasse la limite.
  expect(trace(small, 730, at(3))).toBe('slope')
  expect([trace(small, 650, at(3)), trace(small, 580, at(3))]).toEqual(['above', 'far'])
  expect(trace(face, 580, at(3))).toBe('above')
  // Risque 4 : toute la zone d'arrivée compte.
  expect(trace(small, 580, at(4, 'mre'))).toBe('above')
  expect(trace(small, 580, at(2))).toBe('ok')
})
it('la carte du risque suit la même règle que la trace', () => {
  const small = hill(100, 60)
  expect([map(small, 730, at(3)), map(small, 650, at(3)), map(small, 580, at(3))]).toEqual([OUT, UNDER, FAR])
  expect(map(hill(500, 100), 580, at(3))).toBe(UNDER)
  expect(map(small, 580, at(4, 'mre'))).toBe(UNDER)
})
