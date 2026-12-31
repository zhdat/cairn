import type { Sample } from './geo'

/** Partie du profil affichée, du premier au dernier point compris. */
export type Range = { from: number; to: number }

/** En dessous (points, un tous les 20 m environ), agrandir n'apprend plus rien. */
const FEWEST = 5

/** Partie à agrandir entre deux points, dans n'importe quel ordre ; null si elle est trop courte ou sans altitude. */
export function zoomRange(samples: Sample[], a: number, b: number): Range | null {
  const [from, to] = [Math.min(a, b), Math.max(a, b)]
  if (to - from + 1 < FEWEST) return null
  return samples.slice(from, to + 1).filter((s) => s.ele !== null).length < 2 ? null : { from, to }
}

/** Morceau de `r` visible dans `view` ; null s'il est en dehors. */
export function within(r: Range, view: Range): Range | null {
  const [from, to] = [Math.max(r.from, view.from), Math.min(r.to, view.to)]
  return from <= to ? { from, to } : null
}
