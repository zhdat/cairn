import { Bike, Footprints, Mountain, MountainSnow, TreePine, type LucideIcon } from 'lucide-react'
import { SPORTS, type Sport } from './sport'

const ICONS: Record<Sport, LucideIcon> = { ski: MountainSnow, hike: Mountain, trail: TreePine, run: Footprints, bike: Bike }

export function SportPicker({ sport, onChange }: { sport: Sport; onChange(s: Sport): void }) {
  return (
    <div className="sport">
      <div role="radiogroup" aria-label="Sport">
        {(Object.keys(SPORTS) as Sport[]).map((id) => {
          const Icon = ICONS[id]
          return (
            <button key={id} type="button" role="radio" aria-checked={sport === id} onClick={() => onChange(id)}>
              <Icon size={20} />
              {SPORTS[id].label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
