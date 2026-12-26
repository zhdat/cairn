import { useEffect, useRef, useState } from 'react'
import type { Sample } from './geo'
import { toGpx } from './gpx'
import { alarmFor, field, outingText, readField, sms } from './messages'
import type { Plan } from './schedule'
import { fileName } from './share'
import type { Sport } from './sport'

/** Prévenir un proche : un message à relire, envoyé par ses propres applications. Cairn n'envoie et ne surveille rien. */
export function ContactDialog({ name, sport, line, start, plan, others, onClose }: { name: string; sport: Sport; line: Sample[]; start: string; plan: Plan | null; /** Autres itinéraires prêts pour le même jour. */ others?: { name: string; line: Sample[] }[]; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current!.showModal(), [])
  const [alarm, setAlarm] = useState(() => (plan ? field(alarmFor(plan)) : ''))
  const [note, setNote] = useState('')
  const [done, setDone] = useState<string | null>(null)
  const early = alarm !== '' && readField(alarm) <= (plan?.end ?? readField(start))
  const text = alarm && !early ? outingText({ name, sport, line, start, plan, alarm: readField(alarm), note, others }) : null
  const share = async () => {
    const title = name.trim() || 'Trace'
    // Chrome refuse les GPX : le même fichier passe en texte simple.
    const files = [new File([toGpx(title, line)], `${fileName(title)}.txt`, { type: 'text/plain' })]
    const gpx = [new File([toGpx(title, line)], fileName(title), { type: 'application/gpx+xml' })]
    const data = [{ text: text!, files: gpx }, { text: text!, files }, { text: text! }].find((d) => navigator.canShare?.(d))
    try {
      await navigator.share(data ?? { text: text! })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setDone("Le partage n'a pas marché : copie le message.")
    }
  }
  return (
    <dialog ref={box} className="send contact" aria-labelledby="contact-title" onClose={onClose}>
      <div>
        <h2 id="contact-title">Prévenir un proche</h2>
        <p>Cairn ne donne pas l'alerte à ta place : c'est la personne prévenue qui le fera. Écris-lui dès ton retour.</p>
        <label>
          S'inquiéter à partir de
          <input type="datetime-local" value={alarm} onChange={(e) => (setAlarm(e.target.value), setDone(null))} />
        </label>
        <label>
          À ajouter (facultatif)
          <textarea rows={2} value={note} maxLength={500} placeholder="Avec qui, quelle voiture, où elle est garée…" onChange={(e) => (setNote(e.target.value), setDone(null))} />
        </label>
        {text ? <pre>{text}</pre> : <p className="problem">{early ? 'Cette heure vient avant ton retour prévu.' : "Choisis l'heure à partir de laquelle s'inquiéter."}</p>}
        {text && (
          <>
            {'share' in navigator && <button className="primary" onClick={share}>Partager, avec la trace</button>}
            {matchMedia('(pointer: coarse)').matches && <a className="second" href={sms('', text)}>Envoyer par SMS, sans la trace</a>}
            {navigator.clipboard && <button className="second" onClick={() => navigator.clipboard.writeText(text).then(() => setDone('Message copié.'), () => setDone('Copie refusée : sélectionne le texte.'))}>Copier le message</button>}
          </>
        )}
        <p role="status">{done}</p>
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
