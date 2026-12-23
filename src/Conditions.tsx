import { useEffect, useState, type ReactNode } from 'react'
import type { Sample } from './geo'
import { lengthWhere, slopeClass, type Passage } from './hazard'
import { km, metres } from './Profile'
import { analyse, SECTORS, sector, STEEP, TooLong, type Exposure } from './terrain'
import { sky, TRANSPORT, weather, type Loading, type Place, type Weather } from './weather'

export type Async<T> = { state: 'idle' | 'loading' } | { state: 'error'; error: unknown } | { state: 'ok'; value: T }

/** Lance `run` quand `key` change ; un résultat périmé n'est jamais affiché avec une autre clé. */
function useAsync<T>(key: unknown, active: boolean, run: (signal: AbortSignal) => Promise<T>): [Async<T>, () => void] {
  const [result, setResult] = useState<{ key: unknown; value: Async<T> }>({ key: null, value: { state: 'idle' } })
  const [attempt, setAttempt] = useState(0)
  const done = result.key === key && result.value.state === 'ok'
  useEffect(() => {
    if (!active || done) return
    const abort = new AbortController()
    setResult({ key, value: { state: 'loading' } })
    run(abort.signal).then(
      (value) => abort.signal.aborted || setResult({ key, value: { state: 'ok', value } }),
      (error) => {
        if (abort.signal.aborted) return
        console.error(error)
        setResult({ key, value: { state: 'error', error } })
      },
    )
    return () => abort.abort()
    // `run` ne dépend que de `key`.
  }, [key, active, attempt])
  const value: Async<T> = result.key === key ? result.value : { state: active ? 'loading' : 'idle' }
  return [value, () => setAttempt((n) => n + 1)]
}

export const useExposures = (line: { lon: number; lat: number }[], active: boolean) =>
  useAsync<Exposure[]>(line, active && line.length > 1, (signal) => analyse(line, signal))

export function useWeather(low: Place | null, high: Place | null, active: boolean) {
  const key = low && high ? JSON.stringify([low, high]) : null
  return useAsync<Weather>(key, active && key !== null, () => weather(low!, high!))
}

export type Outing = { day: number; hour: number }
/** Indice de l'heure de départ dans les séries météo (elles commencent 3 jours avant aujourd'hui). */
export function startIndex(w: Weather, o: Outing): number {
  const day = [...new Set(w.time.map((t) => t.slice(0, 10)))][o.day + 3]
  return w.time.indexOf(`${day}T${String(o.hour).padStart(2, '0')}:00`)
}

