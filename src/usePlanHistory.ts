import { useCallback, useState } from 'react'
import type { Plan } from './route'
import { useStable } from './useStable'

/** La trace et ses versions d'avant et d'après, pour Annuler et Rétablir. `onChange` : après chaque changement. */
export function usePlanHistory(initial: Plan, onChange: () => void) {
  const [history, setHistory] = useState({ past: [] as Plan[], plan: initial, future: [] as Plan[] })
  const changed = useStable(onChange)
  const commit = useCallback((change: (p: Plan) => Plan) => {
    setHistory((h) => ({ past: [...h.past.slice(-99), h.plan], plan: change(h.plan), future: [] }))
    changed()
  }, [changed])
  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length ? { past: h.past.slice(0, -1), plan: h.past.at(-1)!, future: [h.plan, ...h.future] } : h,
    )
    changed()
  }, [changed])
  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length ? { past: [...h.past, h.plan], plan: h.future[0], future: h.future.slice(1) } : h,
    )
    changed()
  }, [changed])
  return { ...history, commit, undo, redo }
}
