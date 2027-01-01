import { ArrowLeftRight, Check, CircleMinus, Crop, Eraser, PencilLine, Redo2, Repeat, RotateCcwSquare, Route, Scale, Scissors, Slash, Trash2, Undo2, WandSparkles, X, type LucideIcon } from 'lucide-react'
import { Menu } from './Menu'
import { join, only, trim } from './portion'
import { km } from './Profile'
import { add, EMPTY, isLoop, outAndBack, reverse, type Plan } from './route'
import { modeFor, type Sport } from './sport'
import type { Portion } from './usePortion'

const Tool = ({ label, icon: Icon, run, disabled }: { label: string; icon: LucideIcon; run(): void; disabled?: boolean }) => (
  <button onClick={run} disabled={disabled} aria-label={label} title={label}>
    <Icon size={19} />
  </button>
)
const networkName = (sport: Sport) => (sport === 'bike' ? 'routes' : 'chemins')

/** Une partie de la trace est à choisir, ou choisie : ce qu'on peut en faire. */
export function PartToolbar({ portion, plan, sport, anyway }: { portion: Portion; plan: Plan; sport: Sport; anyway: boolean }) {
  const { chosen, edit } = portion
  return (
    <div className="toolbar" role="toolbar" aria-label="Modifier une partie">
      <Tool label="Quitter la sélection" icon={X} run={portion.quit} />
      <span className="told" role="status">
        {chosen ? `${km(chosen.to.d - chosen.from.d)} km` : portion.picked ? 'Touche la fin de la partie' : 'Touche le début, sur la trace'}
      </span>
      {chosen && (
        <>
          <Menu
            label="Autres modifications de la partie"
            actions={[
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
            ]}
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
      <Tool label="Annuler" icon={Undo2} run={onUndo} disabled={!canUndo} />
      <Tool label="Rétablir" icon={Redo2} run={onRedo} disabled={!canRedo} />
      {drawing && (
        <button
          className="follow"
          aria-pressed={follow}
          onClick={onFollow}
          aria-label={`Suivre les ${network}`}
          title={`Suivre les ${network}${sport === 'trail' ? ', en évitant les routes' : ''} : s'applique aux prochains points posés`}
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
          title={anyway ? 'Respecter les sens uniques, sur toute la trace' : 'Sens uniques respectés. Désactiver : la trace peut les prendre à contresens'}
        >
          <CircleMinus size={18} />
          <span>Sens uniques</span>
        </button>
      )}
      {!drawing && enough && wide && (
        <button className="follow" onClick={onPart} title="Choisir une partie de la trace, pour la retracer ou la retirer">
          <Scissors size={18} />
          <span>Modifier une partie</span>
        </button>
      )}
      {!drawing && enough && (
        <Menu
          label="Transformer la trace"
          actions={[
            // Sur téléphone, la barre n'a pas la place d'un bouton de plus.
            ...(wide ? [] : [{ label: 'Modifier une partie', icon: Scissors, run: onPart }]),
            {
              label: 'Fermer la boucle',
              icon: RotateCcwSquare,
              run: () => commit((p) => add(p, p.points[0], modeFor(sport, follow, anyway))),
              disabled: points.length < 3 || isLoop(plan),
            },
            { label: 'Aller-retour', icon: Repeat, run: () => commit(outAndBack) },
            { label: 'Inverser le sens', icon: ArrowLeftRight, run: () => commit(reverse) },
            ...(sport === 'bike' && plan.modes.some((m) => m !== 'line')
              ? [{ label: anyway ? 'Respecter les sens uniques' : 'Autoriser les contresens', icon: CircleMinus, run: onAnyway }]
              : []),
            { label: 'Créer un autre itinéraire', icon: WandSparkles, run: onCreate },
            { label: compareLabel, icon: Scale, run: onCompare, disabled: !canCompare },
            { label: 'Tout effacer', icon: Eraser, run: () => (commit(() => EMPTY), onClear()) },
          ]}
        />
      )}
      {(drawing || enough) && (
        <button className="draw" autoFocus={drawing} aria-pressed={drawing} onClick={onDraw}>
          {drawing ? <Check size={19} /> : <PencilLine size={19} />}
          {drawing ? 'Terminer' : 'Prolonger'}
        </button>
      )}
    </div>
  )
}
