import type { Mode, Network } from './route'

export type Sport = 'ski' | 'hike' | 'trail' | 'run' | 'bike'
export const SPORTS: Record<Sport, { label: string; network: Network; follow: boolean; snow: boolean; pace: string }> = {
  ski: { label: 'Ski', network: 'foot', follow: false, snow: true, pace: '400 m/h à la montée, 1 500 m/h à la descente, 4 km/h à plat' },
  hike: { label: 'Rando', network: 'foot', follow: true, snow: true, pace: '300 m/h à la montée, 500 m/h à la descente, 4 km/h à plat' },
  trail: { label: 'Trail', network: 'trail', follow: true, snow: true, pace: '7,5 km/h, 100 m de montée comptant pour 1 km' },
  run: { label: 'Course', network: 'foot', follow: true, snow: false, pace: '9 km/h, 100 m de montée comptant pour 1 km' },
  bike: { label: 'Vélo', network: 'bike', follow: true, snow: false, pace: '22 km/h, 100 m de montée comptant pour 1 km' },
}
export const modeFor = (sport: Sport, follow: boolean): Mode => (follow ? SPORTS[sport].network : 'line')

/** Durée approximative en heures, sans pause. */
export function duration(sport: Sport, metres: number, up: number, down: number): number {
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
