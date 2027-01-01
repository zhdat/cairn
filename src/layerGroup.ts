export type Item = { label: string; on: boolean; /** Affiché, mais ses données manquent. */ failed?: boolean }

export type Summary = { text: string; state: 'failed' | 'on' | 'off' }

/** Ce qu'on lit sous le titre d'un groupe replié. Un échec passe avant tout : replié, personne ne le verrait. */
export function sumUp(items: Item[]): Summary {
  const names = (list: Item[]) => list.map((i) => i.label).join(', ')
  const failed = items.filter((i) => i.on && i.failed)
  if (failed.length) return { text: `Données manquantes : ${names(failed)}`, state: 'failed' }
  const on = items.filter((i) => i.on)
  return on.length ? { text: `Affiché : ${names(on)}`, state: 'on' } : { text: names(items), state: 'off' }
}
