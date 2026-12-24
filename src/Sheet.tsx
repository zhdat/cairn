import { useEffect, useRef, useState, type ReactNode } from 'react'

export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query)
    const on = () => setMatch(m.matches)
    on()
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [query])
  return match
}

export type Snap = 'peek' | 'half' | 'full'
const ORDER: Snap[] = ['peek', 'half', 'full']
export const PEEK = 122
/** Avec la ligne de risque. */
export const PEEK_RISK = 172
export const snapHeight = (s: Snap, peek: number) => (s === 'peek' ? peek : s === 'half' ? innerHeight * 0.5 : innerHeight - 64)

/**
 * Volet du téléphone : il recouvre la carte sans la redimensionner. On le tire par sa poignée, ou par tout élément marqué
 * `data-grab` ; un simple toucher y reste un clic.
 */
export function Sheet({ snap, peek, onSnap, children }: { snap: Snap; /** Hauteur (px) du volet réduit. */ peek: number; onSnap(s: Snap): void; children: ReactNode }) {
  const [drag, setDrag] = useState<number | null>(null)
  const from = useRef({ y: 0, height: 0, held: false, moved: false })
  const box = useRef<HTMLElement>(null)
  const grabs = (target: EventTarget) => (target as Element).closest('[data-grab]') !== null
  useEffect(() => {
    // Sinon Chrome y voit un défilement lancé et ignore le toucher suivant, et iOS fait rebondir toute la page.
    // React n'offre pas d'écoute non passive.
    const stop = (e: TouchEvent) => grabs(e.target!) && e.preventDefault()
    const el = box.current!
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])
  const step = (by: 1 | -1) => onSnap(ORDER[Math.min(2, Math.max(0, ORDER.indexOf(snap) + by))])
  const release = () => {
    from.current.held = false
    setDrag(null)
    // Le clic qui suit un geste arrive juste après : il est ignoré, pas les suivants.
    setTimeout(() => (from.current.moved = false), 100)
  }
  const drop = () => {
    if (drag !== null) {
      // La hauteur la plus proche, mais un geste franc suffit à changer de cran.
      const near = ORDER.reduce((a, b) => (Math.abs(snapHeight(b, peek) - drag) < Math.abs(snapHeight(a, peek) - drag) ? b : a))
      if (near !== snap) onSnap(near)
      else if (Math.abs(drag - from.current.height) > 40) step(drag > from.current.height ? 1 : -1)
    }
    release()
  }
  const height = drag !== null ? `${drag}px` : snap === 'peek' ? `${peek}px` : snap === 'half' ? '50dvh' : 'calc(100dvh - 64px)'
  return (
    <section
      ref={box}
      className={`side sheet ${drag === null ? snap : 'dragging'}`}
      style={{ height }}
      onPointerDown={(e) => {
        if (!grabs(e.target) || !e.isPrimary) return
        from.current = { y: e.clientY, height: snapHeight(snap, peek), held: true, moved: false }
      }}
      onPointerMove={(e) => {
        if (!from.current.held) return
        const d = from.current.y - e.clientY
        if (!from.current.moved) {
          if (Math.abs(d) <= 5) return
          from.current.moved = true
          // Seulement maintenant : capturé dès le départ, un simple toucher n'atteindrait plus le bouton.
          e.currentTarget.setPointerCapture(e.pointerId)
        }
        setDrag(Math.min(snapHeight('full', peek), Math.max(peek, from.current.height + d)))
      }}
      onPointerUp={() => from.current.held && drop()}
      onPointerCancel={release}
      onClickCapture={(e) => {
        if (from.current.moved && grabs(e.target)) e.stopPropagation()
      }}
    >
      <button
        className="handle"
        data-grab
        aria-label={snap === 'peek' ? 'Agrandir le volet' : 'Réduire le volet'}
        aria-expanded={snap !== 'peek'}
        onClick={() => onSnap(snap === 'peek' ? 'half' : 'peek')}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          step(e.key === 'ArrowUp' ? 1 : -1)
        }}
      />
      {children}
    </section>
  )
}
