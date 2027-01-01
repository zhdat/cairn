import { ChevronDown, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Summary } from './layerGroup'
import type { Base } from './mapProps'
import photo from './thumbs/photo.jpg'
import plan from './thumbs/plan.jpg'
import snow from './thumbs/snow.jpg'

const BASES: [Base, string, string][] = [
  ['plan', 'Plan', plan],
  ['photo', 'Photo', photo],
  ['snow', 'Neige', snow],
]

/** Volet des calques : en bas de l'écran sur téléphone, ancré à droite sur ordinateur. */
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

const OPENED = 'cairn.layers'
/** Groupes dépliés, gardés d'une ouverture à l'autre. La première fois : le relief, le plus consulté. */
const opened = () => (localStorage.getItem(OPENED) ?? 'relief').split(' ')

/** Calques d'un même thème, à déplier. Replié, il dit ce qu'il affiche. */
export function Group({ id, title, summary, children }: { id: string; title: string; summary: Summary; children: ReactNode }) {
  const [open, setOpen] = useState(() => opened().includes(id))
  const { text, state } = summary
  return (
    <section className="group">
      <h4>
        <button
          aria-expanded={open}
          onClick={() => {
            const others = opened().filter((o) => o && o !== id)
            localStorage.setItem(OPENED, (open ? others : [...others, id]).join(' '))
            setOpen(!open)
          }}
        >
          <span>
            {title}
            {(!open || state === 'failed') && <small className={state}>{text}</small>}
          </span>
          <ChevronDown size={18} />
        </button>
      </h4>
      {open && children}
    </section>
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
