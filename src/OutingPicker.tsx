import type { Outing } from './Conditions'
import { daysTo, inDays, LAST_FORECAST, today } from './season'

export function OutingPicker({ outing, onChange }: { outing: Outing; onChange(o: Outing): void }) {
  const label = (n: number) =>
    n === 0
      ? "Aujourd'hui"
      : n === 1
        ? 'Demain'
        : new Date(Date.now() + n * 86400_000).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'Europe/Paris' })
  return (
    <div className="outing">
      <span>Départ</span>
      <select value={Math.min(outing.day, LAST_FORECAST + 1)} onChange={(e) => onChange({ ...outing, day: Number(e.target.value) })} aria-label="Jour de départ">
        {[0, 1, 2, 3].map((n) => (
          <option key={n} value={n}>
            {label(n)}
          </option>
        ))}
        <option value={LAST_FORECAST + 1}>Plus tard</option>
      </select>
      {outing.day > LAST_FORECAST && (
        <input
          type="date"
          value={inDays(outing.day)}
          min={today()}
          onChange={(e) => e.target.value && onChange({ ...outing, day: Math.max(0, daysTo(e.target.value)) })}
          aria-label="Date de départ"
        />
      )}
      <select value={outing.hour} onChange={(e) => onChange({ ...outing, hour: Number(e.target.value) })} aria-label="Heure de départ">
        {Array.from({ length: 24 }, (_, h) => (
          <option key={h} value={h}>
            {h} h
          </option>
        ))}
      </select>
    </div>
  )
}
