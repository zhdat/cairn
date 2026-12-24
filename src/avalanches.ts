import type { Avalanche, Store } from '../server/avalanches'

export type { Avalanche, Store }

export async function fetchAvalanches(signal: AbortSignal): Promise<Store> {
  const res = await fetch('/api/avalanches', { signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) })
  if (!res.ok) throw new Error(`Avalanches signalées : HTTP ${res.status}`)
  return res.json()
}

export type Cause = 'preventive' | 'skier' | 'natural' | 'unknown'
export const CAUSES: Record<Cause, string> = {
  preventive: 'Déclenchement préventif',
  skier: 'Skieur',
  natural: 'Départ naturel',
  unknown: 'Cause non précisée',
}
const START = '(?:déclench|départ|provoqu|parti|coulée|avalanche|plaque|purg|tirs? )[^.!?\\n]'
const PATTERNS: [Cause, RegExp][] = [
  ['preventive', new RegExp(`${START}{0,40}(?:préventi|pida|artificiel|gazex|catex|explosif|grenad|pisteur)`, 'i')],
  ['skier', new RegExp(`(?:déclench|départ|provoqu)[^.!?\\n]{0,50}(?:skieu|snowboard|surfeu|randonneu|raquett|accidentel)|(?:triggered|released) by [^.\\n]{0,20}(?:skier|snowboard)`, 'i')],
  ['natural', new RegExp(`${START}{0,40}(?:naturel|spontan)|(?:spontanea|spontaneous|natural) |slittamento spontane`, 'i')],
]

/** Cause écrite dans le récit. Une négation, une simple crainte ou plusieurs causes citées ne permettent pas de conclure. */
export function cause(text: string): Cause {
  const found = new Set<Cause>()
  for (const sentence of text.split(/(?<=[.!?])\s|\n/))
    for (const [name, pattern] of PATTERNS) {
      const m = pattern.exec(sentence)
      if (m && !/(^|[^\p{L}])(pas|aucune?|sans|ni|non|risques?|possibles?|craint|évit\p{L}*)([^\p{L}]|$)/iu.test(sentence.slice(0, m.index) + m[0])) found.add(name)
    }
  return found.size === 1 ? [...found][0] : 'unknown'
}

/** 0 = 5 jours ou moins, 1 = depuis 6 mois environ, 2 = plus ancienne. */
export function age(date: string, today: string): 0 | 1 | 2 {
  const days = (Date.parse(today) - Date.parse(date)) / 86400_000
  return days <= 5 ? 0 : days <= 190 ? 1 : 2
}
