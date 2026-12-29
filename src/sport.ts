import type { Mode, Network } from './route'

export type Sport = 'ski' | 'hike' | 'trail' | 'run' | 'bike'
export const SPORTS: Record<Sport, { label: string; network: Network; follow: boolean; snow: boolean; pace: string }> = {
  ski: { label: 'Ski', network: 'foot', follow: false, snow: true, pace: '400 m/h à la montée, 1 500 m/h à la descente, 4 km/h à plat' },
  hike: { label: 'Rando', network: 'foot', follow: true, snow: true, pace: '300 m/h à la montée, 500 m/h à la descente, 4 km/h à plat' },
  trail: { label: 'Trail', network: 'trail', follow: true, snow: true, pace: '7,5 km/h, 100 m de montée comptant pour 1 km' },
  run: { label: 'Course', network: 'foot', follow: true, snow: false, pace: '9 km/h, 100 m de montée comptant pour 1 km' },
  bike: { label: 'Vélo', network: 'bike', follow: true, snow: false, pace: '22 km/h, 100 m de montée comptant pour 1 km' },
}
/** `anyway` : à vélo, prendre aussi les sens uniques à contresens. */
export const networkOf = (sport: Sport, anyway: boolean): Network => (sport === 'bike' && anyway ? 'bikeAny' : SPORTS[sport].network)
export const modeFor = (sport: Sport, follow: boolean, anyway: boolean): Mode => (follow ? networkOf(sport, anyway) : 'line')

/** Rythme tiré des sorties faites : temps réel sur temps moyen, et heures de sortie sur lesquelles il repose. */
export type Pace = { factor: number; hours: number }
type Learned = Pace & { /** Départs déjà comptés. */ seen: number[] }
const KEY = 'cairn.pace'
/** Au-delà, les anciennes sorties s'effacent peu à peu devant les nouvelles. */
const MEMORY = 40
let kept: Partial<Record<Sport, Learned>> | null = null
const paces = () => {
  if (kept) return kept
  kept = {}
  try {
    const all = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    for (const id of Object.keys(SPORTS) as Sport[]) {
      const p: unknown = all[id]
      if (isPace(p)) kept[id] = { factor: p.factor, hours: p.hours, seen: Array.isArray(all[id].seen) ? all[id].seen : [] }
    }
  } catch {
    // Rien d'enregistré, ou pas de navigateur.
  }
  return kept
}
const store = (sport: Sport, next: Learned | undefined) => {
  kept = { ...paces(), [sport]: next }
  localStorage.setItem(KEY, JSON.stringify(kept))
}
export const usable = (ratio: number, h: number) => h >= 0.5 && ratio >= 0.5 && ratio <= 2
export const isPace = (p: unknown): p is Pace => {
  const { factor, hours } = (p ?? {}) as Pace
  return Number.isFinite(factor) && Number.isFinite(hours) && hours > 0 && factor >= 0.5 && factor <= 2
}
export const paceOf = (sport: Sport): Pace | undefined => paces()[sport]
/** Ajoute une sortie ; false si elle est déjà comptée. `start` la reconnaît. */
export function learn(sport: Sport, ratio: number, h: number, start: number): boolean {
  const old = paces()[sport]
  if (old?.seen.includes(start)) return false
  const weight = Math.min(MEMORY, old?.hours ?? 0)
  store(sport, { factor: ((old?.factor ?? 0) * weight + ratio * h) / (weight + h), hours: weight + h, seen: [...(old?.seen ?? []), start].slice(-200) })
  return true
}
export const forgetPace = (sport: Sport) => store(sport, undefined)
/** Rythme venu de l'ordinateur avec la trace : gardé s'il repose sur plus de sorties que celui d'ici. */
export function adopt(sport: Sport, pace: Pace) {
  const old = paces()[sport]
  if (!old || pace.hours > old.hours) store(sport, { factor: pace.factor, hours: pace.hours, seen: old?.seen ?? [] })
}

/** Durée approximative en heures, sans pause, au rythme de la personne s'il est connu. */
export const duration = (sport: Sport, metres: number, up: number, down: number) => standard(sport, metres, up, down) * (paces()[sport]?.factor ?? 1)
/** La même, au rythme moyen. */
export function standard(sport: Sport, metres: number, up: number, down: number): number {
  const km = metres / 1000
  if (sport === 'bike') return (km + up / 100) / 22
  if (sport === 'run' || sport === 'trail') return (km + up / 100) / (sport === 'run' ? 9 : 7.5)
  // Norme des sentiers : le plus long des deux temps, plus la moitié de l'autre.
  const vertical = sport === 'ski' ? up / 400 + down / 1500 : up / 300 + down / 500
  const flat = km / 4
  return Math.max(vertical, flat) + Math.min(vertical, flat) / 2
}
export function hours(h: number): string {
  const min = Math.round((h * 60) / 5) * 5
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}
