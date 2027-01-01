import { memo, type ReactNode } from 'react'
import { totals, type Analysis, type Totals } from './analysis'
import { Bulletins } from './Bulletins'
import type { Async, Avalanche } from './Conditions'
import type { Passage } from './hazard'
import type { Settings } from './method'
import { METHODS, MethodSettings, VerdictCard } from './MethodControls'
import { PassageItem } from './PassageItem'
import { km, metres } from './Profile'
import { Retry } from './Retry'
import { RiskIndex } from './RiskIndex'
import { SafeDistance } from './SafeDistance'
import { sectorNames, TooLong, type Exposure } from './terrain'
import { TRANSPORT, type Loading, type Weather } from './weather'

function WindSummary({ weather: w, loading, retry }: { weather: Async<Weather>; loading: Loading | null; retry(): void }) {
  if (w.state === 'error')
    return (
      <p className="problem">
        Vent des 3 derniers jours indisponible : son effet n'est pas pris en compte. <Retry onClick={retry} />
      </p>
    )
  if (w.state !== 'ok') return <p className="wait">Analyse du vent…</p>
  if (!loading) return <p className="problem">Pas de données de vent pour cette heure de départ.</p>
  return (
    <p>
      {loading.missing > 0 && <b>Vent inconnu pendant {loading.missing} h. </b>}
      {loading.sectors.length ? (
        <>
          <b>Neige soufflée probable en versants {sectorNames(loading.sectors)}</b> : {loading.windy} h
        </>
      ) : (
        <>Pas de transport de neige marqué selon le modèle : {loading.windy} h</>
      )}{' '}
      de vent à plus de {TRANSPORT} km/h vers {metres(w.value.wind.altitude)} m sur 72 h (maximum {Math.round(loading.max)} km/h),{' '}
      {Math.round(loading.snow)} cm de neige prévus au point haut.
    </p>
  )
}

function Change({ now, before }: { now: number; before: number | undefined }) {
  const d = before === undefined ? 0 : now - before
  if (Math.abs(d) < 10) return null
  return (
    <small className="change">
      {d < 0 ? '−' : '+'}
      {Math.abs(d) < 1000 ? `${Math.round(Math.abs(d) / 10) * 10} m` : `${km(Math.abs(d))} km`} depuis la modification
    </small>
  )
}

