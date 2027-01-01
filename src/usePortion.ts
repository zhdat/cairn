import { useCallback, useEffect, useMemo, useState } from 'react'
import type { densify, LonLat } from './geo'
import { choose, isolate, join, type Picked, type Spot } from './portion'
import { flatten, remember, type Leg, type Mode, type Plan } from './route'

/** Choix d'une partie de la trace, pour la retracer, la transformer ou la retirer. */
export function usePortion({ plan, legs, shown, line, past, drawing, setDrawing, commit, mode }: {
  plan: Plan
  legs: Leg[]
  /** Points tels qu'affichés. */
  shown: LonLat[]
  line: ReturnType<typeof densify>
  past: Plan[]
  drawing: boolean
  setDrawing(on: boolean): void
  commit(change: (p: Plan) => Plan): void
  mode: Mode
}) {
  const { points } = plan
  /** Choix d'une portion à modifier. Il ne vaut que pour les tronçons où il a été fait. */
  const [part, setPart] = useState<{ legs: Leg[]; picked: Picked | null } | null>(null)
  const portion = part?.legs === legs ? part.picked : null
  const chosenPart = portion && 'from' in portion ? portion : null
  /** Portion en cours de retraçage : son premier point, le nombre de points après elle, et la trace d'avant. */
  const [redraw, setRedraw] = useState<{ from: number; after: number; before: Plan } | null>(null)
  // Annuler jusqu'à la trace d'avant met fin au retraçage.
  const redrawing = redraw !== null && past.includes(redraw.before)
  const retrace = useMemo(() => (drawing && redraw && redrawing ? { from: redraw.from, to: points.length - 1 - redraw.after } : null), [drawing, redraw, redrawing, points])
  useEffect(() => {
    if (redraw && !redrawing) setDrawing(false)
  }, [redraw, redrawing])
  useEffect(() => {
    if (drawing) setPart(null)
    else setRedraw(null)
  }, [drawing])
  const quit = useCallback(() => setPart(null), [])
  const start = () => setPart({ legs, picked: null })
  const pick = (spots: Spot[]) => part && setPart({ legs, picked: choose(portion, spots) })
  /** Isole la portion choisie, puis la remplace. */
  const edit = (change: (p: Plan, from: number, to: number) => Plan) => {
    if (!chosenPart) return null
    const cut = isolate(plan, legs, chosenPart.from, chosenPart.to)
    remember(cut.routes)
    const next = change(cut.plan, cut.from, cut.to)
    commit(() => next)
    setPart(null)
    return cut
  }
  const retracePart = () => {
    const cut = edit((p, from, to) => join(p, from, to, mode, true))
    if (!cut) return
    setRedraw({ from: cut.from, after: cut.plan.points.length - 1 - cut.to, before: plan })
    setDrawing(true)
  }
  const partShown = useMemo(() => {
    if (retrace) return { path: flatten([], legs.slice(retrace.from, retrace.to)), ends: [shown[retrace.from], shown[retrace.to]] }
    if (!portion) return null
    if ('first' in portion) return { path: [], ends: [portion.first[0].at] }
    const { from, to } = portion
    const inner = line.filter((q) => q.d > from.d && q.d < to.d).map((q): LonLat => [q.lon, q.lat])
    return { path: [from.at, ...inner, to.at], ends: [from.at, to.at] }
  }, [retrace, portion, legs, shown, line])
  const partSpan = useMemo(() => {
    if (!chosenPart) return null
    const from = line.findIndex((q) => q.d >= chosenPart.from.d)
    const to = line.findIndex((q) => q.d >= chosenPart.to.d - 0.01)
    return { from: Math.max(0, from), to: to < 0 ? line.length - 1 : to }
  }, [chosenPart, line])
  return { active: part !== null, picked: portion, chosen: chosenPart, retrace, start, quit, pick, edit, retracePart, shown: partShown, span: partSpan }
}
export type Portion = ReturnType<typeof usePortion>
