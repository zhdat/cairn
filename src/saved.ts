import type { Content } from './account'
import type { Option } from './compare'
import type { Guide } from './guide'
import type { Marked } from './keyPoints'
import type { Measure, Night } from './proposal'
import { EMPTY, remember, straight, type Plan } from './route'
import { isBack } from './schedule'
import { SPORTS, type Sport } from './sport'
import { isLonLat } from './transfer'

/** La trace en cours et le plan A, gardés dans ce navigateur d'une visite à l'autre. */

export const STORE = 'cairn.track'
export const PLAN_A = 'cairn.planA'

/** Étapes d'une randonnée créée ici. `points` : la trace qu'elles décrivent. */
export type Trek = { points: string; days: Measure[]; nights: Night[]; guide?: Guide }
export type Saved = { name: string; plan: Plan; sport: Sport; follow: boolean; anyway?: boolean; trek: Trek | null; date?: string; back?: string | null; marked?: Marked | null; linked?: string | null }
export type PlanA = { option: Option; content: Content; linked: string | null }

export function savedPlanA(): PlanA | null {
  try {
    const a = JSON.parse(localStorage.getItem(PLAN_A) ?? 'null')
    return a && a.option.sport in SPORTS && a.option.track.length > 1 && a.option.track.every(isLonLat) && restore(a.content) ? a : null
  } catch {
    return null
  }
}

export function saved(): Saved {
  try {
    const t = restore(JSON.parse(localStorage.getItem(STORE) ?? ''))
    if (t) return t
  } catch {
    // Aucune trace enregistrée.
  }
  return { name: '', plan: EMPTY, sport: 'ski', follow: false, trek: null }
}

/** Trace enregistrée dans ce navigateur ou dans le compte ; null si elle est illisible. */
export function restore(t: any): Saved | null {
  if (typeof t.name === 'string' && Array.isArray(t.points)) {
    const sport: Sport = t.sport in SPORTS ? t.sport : 'ski'
    if (Array.isArray(t.routes)) remember(t.routes)
    const plan = t.modes?.length === Math.max(0, t.points.length - 1) ? { points: t.points, modes: t.modes } : straight(t.points)
    return { name: t.name, plan, sport, follow: t.follow ?? SPORTS[sport].follow, anyway: t.anyway === true, trek: Array.isArray(t.trek?.nights) && Array.isArray(t.trek.days) ? t.trek : null, date: t.date, back: isBack(t.back) ? t.back : null, marked: Array.isArray(t.marked?.keys) && Array.isArray(t.marked.anchor) ? t.marked : null, linked: typeof t.linked === 'string' ? t.linked : null }
  }
  return null
}
