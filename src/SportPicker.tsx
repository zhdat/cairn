import { Bike, Footprints, Milestone, Mountain, MountainSnow, Trees, type LucideIcon } from 'lucide-react'
import { useEffect } from 'react'
import { SPORTS, type Sport } from './sport'

const ICONS: [Sport, LucideIcon][] = [['ski', MountainSnow], ['hike', Mountain], ['run', Footprints], ['bike', Bike]]
/** La course se fait sur route ou en trail : un seul bouton, puis ce choix. Ce restent deux sports, avec leur allure et leurs chemins. */
export const running = (sport: Sport) => sport === 'run' || sport === 'trail'
/** Une trace de trail porte la même icône que dans le choix « Trail ». */
export const sportIcon = (sport: Sport): LucideIcon | undefined => (sport === 'trail' ? Trees : ICONS.find(([id]) => id === sport)?.[1])
/** Le dernier choisi : revenir à la course le retrouve. */
let last: Sport = 'run'

export function SportPicker({ sport, onChange }: { sport: Sport; onChange(s: Sport): void }) {
  useEffect(() => {
    if (running(sport)) last = sport
  }, [sport])
  return (
    <>
      <div className="sport">
        <div role="radiogroup" aria-label="Sport">
          {ICONS.map(([id, Icon]) => {
            const on = id === 'run' ? running(sport) : sport === id
            return (
              <button key={id} type="button" role="radio" aria-checked={on} onClick={() => !on && onChange(id === 'run' ? last : id)}>
                <Icon size={20} />
                {SPORTS[id].label}
              </button>
            )
          })}
        </div>
      </div>
      {running(sport) && (
        <div className="switch variant" role="radiogroup" aria-label="Type de course">
          {(['run', 'trail'] as const).map((id) => (
            <button key={id} type="button" role="radio" aria-checked={sport === id} onClick={() => sport !== id && onChange(id)}>
              {id === 'run' ? <Milestone size={17} /> : <Trees size={17} />}
              {id === 'run' ? 'Route' : 'Trail'}
            </button>
          ))}
        </div>
      )}
    </>
  )
}
