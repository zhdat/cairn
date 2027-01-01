import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { placeTip } from './tip'

const WAIT = 350

/** Les infobulles du site : une seule écoute pour tous les boutons marqués par `tip()`. À la souris ou au clavier, jamais au doigt. */
export function Tips() {
  const [at, setAt] = useState<HTMLElement | null>(null)
  const [spot, setSpot] = useState<{ x: number; y: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let timer = 0
    let current: HTMLElement | null = null
    let closed = 0
    const show = (el: HTMLElement | null) => {
      if (el === current) return
      clearTimeout(timer)
      if (current) closed = Date.now()
      current = el
      setAt(null)
      // D'un bouton à son voisin, l'attente a déjà eu lieu.
      if (el) timer = window.setTimeout(() => setAt(el), Date.now() - closed < 300 ? 0 : WAIT)
    }
    const marked = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('[data-tip]') : null)
    const over = (e: PointerEvent) => e.pointerType === 'mouse' && show(marked(e))
    const focus = (e: FocusEvent) => {
      const el = marked(e)
      if (el?.matches(':focus-visible')) show(el)
    }
    const hide = () => {
      clearTimeout(timer)
      setAt(null)
    }
    const leave = () => show(null)
    document.addEventListener('pointerover', over)
    document.documentElement.addEventListener('pointerleave', leave)
    document.addEventListener('focusin', focus)
    document.addEventListener('focusout', leave)
    document.addEventListener('pointerdown', hide, true)
    document.addEventListener('keydown', hide, true)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('pointerover', over)
      document.documentElement.removeEventListener('pointerleave', leave)
      document.removeEventListener('focusin', focus)
      document.removeEventListener('focusout', leave)
      document.removeEventListener('pointerdown', hide, true)
      document.removeEventListener('keydown', hide, true)
    }
  }, [])
  useLayoutEffect(() => {
    if (!at) return setSpot(null)
    const { offsetWidth: width, offsetHeight: height } = box.current!
    const side = at.closest('.tools.rail') ? 'left' : at.closest('.tools') ? 'right' : null
    setSpot(placeTip(at.getBoundingClientRect(), { width, height }, { width: innerWidth, height: innerHeight }, side))
  }, [at])
  // Le bouton a pu disparaître pendant l'attente.
  if (!at?.isConnected) return null
  return (
    // Le nom du bouton est déjà lu par les lecteurs d'écran.
    <div ref={box} className="tooltip" aria-hidden="true" style={spot ? { left: spot.x, top: spot.y } : { visibility: 'hidden' }}>
      {at.dataset.tip}
      {at.dataset.key && <kbd>{at.dataset.key}</kbd>}
    </div>
  )
}
