import { CircleParking, CornerUpRight, Flag, MapPin, Signpost, Tent } from 'lucide-react'
import type { LonLat } from './geo'
import { upcoming, type Guide } from './guide'
import { km } from './Profile'

const ICONS = { park: CircleParking, path: Signpost, turn: CornerUpRight, sight: MapPin, night: Tent, end: Flag }

/** Carnet de route : chemins à suivre et conseils. `here` : mètres déjà parcourus, sur le terrain. */
export function GuideView({ guide, start, here, picked, onPick }: { guide: Guide; start: LonLat; here?: number; /** Rang du repère montré sur la carte. */ picked: number | null; onPick(i: number): void }) {
  const next = here === undefined ? null : upcoming(guide.marks, here)?.mark
  const [lon, lat] = guide.marks.find((m) => m.kind === 'park')?.aside ?? start
  const parked = lon !== start[0]
  return (
    <div className="guide">
      {guide.tips.length > 0 && (
        <section>
          <h3>Conseils</h3>
          <ul>{guide.tips.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      )}
      <section>
        <h3>{guide.marks.some((m) => m.kind === 'path') ? 'Chemins à suivre' : 'Départ'}</h3>
        <p>
          <a href={`https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lon.toFixed(6)}`} target="_blank" rel="noreferrer">Aller {parked ? 'au parking' : 'au départ'} avec Google Maps</a>
        </p>
        <ol>
          {guide.marks.map((m, i) => {
            const Icon = ICONS[m.kind]
            return (
              <li key={i} className={m.kind} aria-current={m === next ? 'step' : undefined}>
                <button onClick={() => onPick(i)} aria-current={i === picked || undefined} title="Voir sur la carte">
                  <span>{km(m.d)}</span>
                  <Icon size={16} />
                  <span>{m.text}</span>
                </button>
              </li>
            )
          })}
        </ol>
        <p className="caveat">
          Distances en km depuis le départ. Indications calculées d'après OpenStreetMap et l'IGN, sans relecture : un balisage a pu changer, un chemin être fermé.
          Sur place, les panneaux et les arrêtés passent avant.
        </p>
      </section>
    </div>
  )
}
