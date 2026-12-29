import { riskBetween, type Bulletin } from './bra'
import type { Sample } from './geo'
import type { Exposure } from './terrain'

/**
 * Méthodes de réduction du risque de Werner Munter. Seuils MRD et MRE : ceux affichés par YETI (Camptocamp).
 * Facteurs et règles de la MRP : G. Tsao, « Avalanches : gérer le risque », Le Crampon n° 345, GUMS, 2009.
 */
export type Method = 'mrd' | 'mre' | 'mrp'
export type Group = 'none' | 'big' | 'small' | 'spaced'
export type Settings = {
  method: Method
  /** Niveau choisi à la main ; null = celui du bulletin. */
  level: number | null
  group: Group
  /** Orientations signalées choisies à la main ; null = celles du bulletin. */
  rose: number[] | null
  /** Neige mouillée : l'orientation ne réduit plus le risque. */
  wet: boolean
  /** Quantité critique de neige fraîche atteinte : au moins niveau 3, et la rose du bulletin ne suffit plus. */
  fresh: boolean
  /** MRP : potentiel de danger choisi à la main, par niveau de risque ; absent = la valeur habituelle du niveau. */
  potential: Partial<Record<number, number>>
}
export const DEFAULTS: Settings = { method: 'mrd', level: null, rose: null, group: 'none', wet: false, fresh: false, potential: {} }
/**
 * `reported` : dans les limites, mais un utilisateur a signalé un danger à cet endroit (reports.ts) ;
 * `far` : dans les limites, mais une petite pente raide, plus loin au-dessus, pourrait envoyer une avalanche jusqu'ici ;
 * `slope` : la pente traversée dépasse la limite ; `above` : une pente dominante la dépasse ;
 * `stop` : la méthode demande de renoncer à ce niveau ; `unknown` : niveau ou relief inconnu.
 */
export type Verdict = 'ok' | 'far' | 'reported' | 'unknown' | 'above' | 'slope' | 'stop'
const ORDER: Verdict[] = ['ok', 'far', 'reported', 'unknown', 'above', 'slope', 'stop']
export const worst = (v: Verdict[]) => v.reduce((a, b) => (ORDER.indexOf(b) > ORDER.indexOf(a) ? b : a), 'ok')

/** Pente (degrés) à ne pas atteindre, par niveau de risque. À partir de 3, les pentes dominantes comptent. */
export const LIMITS = { mrd: [0, 40, 35, 30, 30, 30], mre: [0, Infinity, 40, 35, 30, 30] }
/** Niveau à partir duquel la méthode demande de renoncer. */
export const STOP = { mrd: 4, mre: 5, mrp: 5 }
export const DOMINANT = 3
const GROUP = { none: 1, big: 2, small: 2, spaced: 3 }

/** Potentiel de danger : plage et valeur habituelle par niveau, celles de YETI. À partir de 4, toute pente de 30° est exclue : rien à affiner. */
export const POTENTIAL: Record<number, { min: number; max: number; usual: number }> = {
  1: { min: 1, max: 2, usual: 2 },
  2: { min: 3, max: 6, usual: 4 },
  3: { min: 6, max: 12, usual: 8 },
}

/** Niveaux d'un bulletin, sous puis au-dessus de son altitude limite. */
export const levelsOf = (b: Bulletin): number[] =>
  [...new Set(b.altitude === null ? [riskBetween(b, null, null)] : [b.altitude - 1, b.altitude].map((z) => riskBetween(b, z, z)))].filter((l) => l !== null).sort()

/** En MRP, une quantité critique de neige fraîche vaut au moins un risque 3. */
export const raise = (level: number | null, s: Settings) => (level !== null && s.method === 'mrp' && s.fresh ? Math.max(3, level) : level)

/** Une pente de cette raideur et de cette orientation (secteur) sort-elle des limites ? */
export function exceeds(slope: number, sector: number, level: number, rose: number[], s: Settings): boolean {
  if (slope < 30) return false
  // Sans orientation précisée, toutes sont considérées comme signalées.
  const flagged = !rose.length || rose.includes(sector)
  if (s.method === 'mrd') return slope >= LIMITS.mrd[level]
  if (s.method === 'mre') return slope >= LIMITS.mre[flagged ? level : Math.max(1, level - 1)]

  if (level >= 4) return true
  const steepness = slope < 35 ? 4 : slope < 40 ? 2 : 1
  const north = sector === 7 || sector <= 1
  const aspect = s.wet ? 1 : !flagged && !s.fresh ? 4 : north ? 1 : sector === 2 ? 2 : 3
  if (level === 3) {
    // Un facteur de chaque classe est exigé ; sans facteur d'orientation, moins de 35° et distances de délestage.
    if (steepness === 1 || s.group === 'none') return true
    if (aspect === 1 && (steepness < 4 || s.group === 'small')) return true
  }
  return (s.potential[level] ?? POTENTIAL[level].usual) / (steepness * aspect * GROUP[s.group]) > 1
}

export function judge(z: number | null, e: Exposure, b: Bulletin | undefined, s: Settings): Verdict {
  const between = (high: number | null) => raise(s.level ?? (b ? riskBetween(b, z, high) : null), s)
  const here = between(z)
  if (here === null) return 'unknown'
  if (here >= STOP[s.method]) return 'stop'
  if (e.slope === null) return 'unknown'
  const rose = s.rose ?? b?.rose ?? []
  if (e.own.some((slope, i) => exceeds(slope, i, here, rose, s))) return 'slope'
  // Une avalanche venue d'au-dessus part plus haut que la trace, où le niveau peut être plus élevé.
  const over = e.above ? between(z === null ? null : Math.max(z, e.top ?? z))! : 0
  const under = (slopes: number[] = []) => over >= DOMINANT && slopes.some((slope, i) => exceeds(slope, i, over, rose, s))
  // La zone d'arrivée entière ne compte qu'à partir du risque 4 ; au risque 3, la pente où l'on est et les grandes faces.
  const far = under(e.far)
  if (under(e.over) || (far && over > DOMINANT)) return 'above'
  return e.partial ? 'unknown' : far ? 'far' : 'ok'
}

export const judgeAll = (
  samples: Sample[], exposures: Exposure[], massifs: (number | null)[] | null, bulletins: Map<number, Bulletin>, s: Settings,
): Verdict[] => samples.map((p, i) => judge(p.ele, exposures[i], bulletins.get(massifs?.[i] ?? -1), s))

export const METHOD = 'cairn.method'
/** Méthode choisie la dernière fois. */
export function savedMethod(): Settings {
  try {
    const { method, group } = JSON.parse(localStorage.getItem(METHOD) ?? '')
    // Le niveau forcé, les orientations choisies, le potentiel de danger et l'état de la neige ne valent que pour une sortie : ils ne sont pas repris.
    if (['mrd', 'mre', 'mrp'].includes(method)) return { ...DEFAULTS, method, group: group ?? DEFAULTS.group }
  } catch {
    // Premier usage.
  }
  return DEFAULTS
}
