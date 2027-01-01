/** Bord droit du panneau : on le tire pour l'élargir. */
export function Grip({ width, from, onChange }: { width: number; /** Bord gauche du panneau. */ from: number; onChange(w: number): void }) {
  const set = (w: number) => onChange(Math.round(Math.min(Math.min(720, innerWidth * 0.6), Math.max(350, w))))
  return (
    <div
      className="grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Largeur du panneau"
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e.clientX - from)}
      onDoubleClick={() => set(400)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') set(width - 20)
        if (e.key === 'ArrowRight') set(width + 20)
      }}
    />
  )
}
