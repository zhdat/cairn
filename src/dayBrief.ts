import { sky, type Weather } from './weather'

/** Météo d'une sortie en quelques mots. `missing` : une partie des heures ou des valeurs manque. */
export type Brief = { icon: string; sky: string; /** Code météo OMM. */ code: number; low: number | null; high: number | null; gusts: number | null; rain: number; snow: number; missing: boolean }

/** Le pire de chaque valeur pendant la sortie, pas une moyenne : c'est lui qui compte pour décider. `start` : indice de l'heure de départ. */
export function brief(w: Weather, start: number, hours: number): Brief | null {
  const at = Array.from({ length: Math.max(1, Math.ceil(hours) + 1) }, (_, k) => start + k)
  const read = (list: (number | null)[]) => at.flatMap((i) => (list[i] == null ? [] : [list[i]!]))
  const [codes, top, foot, gusts, rain, snow] = [w.high.code, w.high.temperature, w.low.temperature, w.high.gusts, w.low.precipitation, w.high.snowfall].map(read)
  if (start < 0 || !codes.length) return null
  const [icon, label] = sky(Math.max(...codes))
  const both = [...top, ...foot]
  return {
    icon, sky: label, code: Math.max(...codes),
    low: both.length ? Math.min(...both) : null, high: both.length ? Math.max(...both) : null,
    gusts: gusts.length ? Math.max(...gusts) : null,
    rain: rain.reduce((a, b) => a + b, 0), snow: snow.reduce((a, b) => a + b, 0),
    missing: [codes, top, foot, gusts, rain, snow].some((l) => l.length < at.length),
  }
}

const round = (v: number, step = 1) => (Math.round(v / step) * step + 0).toLocaleString('fr-FR')
/** « −4 à 2 °C · rafales 45 km/h · neige 3 cm ». Une valeur absente se dit. */
export function describe(b: Brief): string {
  const temperature = b.low === null || b.high === null ? 'température inconnue' : round(b.low) === round(b.high) ? `${round(b.low)} °C` : `${round(b.low)} à ${round(b.high)} °C`
  return [
    temperature,
    b.gusts === null ? 'rafales inconnues' : `rafales ${round(b.gusts, 5)} km/h`,
    b.snow >= 0.5 && `neige ${round(b.snow)} cm`,
    b.rain >= 0.5 && `${round(b.rain)} mm de pluie ou neige en bas`,
    b.missing && 'prévision incomplète',
  ].filter(Boolean).join(' · ')
}
