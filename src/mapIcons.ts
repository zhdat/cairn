

/** Pictogrammes dessinés ici : des images chargées arriveraient après les points. */
/** Entrée de grotte : une arche sombre. */
export function caveIcon(): ImageData {
  const size = 44
  const ctx = new OffscreenCanvas(size, size).getContext('2d')!
  const disc = (r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(size / 2, size / 2, r, 0, 2 * Math.PI)
    ctx.fill()
  }
  disc(22, '#fff')
  disc(18, '#5b4636')
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.moveTo(12, 31)
  ctx.lineTo(12, 23)
  ctx.arc(22, 23, 10, Math.PI, 0)
  ctx.lineTo(32, 31)
  ctx.lineTo(27, 31)
  ctx.lineTo(27, 25)
  ctx.arc(22, 25, 5, 0, Math.PI, true)
  ctx.lineTo(17, 31)
  ctx.fill()
  return ctx.getImageData(0, 0, size, size)
}

/** Pictogramme dessiné ici : une image chargée arriverait après les points. */
export function camIcon(): ImageData {
  const [w, h] = [56, 44]
  const ctx = new OffscreenCanvas(w, h).getContext('2d')!
  const box = (x: number, y: number, dx: number, dy: number, r: number, color: string) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, dx, dy, r)
    ctx.fill()
  }
  box(0, 0, w, h, 14, '#fff')
  box(4, 4, w - 8, h - 8, 10, '#0f5e59')
  box(13, 14, 20, 16, 4, '#fff')
  ctx.beginPath()
  ctx.moveTo(35, 22)
  ctx.lineTo(43, 15)
  ctx.lineTo(43, 29)
  ctx.fill()
  return ctx.getImageData(0, 0, w, h)
}
