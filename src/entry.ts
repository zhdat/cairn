/** Bouton « Créer un itinéraire » de la page d'accueil (index.html) : l'application s'ouvre sur le formulaire. */
export const asksCreate = () => location.hash === '#creer'

/** Une fois le formulaire ouvert : recharger la page ne doit pas l'ouvrir encore. */
export function forgetEntry() {
  if (asksCreate()) history.replaceState(null, '', location.pathname + location.search)
}
