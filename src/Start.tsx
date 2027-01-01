import { MapPinned, PencilLine, Upload, WandSparkles } from 'lucide-react'
import type { ReactNode } from 'react'

/** Hauteurs (px) du volet sur téléphone, tant qu'il n'y a pas de trace. */
export const START = 280
export const START_KNOWN = 322
export const HINT = 76
/** En plus, pour choisir entre route et trail. */
export const VARIANT = 48

/** Avant la trace : choisir le sport, puis d'où partir. */
export function Start({ sports, known, hint, recent, onCreate, onDraw, onImport, onKnown }: {
  sports: ReactNode
  /** null : pas d'itinéraires connus pour ce sport. */
  known: boolean | null
  /** Ce qu'il faut faire une fois les itinéraires affichés. */
  hint: string
  /** Dernières traces du compte ; absentes du volet de téléphone, trop petit. */
  recent: ReactNode
  onCreate(): void
  onDraw(): void
  onImport(): void
  onKnown(): void
}) {
  return (
    <div className="start">
      {sports}
      <button className="primary" onClick={onCreate}>
        <WandSparkles size={20} />
        Créer un itinéraire
      </button>
      <button className="second" onClick={onDraw}>
        <PencilLine size={18} />
        Tracer à la main
      </button>
      <div className="others">
        <button onClick={onImport}>
          <Upload size={18} />
          Importer un GPX
        </button>
        {known !== null && (
          <button aria-pressed={known} onClick={onKnown}>
            <MapPinned size={18} />
            Itinéraires connus
          </button>
        )}
      </div>
      <p role="status">{known ? hint : ''}</p>
      {recent}
    </div>
  )
}
