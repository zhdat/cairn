// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { commandOf, KEYS } from './shortcuts'

function press(key: string, init: KeyboardEventInit = {}, html = '<button></button>') {
  document.body.innerHTML = html
  let found: ReturnType<typeof commandOf> = null
  const listen = (e: KeyboardEvent) => (found = commandOf(e))
  addEventListener('keydown', listen)
  document.body.firstElementChild!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }))
  removeEventListener('keydown', listen)
  return found
}
it('reconnaît une lettre, même en majuscule', () => {
  expect(press('t')).toBe('draw')
  expect(press('T')).toBe('draw')
  expect(press('?', { shiftKey: true })).toBe('keys')
  expect(press('x')).toBe(null)
})
it('laisse au navigateur ses raccourcis, et ignore une touche maintenue', () => {
  expect(press('t', { ctrlKey: true })).toBe(null)
  expect(press('r', { metaKey: true })).toBe(null)
  expect(press('t', { repeat: true })).toBe(null)
})
it('se tait dans un champ de texte, pas sur un interrupteur', () => {
  expect(press('t', {}, '<input type="search">')).toBe(null)
  expect(press('t', {}, '<select></select>')).toBe(null)
  expect(press('c', {}, '<input type="checkbox">')).toBe('layers')
})
it('n’a pas deux commandes sur la même touche', () => {
  const keys = Object.values(KEYS).map(([k]) => k)
  expect(new Set(keys).size).toBe(keys.length)
})
it('lit les chiffres par la place de la touche, pour les claviers français', () => {
  expect(press('&', { code: 'Digit1' })).toBe('trace')
  expect(press('1', { code: 'Digit1', shiftKey: true })).toBe('trace')
  expect(press('3', { code: 'Numpad3' })).toBe('weather')
  expect(press('é')).toBe('hazard')
  expect(press('-', { code: 'Minus' })).toBe(null)
  expect(press('&', { code: 'Digit1' }, '<input type="search">')).toBe(null)
})
