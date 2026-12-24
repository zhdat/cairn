import { Ellipsis, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export type Action = { label: string; icon: LucideIcon; run(): void; disabled?: boolean }

/** Actions moins courantes sur la trace, avec leur nom en toutes lettres. */
export function Menu({ label, actions }: { label: string; actions: Action[] }) {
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
      <button ref={button} aria-expanded={open} aria-label={label} title={label} onClick={() => setOpen(!open)}>
        <Ellipsis size={20} />
      </button>
      {open && (
        <ul>
          {actions.map(({ label, icon: Icon, run, disabled }) => (
            <li key={label}>
              <button disabled={disabled} onClick={() => (setOpen(false), run())}>
                <Icon size={18} />
                {label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
