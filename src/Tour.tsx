import { X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { place, type Box } from './tourPlace'

/** `at` : élément montré, en CSS ; sans lui, la bulle est au centre. Une étape dont l'élément n'est pas à l'écran est sautée. */
type Step = { at?: string; /** L'élément est dans le volet du téléphone, à ouvrir d'abord. */ inside?: boolean; title: string; text: string }
export type TourId = 'start' | 'trace' | 'home' | 'field'

const STEPS: Record<TourId, Step[]> = {
  start: [
    { title: 'Bienvenue sur Cairn', text: 'Cairn t\'aide à préparer tes sorties en montagne : trouver ou tracer un itinéraire, puis en vérifier le relief, la neige et la météo. Voici l\'essentiel, en moins d\'une minute.' },
    { at: '.start .sport', title: 'Choisis ton sport', text: 'Il règle le tracé, la durée estimée et ce que la carte affiche. À ski, par exemple, les pentes sont colorées d\'office.' },
    { at: '.start .primary', title: 'Créer un itinéraire', text: 'Tu décris la sortie que tu veux, Cairn cherche et te propose des parcours.' },
    { at: '.start .second', title: 'Tracer à la main', text: 'Tu touches la carte point par point. La trace peut suivre les chemins toute seule, ou aller en ligne droite.' },
    { at: '.start .others', title: 'Partir d\'une trace existante', text: 'Importe un fichier GPX ou, selon le sport, affiche les itinéraires connus et touche celui qui te plaît.' },
    { at: '.search', title: 'Rechercher un lieu', text: 'Tape un sommet, un col ou un village : la carte s\'y déplace.' },
    { at: '.rail [aria-label="Calques"]', title: 'Les calques', text: 'Fond plan, photo ou neige vue par satellite, pentes, webcams et, selon le sport, risque du bulletin et avalanches passées… Chaque calque explique ce qu\'il montre.' },
    { at: '.rail [aria-label="Vue 3D"]', title: 'Vue 3D', text: 'La carte prend du relief, sans exagération.' },
    { at: '.rail [aria-label="Vue photo"]', title: 'Vue photo', text: 'Le relief sous le soleil et les ombres du jour de ta sortie, à l\'heure que tu choisis. Les pentes et le risque y sont masqués.' },
    { at: '.legend[aria-label="Légende des pentes"]', title: 'Les couleurs des pentes', text: 'Du jaune (30°) au violet (45° et plus). Sans couleur : moins de 30°, ou pas de donnée. Elles ne disent rien de l\'état de la neige.' },
    { at: '.wide .rail [aria-label="Calques"]', title: 'Raccourcis clavier', text: 'T pour tracer, R pour rechercher, C pour les calques… La touche « ? » affiche la liste complète, qu\'on retrouve aussi dans les calques, sous « Affichage ».' },
    { at: '.app [aria-label="Mes traces"]', title: 'Mes traces', text: 'Avec un compte, tes traces s\'enregistrent et se retrouvent sur tes autres appareils. Elles sont chiffrées : toi seul peux les lire.' },
    { at: '.app [aria-label="Aide"]', title: 'À toi de jouer', text: 'Quand ta première trace sera prête, on te montrera comment la lire. Ce bouton rouvre le tutoriel à tout moment.' },
  ],
  trace: [
    { title: 'Ta trace est prête', text: 'Voici comment la lire, la modifier et l\'emporter.' },
    { at: '.side dl', title: 'Les chiffres', text: 'Distance, montée, descente, et une durée estimée sans les pauses.' },
    { at: '.toolbar', title: 'Modifier la trace', text: 'Annule, rétablis ou prolonge. Le menu « Modifier » retouche une partie, ferme la boucle, fait l\'aller-retour, inverse le sens ou efface tout. Tu peux aussi déplacer les points sur la carte.' },
    { at: '.side .risk-line', title: 'Risque d\'avalanche', text: 'Le résumé de l\'analyse de ta trace. Touche-le pour le détail quand il est disponible. C\'est une aide : elle ne dit jamais qu\'un parcours est sûr.' },
    { at: '.tools:not(.rail)', title: 'Les analyses', text: 'Chaque bouton ouvre un aspect de la sortie, comme la météo ou, en saison, la vigilance neige. Touche-le encore pour refermer le panneau. « Profil », en bas, montre ou cache le profil. Ce sont des aides : aucune ne dit qu\'un parcours est sûr.' },
    { at: '.side .tabs', title: 'Les analyses', text: 'Chaque onglet détaille un aspect de la sortie, comme la météo ou, en saison, la vigilance neige. Choisis-y ton jour et ton heure de départ. Ce sont des aides : aucune ne dit qu\'un parcours est sûr.' },
    { at: '.strip', title: 'Le profil', text: 'Survole-le pour retrouver l\'endroit sur la carte, glisse la souris pour agrandir une partie. Plus la couleur est chaude, plus la trace est raide. Les traits sous la courbe signalent les passages à surveiller.' },
    { at: '.app [aria-label="Exporter en GPX"]', title: 'Exporter', text: 'Télécharge la trace en GPX, pour une montre ou une autre application.' },
    { at: '.app [aria-label="Envoyer sur le téléphone"]', title: 'Emporter sur le terrain', text: 'Un QR code envoie la trace à Cairn sur ton téléphone, où elle s\'ouvre même sans réseau une fois préparée. De là, tu peux aussi l\'envoyer vers ta montre.' },
  ],
  home: [
    { title: 'Bienvenue sur Cairn', text: 'Cairn t\'aide à trouver un itinéraire, à vérifier ce qui t\'attend et à le suivre, sur ton téléphone ou ta montre. Tu n\'as pas besoin d\'ordinateur.' },
    { at: '.tabbar .to-create', title: '1. Trouver un itinéraire', text: 'Dans l\'onglet « Créer », décris la sortie que tu veux : Cairn te propose des parcours, et tu choisis celui qui te plaît.' },
    { title: '2. Préparer la sortie', text: 'Choisis le jour, puis touche « Préparer la sortie ». La carte et l\'analyse sont gardées sur ton téléphone, pour t\'en servir même sans réseau.' },
    { title: '3. L\'envoyer vers ta montre', text: 'Une fois la sortie prête, ouvre le volet du bas et touche « Envoyer vers ma montre ». Cairn te guide pas à pas selon ta marque. Pas de montre ? Ton téléphone suffit.' },
    { at: '.page .to-import', title: 'Tu as déjà un itinéraire ?', text: 'Importe le fichier GPX qu\'on t\'a envoyé, ou retrouve une trace de ton compte dans l\'onglet « Traces ».' },
    { at: '.tabbar .to-more', title: 'Besoin d\'aide ?', text: 'Cet onglet répond aux questions courantes et rouvre ce tutoriel à tout moment.' },
  ],
  field: [
    { title: 'Ta sortie est sur ce téléphone', text: 'Voici ce que tu verras sur le terrain.' },
    { at: '.phone .to-watch', inside: true, title: 'Envoyer vers ta montre', text: 'Dis quelle montre tu as : Cairn te donne les étapes une par une, jusqu\'au départ. À faire chez toi, avec du réseau.' },
    { at: '.now', title: 'L\'essentiel d\'un coup d\'œil', text: 'Une fois ta position activée : où tu en es, ce qu\'il reste, et le prochain passage à surveiller. Tire ce volet vers le haut pour tout voir.' },
    { at: '.map-buttons [aria-label="Me situer"]', title: 'Me situer', text: 'Recentre la carte sur toi. La position n\'est lue que quand l\'écran est allumé.' },
    { at: '.map-buttons [aria-label="Carte des pentes"]', title: 'Carte des pentes', text: 'Colore les pentes raides, à partir de 30°.' },
    { at: '.map-buttons .sos', title: 'Secours', text: 'Appelle le 112 et lis ta position aux secours, même sans internet.' },
    { at: '.map-buttons [aria-label="Sentiers interdits"]', title: 'Sentiers interdits', text: 'Montre ou cache en rouge les sentiers interdits au public.' },
    { at: '.map-buttons [aria-label="Signaler un endroit"]', title: 'Signaler un endroit', text: 'Un danger, ou l\'état de la neige ? Préviens les autres utilisateurs de Cairn.' },
    { at: '.now .risk-line', title: 'Risque d\'avalanche', text: 'Le résumé de l\'analyse. Avant de partir, ouvre le volet et touche « Mettre à jour » tant que tu as du réseau. C\'est une aide : elle ne dit jamais qu\'un parcours est sûr.' },
    { at: '.phone .to-contact', inside: true, title: 'Prévenir un proche', text: 'Prépare un message avec ton itinéraire et l\'heure à partir de laquelle s\'inquiéter. C\'est toi qui l\'envoies.' },
    { at: '.tabbar .to-trips', title: 'Tes sorties', text: 'Retrouve ici les sorties gardées, ajoute un repli, ou supprime celles qui sont finies.' },
    { at: '.tabbar .to-more', title: 'Besoin d\'aide ?', text: 'Cet onglet répond aux questions courantes et rouvre ce tutoriel à tout moment.' },
  ],
}

const KEY = 'cairn.tour'
const done = () => (localStorage.getItem(KEY) ?? '').split(' ')
export const toured = (id: TourId) => done().includes(id)

const find = (at: string) => [...document.querySelectorAll(at)].find((el) => el.getClientRects().length > 0)
const MARGIN = 6

/** Visite guidée : montre un élément après l'autre. Quittée ou finie, elle ne s'ouvre plus d'elle-même. */
export function Tour({ id, onInside, onClose }: { id: TourId; /** Ouvre ou referme le volet, selon l'élément montré. */ onInside?(inside: boolean): void; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const [steps, setSteps] = useState(() => STEPS[id].slice(0, 1))
  const [i, setI] = useState(0)
  const [spot, setSpot] = useState<{ hole: Box | null; x: number; y: number } | null>(null)
  const { at, inside = false, title, text } = steps[i]
  const last = i === steps.length - 1

  useLayoutEffect(() => {
    // Après l'affichage : le volet a pu s'ouvrir en même temps que la visite.
    setSteps(STEPS[id].filter((s) => !s.at || find(s.at)))
    box.current!.showModal()
    next.current!.focus()
  }, [id])
  useLayoutEffect(() => {
    onInside?.(inside)
    if (inside) find(at!)?.scrollIntoView({ block: 'center' })
  }, [at, inside])
  // L'élément montré peut bouger : volet qui glisse, fenêtre redimensionnée, téléphone tourné.
  useLayoutEffect(() => {
    let frame = 0
    let before = ''
    const follow = () => {
      const r = at ? find(at)?.getBoundingClientRect() : undefined
      const hole = r ? { x: r.x - MARGIN, y: r.y - MARGIN, width: r.width + 2 * MARGIN, height: r.height + 2 * MARGIN } : null
      const { offsetWidth: width, offsetHeight: height } = card.current!
      const now = { hole, ...place(hole, { width, height }, { width: innerWidth, height: innerHeight }) }
      const key = JSON.stringify(now)
      if (key !== before) setSpot(now)
      before = key
      frame = requestAnimationFrame(follow)
    }
    follow()
    return () => cancelAnimationFrame(frame)
  }, [at])

  const go = (to: number) => {
    if (to >= steps.length) box.current!.close()
    else setI(Math.max(0, to))
  }
  return (
    <dialog
      ref={box}
      className="tour"
      aria-label="Tutoriel"
      onClose={() => {
        if (!toured(id)) localStorage.setItem(KEY, [...done(), id].join(' ').trim())
        onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' && !last) go(i + 1)
        if (e.key === 'ArrowLeft') go(i - 1)
      }}
    >
      <i className={spot?.hole ? '' : 'none'} style={spot?.hole ? { left: spot.hole.x, top: spot.hole.y, width: spot.hole.width, height: spot.hole.height } : undefined} />
      <div ref={card} className="tour-card" style={{ left: spot?.x, top: spot?.y }}>
        <div aria-live="polite">
          <h2>{title}</h2>
          <p>{text}</p>
        </div>
        <button className="icon" onClick={() => box.current!.close()} aria-label="Quitter le tutoriel" title="Quitter le tutoriel">
          <X size={20} />
        </button>
        <footer>
          <span>{i + 1} sur {steps.length}</span>
          {i > 0 && <button onClick={() => go(i - 1)}>Précédent</button>}
          <button ref={next} className="primary" onClick={() => go(i + 1)}>
            {last ? 'Terminer' : 'Suivant'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
