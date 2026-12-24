import { useRef } from 'react'

/** Même fonction d'un rendu à l'autre, qui appelle toujours la dernière version : elle ne relance pas un composant mémorisé. */
export function useStable<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const latest = useRef(fn)
  latest.current = fn
  return useRef((...args: A) => latest.current(...args)).current
}
