import { Overlay } from './Layers'
import { PATHS, type Kind } from './parcours'
import type { Layers } from './useLayers'

/** Calques des parcours de trail et de vélo. `onToggle` : après l'affichage ou le masquage de l'un d'eux. */
export function PathLayers({ layers, onToggle }: { layers: Layers; onToggle(on: boolean): void }) {
  const { trails, setTrails, rides, setRides, paths } = layers
  return (
    <>
      {([['Parcours de trail', 'trail', trails, setTrails, ['trail', 'path']], ['Parcours de vélo de route', 'bike', rides, setRides, ['road']]] as const).map(([label, id, on, set, kinds]) => (
        <Overlay
          key={id}
          label={label}
          on={on}
          onChange={(next) => {
            set(next)
            onToggle(next)
          }}
        >
          <p role="status">
            {paths[id] === 'loading' && <b>Chargement, parfois une minute la première fois… </b>}
            {paths[id] === 'far' && <b>{id === 'trail' ? 'Zoome pour voir aussi les sentiers balisés.' : 'Zoome pour voir tous les parcours.'} </b>}
            {paths[id] === 'error' && (
              <>
                <b>Une partie manque, OpenStreetMap ne répond pas. </b>
                <button className="link" onClick={paths.retry}>
                  Réessayer
                </button>{' '}
              </>
            )}
            {(kinds as readonly Kind[]).map((k) => (
              <span key={k} className="path-key">
                <i style={{ background: PATHS[k].color }} />
                {PATHS[k].label}
              </span>
            ))}
          </p>
          <p>Hors mode Tracer, touche un parcours pour le charger. Relevés par les contributeurs d'OpenStreetMap et des parcs : la liste n'est pas complète.</p>
        </Overlay>
      ))}
    </>
  )
}
