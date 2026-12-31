/** Marques de montre, et la marche à suivre pour chacune. Textes à relire quand les applications des fabricants changent. */
export const BRANDS = { garmin: 'Garmin', coros: 'Coros', suunto: 'Suunto', polar: 'Polar', apple: 'Apple Watch', other: 'Autre' } as const
export type Brand = keyof typeof BRANDS
/** Comment le GPX quitte Cairn : par le menu de partage du téléphone, ou téléchargé quand le navigateur refuse de le partager. */
export type Way = 'share' | 'file'

const KEY = 'cairn.watch'
export const savedBrand = (): Brand | null => {
  const b = localStorage.getItem(KEY)
  return b !== null && Object.hasOwn(BRANDS, b) ? (b as Brand) : null
}
export const saveBrand = (b: Brand) => localStorage.setItem(KEY, b)

export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent)

type Guide = { /** Ce qu'il faut avoir avant de commencer. */ before: string; steps: string[]; help?: { label: string; url: string } }

const pick = (app: string) => `Dans la liste qui s'ouvre, choisis ${app}. Si tu ne la vois pas, fais défiler les applications et touche « Plus ».`
const open = (app: string) => `Le fichier arrive dans tes téléchargements. Ouvre l'application « Fichiers » (ou « Files »), puis « Téléchargements », touche le fichier et choisis ${app}.`
const into = (app: string, way: Way) => (way === 'share' ? pick(app) : open(app))
const keep = (way: Way) => (way === 'share' ? 'Dans la liste qui s\'ouvre, choisis « Enregistrer dans Fichiers ».' : 'Le fichier arrive dans tes téléchargements.')
const paired = (app: string) => `L'application ${app} doit être installée sur ce téléphone et reliée à ta montre.`

/** Les étapes qui suivent le bouton d'envoi, jusqu'au départ. */
export function guideFor(brand: Brand, way: Way, apple: boolean): Guide {
  switch (brand) {
    case 'garmin':
      return {
        before: paired('Garmin Connect'),
        steps: [
          into('Garmin Connect', way),
          'Dans Garmin Connect, choisis le type de parcours (randonnée, course…), puis enregistre-le.',
          'Touche « Envoyer vers l\'appareil », choisis ta montre et attends la fin de la synchronisation.',
          'Sur la montre, choisis ton activité, ouvre son menu, puis « Navigation » et « Parcours ». Choisis le tien et démarre.',
        ],
        help: { label: 'Aide de Garmin', url: 'https://support.garmin.com/fr-FR/?faq=wKuZXCaZRP4mWPX5aRz5h5' },
      }
    case 'coros':
      return {
        before: paired('COROS'),
        steps: [
          into('COROS', way),
          'Enregistre l\'itinéraire. Tu le retrouves ensuite dans la page « Explorer », avec tes itinéraires.',
          'Ouvre-le, touche en bas le bouton qui le synchronise avec ta montre, puis « Envoyer ».',
          'Sur la montre, choisis ton activité, puis cherche la navigation dans ses réglages avant de démarrer. Choisis ton itinéraire.',
        ],
        help: { label: 'Aide de Coros (en anglais)', url: 'https://support.coros.com/hc/en-us/articles/24181489692436-How-to-download-and-use-routes' },
      }
    case 'suunto':
      return {
        before: paired('Suunto'),
        steps: [
          keep(way),
          'Ouvre l\'application Suunto, va sur la carte, touche « + », puis l\'import d\'itinéraire (.gpx). Choisis le fichier.',
          'Enregistre l\'itinéraire, vérifie qu\'il est activé pour la montre, puis synchronise-la.',
          'Sur la montre, choisis ton activité, puis cherche « Itinéraires » ou « Navigation » dans ses options avant de démarrer.',
        ],
        help: {
          label: 'Aide de Suunto (en anglais)',
          url: `https://www.suunto.com/en-gb/Support/faq-articles/suunto-app/how-do-i-import-a-.gpx-file-in-suunto-app-for-${apple ? 'ios' : 'android'}`,
        },
      }
    case 'polar':
      return {
        before: 'Polar ne décrit l\'import que sur son site, pas dans l\'application du téléphone. Il te faut ton compte Polar Flow. Si c\'est difficile sur le téléphone, fais-le depuis un ordinateur.',
        steps: [
          keep(way),
          'Ouvre flow.polar.com dans ton navigateur et connecte-toi.',
          'Touche l\'icône des favoris, en haut à droite, puis « Importer un itinéraire », et choisis le fichier.',
          'Vérifie que l\'itinéraire est dans tes favoris, puis synchronise ta montre.',
          'Sur la montre, avant de démarrer, ouvre le menu rapide, puis « Itinéraires », et choisis le tien.',
        ],
        help: { label: 'Aide de Polar', url: 'https://support.polar.com/fr/how-to-import-route' },
      }
    case 'apple':
      return {
        before: 'L\'application Exercice d\'Apple n\'ouvre pas ces fichiers, à notre connaissance : il faut une autre application, par exemple WorkOutDoors (payante), sur l\'iPhone et la montre.',
        steps: [
          into('WorkOutDoors', way),
          'Dans WorkOutDoors, ouvre l\'itinéraire et envoie-le vers la montre, avec sa carte.',
          'Sur la montre, ouvre WorkOutDoors, affiche la carte, choisis l\'itinéraire et démarre.',
        ],
        help: { label: 'WorkOutDoors sur l\'App Store', url: 'https://apps.apple.com/fr/app/id1241909999' },
      }
    case 'other':
      return {
        before: 'Il faut une montre qui sait suivre un itinéraire, et son application installée sur ce téléphone.',
        steps: [
          into('l\'application de ta montre', way),
          'Si elle n\'est pas proposée, garde le fichier sur le téléphone, puis cherche « Importer un itinéraire » ou « GPX » dans cette application.',
          'Enregistre l\'itinéraire, puis synchronise la montre.',
          'Sur la montre, choisis ton activité et cherche « Navigation », « Parcours » ou « Itinéraire ».',
        ],
      }
  }
}
