import { CHECKS, limitAt, passageName, type Check, type Decision } from './decision'
import type { Sample } from './geo'
import { km, metres } from './Profile'
import { clock, type Plan } from './schedule'

/** Points de décision, et sur le terrain leur liste à cocher. Rien ici ne dit jamais de continuer. */
export function DecisionList({ list, line, plan, method, onPick, done, onToggle, onSwitch }: {
  list: Decision[]
  line: Sample[]
  plan: Plan | null
  method: string
  onPick(d: Decision): void
  /** Cases cochées à ce point ; absent hors du terrain. */
  done?(d: Decision): Check[]
  onToggle?(d: Decision, c: Check): void
  /** Autres sorties prêtes pour ce jour. */
  onSwitch?: { name: string; go(): void }[]
}) {
  if (!list.length) return null
  return (
    <section className="decisions" id="decisions">
      <h3>Points de décision</h3>
      <p>Où t'arrêter pour choisir, avant de t'engager. L'analyse cherche des endroits hors des pentes raides, mais elle ne voit pas tout.</p>
      <ol>
        {list.map((d, k) => {
          const limit = limitAt(plan, d.i)
          const { verdict } = d
          const on = done?.(d) ?? []
          return (
            <li key={d.i}>
              <button onClick={() => onPick(d)} title="Voir sur la carte">
                <i>{k + 1}</i>
                <span>
                  <b>{limit === null ? `km ${km(line[d.i].d)}` : `${clock(limit, true)} au plus tard`}</b>
                  <small>
                    {limit !== null && `km ${km(line[d.i].d)}, `}{line[d.i].ele !== null && `${metres(line[d.i].ele!)} m. `}
                    {d.calm ? `Ensuite, dans ${metres(Math.max(10, Math.round((line[d.passage.from].d - line[d.i].d) / 10) * 10))} m : ` : 'Aucun endroit calme repéré avant, décide avant de partir : '}
                    {passageName(d.passage).replace(/^./, (c) => c.toLowerCase())}
                  </small>
                </span>
                {verdict === 'stop' ? <em>Renoncer</em> : (verdict === 'slope' || verdict === 'above') ? <em>Hors {method}</em> : verdict === 'reported' && <em>Danger signalé</em>}
              </button>
              {onToggle && (
                <details>
                  <summary>À vérifier sur place{on.length > 0 && ` (${on.length} sur ${CHECKS.length})`}</summary>
                  {CHECKS.map(([id, label]) => (
                    <label key={id}>
                      <input type="checkbox" checked={on.includes(id)} onChange={() => onToggle(d, id)} />
                      {id === 'hour' && limit !== null ? `Il est moins de ${clock(limit, true)}` : label}
                    </label>
                  ))}
                  <p>
                    {on.length === CHECKS.length ? "Rien dans cette liste n'oblige à renoncer, mais ce n'est pas un feu vert : le choix reste le tien."
                      : 'Une case que tu ne peux pas cocher suffit pour faire demi-tour ou changer de plan.'}
                  </p>
                  {onSwitch?.map((s) => <button key={s.name} className="link" onClick={s.go}>Passer à « {s.name} »</button>)}
                </details>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
