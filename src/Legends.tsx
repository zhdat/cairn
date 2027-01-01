import { FAR, NAMED, OUT, UNDER, UNKNOWN, WOODED } from './danger'
import { COLORS, DANGER_ZOOMS } from './dangerTile'
import type { Judged } from './hazard'
import { JudgedKey } from './JudgedKey'
import type { Method } from './method'
import type { Layers, View } from './useLayers'

const SLOPES = [
  ['30°', '#f6e500'],
  ['35°', '#f77a1b'],
  ['40°', '#f01010'],
  ['45° et plus', '#c987b9'],
]
const rgb = (code: number) => `rgb(${COLORS[code].slice(0, 3).join(' ')})`

/** Légendes de la carte : risque ou pentes, et repères de la trace. */
export function Legends({ layers, view, method, judged, ringed, walked }: {
  layers: Layers
  view: View | null
  method: Method
  judged: Judged[]
  /** La trace a des points en terrain avalancheux, des passages à pied. */
  ringed: boolean
  walked: boolean
}) {
  const { danger, dangerState, slopes, slopeWait, slopeError } = layers
  // Repères de la trace : la carte ne les montre qu'à partir de ce zoom.
  const near = !view || view.zoom >= 11.5
  const marks = (judged.length > 0 || (near && (ringed || walked))) && (
    <>
      <JudgedKey judged={judged} method={method} />
      {near && walked && <span className="mark"><i className="walk" />À pied probable</span>}
      {near && ringed && <span className="mark"><i className="ring" />Terrain avalancheux</span>}
    </>
  )
  return (
    <>
      {danger && (
        <div className="legend" aria-label="Légende du risque">
          {view && view.zoom < DANGER_ZOOMS.minzoom - 0.5 ? (
            <span role="status">Zoome pour voir le risque</span>
          ) : (
            <>
              <b>Risque</b>
              <span><i style={{ background: rgb(OUT) }} />Hors {method.toUpperCase()}</span>
              {method !== 'mrd' && <span><i style={{ background: rgb(NAMED) }} />Signalé</span>}
              <span><i style={{ background: rgb(UNDER), opacity: 0.6 }} />Dessous</span>
              <span><i style={{ background: rgb(FAR), opacity: 0.4 }} />Dessous, à distance</span>
              <span><i style={{ background: rgb(WOODED), opacity: 0.35 }} />Forêt dense</span>
              <span><i style={{ background: rgb(UNKNOWN), opacity: 0.6 }} />Inconnu</span>
              {marks}
              {dangerState === 'error' ? <span role="status">Incomplet, nouvel essai…</span> : slopeWait && <span role="status">Calcul…</span>}
            </>
          )}
        </div>
      )}
      {!danger && !slopes && marks && <div className="legend" aria-label="Légende de la trace">{marks}</div>}
      {slopes > 0 && (
        <div className="legend" aria-label="Légende des pentes">
          <b>Pentes</b>
          {SLOPES.map(([label, color]) => (
            <span key={label}>
              <i style={{ background: color }} />
              {label}
            </span>
          ))}
          {marks}
          <span role="status">
            {slopeWait ? 'Chargement…' : slopeError ? (
              <button className="link" onClick={() => location.reload()}>
                Pentes incomplètes, recharger
              </button>
            ) : null}
          </span>
        </div>
      )}
    </>
  )
}
