import { sector } from './terrain'

/** Altitude approximative (m) des niveaux de pression du modèle. */
const LEVELS = [
  [900, 1000],
  [850, 1500],
  [800, 1950],
  [700, 3000],
  [600, 4200],
] as const

export type Hours = {
  temperature: number[]
  snowfall: number[]
  precipitation: number[]
  gusts: number[]
  code: number[]
}
export type Weather = {
  /** Heures locales (Europe/Paris), en commençant 3 jours avant aujourd'hui. */
  time: string[]
  low: Hours
  high: Hours
  /** Vent en altitude, au niveau du modèle le plus proche du point haut. */
  wind: { altitude: number; speed: number[]; direction: number[] }
  freezing: (number | null)[]
}
export type Place = { lon: number; lat: number; ele: number }

const API = 'https://api.open-meteo.com/v1/forecast?past_days=3&forecast_days=4&timezone=Europe%2FParis'
const levelAt = (ele: number) => LEVELS.reduce((a, b) => (Math.abs(b[1] - ele) < Math.abs(a[1] - ele) ? b : a))
const cache = new Map<string, { at: number; data: Promise<Weather> }>()

export function weather(low: Place, high: Place): Promise<Weather> {
  const key = [low, high].map((p) => [p.lat.toFixed(2), p.lon.toFixed(2), Math.round(p.ele / 50) * 50].join()).join('|')
  const known = cache.get(key)
  if (known && Date.now() - known.at < 3600_000) return known.data
  const data = load(low, high)
  cache.set(key, { at: Date.now(), data })
  data.catch(() => cache.delete(key))
  return data
}

async function get(url: string) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`Open-Meteo : HTTP ${res.status}`)
  return res.json()
}

async function load(low: Place, high: Place): Promise<Weather> {
  const [level, altitude] = levelAt(high.ele)
  const list = (f: (p: Place) => string) => [low, high].map(f).join(',')
  const at = `&latitude=${list((p) => p.lat.toFixed(4))}&longitude=${list((p) => p.lon.toFixed(4))}&elevation=${list((p) => p.ele.toFixed(0))}`
  const [[a, b], iso] = await Promise.all([
    get(
      `${API}${at}&models=meteofrance_seamless&hourly=temperature_2m,snowfall,precipitation,wind_gusts_10m,` +
        `weather_code,wind_speed_${level}hPa,wind_direction_${level}hPa`,
    ),
    // Isotherme 0 °C : absent du modèle Météo-France, facultatif.
    get(`${API}&latitude=${high.lat.toFixed(4)}&longitude=${high.lon.toFixed(4)}&hourly=freezing_level_height`).catch(() => null),
  ])
  const hours = (h: Record<string, number[]>): Hours => ({
    temperature: h.temperature_2m,
    snowfall: h.snowfall,
    precipitation: h.precipitation,
    gusts: h.wind_gusts_10m,
    code: h.weather_code,
  })
  const speed = b.hourly[`wind_speed_${level}hPa`]
  const direction = b.hourly[`wind_direction_${level}hPa`]
  if (!a.hourly.time?.length || !speed || !direction) throw new Error('Réponse météo incomplète')
  return {
    time: a.hourly.time,
    low: hours(a.hourly),
    high: hours(b.hourly),
    wind: { altitude, speed, direction },
    freezing: a.hourly.time.map((t: string) => {
      const i = iso ? iso.hourly.time.indexOf(t) : -1
      return i < 0 ? null : iso.hourly.freezing_level_height[i]
    }),
  }
}

