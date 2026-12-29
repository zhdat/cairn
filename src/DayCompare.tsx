import { useMemo } from 'react'
import type { Answer } from './bra'
import { useOutlook, type Outing } from './Conditions'
import { DAYS, facts, HARSH, riskOn } from './days'
import type { Sample } from './geo'
import { metres } from './Profile'
import { clock, schedule } from './schedule'
import { avalancheSeason, inDays, LAST_FORECAST } from './season'
import { SPORTS, type Sport } from './sport'
import { sky } from './weather'

const near = (v: number, step: number) => metres(Math.round(v / step) * step)

/** Les sept prochains jours côte à côte, à la même heure de départ. */
export function DayCompare({ line, sport, back, outing, each, answers, onPick }: {
  line: Sample[]
  sport: Sport
  back?: string | null
  outing: Outing
  each: (number | null)[]
  answers: Answer[]
  onPick(o: Outing): void
}) {
  const ends = useMemo(() => {
    const known = line.flatMap(({ lon, lat, ele }) => (ele === null ? [] : [{ lon, lat, ele }]))
    if (known.length < 2) return { low: null, high: null }
    return { low: known.reduce((a, b) => (b.ele < a.ele ? b : a)), high: known.reduce((a, b) => (b.ele > a.ele ? b : a)) }
  }, [line])
  const [sevenDays, retry] = useOutlook(ends.low, ends.high)
  const w = sevenDays.state === 'ok' ? sevenDays.value : null
  const days = useMemo(() => {
    if (!w) return []
    return Array.from({ length: DAYS }, (_, day) => {
      const start = `${inDays(day)}T${String(outing.hour).padStart(2, '0')}:00`
      const plan = schedule(line, sport, start, back)
      return {
        day, start, plan,
        f: facts(w, start, plan ? (plan.end - plan.begin) / 3600_000 : 8),
        snowy: SPORTS[sport].snow && (sport === 'ski' || avalancheSeason(start, ends.high?.ele ?? null)),
        risk: riskOn(start, line, each, answers),
      }
    })
  }, [w, line, sport, back, outing.hour, each, answers, ends])
  if (!ends.high) return null
  return (
    <section className="days">
      <h3>Quel jour partir ?</h3>
      {sevenDays.state === 'error' ? <p className="problem">Prévisions indisponibles. <button className="link" onClick={retry}>Réessayer</button></p>
        : !w ? <p className="wait">Chargement des prévisions…</p>
        : (
          <ol>
            {days.map(({ day, start, plan, f, risk, snowy }) => {
              const bad = (on: boolean, text: string) => (on ? <b>{text}</b> : text)
              const [icon, label] = f?.code == null ? ['?', 'Ciel inconnu'] : sky(f.code)
              const spare = plan?.dusk == null ? null : plan.dusk - plan.end
              const parts = f ? [
                f.wind === null || f.gusts === null ? 'vent inconnu' : bad(f.wind >= HARSH.wind || f.gusts >= HARSH.gusts, `vent ${near(f.wind, 5)}, rafales ${near(f.gusts, 5)} km/h`),
                f.freezing ? `0 °C ${near(f.freezing[0], 100) === near(f.freezing[1], 100) ? 'à' : `de ${near(f.freezing[0], 100)} à`} ${near(f.freezing[1], 100)} m` : '0 °C : altitude inconnue',
                f.rain === null ? 'pluie inconnue' : f.rain >= 0.2 && bad(f.rain >= HARSH.rain, `${near(Math.max(1, f.rain), 1)} mm de précipitations en bas`),
                f.snow === null ? 'neige inconnue' : f.snow >= 0.5 && `${near(f.snow, 1)} cm de neige pendant la sortie`,
                snowy && (f.fresh === null ? 'neige récente inconnue' : f.fresh >= 1 && bad(f.fresh >= HARSH.fresh, `${near(f.fresh, 1)} cm les 3 jours d'avant`)),
              ].filter(Boolean) : ['pas de prévision']
              return (
                <li key={day}>
                  <button aria-pressed={day === outing.day} onClick={() => onPick({ ...outing, day })}>
                    <span className="day">
                      <b>{new Date(`${start.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'UTC' })}</b>
                      <span role="img" aria-label={label} title={label} className="sky">{icon}</span>
                      {day > LAST_FORECAST && <small>tendance</small>}
                      {snowy && (risk ? <em className={`l${risk.level}`}>Risque {risk.level}{risk.trend && ' annoncé'}</em> : <em>Risque inconnu</em>)}
                    </span>
                    <small>
                      {parts.map((p, i) => <span key={i}>{i > 0 && ' · '}{p}</span>)}
                      {spare !== null && <> · {bad(spare < 3600_000, spare < 0 ? `retour après la nuit (${clock(plan!.dusk!)})` : `nuit à ${clock(plan!.dusk!)}, retour vers ${clock(plan!.end)}`)}</>}
                    </small>
                  </button>
                </li>
              )
            })}
          </ol>
        )}
      <p className="caveat">
        Le pire des heures de sortie, au point haut, pour un départ à {outing.hour} h.{' '}
        {days.some((d) => d.snowy) && 'Le bulletin avalanche ne couvre qu\'un jour ou deux : au-delà, le risque est inconnu, pas faible. Le beau temps ne dit rien de la neige. '}
        Prévisions Open-Meteo, autre modèle que l'heure par heure : les chiffres peuvent différer.
      </p>
    </section>
  )
}
