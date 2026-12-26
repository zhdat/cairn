import type { Judged } from './hazard'
import type { Method } from './method'
import { JUDGED_COLORS } from './trackLayers'

/** Légende des couleurs présentes sur la trace. « Dans les limites » et non « sûr » : la méthode ne garantit rien. */
export function JudgedKey({ judged, method }: { judged: Judged[]; method: Method }) {
  const name = method.toUpperCase()
  const labels = [
    ['ok', `Trace dans les limites ${name}`],
    ['far', 'Sous pente à distance'],
    ['reported', 'Danger signalé'],
    ['out', `Trace hors ${name}`],
    ['unknown', 'Trace : inconnu'],
  ] as const
  return labels
    .filter(([state]) => judged.some((j) => j.state === state))
    .map(([state, label]) => (
      <span key={state} className="mark">
        <i className="trace" style={{ background: JUDGED_COLORS[state] }} />
        {label}
      </span>
    ))
}
