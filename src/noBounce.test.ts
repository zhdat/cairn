// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { canScroll } from './noBounce'

/** Volet de 100 px de haut dont le contenu en fait `size`, défilé de `top`. */
function sheet(size: number, top: number): Element {
  document.body.innerHTML = '<div style="overflow-y: auto"><p>texte</p></div>'
  const box = document.body.firstElementChild!
  Object.defineProperties(box, { scrollHeight: { value: size }, clientHeight: { value: 100 }, scrollTop: { value: top } })
  return box.firstElementChild!
}
it('laisse défiler un volet, sauf s’il est trop court ou déjà au bout', () => {
  expect(canScroll(sheet(300, 50), 0, 20)).toBe(true)
  expect(canScroll(sheet(300, 50), 0, -20)).toBe(true)
  expect(canScroll(sheet(300, 0), 0, 20)).toBe(false)
  expect(canScroll(sheet(300, 200), 0, -20)).toBe(false)
  expect(canScroll(sheet(100, 0), 0, -20)).toBe(false)
  expect(canScroll(sheet(300, 50), 30, 5)).toBe(false)
})
