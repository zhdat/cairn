import { useEffect, useMemo, useState } from 'react'
import { totals, type Analysis, type Totals } from './analysis'
import { covers, rate, riskBetween } from './bra'
import { startIndex, startTime, useAvalanche, useExposures, useKnownZones, useWeather, type Outing } from './Conditions'
import { decisions } from './decision'
import type { densify, LonLat, Sample } from './geo'
import { judgedLines, passages, type Passage } from './hazard'
import { applies, locateKeys, placeOf, propose, type Marked } from './keyPoints'
import { judgeAll, type Settings } from './method'
import { pointRisks } from './odds'
import { dangers, meetings, withReports, type Report } from './reports'
import { summarize } from './summary'
import { TooLong } from './terrain'
import { onFoot, rings, typical } from './typical'
import { windLoading } from './weather'

const NO_PASSAGES: Passage[] = []

const NOTHING: never[] = []

/** Tout ce qu'on sait du risque le long de la trace : relief, bulletin, vent, signalements, et ce qu'en dit la méthode choisie. */
export function useAnalysis({ line, samples, settled, routing, outing, settings, allReports, marked, snowy, wantsWeather, wantsBulletin }: {
  line: ReturnType<typeof densify>
  samples: Sample[]
  /** Les altitudes de cette trace sont arrivées, ou ont échoué. */
  settled: boolean
  routing: boolean
  outing: Outing
  settings: Settings
  allReports: Report[]
  marked: Marked | null
  /** La neige est possible, et la sortie assez proche pour un bulletin. */
  snowy: boolean
  wantsWeather: boolean
  wantsBulletin: boolean
}) {
  const start = startTime(outing)
  // Météo au point bas et au point haut
  const ends = useMemo(() => {
    const known = samples.flatMap((s) => (s.ele === null ? [] : [{ lon: s.lon, lat: s.lat, ele: s.ele }]))
    if (known.length < 2) return { low: null, high: null }
    return { low: known.reduce((a, b) => (b.ele < a.ele ? b : a)), high: known.reduce((a, b) => (b.ele > a.ele ? b : a)) }
  }, [samples])
  const [forecast, retryForecast] = useWeather(ends.low, ends.high, wantsWeather)
  const loading = useMemo(() => {
    if (forecast.state !== 'ok') return null
    const start = startIndex(forecast.value, outing)
    return start < 0 ? null : windLoading(forecast.value, start)
  }, [forecast, outing])
  const [exposures, retryExposures] = useExposures(line, snowy && !routing)
  const [zones] = useKnownZones(line, snowy && !routing)
  const ground = useMemo(() => {
    // En passant du ski au vélo, le terrain déjà chargé reste là : ses repères parlent d'avalanche, ils ne doivent plus se voir.
    if (!snowy || exposures.state !== 'ok') return { rings: [], walks: [] }
    const grades = exposures.value.map((e, i) => typical(e, zones.state === 'ok' && zones.value[i]))
    return { rings: rings(samples, grades, exposures.value.map((e) => e.slope ?? 0)), walks: onFoot(samples, exposures.value) }
  }, [snowy, exposures, zones, samples])
  const found = useMemo(
    () => (exposures.state === 'ok' ? passages(samples, exposures.value, loading?.sectors ?? []) : []),
    [samples, exposures, loading],
  )
  const [avalanche, retryAvalanche] = useAvalanche(line, wantsBulletin)
  const met = useMemo(() => (line.length > 1 ? meetings(line, allReports, start) : NOTHING), [line, allReports, start])
  // Un bulletin qui ne couvre pas la sortie n'est appliqué nulle part.
  const bulletins = useMemo(() => {
    const answers = avalanche.state === 'ok' ? avalanche.value.answers : []
    return new Map(answers.flatMap((a) => ('bulletin' in a && covers(a.bulletin, start) === 'yes' ? [[a.id, a.bulletin]] : [])))
  }, [avalanche, start])
  const ratings = useMemo(() => {
    if (avalanche.state !== 'ok' || exposures.state !== 'ok') return null
    return found.map((p) => rate(p, samples, exposures.value, avalanche.value.each, bulletins))
  }, [avalanche, exposures, found, samples, bulletins])
  const verdicts = useMemo(() => {
    // Les altitudes décident de la tranche du bulletin : on les attend. En cas d'échec, le niveau le plus haut s'applique.
    if (exposures.state !== 'ok' || !settled) return null
    if (settings.level === null && avalanche.state !== 'ok' && avalanche.state !== 'error') return null
    return withReports(judgeAll(samples, exposures.value, avalanche.state === 'ok' ? avalanche.value.each : null, bulletins, settings), met)
  }, [avalanche, exposures, samples, settled, bulletins, settings, met])
  const risks = useMemo(
    () => (verdicts && exposures.state === 'ok' ? pointRisks(samples, exposures.value, avalanche.state === 'ok' ? avalanche.value.each : null, bulletins, settings) : null),
    [avalanche, exposures, samples, verdicts, bulletins, settings],
  )
  // Comme les verdicts, on attend les altitudes et le bulletin.
  const places = useMemo(
    () =>
      verdicts && exposures.state === 'ok'
        ? samples.map((p, i) => placeOf(p.ele, exposures.value[i], bulletins.get((avalanche.state === 'ok' ? avalanche.value.each[i] : null) ?? -1), settings.level))
        : null,
    [avalanche, exposures, samples, verdicts, bulletins, settings.level],
  )
  const keyPoints = useMemo(() => {
    if (!places || exposures.state !== 'ok') return null
    const own = marked && applies(marked, samples)
    const list = own ? marked.keys : propose(samples, exposures.value, places)
    return { own: !!own, list, located: locateKeys(list, samples) }
  }, [marked, samples, exposures, places])
  const rose = useMemo(() => [...new Set([...bulletins.values()].flatMap((b) => b.rose))].sort(), [bulletins])
  const levels = useMemo(() => {
    if (settings.level !== null) return [settings.level]
    if (avalanche.state !== 'ok') return []
    const all = samples.map((p, i) => {
      const b = bulletins.get(avalanche.value.each[i] ?? -1)
      return b ? riskBetween(b, p.ele, p.ele) : null
    })
    return [...new Set(all)].filter((l) => l !== null).sort()
  }, [avalanche, bulletins, samples, settings.level])
  // La dernière analyse reste lisible, marquée comme périmée, pendant qu'on ajuste la trace.
  const fresh = useMemo<Analysis | null>(
    () => (exposures.state === 'ok' ? { line, samples, exposures: exposures.value, passages: found, ratings, verdicts, risks, ...ground, zones: zones.state === 'ok' ? true : zones.state === 'error' ? false : null } : null),
    [exposures, line, samples, found, ratings, verdicts, risks, ground, zones],
  )
  const decided = useMemo(() => (fresh && !routing ? decisions(samples, fresh.exposures, fresh.passages, fresh.verdicts) : []), [fresh, routing, samples])
  const [kept, setKept] = useState<{ now: Analysis; before: Totals | null } | null>(null)
  useEffect(() => {
    if (fresh) setKept((k) => ({ now: fresh, before: !k ? null : k.now.line === fresh.line ? k.before : totals(k.now) }))
  }, [fresh])
  const uncovered =
    avalanche.state === 'ok' && avalanche.value.answers.some((a) => 'bulletin' in a && covers(a.bulletin, start) !== 'yes')
  const judged = useMemo(() => (verdicts && snowy ? judgedLines(line, verdicts) : []), [verdicts, line, snowy])

  const ringed = useMemo(() => ground.rings.map((r) => ({ at: [line[r.i].lon, line[r.i].lat] as LonLat, grade: r.grade })), [ground, line])
  const walked = useMemo(() => ground.walks.map((w) => line.slice(w.from, w.to + 1).map((q): LonLat => [q.lon, q.lat])), [ground, line])
  const summary = useMemo(() => {
    const state =
      exposures.state === 'ok' ? { exposures: exposures.value, verdicts }
      : exposures.state === 'error' ? (exposures.error instanceof TooLong ? 'too-long' : 'error')
      : 'loading'
    return summarize(samples, state, settings.method, ground.rings.filter((r) => r.grade >= 2).length, dangers(met))
  }, [samples, exposures, verdicts, settings.method, ground, met])
  const bands = (snowy && fresh?.passages) || NO_PASSAGES
  return {
    ends, forecast, retryForecast, loading, exposures, retryExposures, avalanche, retryAvalanche, uncovered,
    found, met, bulletins, places, keyPoints, rose, levels, fresh, decided, judged, ringed, walked, summary, bands,
    /** Dernière analyse connue, et les totaux d'avant la modification en cours. */
    kept, forgetKept: () => setKept(null),
  }
}
