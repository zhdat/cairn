import { ArrowLeftRight, Check, CircleMinus, Crop, Eraser, PencilLine, Redo2, Repeat, RotateCcwSquare, Route, Scale, Scissors, Slash, Trash2, Undo2, WandSparkles, X, type LucideIcon } from 'lucide-react'
import { Menu } from './Menu'
import { join, only, trim } from './portion'
import { km } from './Profile'
import { add, EMPTY, isLoop, outAndBack, reverse, type Plan } from './route'
import { modeFor, type Sport } from './sport'
import { tip, type Shortcut } from './tip'
import type { Portion } from './usePortion'

const Tool = ({ label, shortcut, icon: Icon, run, disabled }: { label: string; shortcut?: Shortcut; icon: LucideIcon; run(): void; disabled?: boolean }) => (
  <button onClick={run} disabled={disabled} aria-label={label} {...tip(label, shortcut)}>
    <Icon size={19} />
  </button>
)
const networkName = (sport: Sport) => (sport === 'bike' ? 'routes' : 'chemins')

/** Une partie de la trace est à choisir, ou choisie : ce qu'on peut en faire. */
export function PartToolbar({ portion, plan, sport, anyway }: { portion: Portion; plan: Plan; sport: Sport; anyway: boolean }) {
  const { chosen, edit } = portion
  return (
    <div className="toolbar" role="toolbar" aria-label="Modifier une partie">
      <Tool label="Quitter la sélection" shortcut="part" icon={X} run={portion.quit} />
      <span className="told" role="status">
        {chosen ? `${km(chosen.to.d - chosen.from.d)} km` : portion.picked ? 'Touche la fin de la partie' : 'Touche le début, sur la trace'}
      </span>
      {chosen && (
        <>
          <Menu
            text="Actions"
            label="Actions sur cette partie"
            groups={[[
              { label: `Recalculer par les ${networkName(sport)}`, icon: Route, run: () => edit((p, a, b) => join(p, a, b, modeFor(sport, true, anyway))) },
              { label: 'Mettre en ligne droite', icon: Slash, run: () => edit((p, a, b) => join(p, a, b, 'line')) },
              { label: 'Ne garder que cette partie', icon: Crop, run: () => edit(only) },
              {
                label: 'Supprimer cette partie',
                icon: Trash2,
                run: () => edit(trim),
                // Au milieu, la trace serait coupée en deux.
                disabled: (chosen.from.vertex === 0) === (chosen.to.vertex === plan.points.length - 1),
              },
            ]]}
          />
          <button className="draw" onClick={portion.retracePart}>
            <PencilLine size={19} />
            Retracer
          </button>
        </>
      )}
    </div>
  )
}

/** En traçant : corriger, choisir le mode, terminer. Ensuite : prolonger ou transformer la trace. */
export function TraceToolbar({ plan, sport, wide, drawing, follow, anyway, canUndo, canRedo, compareLabel, canCompare, commit, onUndo, onRedo, onDraw, onFollow, onAnyway, onPart, onCreate, onCompare, onClear }: {
  plan: Plan
  sport: Sport
  wide: boolean
  drawing: boolean
  follow: boolean
  /** Sens uniques ignorés. */
  anyway: boolean
  canUndo: boolean
  canRedo: boolean
  compareLabel: string
  canCompare: boolean
  commit(change: (p: Plan) => Plan): void
  onUndo(): void
  onRedo(): void
  onDraw(): void
  onFollow(): void
  onAnyway(): void
  onPart(): void
  onCreate(): void
  onCompare(): void
  onClear(): void
}) {
  const { points } = plan
  const enough = points.length > 1
  const network = networkName(sport)
  return (
    <div className="toolbar" role="toolbar" aria-label="Outils de tracé">
      <Tool label="Annuler" shortcut="undo" icon={Undo2} run={onUndo} disabled={!canUndo} />
      <Tool label="Rétablir" shortcut="redo" icon={Redo2} run={onRedo} disabled={!canRedo} />
      {drawing && (
        <button
          className="follow"
          aria-pressed={follow}
          onClick={onFollow}
          aria-label={`Suivre les ${network}`}
          {...tip(`Suivre les ${network}${sport === 'trail' ? ', en évitant les routes' : ''} : s'applique aux prochains points posés`, 'follow')}
        >
          <Route size={18} />
          <span>Suivre<span className="what"> les {network}</span></span>
        </button>
      )}
      {drawing && sport === 'bike' && follow && (
        <button
          className="follow oneway"
          aria-pressed={!anyway}
          onClick={onAnyway}
          aria-label="Respecter les sens uniques"
          {...tip(anyway ? 'Respecter les sens uniques, sur toute la trace' : 'Sens uniques respectés. Désactiver : la trace peut les prendre à contresens')}
        >
          <CircleMinus size={18} />
          <span>Sens uniques</span>
        </button>
      )}
      {!drawing && enough && (
        <Menu
          text="Modifier"
          label="Modifier la trace"
          groups={[
            [
              { label: 'Modifier une partie', about: 'La retracer, la recalculer ou la retirer', icon: Scissors, shortcut: 'part', run: onPart },
              {
                label: 'Fermer la boucle',
                about: 'Revenir au départ depuis le dernier point',
                icon: RotateCcwSquare,
                run: () => commit((p) => add(p, p.points[0], modeFor(sport, follow, anyway))),
                disabled: points.length < 3 || isLoop(plan),
              },
              { label: 'Aller-retour', about: 'Revenir par le même itinéraire', icon: Repeat, run: () => commit(outAndBack) },
              { label: 'Inverser le sens', about: 'Partir de l\'arrivée', icon: ArrowLeftRight, run: () => commit(reverse) },
              ...(sport === 'bike' && plan.modes.some((m) => m !== 'line')
                ? [{ label: anyway ? 'Respecter les sens uniques' : 'Autoriser les contresens', icon: CircleMinus, run: onAnyway }]
                : []),
            ],
            [
              // Sur ordinateur, « Créer » est dans la barre de gauche.
              ...(wide ? [] : [{ label: 'Créer un autre itinéraire', icon: WandSparkles, run: onCreate }]),
              { label: compareLabel, about: 'Mettre deux itinéraires côte à côte', icon: Scale, run: onCompare, disabled: !canCompare },
            ],
            [{ label: 'Tout effacer', about: 'Le bouton Annuler rétablit la trace', icon: Eraser, run: () => (commit(() => EMPTY), onClear()) }],
          ]}
        />
      )}
      {(drawing || enough) && (
        <button className="draw" autoFocus={drawing} aria-pressed={drawing} onClick={onDraw} {...tip(drawing ? 'Terminer le tracé' : 'Ajouter des points à la fin de la trace', 'draw')}>
          {drawing ? <Check size={19} /> : <PencilLine size={19} />}
          {drawing ? 'Terminer' : 'Prolonger'}
        </button>
      )}
    </div>
  )
}
