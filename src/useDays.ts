import { useMemo } from 'react'
import type { Answer } from './bra'
import { useOutlook } from './Conditions'
import { DAYS, facts, riskOn } from './days'
import type { Sample } from './geo'
import { schedule } from './schedule'
import { avalancheSeason, inDays } from './season'
import { SPORTS, type Sport } from './sport'

/** Les prochains jours pour cette trace, à la même heure de départ : météo, horaire et risque annoncé. */
export function useDays({ line, sport, back, hour, each, answers }: { line: Sample[]; sport: Sport; back?: string | null; hour: number; each: (number | null)[]; answers: Answer[] }) {
  const ends = useMemo(() => {
    const known = line.flatMap(({ lon, lat, ele }) => (ele === null ? [] : [{ lon, lat, ele }]))
    if (known.length < 2) return { low: null, high: null }
    return { low: known.reduce((a, b) => (b.ele < a.ele ? b : a)), high: known.reduce((a, b) => (b.ele > a.ele ? b : a)) }
  }, [line])
  const [forecast, retry] = useOutlook(ends.low, ends.high)
  const w = forecast.state === 'ok' ? forecast.value : null
  const days = useMemo(() => {
    if (!w) return []
    return Array.from({ length: DAYS }, (_, day) => {
      const start = `${inDays(day)}T${String(hour).padStart(2, '0')}:00`
      const plan = schedule(line, sport, start, back)
      return {
        day, start, plan,
        f: facts(w, start, plan ? (plan.end - plan.begin) / 3600_000 : 8),
        snowy: SPORTS[sport].snow && (sport === 'ski' || avalancheSeason(start, ends.high?.ele ?? null)),
        risk: riskOn(start, line, each, answers),
      }
    })
  }, [w, line, sport, back, hour, each, answers, ends])
  return { days, state: forecast.state, retry, high: ends.high }
}
