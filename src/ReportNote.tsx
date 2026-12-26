import { TriangleAlert } from 'lucide-react'
import type { Sample } from './geo'
import { km } from './Profile'
import { dangers, REPORTS, type Meeting } from './reports'

/** Signalements le long de la trace, dans l'ordre du parcours. */
export function ReportNote({ met, line, onPick }: { met: Meeting[]; line: Sample[]; onPick(m: Meeting): void }) {
  if (!met.length) return null
  const n = dangers(met)
  return (
    <details className={`quiet told-note ${n ? 'closed' : ''}`}>
      <summary>
        <TriangleAlert size={18} />
        <span>{n ? `${n} danger${n > 1 ? 's' : ''} signalé${n > 1 ? 's' : ''} sur la trace` : met.length > 1 ? `${met.length} informations signalées sur la trace` : 'Une information signalée sur la trace'}</span>
      </summary>
      <ul>
        {met.map((m) => (
          <li key={m.report.id}>
            <button onClick={() => onPick(m)}>
              <b>{REPORTS[m.report.kind].label}</b>
              <small>
                Au km {km(line[m.i].d)}, vu le {m.report.seen.slice(8, 10)}/{m.report.seen.slice(5, 7)}
                {m.report.yes > 0 && `, confirmé ${m.report.yes} fois`}
              </small>
              {m.report.text && <small>{m.report.text}</small>}
            </button>
          </li>
        ))}
      </ul>
      <p>Écrits par des utilisateurs, sans vérification. Un endroit sans signalement n'est pas un endroit sûr.</p>
    </details>
  )
}
