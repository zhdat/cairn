/**
 * Statistiques de visite (Umami, sans cookie). Le suivi automatique d'Umami reste coupé : l'adresse de la page peut contenir
 * la clé d'une trace (« #sortie=… »). Rien d'autre que ce qui est écrit ici ne part : jamais de trace, de nom ni de lieu.
 */
export type Action = 'Création automatique' | 'Import GPX' | 'Export GPX' | 'Envoi au téléphone' | 'Réception sur le téléphone' | 'Sortie préparée' | 'Comparaison' | 'Retour de sortie'
type Props = Record<string, unknown>
type Umami = { track(build: (props: Props) => Props): unknown }

const REFUSED = 'cairn-sans-statistiques'
/** Écrit dans la page par le serveur (server/stats.ts) ; absent en développement, ou sans Umami. */
const config = () => document.querySelector<HTMLMetaElement>('meta[name="umami"]')?.dataset
export const measured = () => !!config()
export const refused = () => localStorage.getItem(REFUSED) !== null
export const refuse = (no: boolean) => (no ? localStorage.setItem(REFUSED, '1') : localStorage.removeItem(REFUSED))

let page = '/'
/** Actions faites avant l'arrivée du script ; null tant que les statistiques ne sont pas lancées. */
let waiting: Props[] | null = null

const send = (extra: Props) => {
  if (refused()) return
  const umami = (window as { umami?: Umami }).umami
  if (!umami) return void (waiting && waiting.length < 20 && waiting.push(extra))
  // Du site d'origine, seulement le nom ; un lien interne ne compte pas.
  const from = URL.canParse(document.referrer) ? new URL(document.referrer).origin : ''
  umami.track((props) => ({ ...props, url: page, referrer: from === location.origin ? '' : from, ...extra }))
}

/** Compte la visite. Le script est chargé à part : sans réseau, en montagne, l'application s'ouvre sans l'attendre. */
export function startStats(version: 'ordinateur' | 'telephone') {
  const c = config()
  if (!c || refused()) return
  page = `/${version}`
  waiting = [{}]
  const script = document.createElement('script')
  script.async = true
  script.src = c.script!
  script.dataset.websiteId = c.website!
  script.dataset.autoTrack = 'false'
  script.onload = () => {
    const all = waiting ?? []
    waiting = null
    all.forEach(send)
  }
  script.onerror = () => (waiting = null)
  document.head.append(script)
}

/** Compte l'utilisation d'une fonction. */
export const count = (name: Action, data?: { sport: string }) => send({ name, ...(data && { data }) })
