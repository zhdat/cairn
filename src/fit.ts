import { climb, densify, length, type LonLat } from './geo'
import { elevations } from './ign'
import type { Goal, Measure, Relief, Request } from './proposal'
import { duration, type Sport } from './sport'
import { overview } from './terrain'
import type { Quality } from './trails'
import { names, type Via } from './via'

/** Mesurer un essai, et dire de combien il s'écarte de la demande. */

/** Distance, dénivelé et durée réels. Sans altitude, rien n'est proposé : le dénivelé serait faux. */
export async function measure(track: LonLat[], sport: Sport, signal: AbortSignal): Promise<Measure> {
  const line = densify(track, Math.max(25, length(track) / 900))
  const eles = (await elevations(line, signal)).filter((z) => z !== null)
  if (eles.length < line.length / 2) throw new Error('Altitudes inconnues dans ce secteur.')
  const { up, down } = climb(eles)
  const metres = line.at(-1)!.d
  return { metres, up, down, hours: duration(sport, metres, up, down), top: eles.reduce((a, b) => Math.max(a, b)) }
}

/** Mesure grossière, sur le relief du secteur : de quoi trier les essais avant de mesurer les meilleurs. */
export function sketch(track: LonLat[], sport: Sport, ele: Awaited<ReturnType<typeof overview>>): Measure | null {
  const line = densify(track, Math.max(60, length(track) / 300))
  const eles = line.map(ele).filter((z) => z !== null)
  if (eles.length < line.length * 0.9) return null
  const metres = line.at(-1)!.d
  const { up, down } = climb(eles)
  return { metres, up, down, hours: duration(sport, metres, up, down), top: eles.reduce((a, b) => Math.max(a, b)) }
}

const RISE: Record<Sport, [flat: number, steep: number]> = { ski: [0, 0], hike: [12, 45], trail: [12, 45], run: [8, 25], bike: [6, 14] }
/** Écart au relief voulu : 0 si c'est bon, davantage à mesure qu'on s'en éloigne. Montée en mètres par kilomètre. */
export function reliefGap(relief: Relief, sport: Sport, { metres, up }: Measure): number {
  const rise = up / (metres / 1000)
  const [flat, steep] = RISE[sport]
  if (relief === 'flat') return Math.max(0, rise - flat) / steep
  if (relief === 'steep') return Math.max(0, steep - rise) / steep
  if (relief === 'hilly') return (Math.max(0, flat - rise) + Math.max(0, rise - steep)) / steep
  return 0
}

/** Poids de cet écart dans la note d'un essai : deux beaux sommets ne doivent pas faire oublier qu'on a demandé du plat. */
export const RELIEF_WEIGHT = 4
/** Ce que coûte la montée en cherchant un chemin, en mètres de plat par mètre de dénivelé. */
export const CLIMB_COST: Record<Relief, number> = { any: 0, flat: 12, hilly: 5, steep: 0 }

/** Distance que représente la demande. La montée supposée dépend du relief voulu. */
export function guessed({ sport, goal, relief }: Request): number {
  const [flat, steep] = RISE[sport]
  const rise = relief === 'flat' ? flat / 2 : relief === 'steep' ? steep : (flat + steep) / 2
  return 'km' in goal ? goal.km * 1000 : (goal.hours / duration(sport, 1000, rise, rise)) * 1000
}
/** Une distance choisie au kilomètre près se respecte mieux qu'une durée, qui n'est qu'estimée. */
export const strict = (goal: Goal) => 'km' in goal
export const sized = (goal: Goal, r: number) => {
  const slack = strict(goal) ? 1.1 : 1.2
  return [r > slack && 'Plus long que demandé.', r < 2 - slack && 'Plus court que demandé.']
}

/** Rapport entre le résultat et la demande : 1 si c'est exact. */
export const ratio = (goal: Goal, m: Measure) => ('hours' in goal ? m.hours / goal.hours : m.metres / 1000 / goal.km)

export const comma = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
export const trailRemarks = ({ road, marked, rough, unsure }: Quality, running = false) => [
  road > 0.12 && `${Math.round(road * 100)} % du parcours se fait sur route.`,
  marked < 0.35 && 'Peu de sentiers balisés : prévois de quoi t’orienter.',
  running && rough > 0.1 && `${Math.round(rough * 100)} % du parcours est difficile à courir ou mal entretenu.`,
  running && unsure > 0.1 && `État inconnu sur ${Math.round(unsure * 100)} % du parcours : sentiers sans balisage ni description.`,
]

export const NONE = 'Aucun itinéraire trouvé ici. Essaie une autre durée, un autre terrain ou un autre départ.'
export const NO_LOT = (via: Via[]) => `Aucun parking connu près de ${names(via)} à cette distance en voiture. Augmente le temps de route.`
export const TOO_FAR = 'Aucun secteur connu à cette distance en voiture. Augmente le temps de route, ou pars d’ici.'

/** Combien de propositions de chaque sorte. */
export const EACH = 4
