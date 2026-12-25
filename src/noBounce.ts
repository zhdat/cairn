/**
 * iOS fait rebondir la page dès qu'un geste ne trouve rien à faire défiler, même quand le CSS l'interdit (anciennes versions,
 * volets trop courts pour défiler). On arrête donc ces gestes nous-mêmes ; la carte et les curseurs gèrent déjà les leurs.
 */
export function noBounce() {
  let [x, y] = [0, 0]
  document.addEventListener('touchstart', (e) => ([x, y] = [e.touches[0].clientX, e.touches[0].clientY]), { passive: true })
  document.addEventListener(
    'touchmove',
    (e) => {
      // Un défilement déjà lancé ne s'arrête plus ; le geste à deux doigts est l'affaire de noZoom.
      if (e.touches.length > 1 || !e.cancelable || !(e.target instanceof Element)) return
      if (e.target.closest('.map, input[type="range"]')) return
      if (!canScroll(e.target, e.touches[0].clientX - x, e.touches[0].clientY - y)) e.preventDefault()
    },
    { passive: false },
  )
}

/**
 * Agrandir la page décalerait l'interface et mettrait des boutons hors d'atteinte. iOS ignore l'interdiction écrite dans la page : on
 * arrête aussi le geste. La carte, elle, suit les doigts sans passer par là. Sur ordinateur, le zoom du navigateur reste possible.
 */
export function noZoom() {
  if (!matchMedia('(any-pointer: coarse)').matches) return
  for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false })
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1 && e.cancelable && [...e.touches].some((t) => !(t.target instanceof Element && t.target.closest('.map')))) e.preventDefault()
    },
    { passive: false },
  )
}

/** Un élément autour de `from` peut-il encore défiler quand le doigt se déplace de (`dx`, `dy`) ? */
export function canScroll(from: Element, dx: number, dy: number): boolean {
  const upright = Math.abs(dy) >= Math.abs(dx)
  for (let el: Element | null = from; el && el !== document.body; el = el.parentElement) {
    const style = getComputedStyle(el)
    const [size, shown, at, move, flow] = upright
      ? [el.scrollHeight, el.clientHeight, el.scrollTop, dy, style.overflowY]
      : [el.scrollWidth, el.clientWidth, el.scrollLeft, dx, style.overflowX]
    // Un champ de saisie défile dans son propre texte.
    if (!/auto|scroll/.test(flow) && !(el instanceof HTMLInputElement && !upright)) continue
    if (size > shown + 1 && (move > 0 ? at > 0 : at < size - shown - 1)) return true
  }
  return false
}
