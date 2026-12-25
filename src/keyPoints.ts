import { levelsBetween, type Bulletin } from './bra'
import { distance, type LonLat, type Sample } from './geo'
import { LIMITS } from './method'
import { SECTORS, sector, STEEP, type Exposure } from './terrain'

/**
 * Points clés de l'itinéraire sur le graphique « pente et niveau de danger » enseigné en France (MRD et MRE). Proposés d'après le relief
 * et le bulletin, puis corrigés à la main : un lieu et un nom, retrouvés sur la trace même si elle change un peu.
 */
export type KeyPoint = { at: LonLat; /** Vide : nom automatique. */ name: string }
/** Liste corrigée à la main. `anchor` : début de la trace où elle a été faite. */
export type Marked = { anchor: LonLat; keys: KeyPoint[] }

/** Place sur le graphique. `under` : la pente en cause domine le point. */
export type Spot = { level: number; slope: number; under: boolean }
/** Au départ, puis avec l'évolution annoncée ; null si le niveau ou le relief est inconnu. */
export type Places = { now: Spot; later: Spot } | null
export type Zone = 'ok' | 'care' | 'out'

export const MOST = 5
/** Au-delà, un point n'est plus sur la trace (m). */
const OFF = 60

/** Dans les limites débutant, élémentaire seulement, ou au-delà. Au risque 4, Cairn demande au débutant de renoncer. */
export const zone = ({ level, slope }: Pick<Spot, 'level' | 'slope'>): Zone =>
  level >= 5 || slope >= LIMITS.mre[level] ? 'out' : level >= 4 || slope >= LIMITS.mrd[level] ? 'care' : 'ok'

/** Écart à la limite élémentaire. Au risque 1, elle n'en a pas : 45°, haut du graphique enseigné. */
const excess = (s: Spot) => s.slope - Math.min(45, LIMITS.mre[s.level])

/** Le périmètre s'élargit avec le niveau : la trace au risque 1, ses abords au risque 2, la pente entière à partir du risque 3. */
export function placeOf(z: number | null, e: Exposure, b: Bulletin | undefined, forced: number | null): Places {
  const at = (when: 'now' | 'later'): Spot | null => {
    const level = (high: number | null) => forced ?? (b ? (levelsBetween(b, z, high)?.[when] ?? null) : null)
    const here = level(z)
    if (here === null || e.slope === null) return null
    const own: Spot = { level: here, slope: here === 1 ? (e.here ?? e.slope) : e.slope, under: false }
    // Une avalanche venue d'au-dessus part plus haut, où le niveau peut être plus élevé.
    const over = e.above ? level(z === null ? null : Math.max(z, e.top ?? z))! : 0
    const slope = over >= 3 ? (e.whole?.[over === 3 ? 0 : 1] ?? 0) : 0
    const above: Spot = { level: over, slope, under: true }
    return slope && excess(above) > excess(own) ? above : own
  }
  const [now, later] = [at('now'), at('later')]
  return now && later && { now, later }
}

/** Les endroits les plus exposés, sans deux fois le même (aller-retour compris), dans l'ordre de la trace. */
export function propose(samples: Sample[], exposures: Exposure[], places: Places[]): KeyPoint[] {
  const score = samples.map((_, i) => {
    const s = places[i]?.later
    if (s) return s.slope >= (s.level >= 4 ? 25 : STEEP) ? excess(s) : null
    // Niveau inconnu : la raideur seule.
    const slope = exposures[i].slope ?? 0
    return slope >= STEEP ? slope : null
  })
  const apart = Math.max(300, (samples.at(-1)?.d ?? 0) / 12)
  const kept: number[] = []
  const at = (i: number): LonLat => [samples[i].lon, samples[i].lat]
  for (const i of samples.flatMap((_, i) => (score[i] === null ? [] : [i])).sort((a, b) => score[b]! - score[a]! || a - b)) {
    if (kept.length === MOST) break
    if (kept.every((k) => distance(at(k), at(i)) >= apart)) kept.push(i)
  }
  return kept.sort((a, b) => a - b).map((i) => ({ at: at(i), name: '' }))
}

/** Point de la trace le plus proche ; null si elle ne passe plus par là. */
function nearest(samples: Sample[], at: LonLat): number | null {
  let [best, away] = [-1, OFF]
  samples.forEach((p, i) => {
    const d = distance([p.lon, p.lat], at)
    if (d < away) [best, away] = [i, d]
  })
  return best < 0 ? null : best
}

/** La liste corrigée vaut-elle pour cette trace ? Sinon, on propose à nouveau. */
export const applies = (m: Marked, samples: Sample[]) => [m.anchor, ...m.keys.map((k) => k.at)].some((at) => nearest(samples, at) !== null)

/** `key` : rang dans la liste d'origine. Un point que la trace a quitté n'est pas montré. */
export type Located = KeyPoint & { i: number; key: number }
export const locateKeys = (keys: KeyPoint[], samples: Sample[]): Located[] =>
  keys
    .flatMap((k, key) => {
      const i = nearest(samples, k.at)
      return i === null ? [] : [{ ...k, i, key }]
    })
    .sort((a, b) => a.i - b.i)

export function autoName(p: Sample, e: Exposure, place: Places): string {
  const height = p.ele === null ? '' : `, ${Math.round(p.ele).toLocaleString('fr-FR')} m`
  if (place?.later.under) return `Sous une pente raide${height}`
  return `${(e.slope ?? 0) >= 20 ? `Pente ${SECTORS[sector(e.aspect)]}` : 'Replat'}${height}`
}
