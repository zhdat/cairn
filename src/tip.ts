import { KEYS, MAC, type Command } from './shortcuts'

const EDIT = { undo: 'Ctrl Z', redo: 'Ctrl Maj Z' }
export type Shortcut = Command | keyof typeof EDIT

/** Touche à afficher, comme sur le clavier de l'utilisateur. */
export const keyOf = (c: Shortcut) => {
  const key = c in EDIT ? EDIT[c as keyof typeof EDIT] : KEYS[c as Command][0]
  return MAC ? key.replace('Ctrl', 'Cmd') : key
}
const spoken = (key: string) => key.replace('Ctrl', 'Control').replace('Cmd', 'Meta').replace('Maj', 'Shift').replaceAll(' ', '+')

/** Infobulle d'un bouton (voir `Tips`), avec sa touche s'il en a une. */
export const tip = (text: string, shortcut?: Shortcut) => ({
  'data-tip': text,
  ...(shortcut && { 'data-key': keyOf(shortcut), 'aria-keyshortcuts': spoken(keyOf(shortcut)) }),
})

type Box = { left: number; top: number; right: number; bottom: number }
type Size = { width: number; height: number }
const GAP = 8

/** Où poser l'infobulle : à côté des barres latérales, sinon dessous, ou dessus s'il n'y a pas la place. Jamais hors de l'écran. */
export function placeTip(at: Box, size: Size, screen: Size, side: 'left' | 'right' | null): { x: number; y: number } {
  const middle = (at.top + at.bottom - size.height) / 2
  const below = at.bottom + GAP
  const x = side === 'right' ? at.right + GAP : side === 'left' ? at.left - GAP - size.width : (at.left + at.right - size.width) / 2
  const y = side ? middle : below + size.height > screen.height - GAP ? at.top - GAP - size.height : below
  const within = (v: number, room: number) => Math.round(Math.max(GAP, Math.min(v, room - GAP)))
  return { x: within(x, screen.width - size.width), y: within(y, screen.height - size.height) }
}
