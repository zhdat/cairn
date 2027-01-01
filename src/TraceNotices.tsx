import { length } from './geo'
import type { Leg } from './route'
import type { Sport } from './sport'

/** Ce qu'il faut savoir du calcul de la trace : lignes droites, contresens, altitudes manquantes. */
export function TraceNotices({ legs, sport, failed, gaps, onRespect, onRetryRoutes, onRetryAltitudes }: {
  legs: Leg[]
  sport: Sport
  /** Aucune altitude reçue. */
  failed: boolean
  /** Altitude inconnue par endroits. */
  gaps: boolean
  onRespect(): void
  onRetryRoutes(): void
  onRetryAltitudes(): void
}) {
const lost = legs.filter((l) => l.state === 'none').length
const loose = legs.some((l) => l.loose)
const against = legs.flatMap((l) => l.against ?? []).reduce((sum, path) => sum + length(path), 0)
const unchecked = legs.some((l) => l.against === null)
  return (
    <>
      {lost > 0 && (
        <p className="notice" role="status">
          {lost > 1 ? `${lost} tronçons en ligne droite` : '1 tronçon en ligne droite'} (en pointillés) :{' '}
          {sport === 'bike' ? 'aucune route ouverte' : 'aucun chemin ouvert'} au public à moins de 250 m, ou détour démesuré. Un chemin visible
          sur la carte peut être interdit (terrain militaire, propriété privée…) : vérifie avant d'y aller.
        </p>
      )}
      {against > 0 && (
        <p className="notice" role="status">
          <b>Contresens sur {Math.max(10, Math.round(against / 10) * 10).toLocaleString('fr-FR')} m</b>, en rouge sur la carte : à vélo, le code de la route l'interdit.
          Descends et marche à côté du vélo, ou{' '}
          <button className="link" onClick={onRespect}>respecte les sens uniques</button>.
        </p>
      )}
      {unchecked && (
        <p className="notice" role="status">
          Les sens uniques sont ignorés et les contresens n'ont pas pu être repérés partout : vérifie sur place.
        </p>
      )}
      {loose && !lost && (
        <p className="notice" role="status">
          Les pointillés rejoignent un point à l'écart du chemin, en ligne droite : rien ne dit que ça passe, ni que c'est autorisé.
        </p>
      )}
      {legs.some((l) => l.state === 'error') && (
        <p className="notice" role="status">
          Le calcul d'itinéraire ne répond pas : les pointillés sont des lignes droites.{' '}
          <button className="link" onClick={onRetryRoutes}>
            Réessayer
          </button>
        </p>
      )}
      {failed && (
        <p className="notice" role="status">
          Les altitudes IGN n'ont pas pu être chargées : dénivelé et profil indisponibles, et le GPX serait sans altitude.{' '}
          <button className="link" onClick={onRetryAltitudes}>
            Réessayer
          </button>
        </p>
      )}
      {gaps && (
        <p className="notice" role="status">
          Altitude inconnue sur une partie de la trace : le dénivelé est incomplet.
        </p>
      )}
    </>
  )
}
