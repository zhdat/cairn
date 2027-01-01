import { ChevronRight } from 'lucide-react'
import type { Summary } from './summary'

/** Le risque en une ligne, quel que soit l'onglet. */
export function RiskLine({ summary, levels, forced, onOpen }: { summary: Summary; levels: number[]; /** Niveau choisi à la main. */ forced: boolean; onOpen(): void }) {
  return (
    <button className={`risk-line ${summary.tone}`} onClick={onOpen}>
      {levels.map((l) => (
        <b key={l} className={`level l${l}`} aria-label={`Risque ${l} sur 5${forced ? ', choisi à la main' : ''}.`}>
          {l}
        </b>
      ))}
      <span>
        {summary.text}
        {forced && ' (niveau forcé)'}
      </span>
      <ChevronRight size={18} />
    </button>
  )
}