/** Prévision à une semaine, au point haut sauf la pluie. Autre modèle que `weather` : celui de Météo-France s'arrête plus tôt. */
export type Outlook = {
  /** Heures locales, en commençant 3 jours avant aujourd'hui. */
  time: string[]
  code: (number | null)[]
  wind: (number | null)[]
  gusts: (number | null)[]
  snow: (number | null)[]
  /** Précipitations au point bas (mm). */
  rain: (number | null)[]
  temperature: (number | null)[]
  freezing: (number | null)[]
}
const outlooks = new Map<string, { at: number; data: Promise<Outlook> }>()
/** Gardée une heure : le résumé et l'onglet Météo la demandent tour à tour. */
export function outlook(low: Place, high: Place): Promise<Outlook> {
  const key = JSON.stringify([low, high])
  const known = outlooks.get(key)
  if (known && Date.now() - known.at < 3600_000) return known.data
  const data = loadOutlook(low, high)
  outlooks.set(key, { at: Date.now(), data })
  data.catch(() => outlooks.delete(key))
  return data
}
async function loadOutlook(low: Place, high: Place): Promise<Outlook> {
  const level = levelAt(high.ele)[0]
  const list = (f: (p: Place) => string) => [low, high].map(f).join(',')
  const [a, b] = await get(
    'https://api.open-meteo.com/v1/forecast?past_days=3&forecast_days=8&timezone=Europe%2FParis' +
      `&latitude=${list((p) => p.lat.toFixed(4))}&longitude=${list((p) => p.lon.toFixed(4))}&elevation=${list((p) => p.ele.toFixed(0))}` +
      `&hourly=temperature_2m,snowfall,precipitation,wind_gusts_10m,weather_code,freezing_level_height,wind_speed_${level}hPa`,
  )
  const [l, h] = [a.hourly, b.hourly]
  if (!h.time?.length) throw new Error('Réponse météo incomplète')
  return {
    time: h.time, code: h.weather_code, wind: h[`wind_speed_${level}hPa`], gusts: h.wind_gusts_10m, snow: h.snowfall,
    rain: l.precipitation, temperature: h.temperature_2m, freezing: h.freezing_level_height,
  }
}

/** Vent en altitude à partir duquel on considère que la neige peut être transportée (km/h). */
export const TRANSPORT = 30

export type Loading = {
  /** Secteurs des versants sous le vent, donc probablement chargés. */
  sectors: number[]
  /** Heures de vent suffisant, et heures sans donnée, sur la période. */
  windy: number
  missing: number
  max: number
  snow: number
}

/** Versants sous le vent pendant les 72 h qui précèdent l'heure `start` (indice dans `time`). */
export function windLoading(w: Weather, start: number, hours = 72): Loading {
  const load = new Array(8).fill(0)
  const r: Loading = { sectors: [], windy: 0, missing: 0, max: 0, snow: 0 }
  for (let i = start - hours; i < start; i++) {
    const v = w.wind.speed[i]
    const from = w.wind.direction[i]
    if (v == null || from == null) {
      r.missing++
      continue
    }
    r.snow += w.high.snowfall[i] ?? 0
    r.max = Math.max(r.max, v)
    if (v < TRANSPORT) continue
    r.windy++
    // Le transport augmente à peu près comme le cube de la vitesse.
    const amount = (v / TRANSPORT) ** 3
    for (let s = 0; s < 8; s++) {
      const off = Math.abs(((s * 45 - (from + 180) + 900) % 360) - 180)
      if (off <= 60) load[s] += amount * Math.cos((off * Math.PI) / 180)
    }
  }
  const top = Math.max(...load)
  if (r.windy >= 3) r.sectors = load.flatMap((v, s) => (v >= 2 && v >= top * 0.35 ? [s] : []))
  return r
}

export const windFrom = (deg: number) => sector(deg)

/** Codes météo OMM, regroupés. */
export function sky(code: number): [icon: string, label: string] {
  if (code === 0) return ['☀️', 'Clair']
  if (code <= 2) return ['🌤️', 'Peu nuageux']
  if (code === 3) return ['☁️', 'Couvert']
  if (code <= 48) return ['🌫️', 'Brouillard']
  if (code <= 67) return ['🌧️', 'Pluie']
  if (code <= 77 || code === 85 || code === 86) return ['🌨️', 'Neige']
  if (code <= 82) return ['🌦️', 'Averses']
  return ['⛈️', 'Orage']
}
