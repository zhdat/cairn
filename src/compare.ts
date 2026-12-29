import { climb, type LonLat } from './geo'
import type { Settings } from './method'
import { crossings } from './quiet'
import { clock, schedule } from './schedule'
import { duration, hours, SPORTS, type Sport } from './sport'
import { assess, inSeason, type Trip } from './trip'

/** Deux itinéraires côte à côte, jugés de la même façon, pour le même départ. */
export type Option = { name: string; sport: Sport; track: LonLat[]; back: string | null }
export type Row = [label: string, value: string]
/** Avalanches, pour un sport qui n'est pas concerné. */
export const MOOT = 'Sans objet'

const metres = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`)
const height = (m: number) => `${Math.round(m).toLocaleString('fr-FR')} m`

/** Chiffres d'une sortie analysée. Ce qui n'a pas pu l'être est dit, jamais compté comme zéro. */
export function rows(trip: Trip, sport: Sport, settings: Settings, back: string | null, far: boolean): Row[] {
  const { line } = trip
  const known = line.flatMap((p) => (p.ele === null ? [] : [p.ele]))
  const flat = known.length < 2
  const { up, down } = climb(known)
  const plan = schedule(line, sport, trip.start, back)
  const { analysis, summary, levels } = assess(trip, settings)
  const season = inSeason(trip)
  const steep = analysis?.passages.filter((p) => p.kind === 'steep') ?? []
  const zones = trip.quiet && crossings(line, trip.quiet, trip.start)
  const missing = 'Non analysé'
  const snow = (value: string) => (!SPORTS[sport].snow ? MOOT : !season ? 'Hors saison' : far ? 'À vérifier la veille' : analysis ? value : missing)
  return [
    ['Distance', metres(line.at(-1)!.d)],
    ['Montée', flat ? 'Inconnue' : height(up)],
    ['Descente', flat ? 'Inconnue' : height(down)],
    ['Point haut', flat ? 'Inconnu' : height(known.reduce((a, b) => Math.max(a, b)))],
    ['Durée sans pause', flat ? 'Inconnue' : `≈ ${hours(duration(sport, line.at(-1)!.d, up, down))}`],
    ['Retour prévu', plan ? clock(plan.end) : '–'],
    ['Demi-tour au plus tard', plan?.turn ? clock(plan.turn, true) : '–'],
    ['Avalanches', snow(summary.text)],
    ['Niveau de risque', snow(levels.length ? levels.join(' et ') : 'Inconnu')],
    ['Passages raides', snow(steep.length ? `${steep.length}, jusqu'à ${Math.round(steep.reduce((a, p) => Math.max(a, p.slope), 0))}°` : 'Aucun repéré')],
    ['Zones sensibles', !zones ? 'Non vérifié' : !zones.length ? 'Aucune connue' : `${zones.length}, sur ${metres(zones.reduce((s, z) => s + z.metres, 0))}${zones.some((z) => z.zone.closed) ? ', dont une interdite à pied' : ''}`],
  ]
}
