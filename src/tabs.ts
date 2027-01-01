/** Analyses de la trace. L'ordre est celui des outils sur ordinateur, et des onglets sur téléphone. */
export const TABS = [
  ['stages', 'Étapes', 'Étapes'],
  ['guide', 'Carnet', 'Carnet'],
  ['profile', 'Trace', 'Trace'],
  ['hazard', 'Vigilance neige', 'Neige'],
  ['weather', 'Météo', 'Météo'],
  ['schedule', 'Horaire', 'Horaire'],
] as const
export type Tab = (typeof TABS)[number][0]

/** Ce qui a un sens pour cette trace. Sur ordinateur, le résumé de la trace vient toujours en premier. */
export function tabsOf({ wide, stages, guide, risky, overnight }: {
  wide: boolean
  /** Sortie de plusieurs jours, avec ses étapes. */
  stages: boolean
  /** Sortie créée avec un carnet de route. */
  guide: boolean
  /** Une avalanche est possible : sport, saison et altitude. */
  risky: boolean
  /** Une nuit dehors : l'horaire d'une journée n'a plus de sens. */
  overnight: boolean
}): (typeof TABS)[number][] {
  const shown = TABS.filter(([id]) => (id !== 'stages' || stages) && (id !== 'guide' || guide) && (id !== 'hazard' || risky) && (id !== 'schedule' || !(stages || overnight)))
  return wide ? [...shown.filter(([id]) => id === 'profile'), ...shown.filter(([id]) => id !== 'profile')] : shown
}
