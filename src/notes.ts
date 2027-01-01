import type { Kept } from './trip'

export const REACHED = 'cairn.reached'
export const CHECKED = 'cairn.checked'

/** Ce qu'on garde du terrain pour chaque sortie : perdu si son départ change. */
function notes(key: string): Record<string, { start: string; value: unknown }> {
  try {
    const all = JSON.parse(localStorage.getItem(key) ?? '{}')
    return all && typeof all === 'object' ? all : {}
  } catch {
    return {}
  }
}
export function noted<T>(key: string, trip: Kept, none: T): T {
  const n = notes(key)[trip.id]
  return n?.start === trip.start ? (n.value as T) : none
}
export const note = (key: string, { id, start }: Kept, value: unknown) => localStorage.setItem(key, JSON.stringify({ ...notes(key), [id]: { start, value } }))
export function forgetNotes(id: string) {
  for (const key of [REACHED, CHECKED]) {
    const { [id]: _, ...rest } = notes(key)
    localStorage.setItem(key, JSON.stringify(rest))
  }
}
