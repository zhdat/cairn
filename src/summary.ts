import type { Sample } from './geo'
import { lengthWhere } from './hazard'
import type { Method, Verdict } from './method'
import { km } from './Profile'
import type { Exposure } from './terrain'

export type Summary = { tone: 'over' | 'unknown' | 'neutral'; text: string }
export type Relief = 'loading' | 'error' | 'too-long' | { exposures: Exposure[]; verdicts: Verdict[] | null }

/** Le verdict en une ligne : le plus grave d'abord, et jamais « sûr » ni « OK ». */
export function summarize(samples: Sample[], relief: Relief, method: Method, typical = 0, reported = 0): Summary {
  const base = verdict(samples, relief, method, typical)
  if (!reported) return base
  const told = `${reported} danger${reported > 1 ? 's' : ''} signalé${reported > 1 ? 's' : ''}`
  // Hors limites, le verdict reste en tête ; sinon, le danger signalé est ce qu'il faut lire d'abord.
  return base.tone === 'over' ? { ...base, text: `${base.text}, ${told}` } : { tone: 'unknown', text: `${told}. ${base.text}` }
}

function verdict(samples: Sample[], relief: Relief, method: Method, typical: number): Summary {
  if (relief === 'loading') return { tone: 'neutral', text: 'Analyse du risque…' }
  if (relief === 'error') return { tone: 'unknown', text: 'Risque non évalué : relief indisponible' }
  if (relief === 'too-long') return { tone: 'unknown', text: 'Risque non évalué : trace trop longue' }
  const { exposures, verdicts } = relief
  if (!verdicts) return { tone: 'neutral', text: 'En attente du bulletin…' }

  const name = method.toUpperCase()
  const long = (...v: Verdict[]) => lengthWhere(samples, exposures, (_, i) => v.includes(verdicts[i]))
  const some = (...v: Verdict[]) => verdicts.some((x) => v.includes(x))
  const partial = some('unknown') ? ', analyse incomplète' : ''
  if (some('stop')) return { tone: 'over', text: `${name} : renoncer${partial}` }
  if (some('slope', 'above')) return { tone: 'over', text: `${km(long('slope', 'above'))} km hors ${name}${partial}` }
  if (verdicts.every((v) => v === 'unknown')) return { tone: 'unknown', text: 'Risque non évalué' }
  if (partial) return { tone: 'unknown', text: `Risque non évalué sur ${km(long('unknown'))} km` }
  const far = some('far') ? `, ${km(long('far'))} km sous une pente à distance` : ''
  // Un niveau de risque faible ne change rien au terrain : on le rappelle.
  if (typical) return { tone: 'neutral', text: `Aucun point hors ${name}${far}, mais ${typical} passage${typical > 1 ? 's' : ''} en terrain avalancheux typique` }
  return { tone: 'neutral', text: `Aucun point hors ${name}${far}, sans garantie` }
}
