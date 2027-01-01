import type { Entry } from './account'

/** Au-delà, la liste repousserait tout le reste : « Mes traces » les montre toutes. */
export const RECENT = 4

/** Les dernières enregistrées d'abord. Celles qu'on n'a pas pu déchiffrer restent dans « Mes traces », où l'on peut les supprimer. */
export const latest = (all: Entry[]) => all.filter((e) => e.distance > 0).sort((a, b) => b.updated - a.updated).slice(0, RECENT)
