import { PastLayer, SeenLayer } from './AvalancheLayers'
import { CLOSED_ZOOM } from './closed'
import type { Async, Outing } from './Conditions'
import { DangerLayer } from './DangerLayer'
import { BaseChoice, Group, LayersPanel, More, Overlay } from './Layers'
import { sumUp } from './layerGroup'
import { MASSIF_COLOR } from './massifs'
import type { Settings } from './method'
import { PathLayers } from './PathLayers'
import type { Zone } from './quiet'
import { SnowChoice } from './SnowChoice'
import { GlassSwitch } from './theme'
import type { Layers, View } from './useLayers'
import type { SnowPasses } from './useSnowPasses'
import type { UserReports } from './useUserReports'

/** Le panneau « Calques ». */
export function LayersMenu({ layers, view, snow, scenic, bare, outing, settings, heard, quiet, retryQuiet, onLeaveScenic, onBare, onOuting, onSettings, onTouch, onForgetChoice, onPlace, onKeys, onClose }: {
  layers: Layers
  view: View | null
  snow: SnowPasses
  scenic: boolean
  /** Points de la trace masqués. */
  bare: boolean
  outing: Outing
  settings: Settings
  heard: UserReports
  quiet: Async<Zone[]>
  retryQuiet(): void
  onLeaveScenic(): void
  onBare(on: boolean): void
  onOuting(o: Outing): void
  onSettings(s: Settings): void
  /** Un calque à toucher s'affiche : en tracé, le toucher poserait un point. */
  onTouch(): void
  /** Le menu des itinéraires ouvert sur la carte ne vaut plus. */
  onForgetChoice(): void
  onPlace(): void
  /** Absent là où il n'y a pas de clavier. */
  onKeys?: () => void
  onClose(): void
}) {
  const { alpine, base, setBase, slopes, setSlopes, known, setKnown, danger, setDanger, told, setTold, setSeen, calm, setCalm, barred, setBarred, closed, holes, setHoles, caves, retryCaves, cams, setCams, webcams, retryWebcams, ranges, setRanges, massifs, retryMassifs } = layers
  const relief = [
    { label: 'Pentes', on: slopes > 0, failed: layers.slopeError },
    // Course et vélo : aucune mention d'avalanche.
    ...(alpine ? [
      { label: 'Risque selon le bulletin', on: danger, failed: layers.dangerState === 'error' },
      { label: 'Zones d\'avalanche connues', on: layers.past, failed: layers.pastState === 'error' },
      { label: 'Avalanches signalées', on: layers.seen, failed: layers.reports.state === 'error' },
    ] : []),
  ]
  const routes = [
    ...(alpine ? [{ label: 'Itinéraires d\'hiver', on: known }] : []),
    { label: 'Trail', on: layers.trails, failed: layers.paths.trail === 'error' },
    { label: 'Vélo de route', on: layers.rides, failed: layers.paths.bike === 'error' },
  ]
  const places = [
    { label: 'Signalements', on: told, failed: heard.state === 'error' },
    { label: 'Sentiers interdits', on: barred, failed: closed.state === 'error' },
    { label: 'Zones sensibles', on: calm, failed: quiet.state === 'error' },
    { label: 'Massifs', on: ranges, failed: massifs.state === 'error' },
    { label: 'Grottes', on: holes, failed: caves.state === 'error' },
    { label: 'Webcams', on: cams, failed: webcams.state === 'error' },
  ]
  return (
    <LayersPanel onClose={onClose}>
      <BaseChoice base={base} onChange={setBase} />
      {scenic && (
        <p role="status">
          Vue photo : les calques ci-dessous sont masqués.{' '}
          <button className="link" onClick={onLeaveScenic}>Quitter la vue photo</button>
        </p>
      )}
      {base === 'snow' && <SnowChoice snow={snow} />}
      <Group id="relief" title={alpine ? 'Pentes et avalanches' : 'Pentes'} summary={sumUp(relief)}>
        <Overlay label="Pentes" on={slopes > 0} onChange={(on) => (setSlopes(on ? 0.5 : 0), on && setDanger(false))}>
          <label className="opacity">
            Opacité
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={slopes}
              onChange={(e) => setSlopes(Number(e.target.value))}
              aria-label="Opacité de la carte des pentes"
            />
          </label>
          <p>Sans couleur : moins de 30° ou pas de donnée. La carte des pentes ne dit rien de l'état de la neige.</p>
        </Overlay>
        {alpine && (
          <DangerLayer
            on={danger}
            view={view}
            outing={outing}
            settings={settings}
            onToggle={(on) => {
              setDanger(on)
              // Deux échelles de couleur superposées seraient illisibles.
              setSlopes(on ? 0 : 0.5)
            }}
            onOuting={onOuting}
            onSettings={onSettings}
          />
        )}
        {alpine && <PastLayer layers={layers} />}
        {alpine && <SeenLayer layers={layers} onToggle={(on) => (setSeen(on), on && onTouch())} />}
      </Group>
      <Group id="paths" title="Itinéraires" summary={sumUp(routes)}>
        {alpine && (
          <Overlay
            label="Itinéraires d'hiver connus"
            on={known}
            onChange={(on) => {
              setKnown(on)
              onForgetChoice()
              if (on) onTouch()
            }}
          >
            <p>Hors mode Tracer, touche un itinéraire pour le charger.</p>
          </Overlay>
        )}
        <PathLayers layers={layers} onToggle={(on) => (onForgetChoice(), on && onTouch())} />
      </Group>
      <Group id="places" title="Sur le terrain" summary={sumUp(places)}>
        <Overlay label="Signalements des utilisateurs" on={told} onChange={setTold}>
          <p role="status">
            {heard.state === 'loading' && <b>Chargement… </b>}
            {heard.state === 'error' && <><b>Le serveur ne répond pas. </b><button className="link" onClick={heard.retry}>Réessayer</button> </>}
            <b>Triangle brun</b> : danger, qui compte dans l'analyse des traces passant à moins de 100 m. <b>Rond gris</b> : simple information, comme un manque de
            neige. Estompé : trop ancien pour le jour de ta sortie.
          </p>
          <button className="link" onClick={onPlace}>Signaler un endroit</button>
          <More>
            <p>
              Écrits par les utilisateurs, sans vérification : un signalement peut être faux ou mal placé, et un endroit sans signalement n'est pas un endroit
              sûr. L'état de la neige compte 3 à 5 jours, une corniche 14, des chutes de pierres ou un passage coupé 30. Une confirmation relance ce délai.
              Masquer le calque ne change pas l'analyse.
            </p>
          </More>
        </Overlay>
        <Overlay label="Sentiers interdits" on={barred} onChange={setBarred}>
          <p>
            {view && view.zoom < CLOSED_ZOOM ? (
              <b>Zoome pour les voir. </b>
            ) : (
              <>
                {closed.state === 'loading' && <b>Chargement… </b>}
                {closed.state === 'error' && <b>Données pas disponibles ici pour l'instant. </b>}
              </>
            )}
            <span className="barred">En pointillés rouges</span> : interdits à pied, même sans panneau sur place.
          </p>
          <More>
            <p>D'après OpenStreetMap, qui peut être incomplet ou en retard : un sentier sans rouge n'est pas forcément autorisé.</p>
          </More>
        </Overlay>
        <Overlay label="Zones sensibles pour la faune" on={calm} onChange={setCalm}>
          <p>
            {quiet.state === 'loading' && <b>Chargement… </b>}
            {quiet.state === 'error' && <><b>Biodiv'Sports ne répond pas. </b><button className="link" onClick={retryQuiet}>Réessayer</button> </>}
            <span className="calm">En vert sombre</span> : zones de quiétude et espaces réglementés le jour de ta sortie. Touche une zone pour en savoir plus.
          </p>
          <More>
            <p>D'après Biodiv'Sports (LPO et gestionnaires d'espaces naturels). Une zone absente de la carte peut quand même être protégée.</p>
          </More>
        </Overlay>
        <Overlay label="Massifs" on={ranges} onChange={setRanges}>
          {massifs.state === 'loading' && <p>Chargement…</p>}
          {massifs.state === 'error' && (
            <p>
              Les contours n'ont pas pu se charger.{' '}
              <button className="link" onClick={retryMassifs}>
                Réessayer
              </button>
            </p>
          )}
          {massifs.state === 'ok' && (
            <p>
              <span className="path-key"><i style={{ background: MASSIF_COLOR }} />Limite de massif</span>
              {alpine ? 'Découpage de Météo-France : un bulletin avalanche par massif. ' : 'Découpage de Météo-France. '}
              Alpes, Pyrénées et Corse seulement.
            </p>
          )}
        </Overlay>
        <Overlay label="Grottes" on={holes} onChange={(on) => (setHoles(on), on && onTouch())}>
          {caves.state === 'loading' && <p>Chargement…</p>}
          {caves.state === 'error' && (
            <p>
              La liste des grottes ne répond pas.{' '}
              <button className="link" onClick={retryCaves}>
                Réessayer
              </button>
            </p>
          )}
          {caves.state === 'ok' && <p>Zoome pour toutes les voir, puis touche une grotte pour son nom. Entrées relevées dans OpenStreetMap : ni l'accès ni le danger ne sont vérifiés.</p>}
        </Overlay>
        <Overlay label="Webcams" on={cams} onChange={(on) => (setCams(on), on && onTouch())}>
          {webcams.state === 'loading' && <p>Chargement…</p>}
          {webcams.state === 'error' && (
            <p>
              Camptocamp ne répond pas.{' '}
              <button className="link" onClick={retryWebcams}>
                Réessayer
              </button>
            </p>
          )}
          {webcams.state === 'ok' && <p>Touche une caméra pour ouvrir l'image chez son exploitant. Liste tenue par les membres de Camptocamp, incomplète.</p>}
        </Overlay>
      </Group>
      <Group id="display" title="Affichage" summary={{ text: bare ? 'Points de la trace masqués' : 'Points de la trace, effet verre, raccourcis', state: bare ? 'on' : 'off' }}>
        <Overlay label="Masquer les points de la trace" on={bare} onChange={onBare}>
          <p>La trace ne se modifie plus sur la carte. Les points reviennent quand tu la prolonges.</p>
        </Overlay>
        <GlassSwitch />
        {onKeys && <button className="link show-keys" onClick={onKeys}>Raccourcis clavier</button>}
      </Group>
    </LayersPanel>
  )
}
