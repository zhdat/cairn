import { ChevronDown, SlidersHorizontal, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { keyOf, tip, type Shortcut } from './tip'

export type Action = {
  label: string
  /** Ce que fait l'action, quand son nom ne suffit pas. */
  about?: string
  icon: LucideIcon
  shortcut?: Shortcut
  run(): void
  disabled?: boolean
}

/** Bouton nommé qui ouvre une liste d'actions, séparées par groupes. */
export function Menu({ text, label, groups }: { text: string; label: string; groups: Action[][] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!box.current!.contains(e.target as Node)) setOpen(false)
    }
    // En capture : la carte arrête certains événements.
    document.addEventListener('pointerdown', outside, true)
    return () => document.removeEventListener('pointerdown', outside, true)
  }, [open])
  return (
    <div
      ref={box}
      className="menu"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        e.stopPropagation()
        setOpen(false)
        button.current!.focus()
      }}
    >
      <button ref={button} aria-expanded={open} aria-label={label} {...tip(label)} onClick={() => setOpen(!open)}>
        <SlidersHorizontal size={18} />
        <span>{text}</span>
        <ChevronDown size={16} />
      </button>
      {open && (
        <ul>
          {groups.flatMap((actions, g) =>
            actions.map(({ label, about, icon: Icon, shortcut, run, disabled }, i) => (
              <li key={label} className={g > 0 && i === 0 ? 'apart' : undefined}>
                <button disabled={disabled} onClick={() => (setOpen(false), run())}>
                  <Icon size={18} />
                  <span>
                    {label}
                    {about && <small>{about}</small>}
                  </span>
                  {shortcut && <kbd aria-hidden="true">{keyOf(shortcut)}</kbd>}
                </button>
              </li>
            )),
          )}
        </ul>
      )}
    </div>
  )
}
