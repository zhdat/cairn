export type Command = 'draw' | 'part' | 'follow' | 'create' | 'import' | 'export' | 'search' | 'layers' | 'tilt' | 'photo' | 'slopes' | 'base' | 'panel' | 'keys'

/** Une lettre seule, la même sur tous les claviers : on lit le caractère, pas la place de la touche. */
export const KEYS: Record<Command, [key: string, label: string]> = {
  draw: ['T', 'Tracer, prolonger ou terminer'],
  part: ['D', 'Modifier une partie de la trace'],
  follow: ['S', 'Suivre les chemins ou aller tout droit, en traçant'],
  create: ['N', 'Créer un nouvel itinéraire'],
  import: ['I', 'Importer un GPX'],
  export: ['E', 'Exporter en GPX'],
  search: ['R', 'Rechercher un lieu'],
  layers: ['C', 'Ouvrir ou fermer les calques'],
  tilt: ['V', 'Vue 3D'],
  photo: ['O', 'Vue photo : relief, soleil et ombres'],
  slopes: ['P', 'Afficher ou masquer les pentes'],
  base: ['F', 'Changer de fond : plan, photo, neige'],
  panel: ['M', 'Montrer ou masquer le panneau'],
  keys: ['?', 'Afficher cette liste'],
}

export const MAC = /Mac/.test(navigator.platform)
/** Touche à tenir pour tourner la carte en glissant, sans bouton droit. */
export const TURN_KEY = MAC ? 'Cmd' : 'Ctrl'

/** Champs où une lettre s'écrit, ou sert à choisir. */
const typing = (el: EventTarget | null) =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'file'].includes(el.type))

/** Commande demandée par cette touche, sinon null. Avec Ctrl, Cmd ou Alt, la touche appartient au navigateur. */
export function commandOf(e: KeyboardEvent): Command | null {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || typing(e.target)) return null
  const key = e.key.toUpperCase()
  return (Object.keys(KEYS) as Command[]).find((c) => KEYS[c][0] === key) ?? null
}
