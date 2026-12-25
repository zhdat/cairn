import { riskBetween, type Bulletin } from './bra'
import type { Sample } from './geo'
import type { Settings } from './method'
import type { Exposure } from './terrain'

/**
 * Indice de risque de 0 à 3, d'après la méthode SLABS de Skitourenguru : Degraeuwe, Schmudlach, Winkler et Köhler, ISSW 2024, P12.2.
 * Modèle ajusté sur 57 800 km de traces et 1 250 accidents en Suisse. Les rapports de risque viennent de son tableau 1, les seuils
 * de sa figure 2. L'article ne donne pas les courbes exactes : entre deux valeurs publiées, on interpole.
 */

/** Logarithme du risque selon la raideur, puis selon l'écart (m) à l'altitude limite du bulletin. */
const SLOPE = curve([20, 25, 30, 35, 40, 45], [2.9, 3.3, 4.9, 3.2, 1.4])
const HEIGHT = curve([-1000, -500, 0, 500, 960], [5.3, 5.3, 2.7, 1.1])
const LEVEL = Math.log(4.3)
const ASPECT = Math.log(3.4)
/** Risque relatif à la moyenne : au-delà, « accru », puis « élevé ». Éviter ces zones aurait évité 80 % et 60 % des accidents. */
export const ELEVATED = 2.52
export const HIGH = 6.73
/** Altitude limite prise par les auteurs quand le bulletin n'en donne pas. */
const USUAL = 2000

function curve(at: number[], ratios: number[]) {
  const y = [0]
  for (const r of ratios) y.push(y.at(-1)! + Math.log(r))
  return (v: number) => {
    const x = Math.min(at.at(-1)!, Math.max(at[0], v))
    const i = Math.max(1, at.findIndex((a) => a >= x))
    return y[i - 1] + ((y[i] - y[i - 1]) * (x - at[i - 1])) / (at[i] - at[i - 1])
  }
}

/** Risque par rapport à la moyenne des sorties. `inside` : part des orientations signalées, de 0 à 1. */
export function relativeRisk(slope: number, level: number, above: number, inside: number): number {
  const log = (s: number, l: number, h: number, a: number) => SLOPE(s) + LEVEL * l + HEIGHT(h) + ASPECT * a
  // Calage sur la figure 2 : au risque 1, bien au-dessus de l'altitude limite, le seuil « accru » est à 40°.
  return ELEVATED * Math.exp(log(slope, level, above, inside) - log(40, 1, 960, 1))
}

/** 1 et 2 sont les deux seuils ; entre eux, chaque pas égal multiplie le risque d'autant. */
export const toIndex = (risk: number) => Math.min(3, Math.max(0, 1 + Math.log(risk / ELEVATED) / Math.log(HIGH / ELEVATED)))

function pointRisk(z: number | null, e: Exposure, b: Bulletin | undefined, s: Settings): number | null {
  if (!e.around) return null
  const { slope, faces } = e.around
  const rose = s.rose ?? b?.rose ?? []
  const all = faces.reduce((x, y) => x + y, 0)
  const inside = rose.length && all ? rose.reduce((x, i) => x + faces[i], 0) / all : 1
  const at = (level: number, above: number) => relativeRisk(slope, level, above, inside)

  const limit = b?.altitude ?? null
  // Niveau donné pour cette altitude : on ne le réduit pas plus bas. Altitude inconnue : le cas le moins favorable.
  const above = z === null ? 960 : Math.max(0, z - (limit ?? USUAL))
  const here = s.level ?? (b ? riskBetween(b, z, z) : null)
  if (here === null) return null
  let risk = at(here, above)
  if (s.level === null && b && limit !== null && z !== null && z < limit) {
    // Juste sous la limite, le danger du dessus ne s'arrête pas net.
    const high = riskBetween(b, limit, limit)
    if (high !== null) risk = Math.max(risk, at(high, z - limit))
  }
  return toIndex(risk)
}

export const pointRisks = (
  samples: Sample[], exposures: Exposure[], massifs: (number | null)[] | null, bulletins: Map<number, Bulletin>, s: Settings,
): (number | null)[] => samples.map((p, i) => pointRisk(p.ele, exposures[i], bulletins.get(massifs?.[i] ?? -1), s))

/** Longueur (m) des portions les plus exposées dont la moyenne donne l'indice de l'itinéraire (Schmudlach et Köhler, ISSW 2016). */
export const WORST = 250

/** Indice de l'itinéraire, et longueur non évaluée (m). null si rien n'est évalué. */
export function routeRisk(samples: Sample[], risks: (number | null)[]): { value: number; missing: number } | null {
  const parts: { risk: number; long: number }[] = []
  let missing = 0
  risks.forEach((risk, i) => {
    const long = (samples[Math.min(samples.length - 1, i + 1)].d - samples[Math.max(0, i - 1)].d) / 2
    if (risk === null) missing += long
    else parts.push({ risk, long })
  })
  parts.sort((a, b) => b.risk - a.risk)
  let [sum, total] = [0, 0]
  for (const { risk, long } of parts) {
    const kept = Math.min(long, WORST - total)
    sum += risk * kept
    total += kept
  }
  return total ? { value: sum / total, missing } : null
}
