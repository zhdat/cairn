import { expect, test } from 'vitest'
import { placeTip, tip } from './tip'

const screen = { width: 1000, height: 600 }
const size = { width: 100, height: 30 }

test('l\'infobulle donne la touche du raccourci', () => {
  expect(tip('Calques', 'layers')).toMatchObject({ 'data-tip': 'Calques', 'data-key': 'C' })
  expect(tip('Rétablir', 'redo')['aria-keyshortcuts']).toMatch(/^(Control|Meta)\+Shift\+Z$/)
  expect(tip('Aide')).toEqual({ 'data-tip': 'Aide' })
})

test('elle se pose dessous, ou dessus en bas de l\'écran', () => {
  expect(placeTip({ left: 400, right: 440, top: 10, bottom: 50 }, size, screen, null)).toEqual({ x: 370, y: 58 })
  expect(placeTip({ left: 400, right: 440, top: 550, bottom: 590 }, size, screen, null)).toEqual({ x: 370, y: 512 })
})

test('elle reste à l\'écran, et à côté des barres latérales', () => {
  expect(placeTip({ left: 960, right: 998, top: 10, bottom: 50 }, size, screen, null).x).toBe(892)
  expect(placeTip({ left: 4, right: 60, top: 100, bottom: 150 }, size, screen, 'right')).toEqual({ x: 68, y: 110 })
  expect(placeTip({ left: 940, right: 996, top: 100, bottom: 150 }, size, screen, 'left')).toEqual({ x: 832, y: 110 })
})
