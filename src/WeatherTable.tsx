import { memo, type ReactNode } from 'react'
import { startIndex, type Async, type Outing } from './Conditions'
import { metres } from './Profile'
import { Retry } from './Retry'
import { LAST_FORECAST } from './season'
import { sector, SECTORS } from './terrain'
import { sky, type Place, type Weather } from './weather'

export const WeatherTable = memo(function WeatherTable({ weather: w, outing, low, high, onRetry }: {
  weather: Async<Weather>
  outing: Outing
  low: Place | null
  high: Place | null
  onRetry(): void
}) {
  if (!low || !high) return <p className="empty">Trace un itinéraire : la météo du point bas et du point haut s'affichera ici.</p>
  if (outing.day > LAST_FORECAST) return <p className="empty">Pas encore de prévision pour cette date : reviens {LAST_FORECAST} jours avant le départ.</p>
  if (w.state === 'error')
    return (
      <p className="problem">
        Météo indisponible. <Retry onClick={onRetry} />
      </p>
    )
  if (w.state !== 'ok') return <p className="wait">Chargement de la météo…</p>
  const d = w.value
  const start = startIndex(d, outing)
  if (start < 0) return <p className="problem">Pas de prévision pour cette heure.</p>
  const hours = Array.from({ length: 12 }, (_, i) => start + i).filter((i) => i < d.time.length)
  const num = (v: number | null | undefined, digits = 0) =>
    v == null ? '?' : (Math.round(v * 10 ** digits) / 10 ** digits + 0).toLocaleString('fr-FR', { maximumFractionDigits: digits })
  const cols: [string, ReactNode, (i: number) => ReactNode][] = [
    ['Ciel au point haut', 'Ciel', (i) => {
      if (d.high.code[i] == null) return '?'
      const [icon, label] = sky(d.high.code[i])
      return <span role="img" aria-label={label} title={label} className="sky">{icon}</span>
    }],
    [`Température au point haut, ${metres(high.ele)} m`, <>Haut<small>°C</small></>, (i) => num(d.high.temperature[i])],
    [`Température au point bas, ${metres(low.ele)} m`, <>Bas<small>°C</small></>, (i) => num(d.low.temperature[i])],
    [`Vent vers ${metres(d.wind.altitude)} m`, <>Vent<small>km/h</small></>, (i) => {
      const from = d.wind.direction[i]
      if (from == null) return '?'
      return (
        <span title={`Vient du ${SECTORS[sector(from)]}`}>
          <span className="arrow" style={{ rotate: `${from + 180}deg` }} aria-hidden>↑</span>
          {num(d.wind.speed[i])}
        </span>
      )
    }],
    ['Rafales près du sol', <>Rafales<small>km/h</small></>, (i) => num(d.high.gusts[i])],
    ['Neige au point haut', <>Neige<small>cm</small></>, (i) => num(d.high.snowfall[i], 1)],
    ['Précipitations au point bas', <>Pluie<small>mm</small></>, (i) => num(d.low.precipitation[i], 1)],
  ]
  const iso = hours.flatMap((i) => (d.freezing[i] == null ? [] : [d.freezing[i]!]))
  const round = (v: number) => metres(Math.round(v / 50) * 50)
  return (
    <>
      <p>
        Point haut {metres(high.ele)} m, point bas {metres(low.ele)} m.{' '}
        {iso.length ? `Isotherme 0 °C entre ${round(Math.min(...iso))} et ${round(Math.max(...iso))} m.` : 'Isotherme 0 °C inconnu.'}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Heure</th>
            {cols.map(([title, head]) => (
              <th key={title} scope="col" title={title}>{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hours.map((i) => (
            <tr key={i}>
              <th scope="row">{Number(d.time[i].slice(11, 13))} h</th>
              {cols.map(([title, , cell]) => <td key={title}>{cell(i)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="caveat">
        Vent vers {metres(d.wind.altitude)} m, la flèche montre où il va. Données{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>, modèles Météo-France (isotherme :
        autre modèle). Sur une crête, le vent réel peut être bien plus fort.
      </p>
    </>
  )
})
