import { STEP } from './sun'

const clock = (m: number) => `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' })

type Props = {
  day: string
  hours: [number, number]
  minute: number
  /** D'où vient l'image, si elle est datée. */
  image: string
  /** Détail de la neige reconstitué ou non ; null = sans objet sur ce fond. */
  winter: boolean | null
  /** Ombres et creux dessinés ou non ; sans eux, l'heure ne change rien. */
  shadows: boolean
  onChange(minute: number): void
  onWinter(on: boolean): void
  onShadows(on: boolean): void
}

/** Réglages de la vue photo : heure du soleil, et détail de la neige. */
export function SunBar({ day, hours: [from, to], minute, image, winter, shadows, onChange, onWinter, onShadows }: Props) {
  return (
    <div className="sun-bar">
      {shadows && (
        <label>
          Soleil du {date(day)}, <b>{clock(minute)}</b>
          <input type="range" min={from} max={to} step={STEP} value={minute} aria-valuetext={clock(minute)} onChange={(e) => onChange(Number(e.target.value))} />
        </label>
      )}
      <label className="check">
        <input type="checkbox" checked={shadows} onChange={(e) => onShadows(e.target.checked)} />
        Ombres
      </label>
      {winter !== null && (
        <label className="check">
          <input type="checkbox" checked={winter} onChange={(e) => onWinter(e.target.checked)} />
          Hiver reconstitué (essai)
        </label>
      )}
      <small>
        {image}
        {winter && 'Détail estimé : une plaque de neige ou un rocher peut être mal placé. '}
        {shadows && 'Ombres calculées, sans les arbres ni les nuages. '}
        Pentes et risque masqués : sans couleur ne veut pas dire sûr.
      </small>
    </div>
  )
}
