type Size = { width: number; height: number }
export type Box = Size & { x: number; y: number }

const GAP = 12

/** Où poser la bulle : du premier côté de l'élément où elle tient sans le couvrir, sinon en bas de l'écran ; au centre sans élément. */
export function place(hole: Box | null, card: Size, screen: Size): { x: number; y: number } {
  const within = (v: number, size: number, room: number) => Math.round(Math.max(GAP, Math.min(v, room - size - GAP)))
  const middle = { x: (screen.width - card.width) / 2, y: (screen.height - card.height) / 2 }
  if (!hole) return { x: within(middle.x, card.width, screen.width), y: within(middle.y, card.height, screen.height) }
  const x = within(hole.x + hole.width / 2 - card.width / 2, card.width, screen.width)
  const y = within(hole.y + hole.height / 2 - card.height / 2, card.height, screen.height)
  const [right, below] = [hole.x + hole.width + GAP, hole.y + hole.height + GAP]
  const [left, above] = [hole.x - card.width - GAP, hole.y - card.height - GAP]
  if (below + card.height + GAP <= screen.height) return { x, y: Math.round(below) }
  if (above >= GAP) return { x, y: Math.round(above) }
  if (right + card.width + GAP <= screen.width) return { x: Math.round(right), y }
  if (left >= GAP) return { x: Math.round(left), y }
  return { x, y: within(Infinity, card.height, screen.height) }
}
