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

/** Volet du téléphone : il recouvre la carte sans la redimensionner. */
export function Sheet({ snap, peek, onSnap, children }: { snap: Snap; /** Hauteur (px) du volet réduit. */ peek: number; onSnap(s: Snap): void; children: ReactNode }) {
  const [drag, setDrag] = useState<number | null>(null)
  const from = useRef({ y: 0, height: 0, moved: false })
  const handle = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Sinon Chrome y voit un défilement lancé et ignore le toucher suivant. React n'offre pas d'écoute non passive.
    const stop = (e: TouchEvent) => e.preventDefault()
    const el = handle.current!
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])
  const step = (by: 1 | -1) => onSnap(ORDER[Math.min(2, Math.max(0, ORDER.indexOf(snap) + by))])
  const drop = () => {
    if (drag !== null && from.current.moved) {
      // La hauteur la plus proche, mais un geste franc suffit à changer de cran.
      const near = ORDER.reduce((a, b) => (Math.abs(snapHeight(b, peek) - drag) < Math.abs(snapHeight(a, peek) - drag) ? b : a))
      if (near !== snap) onSnap(near)
      else if (Math.abs(drag - from.current.height) > 40) step(drag > from.current.height ? 1 : -1)
    }
    setDrag(null)
  }
  const height = drag !== null ? `${drag}px` : snap === 'peek' ? `${peek}px` : snap === 'half' ? '50dvh' : 'calc(100dvh - 64px)'
  return (
    <section className={`side sheet ${drag === null ? snap : ''}${drag !== null ? ' dragging' : ''}`} style={{ height }}>
      <button
        ref={handle}
        className="handle"
        aria-label={snap === 'peek' ? 'Agrandir le volet' : 'Réduire le volet'}
        aria-expanded={snap !== 'peek'}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          from.current = { y: e.clientY, height: snapHeight(snap, peek), moved: false }
          setDrag(from.current.height)
        }}
        onPointerMove={(e) => {
          if (drag === null) return
          const d = from.current.y - e.clientY
          if (Math.abs(d) > 5) from.current.moved = true
          setDrag(Math.min(snapHeight('full', peek), Math.max(peek, from.current.height + d)))
        }}
        onPointerUp={drop}
        onPointerCancel={() => setDrag(null)}
        onClick={() => {
          if (!from.current.moved) onSnap(snap === 'peek' ? 'half' : 'peek')
          from.current.moved = false
        }}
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
