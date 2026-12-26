import { Bird } from 'lucide-react'
import type { LonLat, Sample } from './geo'
import { km } from './Profile'
import { period, type Crossing } from './quiet'

/** Zones sensibles traversées : où, quand, et ce qu'on y demande. */
export function QuietNote({ found, line, onPick }: { found: Crossing[]; line: Sample[]; onPick(points: LonLat[]): void }) {
  if (!found.length) return null
  const closed = found.some((c) => c.zone.closed)
  return (
    <details className={`quiet ${closed ? 'closed' : ''}`}>
      <summary>
        <Bird size={18} />
        <span>{closed ? 'Traverse une zone interdite à pied' : found.length > 1 ? `Traverse ${found.length} zones sensibles` : 'Traverse une zone sensible'}</span>
      </summary>
      <ul>
        {found.map(({ zone: z, spans, metres }) => (
          <li key={z.id}>
            <button onClick={() => onPick(spans.flatMap(({ from, to }) => line.slice(from, to + 1).map((p): LonLat => [p.lon, p.lat])))}>
              <b>{z.name}</b>
              <small>
                Du km {km(line[spans[0].from].d)}, sur {km(Math.max(50, metres))} km. Sensible {period(z.months)}.
              </small>
            </button>
            {z.rules.length > 0 && <small>{z.rules.join(', ')}.</small>}
            {z.url && <a href={z.url} target="_blank" rel="noreferrer">Ce qu'il faut savoir</a>}
          </li>
        ))}
      </ul>
      <p>
        Un dérangement peut coûter la vie à un animal, surtout en hiver : contourne la zone, ou suis l'itinéraire habituel et le balisage. Liste incomplète, d'après{' '}
        <a href="https://biodiv-sports.fr" target="_blank" rel="noreferrer">Biodiv'Sports</a>. Sur place, les panneaux passent avant.
      </p>
    </details>
  )
}
