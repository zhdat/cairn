/** Altitude (m) à partir de laquelle une avalanche reste envisageable, par mois (janvier d'abord) ; Infinity : hors saison. */
const SNOW = [700, 700, 900, 1300, 1800, 2400, Infinity, Infinity, Infinity, 2500, 1700, 900]

/** Altitude au-dessus de laquelle la neige est probable à cette date. */
export const snowLine = (date: string) => SNOW[Number(date.slice(5, 7)) - 1] ?? 0

/** Faut-il parler d'avalanches à cette date (AAAA-MM-JJ…) ? `top` : point haut de la trace ; null s'il n'est pas encore connu. */
export function avalancheSeason(date: string, top: number | null): boolean {
  const from = snowLine(date)
  return from !== Infinity && (top === null || top >= from)
}

/** Dernier jour, compté depuis aujourd'hui, où une météo existe. */
export const LAST_FORECAST = 3

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
/** Jours d'ici à une date AAAA-MM-JJ. */
export const daysTo = (date: string, from = today()) => Math.round((Date.parse(date) - Date.parse(from)) / 86400_000)
/** Trop loin pour un bulletin ou une météo : ceux de demain ne disent rien de ce départ. */
export const tooFar = (start: string, from = today()) => daysTo(start.slice(0, 10), from) > LAST_FORECAST
/** Date AAAA-MM-JJ dans `n` jours. */
export const inDays = (n: number, from = today()) => new Date(Date.parse(from) + n * 86400_000).toISOString().slice(0, 10)
/** « 3 février » */
export const longDay = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
