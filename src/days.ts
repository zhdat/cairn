import { covers, riskBetween, type Answer } from './bra'
import type { Sample } from './geo'
import type { Outlook } from './weather'

/** Comparaison des prochains jours pour une même trace. On montre ce qui change de l'un à l'autre ; le conseil est dans `advice.ts`. */
export const DAYS = 7
/** Seuils d'alerte choisis ici, sans autre preuve que l'usage : vent et rafales (km/h), pluie (mm), neige des trois jours d'avant (cm). */
export const HARSH = { wind: 50, gusts: 70, rain: 1, fresh: 20 }

export type Facts = {
  code: number | null
  wind: number | null
  gusts: number | null
  /** Neige pendant la sortie (cm), et pendant les 72 h qui précèdent. */
  snow: number | null
  fresh: number | null
  rain: number | null
  freezing: [number, number] | null
}

/** Météo d'une sortie qui part à `start` (AAAA-MM-JJTHH:MM) et dure `hours` heures. Une heure sans donnée rend la valeur inconnue. */
export function facts(w: Outlook, start: string, hours: number): Facts | null {
  const from = w.time.indexOf(start)
  if (from < 0) return null
  const cut = (v: (number | null)[], a: number, b: number): number[] | null => {
    const part = a < 0 ? [] : v.slice(a, b)
    return part.length === b - a && part.every((x) => x != null) ? (part as number[]) : null
  }
  const to = from + Math.max(1, Math.ceil(hours))
  const most = (v: (number | null)[]) => {
    const part = cut(v, from, to)
    return part && Math.max(...part)
  }
  const sum = (v: (number | null)[], a: number, b: number) => cut(v, a, b)?.reduce((x, y) => x + y, 0) ?? null
  const iso = cut(w.freezing, from, to)
  return {
    code: most(w.code), wind: most(w.wind), gusts: most(w.gusts),
    snow: sum(w.snow, from, to), fresh: sum(w.snow, from - 72, from), rain: sum(w.rain, from, to),
    freezing: iso && [Math.min(...iso), Math.max(...iso)],
  }
}

/** Risque du bulletin ce jour-là. `trend` : seulement la tendance annoncée, pour tout le massif. Null : inconnu, jamais « faible ». */
export function riskOn(start: string, line: Sample[], each: (number | null)[], answers: Answer[]): { level: number; trend: boolean } | null {
  if (!answers.length) return null
  let [level, trend] = [0, false]
  for (const a of answers) {
    // Un seul massif sans réponse : le plus haut niveau connu pourrait tromper.
    if (!('bulletin' in a)) return null
    const b = a.bulletin
    if (covers(b, start) === 'yes') {
      for (let i = 0; i < line.length; i++) {
        if (each[i] !== a.id) continue
        const here = riskBetween(b, line[i].ele, line[i].ele)
        if (here === null) return null
        level = Math.max(level, here)
      }
    } else if (b.next?.level && b.next.day === start.slice(0, 10)) {
      level = Math.max(level, b.next.level)
      trend = true
    } else return null
  }
  return level ? { level, trend } : null
}
