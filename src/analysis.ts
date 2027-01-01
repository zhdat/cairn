import type { Rating } from './bra'
import type { Sample } from './geo'
import { lengthWhere, type Passage } from './hazard'
import type { Verdict } from './method'
import { STEEP, type Exposure } from './terrain'
import type { Ring, Walk } from './typical'

/** Analyse d'une trace : ce que lisent la vigilance neige, la carte et la sortie gardée sur le téléphone. */

export type Analysis = {
  line: unknown
  samples: Sample[]
  exposures: Exposure[]
  passages: Passage[]
  ratings: Rating[] | null
  /** Verdict de la méthode de réduction en chaque point ; null tant que le bulletin charge. */
  verdicts: Verdict[] | null
  /** Indice de risque (0 à 3) en chaque point. */
  risks: (number | null)[] | null
  /** Terrain avalancheux typique, quel que soit le bulletin, et passages à pied probables. */
  rings: Ring[]
  walks: Walk[]
  /** Les zones d'avalanche connues ont pu être lues ; null tant qu'elles chargent. */
  zones: boolean | null
}
export type Totals = { steep: number; above: number }
export const totals = (a: Analysis): Totals => ({
  steep: lengthWhere(a.samples, a.exposures, (x) => (x.slope ?? 0) >= STEEP),
  above: lengthWhere(a.samples, a.exposures, (x) => x.above > 0),
})
