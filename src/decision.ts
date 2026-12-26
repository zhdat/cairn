import { distance, type LonLat, type Sample } from './geo'
import type { Passage } from './hazard'
import { worst, type Verdict } from './method'
import { clock, type Plan } from './schedule'
import { SECTORS, type Exposure } from './terrain'

/**
 * Points de décision : où s'arrêter pour choisir, avant de s'engager dans un passage à surveiller. Seuils choisis ici, sans autre
 * preuve que des essais. Un endroit proposé est hors des pentes repérées par l'analyse, ce qui ne veut pas dire qu'il est sûr.
 */
export const MOST_DECISIONS = 4
/** Pente (degrés) en dessous de laquelle on peut s'arrêter. */
const GENTLE = 25
/** Recul (m) au moins avant le passage. */
const BACK = 20
/** Deux arrêts plus proches que cela (m) n'en font qu'un. */
const APART = 200
/** Un passage déjà traversé à moins de cette distance (m) : la décision est prise. */
const SAME = 50

export type Decision = {
  /** Point de la trace où s'arrêter. */
  i: number
  /** Le passage le plus sévère de ceux qui suivent. */
  passage: Passage
  verdict: Verdict | null
  /** Faux au départ d'une trace qui commence dans la pente : aucun endroit calme avant le passage. */
  calm: boolean
}

const SEVERITY: Record<Verdict, number> = { ok: 0, far: 1, unknown: 1, reported: 3, above: 4, slope: 4, stop: 5 }

export function decisions(line: Sample[], exposures: Exposure[], passages: Passage[], verdicts: Verdict[] | null): Decision[] {
  const at = (i: number): LonLat => [line[i].lon, line[i].lat]
  const known = (p: Passage) => {
    const middle = at((p.from + p.to) >> 1)
    return passages.some((q) => {
      if (q.to >= p.from) return false
      for (let i = q.from; i <= q.to; i++) if (distance(at(i), middle) < SAME) return true
      return false
    })
  }
  const calm = (e: Exposure) => e.slope !== null && e.slope < GENTLE && !e.above && !e.partial
  const all: (Decision & { score: number })[] = []
  for (const passage of passages) {
    // Au retour par le même chemin, le choix a été fait à l'aller.
    if (known(passage)) continue
    let i = passage.from
    while (i > 0 && !(calm(exposures[i]) && line[passage.from].d - line[i].d >= BACK)) i--
    const verdict = verdicts && worst(verdicts.slice(passage.from, passage.to + 1))
    const score = (verdict ? SEVERITY[verdict] : 0) * 1000 + (passage.kind === 'steep' ? 100 : 0) + passage.slope
    const last = all.at(-1)
    if (!last || line[i].d - line[last.i].d >= APART) all.push({ i, passage, verdict, calm: calm(exposures[i]), score })
    else if (score > last.score) Object.assign(last, { passage, verdict, score })
  }
  return all.sort((a, b) => b.score - a.score).slice(0, MOST_DECISIONS).sort((a, b) => a.i - b.i)
    .map(({ i, passage, verdict, calm }) => ({ i, passage, verdict, calm }))
}

/** Dernière heure pour quitter ce point et finir à temps ; null si elle n'est pas calculable. */
export const limitAt = (plan: Plan | null, i: number): number | null =>
  plan && plan.limit !== null ? plan.begin + plan.at[i] + plan.limit - plan.end : null

export const passageName = (p: Passage) =>
  (p.kind === 'steep' ? `Pente raide, ${Math.round(p.slope)}°` : 'Sous une pente raide') + (p.aspects.length ? `, versant ${p.aspects.map((s) => SECTORS[s]).join(', ')}` : '')

/** Repères pour le GPX. */
export const decisionMarks = (list: Decision[], line: Sample[], plan: Plan | null): { name: string; at: LonLat }[] =>
  list.map((d, k) => {
    const limit = limitAt(plan, d.i)
    return {
      name: `Décision ${k + 1}${limit === null ? '' : `, ${clock(limit, true)} au plus tard`} : ${passageName(d.passage).replace(/^./, (c) => c.toLowerCase())}`.replaceAll('\u00a0', ' '),
      at: [line[d.i].lon, line[d.i].lat],
    }
  })

export type Check = 'hour' | 'snow' | 'sight' | 'group'
export const CHECKS: [Check, string][] = [
  ['hour', "Je suis dans les temps"],
  ['snow', 'Ni coulée récente, ni fissure, ni « woumf », ni neige soufflée ou humide'],
  ['sight', 'Je vois le passage en entier, et ce qui le domine'],
  ['group', "Tout le monde est en forme et d'accord pour continuer"],
]