/** Ce que dit le terrain seul : à regarder même quand le bulletin est favorable. */
function Ground({ analysis: a }: { analysis: Analysis }) {
  const most = Math.max(0, ...a.rings.map((r) => r.grade))
  const walked = a.walks.reduce((sum, w) => sum + a.samples[w.to].d - a.samples[w.from].d, 0)
  return (
    <section className="card ground">
      <h3>Terrain, sans le bulletin</h3>
      <p>
        <svg viewBox="0 0 28 28" aria-hidden><circle cx="14" cy="14" r="6" /><circle cx="14" cy="14" r="11" /></svg>
        {most
          ? `${a.rings.length} point${a.rings.length > 1 ? 's' : ''} en terrain avalancheux, dont ${a.rings.filter((r) => r.grade === 3).length} très typique${a.rings.filter((r) => r.grade === 3).length > 1 ? 's' : ''}. À évaluer sur place même par risque faible.`
          : 'Aucun point typique repéré, ce qui ne veut pas dire que le terrain est sûr.'}
      </p>
      <p>
        <svg viewBox="0 0 28 28" aria-hidden><path d="M3 14h22" /></svg>
        {a.walks.length
          ? `${a.walks.length} passage${a.walks.length > 1 ? 's' : ''} à pied probable${a.walks.length > 1 ? 's' : ''}, ${Math.round(walked / 10) * 10} m environ.`
          : 'Aucun passage à pied repéré.'}
      </p>
      {a.zones === false && <p className="problem">Zones d'avalanche connues indisponibles : les anneaux sont sous-estimés.</p>}
      <details>
        <summary>Comment c'est calculé</summary>
        <p>
          <b>Anneaux gris</b> (1 à 3) : pente de 30° ou plus, plus de 35°, grande pente de 3 hectares ou plus, couloir ou combe, zone
          d'avalanche connue (CLPA). Plus il y a de critères réunis, plus il y a d'anneaux. Pas d'anneau en forêt dense, sauf dans une zone
          d'avalanche connue.
        </p>
        <p>
          <b>Forêt dense</b> : arbres de 5 m ou plus couvrant au moins 70 % du sol, sans trouée, d'après le LiDAR de l'IGN. Les troncs ancrent
          le manteau : ces pentes ne comptent pas comme départ possible au-dessus de toi. Une pente traversée, elle, garde son verdict : la
          méthode ne connaît pas la forêt. Une forêt où l'on skie bien est trop claire pour protéger, et les arbres n'arrêtent pas une avalanche
          partie de plus haut.
        </p>
        <p>
          <b>Pointillés blancs</b> : 40° ou plus sur la trace, ou 35° sur une arête ou dans un couloir. La neige et ton niveau décident du reste.
        </p>
        <p>Idées reprises de Skitourenguru, avec nos propres seuils, non validés par un spécialiste.</p>
      </details>
    </section>
  )
}

export const Vigilance = memo(function Vigilance(props: {
  empty: boolean
  exposures: Async<Exposure[]>
  /** Dernière analyse connue ; `stale` si la trace a changé depuis. */
  analysis: Analysis | null
  stale: boolean
  before: Totals | null
  weather: Async<Weather>
  loading: Loading | null
  avalanche: Async<Avalanche>
  uncovered: boolean
  start: string
  settings: Settings
  onSettings(s: Settings): void
  levels: number[]
  /** Orientations signalées par les bulletins de la trace. */
  rose: number[]
  onRetry(): void
  onRetryWeather(): void
  onRetryAvalanche(): void
  /** Premier point du passage montré sur la carte. */
  picked: number | null
  onPick(p: Passage, a: Analysis): void
  /** Graphique des points clés. */
  keys?: ReactNode
}) {
  const { analysis: a, exposures: e, stale } = props
  if (props.empty) return <p className="empty">Trace un itinéraire : les passages à surveiller s'afficheront ici.</p>
  const sum = a && totals(a)
  const bulletins = <Bulletins avalanche={props.avalanche} start={props.start} retry={props.onRetryAvalanche} />
  return (
    <div className="vigilance">
      {e.state === 'error' ? (
        <p className="problem">
          {e.error instanceof TooLong ? (
            'Trace trop longue pour analyser le relief. Découpe-la en plusieurs sorties.'
          ) : (
            <>
              Le relief n'a pas pu être chargé : <b>aucune analyse n'a été faite</b>. <Retry onClick={props.onRetry} />
            </>
          )}
        </p>
      ) : !a || !sum ? (
        <p className="wait">Analyse du relief…</p>
      ) : (
        <div className={stale ? 'stale' : ''} aria-busy={stale}>
          {stale && <p className="wait">Trace modifiée, nouvelle analyse en cours…</p>}
          <VerdictCard settings={props.settings} analysis={a} levels={props.levels} />
          {a.exposures.some((x) => x.partial) && (
            <p className="problem">Relief en partie inconnu autour de la trace (frontière ?) : analyse incomplète.</p>
          )}
          {a.exposures.some((x) => x.wood === null) && (
            <p className="problem">Hauteur des arbres indisponible par endroits : la forêt n'y est pas prise en compte.</p>
          )}
          {bulletins}
          <MethodSettings settings={props.settings} onChange={props.onSettings} levels={props.levels} rose={props.rose} />
          <RiskIndex samples={a.samples} risks={a.risks} />
          {props.keys}
          <Ground analysis={a} />
          <div className="tiles">
            <div className="card">
              <strong>{km(sum.steep)} km</strong>
              <span>dans des pentes de 30° ou plus</span>
              {!stale && <Change now={sum.steep} before={props.before?.steep} />}
            </div>
            <div className="card">
              <strong>{km(sum.above)} km</strong>
              <span>sous des pentes raides</span>
              {!stale && <Change now={sum.above} before={props.before?.above} />}
            </div>
          </div>
          <SafeDistance />
          <WindSummary weather={props.weather} loading={props.loading} retry={props.onRetryWeather} />
          <h3>{a.passages.length ? `${a.passages.length} passage${a.passages.length > 1 ? 's' : ''} à surveiller` : 'Passages'}</h3>
          {a.passages.length > 0 ? (
            <ol>
              {a.passages.map((p, i) => (
                <PassageItem key={p.from} passage={p} analysis={a} rating={a.ratings?.[i]} method={METHODS[props.settings.method][0]} uncovered={props.uncovered} current={!stale && props.picked === p.from} onPick={() => props.onPick(p, a)} />
              ))}
            </ol>
          ) : (
            <p>Aucun passage signalé par ces critères, ce qui ne veut pas dire que l'itinéraire est sûr.</p>
          )}
        </div>
      )}
      {/* Sans analyse, le bulletin reste lisible. */}
      {(e.state === 'error' || !a || !sum) && bulletins}
      <p className="caveat">
        Aide à la préparation, pas un avis de sécurité. Le niveau du bulletin vaut pour tout un massif, pas pour une pente
        précise. Les pentes de moins de 30°, les très grandes avalanches et le vent local ne sont pas évalués.
      </p>
    </div>
  )
})
