import { describe, expect, it } from 'vitest'
import { distance, type LonLat } from './geo'
import { choose, isolate, join, only, spotAt, spotsNear, trim, via, type Picked } from './portion'
import { build, flatten, outAndBack, routeKey, type Plan } from './route'

const [A, B, C]: LonLat[] = [[6, 45], [6.02, 45], [6.04, 45]]
const M: LonLat = [6.01, 45.005]
const plan: Plan = { points: [A, B, C], modes: ['foot', 'line'] }
const known = new Map<string, LonLat[]>([[routeKey(A, B, 'foot'), [A, M, B]]])
const { legs } = build(plan, known, new Set())
const both = (p: Picked | null) => {
  if (!p || 'first' in p) throw new Error('portion incomplète')
  return p
}
const pick = (l: typeof legs, a: LonLat, b: LonLat) => both(choose(choose(null, spotsNear(l, a, 30)), spotsNear(l, b, 30)))

describe('choix', () => {
  it('trouve l’endroit touché, et se cale sur un point posé tout proche', () => {
    const [mid] = spotsNear(legs, [6.005, 45.0026], 30)
    expect(mid).toMatchObject({ leg: 0, seg: 0, vertex: null })
    expect(distance(mid.at, [6.005, 45.0025])).toBeLessThan(12)
    expect(spotsNear(legs, [6.0201, 45], 30)[0]).toMatchObject({ vertex: 1, at: B })
    expect(spotsNear(legs, [6.01, 45.05], 30)).toEqual([])
  })
  it('retrouve le même endroit par la distance, depuis le profil', () => {
    const [mid] = spotsNear(legs, [6.03, 45], 30)
    expect(distance(spotAt(legs, mid.d)!.at, mid.at)).toBeLessThan(1)
    expect(spotAt(legs, 0)!.vertex).toBe(0)
    expect(spotAt(legs, 1e9)!.vertex).toBe(2)
  })
  it('remet la portion dans l’ordre, puis déplace le bout le plus proche', () => {
    const p = pick(legs, [6.035, 45], [6.025, 45])
    expect(p.from.d).toBeLessThan(p.to.d)
    const moved = both(choose(p, spotsNear(legs, [6.0375, 45], 30)))
    expect(moved.from).toBe(p.from)
    expect(moved.to.at[0]).toBeCloseTo(6.0375)
    // Deux fois le même endroit : on recommence au lieu de choisir une portion vide.
    const s = spotsNear(legs, [6.03, 45], 30)
    expect(choose({ first: s }, s)).toEqual({ first: s })
  })
  it('reste sur le même passage d’un aller-retour', () => {
    const p = pick(build(outAndBack(plan), known, new Set()).legs, [6.025, 45], [6.035, 45])
    expect(p.to.d - p.from.d).toBeCloseTo(distance([6.025, 45], [6.035, 45]), 0)
  })
  it('ne coupe pas un tronçon sans chemin connu', () => {
    expect(spotsNear(build(plan, new Map(), new Set()).legs, [6.005, 45], 30)[0].vertex).toBe(0)
  })
})

describe('modification', () => {
  const p = pick(legs, [6.005, 45.0025], [6.015, 45.0025])
  const cut = isolate(plan, legs, p.from, p.to)
  it('isole une portion d’un seul tronçon sans changer le tracé', () => {
    expect([cut.from, cut.to]).toEqual([1, 2])
    expect(cut.plan.modes).toEqual(['foot', 'foot', 'foot', 'line'])
    const after = build(cut.plan, new Map(cut.routes.map(([k, path]) => [k, path])), new Set())
    expect(after.legs.every((l) => l.state === 'ok')).toBe(true)
    expect(flatten(cut.plan.points, after.legs)).toEqual([A, p.from.at, M, p.to.at, B, C])
  })
  it('retrace : les passages se placent dans l’ordre, le reste ne bouge pas', () => {
    const direct = join(cut.plan, cut.from, cut.to, 'foot', true)
    expect(direct.points).toEqual([A, p.from.at, p.to.at, B, C])
    const X: LonLat = [6.008, 44.99]
    const Y: LonLat = [6.012, 44.99]
    const drawn = via(via(direct, 2, X, 'foot'), 3, Y, 'line')
    expect(drawn.points).toEqual([A, p.from.at, X, Y, p.to.at, B, C])
    expect(drawn.modes).toEqual(['foot', 'foot', 'line', 'line', 'foot', 'line'])
  })
  it('garde ou retire la portion', () => {
    expect(only(cut.plan, 1, 2)).toEqual({ points: [p.from.at, p.to.at], modes: ['foot'] })
    expect(trim(plan, 0, 1)).toEqual({ points: [B, C], modes: ['line'] })
    expect(trim(plan, 1, 2)).toEqual({ points: [A, B], modes: ['foot'] })
  })
  it('retire un détour qui revient au même point', () => {
    const detour: Plan = { points: [A, B, C, B, A], modes: ['foot', 'line', 'line', 'foot'] }
    expect(join(detour, 1, 3, 'foot')).toEqual({ points: [A, B, A], modes: ['foot', 'foot'] })
    expect(join(detour, 1, 3, 'foot', true)).toEqual({ points: [A, B, B, A], modes: ['foot', 'line', 'foot'] })
  })
  it('garde le bout hors chemin et les contresens de chaque côté', () => {
    const far: LonLat = [6, 45.001]
    const line: Plan = { points: [far, B], modes: ['bikeAny'] }
    const key = routeKey(far, B, 'bikeAny')
    const { legs } = build(line, new Map([[key, [A, M, B]]]), new Set(), undefined, new Map([[key, [[A, M, B]]]]))
    // Sur le bout hors chemin, seul le départ se choisit.
    expect(spotsNear(legs, [6, 45.0006], 10)[0].vertex).toBe(0)
    const [s] = spotsNear(legs, [6.005, 45.0025], 30)
    const end = spotAt(legs, 1e9)!
    const { routes, plan: next } = isolate(line, legs, s, end)
    expect(routes.map((r) => r[1])).toEqual([[A, s.at], [s.at, M, B]])
    expect(routes.map((r) => r[2])).toEqual([[[A, s.at]], [[s.at, M, B]]])
    const after = build(next, new Map(routes.map(([k, path]) => [k, path])), new Set())
    expect(after.legs[0].loose).toEqual([[far, A]])
  })
})
