import { fetchReports, type Report } from './reports'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fetchAvalanches, type Store } from './avalanches'
import { knownAt } from './clpa'
import { fetchQuiet, type Zone } from './quiet'
import { fetchMassifs, type MassifArea } from './massifs'
import { fetchCaves, type Lieu } from './lieux'
import { fetchWebcams, type Webcam } from './webcams'
import { fetchBulletin, locate, type Answer } from './bra'
import { inDays, LAST_FORECAST } from './season'
import { analyse, type Exposure } from './terrain'
import { outlook, weather, type Outlook, type Place, type Weather } from './weather'

export type Async<T> = { state: 'idle' | 'loading' } | { state: 'error'; error: unknown } | { state: 'ok'; value: T }

/** Toujours les mêmes objets : un nouveau à chaque rendu ferait tout recalculer, et redessiner le relief en 3D. */
const IDLE = { state: 'idle' } as const
const LOADING = { state: 'loading' } as const

/** Lance `run` quand `key` change ; un résultat périmé n'est jamais affiché avec une autre clé. */
function useAsync<T>(key: unknown, active: boolean, run: (signal: AbortSignal) => Promise<T>): [Async<T>, () => void] {
  const [result, setResult] = useState<{ key: unknown; value: Async<T> }>({ key: null, value: IDLE })
  const [attempt, setAttempt] = useState(0)
  const done = result.key === key && result.value.state === 'ok'
  useEffect(() => {
    if (!active || done) return
    const abort = new AbortController()
    setResult({ key, value: LOADING })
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
  const value: Async<T> = result.key === key ? result.value : active ? LOADING : IDLE
  return [value, () => setAttempt((n) => n + 1)]
}

export const useExposures = (line: { lon: number; lat: number }[], active: boolean) =>
  useAsync<Exposure[]>(line, active && line.length > 1, async (signal) => {
    // Laisse finir le geste en cours avant de charger le relief.
    await new Promise((r) => setTimeout(r, 600))
    signal.throwIfAborted()
    return analyse(line, signal)
  })

export function useWeather(low: Place | null, high: Place | null, active: boolean) {
  const key = low && high ? JSON.stringify([low, high]) : null
  return useAsync<Weather>(key, active && key !== null, () => weather(low!, high!))
}

export const useOutlook = (low: Place | null, high: Place | null) =>
  useAsync<Outlook>(low && high ? JSON.stringify([low, high]) : null, low !== null && high !== null, () => outlook(low!, high!))

export type Avalanche = { each: (number | null)[]; answers: Answer[] }
export function useAvalanche(line: { lon: number; lat: number }[], active: boolean): [Async<Avalanche>, () => void] {
  const on = active && line.length > 1
  const [where, retryWhere] = useAsync(line, on, () => locate(line))
  const [round, setRound] = useState(0)
  const massifs = where.state === 'ok' ? where.value.massifs : []
  // Renouvelé toutes les 30 min : le bulletin du lendemain paraît dans l'après-midi.
  const key = where.state === 'ok' ? JSON.stringify([massifs, round, Math.floor(Date.now() / 1800_000)]) : null
  const [answers] = useAsync(key, on && key !== null, (signal) => Promise.all(massifs.map((m) => fetchBulletin(m, signal))))
  const retry = () => (where.state === 'error' ? retryWhere() : setRound(round + 1))
  // Même objet tant que rien ne change : les calculs qui en dépendent ne doivent pas repartir à chaque rendu.
  const state = where.state === 'ok' ? answers.state : where.state
  const value = useMemo<Async<Avalanche>>(() => {
    if (where.state !== 'ok') return where
    return answers.state === 'ok' ? { state: 'ok', value: { each: where.value.each, answers: answers.value } } : answers
  }, [where.state === 'ok' && where.value, answers.state === 'ok' && answers.value, state])
  return [value, retry]
}

export const useSeen = (active: boolean) => useAsync<Store>('avalanches', active, fetchAvalanches)

/** Signalements des utilisateurs, relus toutes les dix minutes et quand `round` change. */
export const useReports = (round: number) => useAsync<Report[]>(`${round}-${Math.floor(Date.now() / 600_000)}`, true, fetchReports)

export const useWebcams = (active: boolean) => useAsync<Webcam[]>('webcams', active, fetchWebcams)
export const useCaves = (active: boolean) => useAsync<Lieu[]>('caves', active, fetchCaves)
export const useMassifs = (active: boolean) => useAsync<MassifArea[]>('massifs', active, fetchMassifs)
export const useQuiet = (active: boolean) => useAsync<Zone[]>('quiet', active, fetchQuiet)
/** Points de la trace situés dans une zone d'avalanche connue. */
export const useKnownZones = (line: { lon: number; lat: number }[], active: boolean) =>
  useAsync<boolean[]>(line, active && line.length > 1, async (signal) => {
    await new Promise((r) => setTimeout(r, 600))
    signal.throwIfAborted()
    return knownAt(line)
  })

/** `day` : jours à partir d'aujourd'hui. */
export type Outing = { day: number; hour: number }
/** Aujourd'hui avant midi, sinon demain. */
export function nextOuting(): Outing {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Paris' }))
  return { day: hour < 12 ? 0 : 1, hour: 8 }
}
/** Départ en heure locale, AAAA-MM-JJTHH:MM. */
export const startTime = (o: Outing) =>
  `${inDays(o.day)}T${String(o.hour).padStart(2, '0')}:00`
/** Indice de l'heure de départ dans les séries météo (elles commencent 3 jours avant aujourd'hui). */
export function startIndex(w: Weather, o: Outing): number {
  if (o.day > LAST_FORECAST) return -1
  const day = [...new Set(w.time.map((t) => t.slice(0, 10)))][o.day + 3]
  return w.time.indexOf(`${day}T${String(o.hour).padStart(2, '0')}:00`)
}

/** Garde le dernier résultat affiché pendant qu'un nouveau se charge. */
export function useSticky<T>(value: Async<T>): Async<T> {
  const kept = useRef<Async<T> | null>(null)
  if (value.state === 'ok') kept.current = value
  return value.state === 'loading' && kept.current ? kept.current : value
}
