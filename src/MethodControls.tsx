import { ChevronDown } from 'lucide-react'
import type { Analysis } from './analysis'
import { LEVELS } from './bra'
import { lengthWhere } from './hazard'
import { LIMITS, POTENTIAL, raise, STOP, type Group, type Method, type Settings, type Verdict } from './method'
import { km } from './Profile'
import { SECTORS } from './terrain'

export const METHODS: Record<Method, [string, string]> = {
  mrd: ['MRD', 'Débutant'],
  mre: ['MRE', 'Élémentaire'],
  mrp: ['MRP', 'Expert'],
}
const GROUPS: Record<Group, string> = {
  none: 'Seul ou non précisé',
  small: '2 à 4 personnes, sans distances',
  spaced: '2 à 4 personnes, avec distances',
  big: '5 personnes ou plus, avec distances',
}

/** Rose à toucher : par défaut celle du bulletin, sinon les orientations choisies à la main. */
function RosePicker({ rose, chosen, onChange }: { rose: number[]; chosen: number[] | null; onChange(r: number[] | null): void }) {
  const on = chosen ?? rose
  const toggle = (i: number) => onChange(on.includes(i) ? on.filter((s) => s !== i) : [...on, i].sort())
  const at = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180
    return `${(70 + r * Math.cos(a)).toFixed(1)},${(70 + r * Math.sin(a)).toFixed(1)}`
  }
  return (
    <div className="orient">
      <svg viewBox="0 0 140 140" role="group" aria-label="Orientations signalées">
        {SECTORS.map((s, i) => {
          const [x, y] = at(i * 45, 47).split(',')
          return (
            <g
              key={s}
              role="checkbox"
              aria-checked={on.includes(i)}
              aria-label={s}
              tabIndex={0}
              onClick={() => toggle(i)}
              onKeyDown={(e) => {
                if (e.key !== ' ' && e.key !== 'Enter') return
                e.preventDefault()
                toggle(i)
              }}
            >
              <path d={`M70,70L${at(i * 45 - 21.5, 66)}A66,66 0 0 1 ${at(i * 45 + 21.5, 66)}Z`} />
              <text x={x} y={Number(y) + 4.5}>{s}</text>
            </g>
          )
        })}
      </svg>
      <div>
        <b>Orientations signalées</b>
        <p>{chosen ? 'Choisies à la main.' : rose.length ? 'Celles du bulletin. Touche la rose pour les changer.' : 'Aucune donnée par le bulletin. Touche la rose pour en choisir.'}</p>
        <p>{on.length ? 'Les autres comptent pour un degré de risque de moins.' : 'Sans choix, toutes comptent comme signalées.'}</p>
        {chosen && (
          <button className="link" onClick={() => onChange(null)}>
            Reprendre celles du bulletin
          </button>
        )}
      </div>
    </div>
  )
}

/** Potentiel de danger de la MRP, à affiner dans la plage de chaque niveau en vigueur. */
function PotentialPicker({ settings: s, onChange, levels }: { settings: Settings; onChange(s: Settings): void; levels: number[] }) {
  const all = [...new Set(levels.map((l) => raise(l, s)!))].sort()
  const shown = all.filter((l) => POTENTIAL[l])
  const pick = (level: number, value: number) => {
    const { [level]: _, ...others } = s.potential
    onChange({ ...s, potential: value === POTENTIAL[level].usual ? others : { ...others, [level]: value } })
  }
  return (
    <div className="potential">
      <b>Potentiel de danger</b>
      {shown.map((level) => {
        const { min, max, usual } = POTENTIAL[level]
        const value = s.potential[level] ?? usual
        return (
          <div key={level}>
            <span>Risque {level}</span>
            <div className="switch" role="radiogroup" aria-label={`Potentiel de danger au risque ${level}`}>
              {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
                <button key={n} role="radio" aria-checked={n === value} aria-label={n === usual ? `${n}, valeur habituelle` : `${n}`} onClick={() => pick(level, n)}>
                  {n === usual ? <b>{n}</b> : n}
                </button>
              ))}
            </div>
          </div>
        )
      })}
      <p className="caveat">
        {shown.length ? 'En gras, la valeur habituelle du niveau. Exemple : risque 3 juste après une période à 4, choisis 12 au lieu de 8.'
          : all.length ? 'Rien à affiner à partir du risque 4 : toute pente de 30° ou plus est hors limites.'
          : "Niveau de risque inconnu : choisis-en un pour affiner le potentiel."}
        {shown.includes(3) && ' Au risque 3, descendre sous 8 ne change rien : la MRP exige déjà un facteur de pente, d\'orientation et de groupe.'}
      </p>
    </div>
  )
}

