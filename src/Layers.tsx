import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import type { Base } from './mapProps'
import photo from './thumbs/photo.jpg'
import plan from './thumbs/plan.jpg'
import snow from './thumbs/snow.jpg'

const BASES: [Base, string, string][] = [
  ['plan', 'Plan', plan],
  ['photo', 'Photo', photo],
  ['snow', 'Neige', snow],
]

/** Volet des calques : en bas de l'écran sur téléphone, à côté des boutons de carte sur ordinateur. */
export function LayersPanel({ onClose, children }: { onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const before = document.activeElement
    box.current!.focus()
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])
  return (
    <section
      ref={box}
      className="layers"
      role="dialog"
      aria-label="Calques"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <header>
        <h3>Calques</h3>
        <button className="icon" onClick={onClose} aria-label="Fermer les calques" title="Fermer">
          <X size={20} />
        </button>
      </header>
      <div className="scroll">{children}</div>
    </section>
  )
}

export function BaseChoice({ base, onChange }: { base: Base; onChange(b: Base): void }) {
  return (
    <div className="bases" role="group" aria-label="Fond de carte">
      {BASES.map(([id, label, image]) => (
        <button key={id} aria-pressed={base === id} onClick={() => onChange(id)}>
          <img src={image} alt="" width={264} height={168} />
          {label}
        </button>
      ))}
    </div>
  )
}

/** Un calque : interrupteur, puis ce qu'il faut savoir une fois affiché. */
export function Overlay({ label, on, onChange, children }: { label: string; on: boolean; onChange(on: boolean): void; children?: ReactNode }) {
  return (
    <div className="overlay">
      <label>
        {label}
        <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      </label>
      {on && children}
    </div>
  )
}

export function More({ children }: { children: ReactNode }) {
  return (
    <details>
      <summary>En savoir plus</summary>
      {children}
    </details>
  )
}
