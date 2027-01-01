import { useEffect, useMemo, useState } from 'react'
import { climb, type densify, type Sample } from './geo'
import { elevations } from './ign'

type Line = ReturnType<typeof densify>

/** Altitudes de la trace et ce qu'on en tire. Chaque résultat reste lié aux points qui l'ont demandé. */
export function useAltitudes(line: Line) {
  const [relief, setRelief] = useState<{ line: Line | null; ele: (number | null)[] | null }>({ line: null, ele: null })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (line.length < 2) return
    const abort = new AbortController()
    const t = setTimeout(async () => {
      try {
        setRelief({ line, ele: await elevations(line, abort.signal) })
      } catch (e) {
        if (abort.signal.aborted) return
        console.error(e)
        setRelief({ line, ele: null })
      }
    }, 350)
    return () => {
      clearTimeout(t)
      abort.abort()
    }
  }, [line, retry])
  const settled = relief.line === line
  const failed = settled && relief.ele === null && line.length > 1
  const samples = useMemo<Sample[]>(
    () => line.map((s, i) => ({ ...s, ele: settled ? (relief.ele?.[i] ?? null) : null })),
    [line, settled, relief],
  )
  const stats = useMemo(() => {
    const known = samples.flatMap((s) => (s.ele === null ? [] : [s.ele]))
    return {
      distance: samples.at(-1)?.d ?? 0,
      ...climb(known),
      max: known.length ? known.reduce((a, b) => Math.max(a, b)) : null,
      gaps: known.length > 0 && known.length < samples.length,
      ready: known.length > 1,
    }
  }, [samples])
  return { samples, stats, settled, failed, retry: () => setRetry((n) => n + 1) }
}
