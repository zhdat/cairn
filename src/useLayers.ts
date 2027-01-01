import { useEffect, useMemo, useState } from 'react'
import type { Avalanche } from './avalanches'
import { useCaves, useMassifs, useSeen, useWebcams } from './Conditions'
import type { LonLat } from './geo'
import type { Base, PastState } from './mapProps'
import { useParcours, type Bounds } from './parcours'
import { SPORTS, type Sport } from './sport'
import { useClosed } from './useClosed'
import { useTraces } from './useTraces'

const NONE: Avalanche[] = []
export type View = { center: LonLat; zoom: number; bounds: Bounds }

/** Calques choisis et leurs données. */
export function useLayers(sport: Sport, view: View | null) {
  /** Course et vélo : les calques d'hiver et d'avalanche sont masqués, et reviennent avec un sport de neige. */
  const alpine = SPORTS[sport].snow
  const [base, setBase] = useState<Base>('plan')
  const [slopes, setSlopes] = useState(alpine ? 0.5 : 0)
  const [slopeLoading, setSlopeLoading] = useState(true)
  // Annoncé seulement si ça dure : à chaque mouvement de carte, le mot clignoterait.
  const [slopeWait, setSlopeWait] = useState(false)
  useEffect(() => {
    if (!slopeLoading) return setSlopeWait(false)
    const t = setTimeout(() => setSlopeWait(true), 600)
    return () => clearTimeout(t)
  }, [slopeLoading])
  const [slopeError, setSlopeError] = useState(false)
  const [knownOn, setKnown] = useState(false)
  const known = knownOn && alpine
  const [trails, setTrails] = useState(false)
  const [rides, setRides] = useState(false)
  const paths = useParcours(trails, rides, view)
  const traces = useTraces(known, view)
  const [barred, setBarred] = useState(true)
  const closed = useClosed(barred, view)
  const [pastOn, setPast] = useState(false)
  const past = pastOn && alpine
  const [pastState, setPastState] = useState<PastState>('loading')
  const [seenOn, setSeen] = useState(false)
  const seen = seenOn && alpine
  const [reports, retryReports] = useSeen(seen)
  const reported = useMemo(() => (seen && reports.state === 'ok' ? reports.value.avalanches : NONE), [seen, reports])
  /** Calque des signalements des utilisateurs. */
  const [told, setTold] = useState(true)
  const [dangerOn, setDanger] = useState(false)
  const danger = dangerOn && alpine
  const [dangerState, setDangerState] = useState<PastState>('loading')
  const [cams, setCams] = useState(false)
  const [webcams, retryWebcams] = useWebcams(cams)
  const [holes, setHoles] = useState(false)
  const [caves, retryCaves] = useCaves(holes)
  const [calm, setCalm] = useState(false)
  const [ranges, setRanges] = useState(false)
  const [massifs, retryMassifs] = useMassifs(ranges)
  return {
    alpine, base, setBase,
    slopes, setSlopes, slopeWait, setSlopeLoading, slopeError, setSlopeError,
    known, setKnown, traces, trails, setTrails, rides, setRides, paths,
    barred, setBarred, closed, past, setPast, pastState, setPastState,
    seen, setSeen, reports, retryReports, reported, told, setTold,
    dangerOn, danger, setDanger, dangerState, setDangerState,
    cams, setCams, webcams, retryWebcams, holes, setHoles, caves, retryCaves, calm, setCalm,
    ranges, setRanges, massifs, retryMassifs,
  }
}
export type Layers = ReturnType<typeof useLayers>
