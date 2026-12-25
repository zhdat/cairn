import { expect, it } from 'vitest'
import { place, type Box } from './tourPlace'

const card = { width: 300, height: 150 }
const screen = { width: 1000, height: 700 }
const covers = (hole: Box, at: { x: number; y: number }) =>
  at.x < hole.x + hole.width && at.x + card.width > hole.x && at.y < hole.y + hole.height && at.y + card.height > hole.y

it('ne couvre pas l’élément montré et reste dans l’écran', () => {
  const holes: Box[] = [
    { x: 10, y: 10, width: 200, height: 44 }, // en haut à gauche
    { x: 940, y: 640, width: 44, height: 44 }, // en bas à droite
    { x: 10, y: 10, width: 400, height: 680 }, // panneau de gauche
    { x: 590, y: 10, width: 400, height: 680 }, // panneau de droite
  ]
  for (const hole of holes) {
    const at = place(hole, card, screen)
    expect(covers(hole, at)).toBe(false)
    expect(at.x).toBeGreaterThanOrEqual(0)
    expect(at.y).toBeGreaterThanOrEqual(0)
    expect(at.x + card.width).toBeLessThanOrEqual(screen.width)
    expect(at.y + card.height).toBeLessThanOrEqual(screen.height)
  }
})
it('se centre sans élément', () => expect(place(null, card, screen)).toEqual({ x: 350, y: 275 }))
it('se met en bas quand l’élément prend tout l’écran', () => expect(place({ x: 0, y: 0, ...screen }, card, screen)).toEqual({ x: 350, y: 538 }))
