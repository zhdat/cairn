import { GraduationCap, Watch } from 'lucide-react'
import { useEffect, useRef } from 'react'

/** Aide du téléphone : les questions qu'on se pose vraiment, en mots simples. À relire quand l'interface change. */
const QUESTIONS: [string, string][] = [
  ['Par où commencer ?', 'Touche « Créer un itinéraire », décris la sortie que tu veux et choisis une proposition. Touche ensuite « Préparer la sortie » : tout est gardé sur ton téléphone. Tu n\'as pas besoin d\'ordinateur.'],
  ['Est-ce que ça marche sans réseau ?', 'Oui, si tu as préparé la sortie avec du réseau, chez toi de préférence. Attends le message « Prêt ». La veille ou le matin du départ, touche « Mettre à jour » pour rafraîchir la météo et, en saison, le bulletin avalanche.'],
  ['Comment me repérer pendant la sortie ?', 'Touche « Me situer sur la trace ». Tu vois où tu es, ce qu\'il reste et le prochain passage à surveiller. Ta position n\'est lue que lorsque l\'écran est allumé.'],
  ['Cairn dit que ma position est refusée', 'Ouvre les réglages du téléphone, cherche les autorisations de Cairn ou de ton navigateur, et autorise la position. Rouvre ensuite Cairn.'],
  ['Comment mettre Cairn sur l\'écran d\'accueil ?', 'Sur iPhone, ouvre Cairn dans Safari, touche le bouton de partage, puis « Sur l\'écran d\'accueil ». Sur Android, ouvre le menu de Chrome, puis « Ajouter à l\'écran d\'accueil ». Ouvre ensuite Cairn par cette icône.'],
  ['C\'est quoi, un GPX ?', 'Un fichier qui contient un itinéraire. Presque toutes les montres et applications de randonnée savent le lire. Si on t\'en envoie un, touche « Importer un GPX ».'],
  ['J\'ai préparé ma sortie sur un ordinateur', 'Sur l\'ordinateur, touche « Envoyer sur le téléphone », à côté du nom de la trace. Sur le téléphone, touche « Scanner le QR code » et vise l\'écran.'],
  ['Est-ce que Cairn me dit si c\'est sans danger ?', 'Non. Cairn aide à repérer les passages à surveiller, mais il ne voit pas tout et ne dit jamais qu\'un parcours est sûr. Regarde les conditions sur place et renonce au moindre doute.'],
  ['Que faire en cas d\'accident ?', 'Touche « SOS » sur la carte, ou « Secours » à l\'accueil. Tu peux appeler le 112 et lire ta position aux secours.'],
]

export function HelpDialog({ onWatch, onTour, onClose }: { onWatch(): void; onTour(): void; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  useEffect(() => box.current!.showModal(), [])
  return (
    <dialog ref={box} className="send guided" aria-labelledby="help-title" onClose={onClose}>
      <div>
        <h2 id="help-title">Aide</h2>
        <button className="second" onClick={onWatch}>
          <Watch size={18} />
          Mettre l'itinéraire sur ma montre
        </button>
        <button className="second" onClick={onTour}>
          <GraduationCap size={18} />
          Revoir le tutoriel
        </button>
        <div>
          {QUESTIONS.map(([q, a]) => (
            <details key={q} name="help">
              <summary>{q}</summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
        <button className="link" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
