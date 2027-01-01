import { ChevronLeft, ChevronRight } from 'lucide-react'
import { More } from './Layers'
import { longDay } from './season'
import type { SnowPasses } from './useSnowPasses'

/** Fond « Neige » : choix du passage du satellite. */
export function SnowChoice({ snow }: { snow: SnowPasses }) {
  const { older, newer, pass } = snow
  return (
    <div className="snow-choice">
      <div className="passes">
        <button className="icon" aria-label="Image plus ancienne" title="Image plus ancienne" disabled={!older} onClick={() => older && snow.pick(older)}>
          <ChevronLeft size={18} />
        </button>
        <span role="status">
          {pass ? (
            <>
              <b>{longDay(pass.day)}</b>
              <br />
              {Math.round(pass.clouds)} % de nuages{pass.cover < 0.95 && `, image partielle (${Math.round(100 * pass.cover)} %)`}
            </>
          ) : snow.state === 'loading' ? 'Chargement…' : snow.state === 'error' ? 'Dates indisponibles' : 'Aucune image récente'}
        </span>
        <button className="icon" aria-label="Image plus récente" title="Image plus récente" disabled={!newer} onClick={() => newer && snow.pick(newer)}>
          <ChevronRight size={18} />
        </button>
      </div>
      {!snow.advised && (
        <button className="link" onClick={() => snow.pick(null)}>
          Revenir à l'image conseillée
        </button>
      )}
      <p>Neige vue par satellite, à 10 m près. Il a pu neiger ou fondre depuis. Rien ici ne renseigne sur l'épaisseur ni la stabilité.</p>
      <More>
        <p>
          De près, les détails viennent d'une photo IGN d'été et du relief : ils ne montrent pas la neige du jour. La date conseillée
          dépend du centre de la carte. Les nuages sont teintés en rose, mais certains peuvent échapper au tri : compare deux dates.
          Hachures : pas d'image ce jour-là, essaie une autre date.
        </p>
      </More>
    </div>
  )
}
