import { useEffect } from 'react'
import { commandOf, type Command } from './shortcuts'
import { useStable } from './useStable'

/** Une fenêtre ouverte (tutoriel, QR code, raccourcis) garde ses touches. */
const taken = () => !!document.querySelector('dialog[open]')

function useKeyDown(onKey: (e: KeyboardEvent) => void) {
  const latest = useStable(onKey)
  useEffect(() => {
    window.addEventListener('keydown', latest)
    return () => window.removeEventListener('keydown', latest)
  }, [latest])
}

/** Touches qui corrigent la trace : annuler, rétablir, supprimer, tout quitter. */
export function useEditKeys({ off, undo, redo, onDelete, onEscape }: { off: boolean; undo(): void; redo(): void; onDelete(): void; onEscape(): void }) {
  useKeyDown((e) => {
    if (off || taken() || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
    const key = e.ctrlKey || e.metaKey ? e.key.toLowerCase() : ''
    if (key === 'z' || key === 'y') {
      e.preventDefault()
      if (key === 'y' || e.shiftKey) redo()
      else undo()
    } else if (e.key === 'Delete' || e.key === 'Backspace') onDelete()
    else if (e.key === 'Escape') onEscape()
  })
}

/** Raccourcis d'une lettre. */
export function useCommands(run: Record<Command, () => void>) {
  useKeyDown((e) => {
    const command = taken() ? null : commandOf(e)
    if (!command) return
    // Sinon la lettre s'écrirait dans le champ de recherche qui vient de s'ouvrir.
    e.preventDefault()
    run[command]()
  })
}
