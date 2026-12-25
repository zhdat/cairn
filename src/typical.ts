import type { Sample } from './geo'
import { STEEP, WIDE, type Exposure } from './terrain'

/**
 * Lecture du terrain seul, sans le bulletin. Idées reprises de Skitourenguru (passages clés et passages à pied) ;
 * ses formules ne sont pas publiées en entier, les seuils sont donc les nôtres.
 */

/** 0 = rien, 1 = terrain avalancheux, 2 = typique, 3 = très typique. `known` : zone d'avalanche connue (CLPA). */
export function typical(e: Exposure, known: boolean): 0 | 1 | 2 | 3 {
  const slope = e.slope ?? 0
  // La forêt dense retient le manteau ; une zone d'avalanche connue prouve qu'ici elle n'a pas suffi.
  if (slope >= STEEP && e.wood && !known) return 0
  // Un talus raide de moins d'un quart d'hectare n'est pas une pente à avalanche.
  if (slope < STEEP || e.area < 0.25) return e.above && known ? 1 : 0
  const points = (slope >= 35 ? 2 : 1) + (e.area >= WIDE ? 1 : 0) + (e.hollow >= 2 ? 1 : 0) + (known ? 1 : 0)
  return points >= 4 ? 3 : points === 3 ? 2 : points === 2 ? 1 : 0
}

export type Ring = { i: number; grade: 1 | 2 | 3 }

/** Points à marquer : les plus typiques d'abord, puis rien à moins de `apart` mètres d'un point déjà marqué. */
export function rings(samples: Sample[], grades: number[], slopes: number[], apart = 400): Ring[] {
  const order = grades.flatMap((g, i) => (g ? [i] : [])).sort((a, b) => grades[b] - grades[a] || slopes[b] - slopes[a] || a - b)
  const kept: Ring[] = []
  for (const i of order)
    if (kept.every((k) => Math.abs(samples[k.i].d - samples[i].d) >= apart)) kept.push({ i, grade: grades[i] as Ring['grade'] })
  return kept.sort((a, b) => a.i - b.i)
}

/** Raide au point que les skis se portent en général : 40°, ou 35° sur une arête ou dans un couloir marqué. */
const rough = (e: Exposure) => (e.here ?? 0) >= 40 || ((e.here ?? 0) >= 35 && Math.abs(e.hollow) >= 3)

export type Walk = { from: number; to: number }

/** Passages à pied probables : au moins 30 m de long ; ceux séparés de moins de 100 m n'en font qu'un. */
export function onFoot(samples: Sample[], exposures: Exposure[]): Walk[] {
  const out: Walk[] = []
  exposures.forEach((e, i) => {
    if (!rough(e)) return
    const last = out.at(-1)
    if (last && samples[i].d - samples[last.to].d < 100) last.to = i
    else out.push({ from: i, to: i })
  })
  return out.filter((w) => samples[w.to].d - samples[w.from].d >= 30)
}
