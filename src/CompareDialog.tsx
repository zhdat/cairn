import { useEffect, useMemo, useRef, useState } from 'react'
import { MOOT, rows, type Option } from './compare'
import type { Settings } from './method'
import { tooFar } from './season'
import { SPORTS } from './sport'
import { count } from './stats'
import { gather, type Trip } from './trip'

const failure = (e: unknown) => (e instanceof Error ? e.message : 'Analyse impossible.')

/** Plan A gardé de côté, et trace affichée. */
export function CompareDialog({ a, b, start, settings, onSwap, onForget, onClose }: { a: Option; b: Option; start: string; settings: Settings; onSwap(): void; onForget(): void; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [trips, setTrips] = useState<Trip[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => box.current!.showModal(), [])
  useEffect(() => {
    const abort = new AbortController()
    setError(null)
    Promise.all([a, b].map((o) => gather({ name: o.name, points: o.track, sport: o.sport }, start, abort.signal, () => {}))).then(
      (t) => abort.signal.aborted || (count('Comparaison'), setTrips(t)),
      (e) => abort.signal.aborted || (console.error(e), setError(failure(e))),
    )
    return () => abort.abort()
  }, [attempt])
  const table = useMemo(() => {
    const [left, right] = trips?.map((t, i) => rows(t, [a, b][i].sport, settings, [a, b][i].back, tooFar(start) && settings.level === null)) ?? []
    return left && left.map(([label, value], i) => [label, value, right[i][1]]).filter(([, l, r]) => l !== MOOT || r !== MOOT)
  }, [trips, settings])
  const title = (o: Option) => <>{o.name.trim() || 'Sans nom'}<small>{SPORTS[o.sport].label}</small></>
  return (
    <dialog ref={box} className="send versus" aria-labelledby="compare-title" onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <h2 id="compare-title">Comparer deux plans</h2>
        {table ? (
          <table>
            <thead><tr><td /><th scope="col">{title(a)}</th><th scope="col">{title(b)}</th></tr></thead>
            <tbody>{table.map(([label, left, right]) => <tr key={label}><th scope="row">{label}</th><td>{left}</td><td>{right}</td></tr>)}</tbody>
          </table>
        ) : error ? (
          <p className="problem" role="alert">{error} <button className="link" onClick={() => setAttempt(attempt + 1)}>Réessayer</button></p>
        ) : <p role="status">Analyse des deux plans…</p>}
        <p>Même départ pour les deux. Moins de passages signalés ne veut pas dire sans danger.</p>
        <button className="second" onClick={() => (onSwap(), box.current!.close())}>Reprendre « {a.name.trim() || 'Sans nom'} »</button>
        <button className="link" onClick={() => (onForget(), box.current!.close())}>Ne plus garder ce plan</button>
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