export function OutingPicker({ outing, onChange }: { outing: Outing; onChange(o: Outing): void }) {
  const label = (n: number) =>
    n === 0
      ? "aujourd'hui"
      : n === 1
        ? 'demain'
        : new Date(Date.now() + n * 86400_000).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'Europe/Paris' })
  return (
    <div className="outing">
      <label>
        Départ{' '}
        <select value={outing.day} onChange={(e) => onChange({ ...outing, day: Number(e.target.value) })}>
          {[0, 1, 2, 3].map((n) => (
            <option key={n} value={n}>
              {label(n)}
            </option>
          ))}
        </select>
      </label>
      <label>
        à{' '}
        <select value={outing.hour} onChange={(e) => onChange({ ...outing, hour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, h) => (
            <option key={h} value={h}>
              {h} h
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

const names = (s: number[]) => s.map((i) => SECTORS[i]).join(', ')

function WindSummary({ weather: w, loading, retry }: { weather: Async<Weather>; loading: Loading | null; retry(): void }) {
  if (w.state === 'error')
    return (
      <p className="problem">
        ⚠ Vent des 3 derniers jours indisponible : l'effet du vent n'est pas pris en compte.{' '}
        <button className="link" onClick={retry}>
          Réessayer
        </button>
      </p>
    )
  if (w.state !== 'ok' || !loading) return <p>Analyse du vent…</p>
  return (
    <p>
      {loading.missing > 0 && <b>⚠ Vent inconnu pendant {loading.missing} h. </b>}
      {loading.sectors.length ? (
        <>
          <b>Accumulations probables en versants {names(loading.sectors)}</b> : {loading.windy} h de vent à plus de{' '}
          {TRANSPORT} km/h
        </>
      ) : (
        <>Pas de transport de neige marqué selon le modèle : {loading.windy} h de vent à plus de {TRANSPORT} km/h</>
      )}{' '}
      vers {metres(w.value.wind.altitude)} m dans les 72 h avant le départ (maximum {Math.round(loading.max)} km/h,{' '}
      {Math.round(loading.snow)} cm de neige prévus par le modèle au point haut).
    </p>
  )
}

export function Vigilance(props: {
  samples: Sample[]
  exposures: Async<Exposure[]>
  passages: Passage[]
  weather: Async<Weather>
  loading: Loading | null
  onRetry(): void
  onRetryWeather(): void
  onPick(p: Passage): void
}) {
  const { samples, exposures: e } = props
  if (samples.length < 2) return <p className="empty">Trace un itinéraire pour l'analyser.</p>
  if (e.state === 'error')
    return (
      <p className="problem">
        {e.error instanceof TooLong ? (
          <>⚠ Trace trop longue pour cette analyse. Découpe-la en plusieurs sorties.</>
        ) : (
          <>
            ⚠ Le relief n'a pas pu être chargé : <b>aucune analyse n'a été faite</b>.{' '}
            <button className="link" onClick={props.onRetry}>
              Réessayer
            </button>
          </>
        )}
      </p>
    )
  if (e.state !== 'ok') return <p className="empty">Analyse du relief…</p>
  const steep = lengthWhere(samples, e.value, (x) => (x.slope ?? 0) >= STEEP)
  const above = lengthWhere(samples, e.value, (x) => x.above > 0)
  const unknown = lengthWhere(samples, e.value, (x) => x.partial)
  return (
    <div className="vigilance">
      <p>
        <b>{km(steep)} km</b> dans des pentes de 30° ou plus ·{' '}
        <b>{km(above)} km</b> sous des pentes raides <span className="key-above">(en blanc sur la carte si le terrain traversé est à moins de 30°)</span>
      </p>
      {unknown > 0 && (
        <p className="problem">⚠ Relief en partie inconnu sur {km(unknown)} km (frontière ?) : analyse incomplète.</p>
      )}
      <WindSummary weather={props.weather} loading={props.loading} retry={props.onRetryWeather} />
      {props.passages.length > 0 ? (
        <ol>
          {props.passages.map((p) => (
            <li key={p.from}>
              <button onClick={() => props.onPick(p)}>
                <i className={`mark c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'}`} />
                <span>
                  <b>
                    km {km(samples[p.from].d)}
                    {p.to > p.from && ` à ${km(samples[p.to].d)}`}
                  </b>
                  {p.low !== null && ` · ${metres(p.low)}–${metres(p.high!)} m`}
                  <br />
                  {p.kind === 'steep' ? `Pente jusqu'à ${Math.round(p.slope)}°` : 'Dominé par une pente raide'}
                  {p.aspects.length > 0 && `, versant ${names(p.aspects)}`}
                  {p.wind && <b> (sous le vent)</b>}
                  {p.kind === 'steep' && p.above && ' · pente raide au-dessus'}
                  {p.windAbove && <b> (sous le vent)</b>}
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p>Aucun passage signalé par ces critères, ce qui ne veut pas dire que l'itinéraire est sûr.</p>
      )}
      <p className="caveat">
        Aide à la préparation, pas un avis de sécurité. Le manteau neigeux, les pentes de moins de 30°, les très grandes
        avalanches et le vent local ne sont pas évalués. Le bulletin avalanche n'est pas encore intégré :{' '}
        <a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noreferrer">
          lis-le sur Météo-France
        </a>
        .
      </p>
    </div>
  )
}

export function WeatherTable({ weather: w, outing, low, high, onRetry }: {
  weather: Async<Weather>
  outing: Outing
  low: Place | null
  high: Place | null
  onRetry(): void
}) {
  if (!low || !high) return <p className="empty">La météo s'affiche dès que la trace et ses altitudes sont connues.</p>
  if (w.state === 'error')
    return (
      <p className="problem">
        ⚠ Météo indisponible.{' '}
        <button className="link" onClick={onRetry}>
          Réessayer
        </button>
      </p>
    )
  if (w.state !== 'ok') return <p className="empty">Chargement de la météo…</p>
  const d = w.value
  const start = startIndex(d, outing)
  if (start < 0) return <p className="problem">⚠ Pas de prévision pour cette heure.</p>
  const hours = Array.from({ length: 12 }, (_, i) => start + i).filter((i) => i < d.time.length)
  const num = (v: number | null | undefined, digits = 0) =>
    v == null ? '?' : v.toLocaleString('fr-FR', { maximumFractionDigits: digits })
  const rows: [string, (i: number) => ReactNode][] = [
    ['Ciel au point haut', (i) => {
      if (d.high.code[i] == null) return '?'
      const [icon, label] = sky(d.high.code[i])
      return <span role="img" aria-label={label} title={label}>{icon}</span>
    }],
    [`Température à ${metres(low.ele)} m (°C)`, (i) => num(d.low.temperature[i])],
    [`Température à ${metres(high.ele)} m (°C)`, (i) => num(d.high.temperature[i])],
    [`Vent vers ${metres(d.wind.altitude)} m (km/h)`, (i) => {
      const from = d.wind.direction[i]
      if (from == null) return '?'
      return (
        <>
          <span className="arrow" style={{ rotate: `${from + 180}deg` }} aria-hidden>↑</span>
          {num(d.wind.speed[i])} <small>{SECTORS[sector(from)]}</small>
        </>
      )
    }],
    ['Rafales près du sol (km/h)', (i) => num(d.high.gusts[i])],
    ['Neige au point haut (cm)', (i) => num(d.high.snowfall[i], 1)],
    ['Précipitations au point bas (mm)', (i) => num(d.low.precipitation[i], 1)],
    ['Isotherme 0 °C (m)', (i) => (d.freezing[i] == null ? '?' : metres(Math.round(d.freezing[i]! / 50) * 50))],
  ]
  return (
    <>
      <div className="scroll" tabIndex={0} role="region" aria-label="Météo heure par heure">
        <table>
          <thead>
            <tr>
              <th scope="col">Heure</th>
              {hours.map((i) => (
                <th key={i} scope="col">{Number(d.time[i].slice(11, 13))} h</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, cell]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                {hours.map((i) => <td key={i}>{cell(i)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="caveat">
        La direction du vent est celle d'où il vient ; la flèche montre où il va. Données{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>, modèles Météo-France
        (isotherme : autre modèle). Le vent réel sur une crête peut être bien plus fort.
      </p>
    </>
  )
}
