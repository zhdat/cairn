import { MessageSquare, Phone } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Sample } from './geo'
import { exact, heightAt, sms, sosText } from './messages'
import { usePosition } from './usePosition'

/** Fiche de secours : appeler, dire où l'on est, l'envoyer. Rien ne passe par internet. */
export function Rescue({ line, onClose }: { line?: Sample[]; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const [copied, setCopied] = useState(false)
  const { fix, trouble } = usePosition(true)
  // L'âge de la position avance même quand le GPS se tait.
  const [, tick] = useState(0)
  useEffect(() => {
    box.current!.showModal()
    const t = setInterval(() => tick((n) => n + 1), 10_000)
    return () => clearInterval(t)
  }, [])
  const ele = fix && heightAt(fix, line)
  const text = fix ? sosText(fix, ele) : "URGENCE. J'ai besoin de secours."
  const age = fix ? Math.floor((Date.now() - fix.time) / 60_000) : 0
  return (
    <dialog ref={box} className="send rescue" aria-labelledby="rescue-title" onClose={onClose}>
      <div>
        <h2 id="rescue-title">Secours</h2>
        <a className="call" href="tel:112">
          <Phone size={22} />
          Appeler le 112
        </a>
        <p>Le 112 passe par n'importe quel opérateur : essaie même si ton téléphone n'affiche pas de réseau.</p>
        {fix ? (
          <div className="here">
            <b>{fix.at[1].toFixed(5)} <small>latitude</small></b>
            <b>{fix.at[0].toFixed(5)} <small>longitude</small></b>
            <p>
              {ele !== null && `Altitude environ ${Math.round(ele / 10) * 10} m. `}
              Position de {exact(fix.time)}, à {Math.max(1, Math.round(fix.accuracy))} m près.
            </p>
            {(age >= 2 || fix.accuracy > 100) && <p className="problem">{age >= 2 ? `Position vieille de ${age} min` : 'Position peu précise'} : précise-le aux secours.</p>}
          </div>
        ) : (
          <p className="problem" role="status">
            {trouble === 'refused' ? 'Position refusée : autorise-la dans les réglages du téléphone. Appelle sans attendre.'
              : trouble === 'unsupported' ? 'Position indisponible ici. Appelle sans attendre.'
              : 'Recherche de ta position… Appelle sans attendre.'}
          </p>
        )}
        <a className="second" href={sms('114', text)}>
          <MessageSquare size={18} />
          SMS au 114, si tu ne peux pas parler
        </a>
        <a className="second" href={sms('', text)}>
          <MessageSquare size={18} />
          SMS à un proche
        </a>
        {fix && navigator.clipboard && (
          <button className="link" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), console.error)}>
            {copied ? 'Position copiée' : 'Copier la position'}
          </button>
        )}
        <p>Au téléphone : où, combien de blessés, leur état, la météo et la visibilité sur place. Ne raccroche pas avant qu'on te le dise, et garde de la batterie.</p>
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