/** Règle appliquée à un niveau donné, en une phrase. */
function rule(m: Method, level: number): string {
  if (level >= STOP[m]) return `Risque ${level} : la ${METHODS[m][0]} demande de renoncer.`
  if (m === 'mrp') return level === 4 ? 'Risque 4 : moins de 30°, pentes dominantes comprises.' : ''
  const limit = LIMITS[m][level]
  const where = m === 'mre' ? ' dans les orientations signalées' : ''
  return limit === Infinity
    ? `Risque ${level} : pas de limite de pente, prudence quand même.`
    : `Risque ${level} : moins de ${limit}°${where}${level >= 3 ? ', pentes dominantes comprises' : ''}.`
}

/** Réglages communs à la trace et à la carte du risque. `rose` : orientations du bulletin en vigueur ; `levels` : niveaux en vigueur. */
export function MethodControls({ settings: s, onChange, rose, levels }: { settings: Settings; onChange(s: Settings): void; rose: number[]; levels: number[] }) {
  return (
    <>
      <div className="switch" role="radiogroup" aria-label="Méthode de réduction du risque">
        {(Object.keys(METHODS) as Method[]).map((m) => (
          <button key={m} role="radio" aria-checked={s.method === m} onClick={() => onChange({ ...s, method: m })}>
            <b>{METHODS[m][0]}</b> {METHODS[m][1]}
          </button>
        ))}
      </div>
      <label>
        Niveau de risque
        <select value={s.level ?? ''} onChange={(e) => onChange({ ...s, level: Number(e.target.value) || null })}>
          <option value="">Celui du bulletin</option>
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              Forcer {n}, {LEVELS[n]}
            </option>
          ))}
        </select>
      </label>
      {s.method !== 'mrd' && <RosePicker rose={rose} chosen={s.rose} onChange={(rose) => onChange({ ...s, rose })} />}
      {s.method === 'mrd' && <p className="caveat">La MRD ne tient pas compte de l'orientation : mêmes limites sur tous les versants.</p>}
      {s.method === 'mrp' && (
        <>
          <PotentialPicker settings={s} onChange={onChange} levels={levels} />
          <label>
            Groupe
            <select value={s.group} onChange={(e) => onChange({ ...s, group: e.target.value as Group })}>
              {(Object.keys(GROUPS) as Group[]).map((g) => (
                <option key={g} value={g}>
                  {GROUPS[g]}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input type="checkbox" checked={s.wet} onChange={(e) => onChange({ ...s, wet: e.target.checked })} />
            Neige mouillée
          </label>
          <label className="check" title="Environ 10 à 20 cm en 3 jours par vent fort ou grand froid, 20 à 30 cm en conditions moyennes, 30 à 60 cm par temps doux et calme">
            <input type="checkbox" checked={s.fresh} onChange={(e) => onChange({ ...s, fresh: e.target.checked })} />
            Beaucoup de neige fraîche (3 derniers jours)
          </label>
          <p className="caveat">
            Distances : 10 m au moins à la montée, davantage à la descente. Le passage fréquent de skieurs n'est pas pris en compte.
          </p>
        </>
      )}
    </>
  )
}

/** Ce que dit la méthode sur cette trace : à lire en premier. */
export function VerdictCard({ settings: s, analysis: a, levels }: {
  settings: Settings
  analysis: Analysis
  /** Niveaux en vigueur sur la trace, du plus bas au plus haut. */
  levels: number[]
}) {
  const name = METHODS[s.method][0]
  const long = (...v: Verdict[]) => (a.verdicts ? lengthWhere(a.samples, a.exposures, (_, i) => v.includes(a.verdicts![i])) : 0)
  const [slope, above, stop, unknown, far] = [long('slope'), long('above'), long('stop'), long('unknown'), long('far')]
  const has = (v: Verdict) => a.verdicts?.includes(v)
  return (
    <section className="card verdict" aria-label={`Verdict de la ${name}`}>
      <div className="verdict" role="status">
        {!a.verdicts ? (
          <p className="wait">En attente du bulletin…</p>
        ) : (
          <>
            {has('stop') && (
              <p className="over">
                <b>Renoncer.</b> {km(stop)} km sont à un niveau de risque où la {name} ne permet pas de sortir.
              </p>
            )}
            {(has('slope') || has('above')) && (
              <p className="over">
                <b>{km(slope + above)} km hors des limites de la {name}</b>
                {has('slope') && ` · ${km(slope)} km dans une pente trop raide`}
                {has('above') && ` · ${km(above)} km sous une pente dominante`}
              </p>
            )}
            {has('far') && (
              <p>
                <b>{km(far)} km sous une petite pente raide, à plus de 70 m</b> (en orange). Au risque 3 la {name} regarde la pente où tu te
                trouves : ces portions restent dans ses limites, mais une avalanche partie de plus haut pourrait y arriver.
              </p>
            )}
            {has('reported') && (
              <p className="over">
                <b>{km(long('reported'))} km près d'un danger signalé par un utilisateur</b> (en brun). La {name} seule laisserait ces portions dans ses limites.
              </p>
            )}
            {has('unknown') && (
              <p className="problem">
                Non évalué sur {km(unknown)} km : niveau de risque ou relief inconnu.
                {s.level === null && ' Tu peux choisir un niveau à la main, dans les réglages.'}
              </p>
            )}
            {a.verdicts.every((v) => v === 'ok' || v === 'far' || v === 'reported') && (
              <p>Aucun point hors des limites de la {name}, ce qui ne veut pas dire que l'itinéraire est sûr.</p>
            )}
          </>
        )}
      </div>
      {levels.map((l) => rule(s.method, l)).filter(Boolean).map((r) => <p key={r}>{r}</p>)}
      {s.level !== null && <p><b>Niveau de risque choisi à la main</b>, pas celui du bulletin.</p>}
    </section>
  )
}

/** Réglages de la méthode, repliés : leur titre dit ce qui s'applique. */
export function MethodSettings({ settings: s, onChange, levels, rose }: { settings: Settings; onChange(s: Settings): void; levels: number[]; rose: number[] }) {
  const extra = [
    s.method !== 'mrd' && s.rose && 'orientations choisies à la main',
    s.method === 'mrp' && Object.keys(s.potential).length > 0 && 'potentiel affiné',
    s.method === 'mrp' && s.wet && 'neige mouillée',
    s.method === 'mrp' && s.fresh && 'neige fraîche',
  ].filter(Boolean)
  return (
    <details className="card settings">
      <summary>
        <span>
          Réglages : {METHODS[s.method].join(' ')}
          <small className={s.level === null ? undefined : 'forced'}>{[s.level === null ? 'Niveau du bulletin' : `Niveau forcé à ${s.level}`, ...extra].join(', ')}</small>
        </span>
        <ChevronDown size={18} />
      </summary>
      <div className="method">
        <MethodControls settings={s} onChange={onChange} rose={rose} levels={levels} />
      </div>
    </details>
  )
}
