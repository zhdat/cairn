import { cause, CAUSES, type Cause } from './avalanches'
import { More, Overlay } from './Layers'
import { longDay } from './season'
import type { Layers } from './useLayers'

/** Calque des avalanches relevées par data-avalanche.org. */
export function SeenLayer({ layers, onToggle }: { layers: Layers; onToggle(on: boolean): void }) {
  const { seen, reports, retryReports, reported } = layers
  return (
    <Overlay label="Avalanches signalées" on={seen} onChange={onToggle}>
      {reports.state === 'loading' && <p>Chargement…</p>}
      {reports.state === 'error' && (
        <p>
          data-avalanche.org ne répond pas.{' '}
          <button className="link" onClick={retryReports}>
            Réessayer
          </button>
        </p>
      )}
      {reports.state === 'ok' && (
        <>
          <p>
            <b className="recent">5 derniers jours</b>, <b className="season">6 derniers mois</b> ou plus anciennes. Beaucoup d'avalanches ne
            sont signalées par personne.
          </p>
          <More>
            <p>
              {reports.value.avalanches.length} avalanches relevées sur data-avalanche.org depuis le {longDay(reports.value.since)}, à jour le{' '}
              {longDay(reports.value.checked)}.
              <br />
              Causes d'après les récits :{' '}
              {(Object.keys(CAUSES) as Cause[])
                .map((c) => `${CAUSES[c].toLowerCase()} ${reported.filter((a) => cause(a.text) === c).length}`)
                .join(', ')}
              . Les tirs préventifs sont rarement signalés ici : pour savoir s'il y en a, demande à la station.
            </p>
          </More>
        </>
      )}
    </Overlay>
  )
}

/** Calque des zones déjà touchées par une avalanche. */
export function PastLayer({ layers }: { layers: Layers }) {
  const { past, setPast, pastState, setPastState } = layers
  return (
    <Overlay label="Zones d'avalanche connues" on={past} onChange={(on) => (setPast(on), setPastState('loading'))}>
      <p>
        {pastState === 'loading' && <b>Chargement… </b>}
        {pastState === 'error' && <b>Une partie manque, nouvel essai dans quelques secondes. </b>}
        <span className="zone">En violet</span> : une avalanche est déjà descendue jusque-là. Une zone sans couleur n'est pas une zone sûre.
      </p>
      <More>
        <p>D'après les témoignages, photos et traces au sol de la carte CLPA.</p>
      </More>
    </Overlay>
  )
}
