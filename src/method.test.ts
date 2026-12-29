import { describe, expect, it } from 'vitest'
import type { Bulletin } from './bra'
import { DEFAULTS, exceeds, judge, type Settings } from './method'
import type { Exposure } from './terrain'

const [N, E, S, O] = [0, 2, 4, 6]
const at = (sector: number, slope: number) => Array.from({ length: 8 }, (_, i) => (i === sector ? slope : 0))
const flat: Exposure = { slope: 5, aspect: 0, own: at(N, 5), above: 0, over: at(N, 0), top: null, near: null, here: null, hollow: 0, area: 0, partial: false }
const own = (sector: number, slope: number): Exposure => ({ ...flat, slope, own: at(sector, slope) })
const under = (sector: number, slope: number, top = 2500): Exposure => ({ ...flat, above: 1 << sector, over: at(sector, slope), top })
const bulletin = (low: number, high = low, rose: number[] = []) =>
  ({ risks: [{ level: low, later: null }, { level: high, later: null }], altitude: 2000, rose }) as unknown as Bulletin
const mrd = DEFAULTS
const mre: Settings = { ...DEFAULTS, method: 'mre' }
const mrp: Settings = { ...DEFAULTS, method: 'mrp' }

describe('MRD', () => {
  it('applique 40°, 35° puis 30°', () => {
    const limit = (level: number) => [29, 31, 36, 41].map((s) => judge(2100, own(N, s), bulletin(level), mrd))
    expect(limit(1)).toEqual(['ok', 'ok', 'ok', 'slope'])
    expect(limit(2)).toEqual(['ok', 'ok', 'slope', 'slope'])
    expect(limit(3)).toEqual(['ok', 'slope', 'slope', 'slope'])
    expect(limit(4)).toEqual(['stop', 'stop', 'stop', 'stop'])
  })
  it('compte les pentes dominantes à partir du risque 3 seulement', () => {
    expect(judge(2100, under(N, 30), bulletin(3), mrd)).toBe('above')
    expect(judge(2100, under(N, 40), bulletin(2), mrd)).toBe('ok')
  })
  it('juge une pente dominante au niveau de son altitude', () => {
    expect(judge(1800, under(N, 30), bulletin(2, 3), mrd)).toBe('above')
    expect(judge(1800, under(N, 30, 1950), bulletin(2, 3), mrd)).toBe('ok')
  })
})

it('MRE : un degré de moins hors des orientations signalées', () => {
  const b = bulletin(3, 3, [N])
  expect([34, 36].map((s) => judge(2100, own(N, s), b, mre))).toEqual(['ok', 'slope'])
  expect([36, 41].map((s) => judge(2100, own(S, s), b, mre))).toEqual(['ok', 'slope'])
  // Rose vide : toutes les orientations sont considérées comme signalées.
  expect(judge(2100, own(S, 36), bulletin(3), mre)).toBe('slope')
  expect(judge(2100, own(S, 31), bulletin(4), mre)).toBe('slope')
  expect(judge(2100, flat, bulletin(5), mre)).toBe('stop')
})

describe('MRP', () => {
  const all = [0, 1, 2, 3, 4, 5, 6, 7]
  it('redonne les exemples de l’article', () => {
    // Risque 3, pente nord à 36°, deux skieurs qui se suivent : 8 / (2 × 2) = 2, on renonce.
    expect(exceeds(36, N, 3, all, { ...mrp, group: 'small' })).toBe(true)
    // Même pente hors du secteur nord : 8 / (2 × 2 × 2) = 1, on peut y aller.
    expect(exceeds(36, E, 3, all, { ...mrp, group: 'small' })).toBe(false)
  })
  it('exige les trois facteurs au risque 3, et moins de 30° au risque 4', () => {
    expect(exceeds(31, S, 3, all, mrp)).toBe(true)
    expect(exceeds(41, S, 3, [N], { ...mrp, group: 'spaced' })).toBe(true)
    expect(exceeds(31, S, 4, [N], { ...mrp, group: 'spaced' })).toBe(true)
  })
  it('retire le facteur d’orientation par neige mouillée', () => {
    const wet = { ...mrp, wet: true }
    expect(exceeds(31, O, 3, [N], { ...wet, group: 'small' })).toBe(true)
    expect(exceeds(31, O, 3, [N], { ...wet, group: 'spaced' })).toBe(false)
    expect(exceeds(36, O, 3, [N], { ...wet, group: 'spaced' })).toBe(true)
  })
  it('affine le potentiel de danger dans la plage du niveau', () => {
    const at = (potential: Settings['potential'], group: Settings['group'] = 'small') => ({ ...mrp, group, potential })
    // Risque 2, pente nord à 36°, petit groupe : 4 / (2 × 2) = 1, mais 5 / 4 dépasse.
    expect(exceeds(36, N, 2, all, at({}))).toBe(false)
    expect(exceeds(36, N, 2, all, at({ 2: 5 }))).toBe(true)
    // Risque 3 au sortir d'un risque 4 : 12 / (2 × 2 × 2) dépasse, 12 / (4 × 2 × 2) non.
    expect(exceeds(36, E, 3, all, at({ 3: 12 }))).toBe(true)
    expect(exceeds(31, E, 3, all, at({ 3: 12 }))).toBe(false)
    // Le choix fait pour un niveau ne touche pas les autres, et n'allège pas les exigences du risque 3.
    expect(exceeds(36, E, 3, all, at({ 2: 6 }))).toBe(false)
    expect(exceeds(31, S, 3, all, at({ 3: 6 }, 'none'))).toBe(true)
  })
  it('ignore le potentiel en MRD et en MRE', () => {
    expect(exceeds(31, N, 2, all, { ...mrd, potential: { 2: 6 } })).toBe(false)
    expect(exceeds(36, N, 2, all, { ...mre, potential: { 2: 6 } })).toBe(false)
  })
  it('passe au moins au niveau 3 avec beaucoup de neige fraîche', () => {
    expect(judge(2100, own(S, 31), bulletin(1), mrp)).toBe('ok')
    expect(judge(2100, own(S, 31), bulletin(1), { ...mrp, fresh: true })).toBe('slope')
  })
})

it('niveau inconnu, forcé, ou relief incomplet', () => {
  expect(judge(2100, own(N, 31), undefined, mrd)).toBe('unknown')
  expect(judge(2100, own(N, 31), undefined, { ...mrd, level: 3 })).toBe('slope')
  expect(judge(2100, flat, bulletin(4), { ...mrd, level: 1 })).toBe('ok')
  expect(judge(2100, { ...flat, slope: null, partial: true }, bulletin(1), mrd)).toBe('unknown')
  expect(judge(2100, { ...flat, partial: true }, bulletin(1), mrd)).toBe('unknown')
})

it('MRE : les orientations choisies à la main remplacent celles du bulletin', () => {
  const b = bulletin(3)
  expect(judge(2100, own(S, 36), b, { ...mre, rose: [S] })).toBe('slope')
  expect(judge(2100, own(N, 36), b, { ...mre, rose: [S] })).toBe('ok')
  expect(judge(2100, own(N, 36), b, { ...mre, rose: [] })).toBe('slope')
})
