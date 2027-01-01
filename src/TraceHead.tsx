import { Download, PanelLeftClose, Smartphone, Upload } from 'lucide-react'
import { hours, paceOf, SPORTS, type Sport } from './sport'
import { km, metres } from './Profile'

/** Nom de la trace, et ce qu'on en fait : importer, exporter, envoyer. */
export function TraceHead({ name, canExport, canSend, onName, onImport, onExport, onSend, onFold }: {
  name: string
  canExport: boolean
  canSend: boolean
  onName(name: string): void
  onImport(): void
  onExport(): void
  /** Ces deux-là n'existent que sur ordinateur. */
  onSend?: () => void
  onFold?: () => void
}) {
  return (
    <div className="head">
      <input className="name" value={name} onChange={(e) => onName(e.target.value)} placeholder="Nouvelle sortie" aria-label="Nom de la trace" />
      <button className="icon" onClick={onImport} aria-label="Importer un GPX" title="Importer un GPX">
        <Upload size={18} />
      </button>
      <button className="icon" onClick={onExport} disabled={!canExport} aria-label="Exporter en GPX" title="Exporter en GPX">
        <Download size={18} />
      </button>
      {onSend && (
        <button className="icon" onClick={onSend} disabled={!canSend} aria-label="Envoyer sur le téléphone" title="Envoyer sur le téléphone">
          <Smartphone size={18} />
        </button>
      )}
      {onFold && (
        <button className="icon" onClick={onFold} aria-label="Replier le panneau" title="Replier le panneau">
          <PanelLeftClose size={18} />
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
