import { useEffect, useMemo, useRef, useState } from 'react'
import { parseRecord, type Recorded } from './gpx'
import type { Sample } from './geo'
import { elevations } from './ign'
import { cleaned, review } from './review'
import { count } from './stats'
import { forgetPace, hours, learn, paceOf, SPORTS, usable, type Sport } from './sport'

const HOUR = 3600_000
/** Après la sortie : GPX de la montre, comparaison, puis estimations adaptées à son rythme. Rien n'est envoyé au serveur. */
export function ReviewDialog({ sport: first, onPace, onClose }: { sport: Sport; onPace(): void; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)
  const [sport, setSport] = useState(first)
  const [record, setRecord] = useState<{ points: Recorded[]; line: Sample[] } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [learned, setLearned] = useState(false)
  useEffect(() => {
    box.current!.showModal()
    return () => abort.current?.abort()
  }, [])
  const read = async (f: File) => {
    abort.current?.abort()
    const { signal } = (abort.current = new AbortController())
    setRecord(null)
    setLearned(false)
    setMessage('Lecture…')
    try {
      const points = parseRecord(await f.text())
      const bare = cleaned(points)
      const ele = await elevations(bare, signal)
      signal.throwIfAborted()
      setRecord({ points, line: bare.map((p, i) => ({ ...p, ele: ele[i] })) })
      count('Retour de sortie')
      setMessage(null)
    } catch (e) {
      if (signal.aborted) return
      console.error(e)
      setMessage(e instanceof Error ? e.message : 'Lecture impossible.')
    }
  }
  // L'estimation d'avant l'adaptation reste affichée : sinon l'écart disparaîtrait.
  const r = useMemo(() => record && review(record.points, record.line, sport), [record, sport])
  const pace = paceOf(sport)
  const ok = r && usable(r.ratio, r.hours)
  const row = (label: string, guess: number, real: number) => (
    <tr><th scope="row">{label}</th><td>{hours(guess / HOUR)}</td><td>{hours(real / HOUR)}</td></tr>
  )
  return (
    <dialog ref={box} className="send versus" aria-labelledby="review-title" onClose={onClose}>
      <div>
        <h2 id="review-title">Retour de sortie</h2>
        <p>Choisis le GPX enregistré par ta montre : Cairn compare ton temps à son estimation, et peut s'adapter à ton rythme.</p>
        <label className="outing">
          <span>Sport</span>
          <select value={sport} disabled={learned} onChange={(e) => setSport(e.target.value as Sport)}>
            {(Object.keys(SPORTS) as Sport[]).map((id) => <option key={id} value={id}>{SPORTS[id].label}</option>)}
          </select>
        </label>
        <input ref={file} type="file" hidden onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void read(f)
          e.target.value = ''
        }} />
        <button className={r ? 'second' : 'primary'} onClick={() => file.current!.click()}>{r ? 'Choisir un autre GPX' : 'Choisir le GPX'}</button>
        {message && <p role="status">{message}</p>}
        {record && !r && <p className="problem">Altitudes indisponibles : pas de comparaison.</p>}
        {r && (
          <>
            <table>
              <thead><tr><td /><th scope="col">Estimé</th><th scope="col">Réel</th></tr></thead>
              <tbody>
                {row('En mouvement', r.expected.moving, r.real.moving)}
                {row('Pauses', r.expected.paused, r.real.paused)}
                {row('Total', r.expected.moving + r.expected.paused, r.real.moving + r.real.paused)}
                {row("Jusqu'au point haut", r.expected.top, r.real.top)}
              </tbody>
            </table>
            {!ok ? <p className="problem">{r.hours < 0.5 ? 'Sortie trop courte pour en tirer ton rythme.' : 'Écart trop grand pour en tirer ton rythme : vérifie le sport choisi.'}</p>
              : !learned && <button className="primary" onClick={() => {
                const added = learn(sport, r.ratio, r.hours, r.start)
                setLearned(true)
                setMessage(added ? 'Estimations adaptées à ton rythme.' : 'Cette sortie avait déjà été prise en compte.')
                if (added) onPace()
              }}>Adapter mes estimations</button>}
          </>
        )}
        {pace && (
          <p>
            {SPORTS[sport].label} : tes estimations sont {Math.abs(pace.factor - 1) < 0.02 ? 'au rythme moyen' : `${Math.round(Math.abs(pace.factor - 1) * 100)} % plus ${pace.factor > 1 ? 'longues' : 'courtes'} que la moyenne`}, d'après{' '}
            {hours(pace.hours)} de sortie.{' '}
            <button className="link" onClick={() => (forgetPace(sport), setLearned(false), setMessage('Retour au rythme moyen.'), onPace())}>Revenir au rythme moyen</button>
          </p>
        )}
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
