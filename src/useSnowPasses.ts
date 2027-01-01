import { useEffect, useState } from 'react'
import type { LonLat } from './geo'
import { best, passes, type Pass } from './snow'

/** Dates des images satellites au centre de la carte, et celle qu'on montre. */
export function useSnowPasses(on: boolean, center: LonLat | undefined) {
  const [found, setFound] = useState<Pass[] | 'error' | null>(null)
  const [picked, setPicked] = useState<string | null>(null)
  const [lon, lat] = center?.map((v) => Math.round(v * 20) / 20) ?? []
  useEffect(() => {
    if (!on || lon === undefined || lat === undefined) return
    const abort = new AbortController()
    const t = setTimeout(async () => {
      try {
        setFound(await passes([lon, lat], abort.signal))
      } catch (e) {
        if (abort.signal.aborted) return
        console.error(e)
        setFound('error')
      }
    }, 300)
    return () => {
      clearTimeout(t)
      abort.abort()
    }
  }, [on, lon, lat])
  const days = Array.isArray(found) ? found : []
  // Une date choisie ailleurs ne vaut que si le satellite est aussi passé ici ce jour-là.
  const advised = best(days, Date.now())
  const day = days.some((p) => p.day === picked) ? picked : advised
  const at = days.findIndex((p) => p.day === day)
  return {
    state: found === null ? 'loading' as const : found === 'error' ? 'error' as const : 'ok' as const,
    /** Jour montré ; null s'il n'y en a pas. */
    day,
    pass: days[at] as Pass | undefined,
    advised: day === advised,
    /** Passage d'avant et d'après, quand il y en a un. */
    older: at < 0 ? undefined : days[at + 1]?.day,
    newer: at < 0 ? undefined : days[at - 1]?.day,
    pick: setPicked,
  }
}
export type SnowPasses = ReturnType<typeof useSnowPasses>
