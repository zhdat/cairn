import { Download, Smartphone, Upload } from 'lucide-react'
import { hours, paceOf, SPORTS, type Sport } from './sport'
import { km, metres } from './Profile'
import { tip } from './tip'

/** Nom de la trace, et ce qu'on en fait : importer, exporter, envoyer. */
export function TraceHead({ name, locked, canExport, canSend, onName, onImport, onExport, onSend }: {
  name: string
  /** Création ou choix d'une proposition en cours : la trace n'est pas affichée. */
  locked?: boolean
  canExport: boolean
  canSend: boolean
  onName(name: string): void
  onImport(): void
  onExport(): void
  /** Sur ordinateur seulement. */
  onSend?: () => void
}) {
  return (
    <div className="head">
      <input className="name" disabled={locked} value={name} onChange={(e) => onName(e.target.value)} onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && e.currentTarget.blur()} placeholder="Nouvelle sortie" aria-label="Nom de la trace" />
      <button className="icon" onClick={onImport} disabled={locked} aria-label="Importer un GPX" {...tip('Importer un GPX', 'import')}>
        <Upload size={18} />
      </button>
      <button className="icon" onClick={onExport} disabled={locked || !canExport} aria-label="Exporter en GPX" {...tip('Exporter en GPX', 'export')}>
        <Download size={18} />
      </button>
      {onSend && (
        <button className="icon" onClick={onSend} disabled={locked || !canSend} aria-label="Envoyer sur le téléphone" {...tip('Envoyer sur le téléphone')}>
          <Smartphone size={18} />
        </button>
      )}
    </div>
  )
}

const Figure = ({ label, value, title }: { label: string; value: string; title?: string }) => (
  <div title={title}>
    <dt>{label}</dt>
    <dd>{value}</dd>
  </div>
)

/** Distance, dénivelé et durée. `time` : null tant que les altitudes manquent. */
export function Figures({ sport, distance, up, down, time }: { sport: Sport; distance: number; up: number | null; down: number | null; time: number | null }) {
  const pace = paceOf(sport)
  const own = pace ? `, × ${pace.factor.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} d'après tes sorties` : ''
  const height = (v: number | null) => (v === null ? '–' : `${metres(v)} m`)
  return (
    <dl>
      <Figure label="Distance" value={`${km(distance)} km`} />
      <Figure label="Montée" value={height(up)} />
      <Figure label="Descente" value={height(down)} />
      <Figure label="Durée" value={time === null ? '–' : `≈ ${hours(time)}`} title={`Estimation sans pause : ${SPORTS[sport].pace}${own}`} />
    </dl>
  )
}
