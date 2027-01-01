import { ChevronRight, GraduationCap, LifeBuoy, Monitor, Watch } from 'lucide-react'
import { Group } from './PhoneTabs'
import { GlassSwitch } from './theme'

/** Les questions qu'on se pose vraiment, en mots simples. À relire quand l'interface change. */
const QUESTIONS: [string, string][] = [
  ['Par où commencer ?', 'Ouvre l\'onglet « Créer », décris la sortie que tu veux et choisis une proposition. Touche ensuite « Préparer la sortie » : tout est gardé sur ton téléphone. Tu n\'as pas besoin d\'ordinateur.'],
  ['Est-ce que ça marche sans réseau ?', 'Oui, si tu as préparé la sortie avec du réseau, chez toi de préférence. Attends le message « Prêt ». La veille ou le matin du départ, touche « Mettre à jour » pour rafraîchir la météo et, en saison, le bulletin avalanche.'],
  ['Comment me repérer pendant la sortie ?', 'Dans l\'onglet « Carte », touche « Me situer sur la trace ». Tu vois où tu es, ce qu\'il reste et le prochain passage à surveiller. Ta position n\'est lue que lorsque l\'écran est allumé.'],
  ['Cairn dit que ma position est refusée', 'Ouvre les réglages du téléphone, cherche les autorisations de Cairn ou de ton navigateur, et autorise la position. Rouvre ensuite Cairn.'],
  ['Comment mettre Cairn sur l\'écran d\'accueil ?', 'Sur iPhone, ouvre Cairn dans Safari, touche le bouton de partage, puis « Sur l\'écran d\'accueil ». Sur Android, ouvre le menu de Chrome, puis « Ajouter à l\'écran d\'accueil ». Ouvre ensuite Cairn par cette icône.'],
  ['C\'est quoi, un GPX ?', 'Un fichier qui contient un itinéraire. Presque toutes les montres et applications de randonnée savent le lire. Si on t\'en envoie un, ouvre l\'onglet « Sorties » et touche « Importer un GPX ».'],
  ['J\'ai préparé ma sortie sur un ordinateur', 'Sur l\'ordinateur, touche « Envoyer sur le téléphone », à côté du nom de la trace. Sur le téléphone, ouvre l\'onglet « Sorties », touche « Scanner le QR code » et vise l\'écran.'],
  ['Est-ce que Cairn me dit si c\'est sans danger ?', 'Non. Cairn aide à repérer les passages à surveiller, mais il ne voit pas tout et ne dit jamais qu\'un parcours est sûr. Regarde les conditions sur place et renonce au moindre doute.'],
  ['Que faire en cas d\'accident ?', 'Touche « SOS » sur la carte, ou « Secours » dans l\'onglet « Plus ». Tu peux appeler le 112 et lire ta position aux secours.'],
]

/** Onglet « Plus » : secours, aide et réglages. */
export function More({ onRescue, onWatch, onTour }: { onRescue(): void; onWatch(): void; onTour(): void }) {
  return (
    <>
      <Group>
        <button className="row urgent" onClick={onRescue}>
          <LifeBuoy size={21} />
          <span>Secours : appeler et donner ma position</span>
          <ChevronRight size={18} />
        </button>
      </Group>
      <Group title="Aide">
        <button className="row" onClick={onWatch}>
          <Watch size={21} />
          <span>Mettre l'itinéraire sur ma montre</span>
          <ChevronRight size={18} />
        </button>
        <button className="row" onClick={onTour}>
          <GraduationCap size={21} />
          <span>Revoir le tutoriel</span>
          <ChevronRight size={18} />
        </button>
      </Group>
      <Group title="Questions courantes">
        {QUESTIONS.map(([q, a]) => (
          <details key={q} name="help">
            <summary className="row">
              <span>{q}</span>
              <ChevronRight size={18} />
            </summary>
            <p>{a}</p>
          </details>
        ))}
      </Group>
      <Group title="Réglages">
        <GlassSwitch />
        <a className="row" href="/carte?complet">
          <Monitor size={21} />
          <span>Ouvrir le site complet</span>
          <ChevronRight size={18} />
        </a>
      </Group>
    </>
  )
}
