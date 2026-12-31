import { Watch } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BRANDS, guideFor, isApple, savedBrand, saveBrand, type Brand, type Way } from './watch'

/** Guillemets jamais seuls en bout de ligne. */
const tied = (s: string) => s.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')

/** Mettre l'itinéraire sur sa montre, pas à pas. Sans `onSend`, les étapes seules : aucune sortie n'est encore prête. */
export function WatchDialog({ onSend, onClose }: { onSend?: () => Promise<'shared' | 'cancelled' | 'saved'>; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [apple] = useState(isApple)
  const [brand, setBrand] = useState(savedBrand)
  // Chrome refuse de partager un GPX et ne le dit qu'à l'envoi : on part de l'habitude du téléphone, corrigée ensuite.
  const [way, setWay] = useState<Way>(apple ? 'share' : 'file')
  const [status, setStatus] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => box.current!.showModal(), [])
  const guide = brand && guideFor(brand, way, apple)
  const send = async () => {
    setBusy(true)
    setStatus(null)
    try {
      const done = await onSend!()
      if (done === 'cancelled') return setStatus('Envoi annulé.')
      setWay(done === 'shared' ? 'share' : 'file')
      setStatus(done === 'shared' ? 'Itinéraire transmis. Continue à l\'étape 3.' : 'Fichier téléchargé. Continue à l\'étape 2.')
    } catch (e) {
      console.error(e)
      setStatus('L\'envoi n\'a pas marché. Réessaie.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <dialog ref={box} className="send guided" aria-labelledby="watch-title" onClose={onClose}>
      <div>
        <h2 id="watch-title">Mettre l'itinéraire sur ma montre</h2>
        <fieldset>
          <legend>Quelle montre as-tu ?</legend>
          {(Object.keys(BRANDS) as Brand[]).map((id) => (
            <label key={id}>
              <input type="radio" name="brand" checked={brand === id} onChange={() => (setBrand(id), saveBrand(id), setStatus(null))} />
              {BRANDS[id]}
            </label>
          ))}
        </fieldset>
        {guide && (
          <>
            <p><b>Avant de commencer.</b> {guide.before} Fais tout cela chez toi, avec du réseau.</p>
            <ol>
              <li>
                {onSend ? 'Touche ce bouton :' : 'Crée et prépare un itinéraire dans Cairn, puis touche « Envoyer vers ma montre ».'}
                {onSend && (
                  <button className="primary" disabled={busy} onClick={send}>
                    <Watch size={18} />
                    {way === 'share' ? 'Envoyer l\'itinéraire' : 'Télécharger l\'itinéraire'}
                  </button>
                )}
                <span role="status">{status}</span>
              </li>
              {guide.steps.map((s) => <li key={s}>{tied(s)}</li>)}
            </ol>
            <p>Les noms des menus changent un peu selon le modèle, et certaines montres simples ne savent pas suivre un itinéraire.</p>
            {guide.help && <a href={guide.help.url} target="_blank" rel="noreferrer">{guide.help.label}</a>}
          </>
        )}
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
