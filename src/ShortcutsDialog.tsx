import { useEffect, useRef } from 'react'
import { KEYS, MAC } from './shortcuts'

const OTHERS = [
  ['Ctrl + glisser', 'Tourner la carte, et l’incliner en 3D'],
  ['Ctrl Z', 'Annuler'],
  ['Ctrl Maj Z', 'Rétablir (ou Ctrl Y)'],
  ['Suppr', 'Supprimer le point choisi'],
  ['Échap', 'Terminer le tracé, ou fermer'],
]

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current!.showModal(), [])
  return (
    <dialog ref={box} className="send keys" aria-labelledby="keys-title" onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <h2 id="keys-title">Raccourcis clavier</h2>
        <ul>
          {[...Object.values(KEYS), ...OTHERS].map(([key, label]) => (
            <li key={key}>
              <span>{label}</span>
              <kbd>{MAC ? key.replace('Ctrl', 'Cmd') : key}</kbd>
            </li>
          ))}
        </ul>
        <button className="primary" onClick={() => box.current!.close()}>
          Fermer
        </button>
      </div>
    </dialog>
  )
}
