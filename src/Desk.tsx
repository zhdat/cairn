import { Box, Camera, ChartArea, ChevronLeft, CircleQuestionMark, CircleUserRound, Clock, CloudSun, Layers, NotebookText, Route, Snowflake, Tent, TriangleAlert, WandSparkles, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Tab, TABS } from './tabs'
import { tip, type Shortcut } from './tip'

/** Largeur des barres d'outils et hauteur de la barre du haut, sur ordinateur ; `desk.css` les reçoit en variables. */
export const RAIL = 64
export const BAR = 52
/** Largeur du volet des calques, ancré à droite. */
export const DRAWER = 340

const ICONS: Record<Tab, LucideIcon> = { profile: Route, stages: Tent, guide: NotebookText, hazard: Snowflake, weather: CloudSun, schedule: Clock }

const KEY: Record<Tab, Shortcut> = { profile: 'trace', stages: 'schedule', guide: 'guide', hazard: 'hazard', weather: 'weather', schedule: 'schedule' }

const Tool = ({ label, title, about, shortcut, icon, on, disabled, mark, run }: {
  label: string
  title: string
  /** Infobulle, si le nom ne suffit pas. */
  about?: string
  shortcut?: Shortcut
  icon: ReactNode
  on?: boolean
  disabled?: boolean
  /** Une pastille : quelque chose est à lire ici. */
  mark?: boolean
  run(): void
}) => (
  <button aria-pressed={on} aria-label={mark ? `${title} (à lire)` : title} {...tip(about ?? title, shortcut)} disabled={disabled} onClick={run}>
    {icon}
    <span>{label}</span>
    {mark && <i />}
  </button>
)

/** Barre de gauche : ce que montre le panneau. Toucher l'outil déjà ouvert referme le panneau. */
export function ToolRail({ tabs, shown, creating, ready, busy, drawing, mark, strip, onTab, onCreate, onStrip }: {
  tabs: (typeof TABS)[number][]
  /** null : panneau fermé, ou occupé par la création. */
  shown: Tab | null
  creating: boolean
  /** Il y a une trace à analyser. */
  ready: boolean
  /** Choix d'une proposition en cours : le panneau se ferme par son propre bouton. */
  busy: boolean
  drawing: boolean
  mark: boolean
  strip: boolean
  onTab(id: Tab): void
  onCreate(): void
  onStrip(): void
}) {
  return (
    <nav className="tools" aria-label="Outils">
      {tabs.map(([id, title, label]) => {
        const Icon = ICONS[id]
        const off = busy || (!ready && id !== 'profile')
        return (
          <Tool
            key={id} label={label} icon={<Icon size={21} />} on={shown === id} disabled={off} mark={mark && id === 'profile' && shown !== id}
            title={!ready && id !== 'profile' ? `${title} : il faut d'abord une trace` : title}
            shortcut={off ? undefined : KEY[id]} run={() => onTab(id)}
          />
        )
      })}
      <hr />
      <Tool label="Créer" title="Créer un itinéraire" shortcut="create" icon={<WandSparkles size={21} />} on={creating || busy} disabled={busy || drawing} run={onCreate} />
      <Tool label="Profil" shortcut={ready ? 'strip' : undefined} title={ready ? 'Profil' : 'Profil : il faut d\'abord une trace'} icon={<ChartArea size={21} />} on={strip && ready && !busy} disabled={!ready || busy} run={onStrip} />
    </nav>
  )
}

/** Barre de droite : ce que montre la carte. */
export function MapRail({ tilted, scenic, layersOpen, placing, onTilt, onPhoto, onLayers, onPlace }: {
  tilted: boolean
  scenic: boolean
  layersOpen: boolean
  placing: boolean
  onTilt(): void
  onPhoto(): void
  onLayers(): void
  onPlace(): void
}) {
  return (
    <nav className="tools rail" aria-label="Carte">
      <Tool label="Calques" title="Calques" shortcut="layers" icon={<Layers size={21} />} on={layersOpen} run={onLayers} />
      <Tool label="3D" title="Vue 3D" shortcut="tilt" icon={<Box size={21} />} on={tilted} run={onTilt} />
      <Tool label="Photo" title="Vue photo" about="Vue photo : relief, soleil et ombres" shortcut="photo" icon={<Camera size={21} />} on={scenic} run={onPhoto} />
      <hr />
      <Tool label="Signaler" title="Signaler un endroit" about="Signaler un danger ou l'état de la neige" shortcut="report" icon={<TriangleAlert size={21} />} on={placing} run={onPlace} />
    </nav>
  )
}

/** Barre du haut : la trace à gauche, sa modification au centre, la recherche et le compte à droite. */
export function TopBar({ head, toolbar, search, onAccount, onHelp }: { head: ReactNode; toolbar: ReactNode; search: ReactNode; onAccount(): void; onHelp(): void }) {
  return (
    <header className="bar">
      <a className="brand" href="/" {...tip('Accueil de Cairn')}>
        <img src="/icon-192.png" alt="" width={28} height={28} />
        <span>Cairn</span>
      </a>
      {head}
      <div className="middle">{toolbar}</div>
      {search}
      <button className="icon" onClick={onAccount} aria-label="Mes traces" {...tip('Mes traces enregistrées')}>
        <CircleUserRound size={21} />
      </button>
      <button className="icon" onClick={onHelp} aria-label="Aide" {...tip('Aide : revoir le tutoriel')}>
        <CircleQuestionMark size={21} />
      </button>
    </header>
  )
}

/** Titre du panneau. `figures` : les chiffres de la trace, là où ils ne sont pas détaillés dessous. */
export function PanelHead({ title, figures, onFold }: { title: string; figures: string | null; onFold(): void }) {
  return (
    <header className="panel-head">
      <h2>{title}</h2>
      {figures && <span>{figures}</span>}
      <button className="icon" onClick={onFold} aria-label="Replier le panneau" {...tip('Replier le panneau', 'panel')}>
        <ChevronLeft size={19} />
      </button>
    </header>
  )
}
