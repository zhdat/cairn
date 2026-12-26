import { climb, type Sample } from './geo'
import { portions, sunset, type Guide } from './guide'
import { duration, type Sport } from './sport'
import { parisTime } from './sun'

/** Horaire d'une sortie à la journée : heures de passage, nuit et heure limite de demi-tour. Se calcule sans réseau. */
const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** Un cinquième de pauses et une heure de marge avant la nuit, comme dans les conseils du carnet de route. */
const BREAKS = 1.2
const MARGIN = HOUR
/** Au-delà (heures, pauses comprises), la trace se fait sans doute en plusieurs jours. */
const LONGEST = 18
/** Longueur (m) des morceaux où l'on mesure l'allure : plus court, le bruit du relief compterait comme de la montée. */
const PIECE = 200

/** Temps (ms) depuis le départ à chaque point, pauses comprises ; null sans altitudes. Le total suit la durée affichée ailleurs. */
export function times(line: Sample[], sport: Sport): number[] | null {
  const known = line.flatMap((p) => (p.ele === null ? [] : [p.ele]))
  if (known.length < 2) return null
  const out = [0]
  let [from, ele] = [0, known[0]]
  for (let i = 1; i < line.length; i++) {
    const metres = line[i].d - line[from].d
    if (metres < PIECE && i < line.length - 1) continue
    const next = line[i].ele ?? ele
    const spent = duration(sport, metres, Math.max(0, next - ele), Math.max(0, ele - next))
    for (let k = from + 1; k <= i; k++) out[k] = out[from] + (metres ? (spent * (line[k].d - line[from].d)) / metres : 0)
    ;[from, ele] = [i, next]
  }
  const { up, down } = climb(known)
  const total = duration(sport, line.at(-1)!.d, up, down) * BREAKS * HOUR
  const raw = out.at(-1)!
  return raw ? out.map((t) => Math.round((t * total) / raw)) : null
}

export type Plan = {
  begin: number
  /** Temps (ms) depuis le départ, à chaque point. */
  at: number[]
  end: number
  /** Coucher du soleil ; null si l'on part après, ou s'il n'est pas calculable. */
  dusk: number | null
  /** Heure à laquelle il faut avoir fini : une heure avant la nuit, ou l'heure choisie si elle vient plus tôt. */
  limit: number | null
  /** La limite vient de l'heure choisie. */
  chosen: boolean
  /** Une heure a été choisie, mais la nuit impose de rentrer plus tôt. */
  capped: boolean
  /** Point où l'on décide de continuer ou de rentrer : le point haut, sinon la mi-parcours. */
  pivot: number
  top: boolean
  /** Dernière heure pour quitter ce point et finir à temps. */
  turn: number | null
  /** Dernière heure de départ pour finir à temps. */
  latest: number | null
  /** Revenir sur ses pas depuis ce point prend nettement plus de temps que finir. */
  longBack: boolean
}

/** Heure de retour HH:MM, le jour du départ ; ignorée si elle ne vient pas après lui. */
export const validBack = (back: unknown, start: string): back is string => isBack(back) && back > start.slice(11, 16)
export const isBack = (back: unknown): back is string => typeof back === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(back)
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))

/** `start` : heure française, AAAA-MM-JJTHH:MM ; `back` : retour au plus tard, HH:MM. Null sans altitudes, ou si la trace demande plusieurs jours. */
export function schedule(line: Sample[], sport: Sport, start: string, back?: string | null): Plan | null {
  const at = times(line, sport)
  if (!at) return null
  const total = at.at(-1)!
  if (total > LONGEST * HOUR) return null
  const day = start.slice(0, 10)
  const begin = parisTime(day, minutes(start.slice(11, 16)))
  const set = sunset([line[0].lon, line[0].lat], day)?.getTime() ?? null
  const dusk = set !== null && set > begin ? set : null

  const night = dusk && dusk - MARGIN
  const wanted = validBack(back, start) ? parisTime(day, minutes(back)) : null
  const chosen = wanted !== null && (night === null || wanted < night)
  const limit = chosen ? wanted : night

  const high = line.reduce((best, p, i) => ((p.ele ?? -Infinity) > (line[best].ele ?? -Infinity) ? i : best), 0)
  const first = line.find((p) => p.ele !== null)!.ele!
  const top = line[high].ele! - first >= 100 && at[high] > total * 0.05 && at[high] < total * 0.95
  const pivot = top ? high : at.findIndex((t) => t >= total / 2)
  const rest = total - at[pivot]
  const length = line.at(-1)!.d
  const retrace = times(line.map((p) => ({ ...p, d: length - p.d })).reverse(), sport)!
  return {
    begin, at, end: begin + total, dusk, limit, chosen, capped: wanted !== null && !chosen, pivot, top,
    turn: limit && limit - rest,
    latest: limit && limit - total,
    longBack: total - retrace[line.length - 1 - pivot] > rest + 15 * MINUTE,
  }
}

export type Live = {
  /** Retard (ms) sur l'horaire prévu ; négatif : avance. */
  delay: number
  end: number
  /** Heure prévue au point de décision ; null s'il est passé. */
  pivot: number | null
  /** `over` : l'heure limite est passée ; `late` : elle le sera avant d'y être ; `end` : arrivée après la limite. */
  alert: 'over' | 'late' | 'end' | null
}
/** Où en est-on ? `i` : point de la trace, atteint à l'heure `seen` ; `now` : heure actuelle. */
export function progress(p: Plan, i: number, seen: number, now: number): Live {
  const end = seen + p.at.at(-1)! - p.at[i]
  const pivot = i < p.pivot ? seen + p.at[p.pivot] - p.at[i] : null
  const alert = p.turn === null || p.limit === null ? null
    : pivot !== null ? (now > p.turn ? 'over' : pivot > p.turn ? 'late' : null)
    : end > p.limit ? 'end' : null
  return { delay: seen - p.begin - p.at[i], end, pivot, alert }
}

const STEP = 5 * MINUTE
/** « 13 h 05 », à 5 minutes près. Une heure limite s'arrondit vers le bas. */
export const clock = (t: number, limit = false) =>
  new Date((limit ? Math.floor(t / STEP) : Math.round(t / STEP)) * STEP)
    .toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' })
    .replace(':', '\u00a0h\u00a0')

export type Stop = { i: number; name: string }
/** Beaux endroits du carnet de route, à leur place sur la trace. */
export function sightStops(guide: Guide | undefined, line: Sample[]): Stop[] {
  if (!guide) return []
  const at = portions(guide.marks, line)
  return guide.marks.flatMap((m, k) => (m.kind === 'sight' && at[k] ? [{ i: at[k].from, name: m.text }] : []))
}
/** Une randonnée avec des nuits n'a pas d'horaire à la journée. */
export const overnight = (guide: Guide | undefined) => !!guide?.marks.some((m) => m.kind === 'night')
