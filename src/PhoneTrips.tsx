import { ChevronRight, QrCode, Trash2, Upload, WandSparkles } from 'lucide-react'
import { climb } from './geo'
import { called, weekday } from './PhoneField'
import { Group } from './PhoneTabs'
import { km, metres } from './Profile'
import { MOST, ROLES, type Kept } from './trip'

const figures = ({ line }: Kept) => {
  const known = line.flatMap((p) => (p.ele === null ? [] : [p.ele]))
  return [`${km(line.at(-1)!.d)} km`, known.length > 1 && `${metres(climb(known).up)} m de montée`].filter(Boolean).join(' · ')
}

/** Onglet « Sorties » : celles gardées sur le téléphone, et de quoi en ajouter. */
export function Trips({ trips, current, busy, onOpen, onForget, onCreate, onScan, onImport }: {
  trips: Kept[]
  current: string | null
  /** Une préparation est en cours : rien ne doit disparaître sous elle. */
  busy: boolean
  onOpen(t: Kept): void
  onForget(t: Kept): void
  onCreate(): void
  onScan(): void
  onImport(): void
}) {
  return (
    <>
      {trips.length > 0 ? (
        <Group title="Gardées sur ce téléphone">
          {trips.map((t) => (
            <div key={t.id} className="trip">
              <button className="row" aria-current={t.id === current || undefined} onClick={() => onOpen(t)}>
                <span>
                  <small>{ROLES[t.role]}, {weekday(t.start)}</small>
                  <b>{called(t)}</b>
                  <small>{figures(t)}</small>
                </span>
                <ChevronRight size={18} />
              </button>
              <button className="icon" disabled={busy} onClick={() => onForget(t)} aria-label={`Supprimer « ${called(t)} »`}>
                <Trash2 size={19} />
              </button>
            </div>
          ))}
        </Group>
      ) : <p>Trouve un itinéraire, prépare-le chez toi, puis suis-le sur ton téléphone, même sans réseau, ou sur ta montre.</p>}
      <Group title={trips.length ? 'Ajouter un repli ou une autre sortie' : 'Commencer'}>
        <button className="row" onClick={onCreate}>
          <WandSparkles size={21} />
          <span>Créer un itinéraire</span>
          <ChevronRight size={18} />
        </button>
        <button className="row to-import" onClick={onImport}>
          <Upload size={21} />
          <span>Importer un GPX</span>
          <ChevronRight size={18} />
        </button>
        <button className="row" onClick={onScan}>
          <QrCode size={21} />
          <span>Scanner le QR code</span>
          <ChevronRight size={18} />
        </button>
      </Group>
      <p className="hint">
        Itinéraire préparé sur un ordinateur ? Touche-y « Envoyer sur le téléphone », à côté du nom de la trace, puis scanne le QR code ici.
        {trips.length > 0 && ` ${MOST} sorties au plus sont gardées.`}
      </p>
    </>
  )
}
