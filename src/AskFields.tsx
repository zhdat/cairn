import type { LucideIcon } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { Relief } from './proposal'

/** Une question du formulaire de création. `aside` : un réglage à côté du titre. */
export function Question({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="question" aria-label={title}>
      <header>
        <h4>{title}</h4>
        {aside}
      </header>
      {children}
    </section>
  )
}

/** Un choix parmi quelques-uns, tous visibles. */
export function Pick<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [NoInfer<T>, string, LucideIcon?][]; onChange(v: NoInfer<T>): void }) {
  return (
    <div className="switch" role="radiogroup" aria-label={label}>
      {options.map(([id, text, Icon]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}>
          {Icon && <Icon size={17} />}
          {text}
        </button>
      ))}
    </div>
  )
}

/** Curseur sur une liste de valeurs, avec la valeur choisie en grand. */
export function Slider({ label, values, value, text, onChange }: { label: string; values: number[]; value: number; text(v: number): string; onChange(v: number): void }) {
  // Une ancienne demande peut porter une valeur qui n'est plus dans la liste : la plus proche.
  const at = values.reduce((best, v, i) => (Math.abs(v - value) < Math.abs(values[best] - value) ? i : best), 0)
  return (
    <label className="slide">
      <output>{text(values[at])}</output>
      <input type="range" min={0} max={values.length - 1} value={at} onChange={(e) => onChange(values[Number(e.target.value)])} aria-label={label} aria-valuetext={text(values[at])} />
    </label>
  )
}

/** Distance : au curseur, ou au demi-kilomètre près en l'écrivant. */
export function Distance({ value, max, onChange }: { value: number; max: number; onChange(km: number): void }) {
  // Le texte en cours de frappe peut être vide ou hors bornes : la demande garde alors la dernière distance valable.
  const [text, setText] = useState<string | null>(null)
  return (
    <div className="slide">
      <label className="km">
        <input
          type="number" inputMode="decimal" min={1} max={max} step={0.5} required
          value={text ?? value}
          onChange={(e) => {
            setText(e.target.value)
            const n = Number(e.target.value)
            if (n >= 1 && n <= max) onChange(n)
          }}
          aria-label="Distance en kilomètres"
        />
        km
      </label>
      <input type="range" min={1} max={max} value={value} onChange={(e) => (setText(null), onChange(Number(e.target.value)))} aria-label="Distance" aria-valuetext={`${value} km`} />
    </div>
  )
}

const RELIEFS: [Relief, string, string][] = [
  ['any', 'Tous', 'M2 20 12 12l7 5L30 5l8 9 8-4'],
  ['flat', 'Plat', 'M2 18c8-2 14 1 22 0s14-1 22 0'],
  ['hilly', 'Vallonné', 'M2 19c6 0 7-9 13-9s6 8 12 8 7-10 12-10 5 5 7 7'],
  ['steep', 'Raide', 'M2 21 16 9l5 5L32 2l14 19'],
]
export function ReliefPicker({ value, onChange }: { value: Relief; onChange(r: Relief): void }) {
  return (
    <div className="reliefs" role="radiogroup" aria-label="Relief">
      {RELIEFS.map(([id, text, path]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}>
          <svg viewBox="0 0 48 24" aria-hidden="true"><path d={path} /></svg>
          {text}
        </button>
      ))}
    </div>
  )
}

export type Tile = { id: string; label: string; /** Le choix actuel, en clair. */ value: string; /** Différent du choix de départ. */ changed: boolean; body: ReactNode }

/** Réglages facultatifs : chaque tuile dit son choix actuel, et s'ouvre juste dessous. Une seule à la fois. */
export function Tiles({ tiles }: { tiles: Tile[] }) {
  const [open, setOpen] = useState<string | null>(null)
  const base = useId()
  const body = useRef<HTMLDivElement>(null)
  // Sinon le réglage ouvert peut rester caché sous le bouton « Créer ».
  useEffect(() => {
    // Entre accolades : certains navigateurs renvoient une valeur ici, que React prendrait pour une fonction de nettoyage.
    body.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const rows = tiles.flatMap((_, i) => (i % 2 ? [] : [tiles.slice(i, i + 2)]))
  return (
    <div className="tiles">
      {rows.map((row) => {
        const shown = row.find((t) => t.id === open)
        return [
          ...row.map((t) => (
            <button
              key={t.id} type="button" className={t.changed ? 'tile changed' : 'tile'}
              aria-expanded={open === t.id} aria-controls={open === t.id ? base + t.id : undefined}
              onClick={() => setOpen(open === t.id ? null : t.id)}
            >
              <small>{t.label}</small>
              <span>{t.value}</span>
            </button>
          )),
          shown && <div ref={body} key={`${shown.id}-body`} id={base + shown.id} className="tile-body" role="group" aria-label={shown.label}>{shown.body}</div>,
        ]
      })}
    </div>
  )
}
