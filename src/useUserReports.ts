import { useCallback, useEffect, useState } from 'react'
import { useReports, useSticky } from './Conditions'
import { flush, type Report } from './reports'
import { useStable } from './useStable'

const NONE: Report[] = []

/** Signalements des utilisateurs : toujours chargés, car ils comptent dans l'analyse même calque masqué. */
export function useUserReports(onRefused: (why: string) => void) {
  const [round, setRound] = useState(0)
  const [heard, retry] = useReports(round)
  const last = useSticky(heard)
  const refused = useStable(onRefused)
  const refresh = useCallback(() => setRound((n) => n + 1), [])
  useEffect(() => {
    // Écrits sans réseau : ils partent dès qu'il revient.
    const send = () => void flush().then((done) => {
      if (done.sent) refresh()
      if (done.refused) refused(done.refused)
    })
    send()
    addEventListener('online', send)
    return () => removeEventListener('online', send)
  }, [refresh, refused])
  return { list: last.state === 'ok' ? last.value : NONE, state: heard.state, /** Une liste plus ancienne est encore affichée. */ stale: last.state === 'ok', retry, refresh }
}
export type UserReports = ReturnType<typeof useUserReports>
