import { memo, type ReactNode } from 'react'
import { covers, LEVELS, PERSISTENT, PROBLEMS, remotePossible, type Bulletin, type Rating, type Reason } from './bra'
import { startIndex, type Async, type Avalanche, type Outing } from './Conditions'
import type { Sample } from './geo'
import { lengthWhere, slopeClass, type Passage } from './hazard'
import { LIMITS, POTENTIAL, raise, STOP, worst, type Group, type Method, type Settings, type Verdict } from './method'
import { RiskIndex } from './RiskIndex'
import { km, metres } from './Profile'
import { daysTo, inDays, LAST_FORECAST, today } from './season'
import { SECTORS, sector, STEEP, TooLong, type Exposure } from './terrain'
import type { Ring, Walk } from './typical'
import { sky, TRANSPORT, type Loading, type Place, type Weather } from './weather'

export type Analysis = {
  line: unknown
  samples: Sample[]
  exposures: Exposure[]
  passages: Passage[]
  ratings: Rating[] | null
  /** Verdict de la méthode de réduction en chaque point ; null tant que le bulletin charge. */
  verdicts: Verdict[] | null
  /** Indice de risque (0 à 3) en chaque point. */
  risks: (number | null)[] | null
  /** Terrain avalancheux typique, quel que soit le bulletin, et passages à pied probables. */
  rings: Ring[]
  walks: Walk[]
  /** Les zones d'avalanche connues ont pu être lues ; null tant qu'elles chargent. */
  zones: boolean | null
}
export type Totals = { steep: number; above: number }
export const totals = (a: Analysis): Totals => ({
  steep: lengthWhere(a.samples, a.exposures, (x) => (x.slope ?? 0) >= STEEP),
  above: lengthWhere(a.samples, a.exposures, (x) => x.above > 0),
})

const names = (s: number[]) => s.map((i) => SECTORS[i]).join(', ')
const Retry = ({ onClick }: { onClick(): void }) => (
  <button className="link" onClick={onClick}>
    Réessayer
  </button>
)

export function OutingPicker({ outing, onChange }: { outing: Outing; onChange(o: Outing): void }) {
  const label = (n: number) =>
    n === 0
      ? "Aujourd'hui"
      : n === 1
        ? 'Demain'
        : new Date(Date.now() + n * 86400_000).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'Europe/Paris' })
  return (
    <div className="outing">
      <span>Départ</span>
      <select value={Math.min(outing.day, LAST_FORECAST + 1)} onChange={(e) => onChange({ ...outing, day: Number(e.target.value) })} aria-label="Jour de départ">
        {[0, 1, 2, 3].map((n) => (
          <option key={n} value={n}>
            {label(n)}
          </option>
        ))}
        <option value={LAST_FORECAST + 1}>Plus tard</option>
      </select>
      {outing.day > LAST_FORECAST && (
        <input
          type="date"
          value={inDays(outing.day)}
          min={today()}
          onChange={(e) => e.target.value && onChange({ ...outing, day: Math.max(0, daysTo(e.target.value)) })}
          aria-label="Date de départ"
        />
      )}
      <select value={outing.hour} onChange={(e) => onChange({ ...outing, hour: Number(e.target.value) })} aria-label="Heure de départ">
        {Array.from({ length: 24 }, (_, h) => (
          <option key={h} value={h}>
            {h} h
          </option>
        ))}
      </select>
    </div>
  )
}

const REASONS: Record<Reason, string> = {
  'key-missing': 'clé Météo-France absente du fichier .env',
  'key-expired': 'la clé Météo-France a expiré, génère-en une nouvelle avec une durée plus longue',
  'key-refused': 'clé Météo-France refusée',
  none: 'aucun bulletin publié pour ce massif',
  upstream: 'Météo-France ne répond pas correctement',
}
const when = (t: string) =>
  new Date(`${t.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) +
  (t.length > 10 ? ` à ${Number(t.slice(11, 13))} h` : '')

/** Rose des orientations : les secteurs signalés par le bulletin sont pleins. */
function Rose({ sectors }: { sectors: number[] }) {
  const at = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180
    return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`
  }
  const label = sectors.length === 8 ? 'Toutes les orientations signalées' : sectors.length ? `Orientations signalées : ${names(sectors)}` : 'Aucune orientation signalée'
  return (
    <svg className="rose" viewBox="0 0 64 64" role="img" aria-label={label}>
      <title>{label}</title>
      {SECTORS.map((s, i) => (
        <path key={s} d={`M32,32L${at(i * 45 - 21, 22)}A22,22 0 0 1 ${at(i * 45 + 21, 22)}Z`} className={sectors.includes(i) ? 'on' : ''} />
      ))}
      <text x="32" y="8">N</text>
    </svg>
  )
}

const Level = ({ level, later }: { level: number; later: number | null }) => (
  <span className="levels">
    <b className={`level l${level}`}>{level}</b>
    {later !== null && (
      <>
        <span aria-label="évoluant vers">→</span>
        <b className={`level l${later}`}>{later}</b>
      </>
    )}
  </span>
)

function BulletinCard({ id, name, bulletin: b, start }: { id: number; name: string; bulletin: Bulletin; start: string }) {
  const cover = covers(b, start)
  const max = b.risks && Math.max(...b.risks.flatMap((r) => [r.level, r.later ?? 0]))
  const bands = b.risks && b.altitude !== null ? [b.risks[1], b.risks[0]] : b.risks
  return (
    <section className={`card bulletin${cover === 'yes' ? '' : ' out'}`}>
      <header>
        <div>
          <h3>{name}</h3>
          <p>{max ? `Risque ${LEVELS[max]}` : 'Risque non chiffré'}</p>
        </div>
        {bands && (
          <ul>
            {bands.map((r, i) => (
              <li key={i}>
                <Level {...r} />
                {b.altitude !== null && (i === 0 ? `au-dessus de ${metres(b.altitude)} m` : 'en dessous')}
              </li>
            ))}
          </ul>
        )}
        <Rose sectors={b.rose} />
      </header>
      {b.altitude === null && b.risks?.length === 2 && <p>{b.comment}</p>}
      {b.problems && b.problems.length > 0 && (
        <p className="tags" aria-label="Situations avalancheuses">
          {b.problems.map((n) => <em key={n} className={n === PERSISTENT ? 'weak' : ''}>{PROBLEMS[n]}</em>)}
          {remotePossible(b) && <em className="weak">Déclenchement à distance</em>}
        </p>
      )}
      {b.problems?.includes(PERSISTENT) && (
        <p>Une couche fragile persistante peut rester instable des semaines, sans signe visible en surface.</p>
      )}
      {b.remote && b.remote.length > 0 && (
        <div>
          <p>
            <b>Le bulletin parle de déclenchement à distance</b>
            {remotePossible(b) && " : une plaque peut partir au-dessus de toi alors que tu es sur du plat. Reste à l'écart sous les pentes raides."}
          </p>
          {b.remote.map((s) => <blockquote key={s}>« {s} »</blockquote>)}
        </div>
      )}
      {b.warning && <p className="problem">{b.warning}</p>}
      {cover !== 'yes' && (
        <p className="problem">
          <b>Ne couvre pas ton départ</b>
          {cover === 'too-late'
            ? ` : valable jusqu'à ${when(b.until)}. Le suivant paraît en général la veille vers 16 h.`
            : ' : publié après.'}
          {cover === 'too-late' && b.next.day === start.slice(0, 10) && b.next.level && ` Tendance : risque maximal ${b.next.level}/5.`}
        </p>
      )}
      <a className="pdf" href={`/api/bra/${id}.pdf`} target="_blank" rel="noreferrer">
        Bulletin complet (PDF)
      </a>
      <details>
        <summary>Lire le bulletin</summary>
        <p className="text">{b.summary}</p>
        <p className="text">{b.stability}</p>
        <p className="text">{b.quality}</p>
        {b.next.day && (
          <p className="text">
            <b>Tendance pour {when(b.next.day)}</b>
            {b.next.level && ` : risque maximal ${b.next.level}/5`}
            {'\n'}
            {b.next.text}
          </p>
        )}
        <p className="caveat">
          Météo-France, publié {when(b.issued)}, valable jusqu'à {when(b.until)}
          {b.amended && ' (bulletin modifié)'}.
        </p>
      </details>
    </section>
  )
}

function Bulletins({ avalanche: a, start, retry }: { avalanche: Async<Avalanche>; start: string; retry(): void }) {
  if (a.state === 'error')
    return (
      <p className="problem">
        Bulletin avalanche indisponible. <Retry onClick={retry} />
      </p>
    )
  if (a.state !== 'ok') return <p className="wait">Chargement du bulletin avalanche…</p>
  const { answers, each } = a.value
  return (
    <>
      {each.includes(null) && (
        <p className="problem">
          {answers.length ? 'Une partie de la trace' : 'Cette trace'} est hors des massifs couverts par le bulletin avalanche.
        </p>
      )}
      {answers.map((x) =>
        'bulletin' in x ? (
          <BulletinCard key={x.id} id={x.id} name={x.name} bulletin={x.bulletin} start={start} />
        ) : (
          <p key={x.id} className="problem">
            <b>{x.name} : pas de bulletin avalanche</b> ({REASONS[x.reason]}).{' '}
            <a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noreferrer">
              Lis-le sur Météo-France
            </a>
            . <Retry onClick={retry} />
          </p>
        ),
      )}
    </>
  )
}

function WindSummary({ weather: w, loading, retry }: { weather: Async<Weather>; loading: Loading | null; retry(): void }) {
  if (w.state === 'error')
    return (
      <p className="problem">
        Vent des 3 derniers jours indisponible : son effet n'est pas pris en compte. <Retry onClick={retry} />
      </p>
    )
  if (w.state !== 'ok') return <p className="wait">Analyse du vent…</p>
  if (!loading) return <p className="problem">Pas de données de vent pour cette heure de départ.</p>
  return (
    <p>
      {loading.missing > 0 && <b>Vent inconnu pendant {loading.missing} h. </b>}
      {loading.sectors.length ? (
        <>
          <b>Neige soufflée probable en versants {names(loading.sectors)}</b> : {loading.windy} h
        </>
      ) : (
        <>Pas de transport de neige marqué selon le modèle : {loading.windy} h</>
      )}{' '}
      de vent à plus de {TRANSPORT} km/h vers {metres(w.value.wind.altitude)} m sur 72 h (maximum {Math.round(loading.max)} km/h),{' '}
      {Math.round(loading.snow)} cm de neige prévus au point haut.
    </p>
  )
}

function Change({ now, before }: { now: number; before: number | undefined }) {
  const d = before === undefined ? 0 : now - before
  if (Math.abs(d) < 10) return null
  return (
    <small className="change">
      {d < 0 ? '−' : '+'}
      {Math.abs(d) < 1000 ? `${Math.round(Math.abs(d) / 10) * 10} m` : `${km(Math.abs(d))} km`} depuis la modification
    </small>
  )
}

const METHODS: Record<Method, [string, string]> = {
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

function Reduction({ settings: s, onChange, analysis: a, levels, rose }: {
  settings: Settings
  onChange(s: Settings): void
  analysis: Analysis
  /** Niveaux en vigueur sur la trace, du plus bas au plus haut. */
  levels: number[]
  rose: number[]
}) {
  const name = METHODS[s.method][0]
  const long = (...v: Verdict[]) => (a.verdicts ? lengthWhere(a.samples, a.exposures, (_, i) => v.includes(a.verdicts![i])) : 0)
  const [slope, above, stop, unknown, far] = [long('slope'), long('above'), long('stop'), long('unknown'), long('far')]
  const has = (v: Verdict) => a.verdicts?.includes(v)
  return (
    <section className="card method">
      <h3>Méthode de réduction du risque</h3>
      <MethodControls settings={s} onChange={onChange} rose={rose} levels={levels} />
      {levels.map((l) => rule(s.method, l)).filter(Boolean).map((r) => <p key={r}>{r}</p>)}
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
                {s.level === null && ' Tu peux choisir un niveau à la main.'}
              </p>
            )}
            {a.verdicts.every((v) => v === 'ok' || v === 'far' || v === 'reported') && (
              <p>Aucun point hors des limites de la {name}, ce qui ne veut pas dire que l'itinéraire est sûr.</p>
            )}
          </>
        )}
      </div>
    </section>
  )
}

/** Pourquoi la distance de sécurité change d'un endroit à l'autre. */
export function SafeDistance() {
  return (
    <details>
      <summary>À quelle distance d'une pente est-on à l'abri ?</summary>
      <p>
        Il n'y a pas de distance fixe : elle dépend de la hauteur de la pente et du terrain en dessous. Cairn part du plus haut départ
        possible et descend à 25° : tout ce qui se trouve sous cette ligne peut être atteint.
      </p>
      <p>
        Repère, à l'horizontale depuis le départ : environ 110 m pour 50 m de dénivelé, 215 m pour 100 m, 430 m pour 200 m. Une bosse ou une
        crête arrête la zone plus tôt.
      </p>
      <p>
        Au risque 3, la trace est rouge si cette pente est à moins de 70 m ou fait 3 hectares ou plus. Plus petite et plus loin, elle met la
        trace en orange. À partir du risque 4, tout ce qui peut être atteint compte.
      </p>
      <p>
        Pourquoi 25° : sur près de 19 000 avalanches relevées par satellite en Suisse, l'angle moyen entre le départ et l'arrêt est de 33°.
        Environ 1 sur 10 descend plus loin que 25°. Avec 30°, ce serait 3 sur 10, pour ne gagner que 80 m sous une pente de 200 m.
      </p>
      <p>
        La plupart des plaques de skieur s'arrêtent bien avant : la moitié font moins de 150 m de long. Une très grosse avalanche, elle, va plus loin. La recherche s'arrête à 700 m, donc sous une face de plus de 300 m de
        haut, la zone réelle peut dépasser celle affichée.
      </p>
    </details>
  )
}

const GRADES = ['', 'Terrain avalancheux', 'Terrain avalancheux typique', 'Terrain avalancheux très typique']

/** Ce que dit le terrain seul : à regarder même quand le bulletin est favorable. */
function Ground({ analysis: a }: { analysis: Analysis }) {
  const most = Math.max(0, ...a.rings.map((r) => r.grade))
  const walked = a.walks.reduce((sum, w) => sum + a.samples[w.to].d - a.samples[w.from].d, 0)
  return (
    <section className="card ground">
      <h3>Terrain, sans le bulletin</h3>
      <p>
        <svg viewBox="0 0 28 28" aria-hidden><circle cx="14" cy="14" r="6" /><circle cx="14" cy="14" r="11" /></svg>
        {most
          ? `${a.rings.length} point${a.rings.length > 1 ? 's' : ''} en terrain avalancheux, dont ${a.rings.filter((r) => r.grade === 3).length} très typique${a.rings.filter((r) => r.grade === 3).length > 1 ? 's' : ''}. À évaluer sur place même par risque faible.`
          : 'Aucun point typique repéré, ce qui ne veut pas dire que le terrain est sûr.'}
      </p>
      <p>
        <svg viewBox="0 0 28 28" aria-hidden><path d="M3 14h22" /></svg>
        {a.walks.length
          ? `${a.walks.length} passage${a.walks.length > 1 ? 's' : ''} à pied probable${a.walks.length > 1 ? 's' : ''}, ${Math.round(walked / 10) * 10} m environ.`
          : 'Aucun passage à pied repéré.'}
      </p>
      {a.zones === false && <p className="problem">Zones d'avalanche connues indisponibles : les anneaux sont sous-estimés.</p>}
      <details>
        <summary>Comment c'est calculé</summary>
        <p>
          <b>Anneaux gris</b> (1 à 3) : pente de 30° ou plus, plus de 35°, grande pente de 3 hectares ou plus, couloir ou combe, zone
          d'avalanche connue (CLPA). Plus il y a de critères réunis, plus il y a d'anneaux. Pas d'anneau en forêt dense, sauf dans une zone
          d'avalanche connue.
        </p>
        <p>
          <b>Forêt dense</b> : arbres de 5 m ou plus couvrant au moins 70 % du sol, sans trouée, d'après le LiDAR de l'IGN. Les troncs ancrent
          le manteau : ces pentes ne comptent pas comme départ possible au-dessus de toi. Une pente traversée, elle, garde son verdict : la
          méthode ne connaît pas la forêt. Une forêt où l'on skie bien est trop claire pour protéger, et les arbres n'arrêtent pas une avalanche
          partie de plus haut.
        </p>
        <p>
          <b>Pointillés blancs</b> : 40° ou plus sur la trace, ou 35° sur une arête ou dans un couloir. La neige et ton niveau décident du reste.
        </p>
        <p>Idées reprises de Skitourenguru, avec nos propres seuils, non validés par un spécialiste.</p>
      </details>
    </section>
  )
}

const VERBS = { steep: 'Pente traversée', above: 'Pente raide au-dessus' }

export const Vigilance = memo(function Vigilance(props: {
  empty: boolean
  exposures: Async<Exposure[]>
  /** Dernière analyse connue ; `stale` si la trace a changé depuis. */
  analysis: Analysis | null
  stale: boolean
  before: Totals | null
  weather: Async<Weather>
  loading: Loading | null
  avalanche: Async<Avalanche>
  uncovered: boolean
  start: string
  settings: Settings
  onSettings(s: Settings): void
  levels: number[]
  /** Orientations signalées par les bulletins de la trace. */
  rose: number[]
  onRetry(): void
  onRetryWeather(): void
  onRetryAvalanche(): void
  /** Premier point du passage montré sur la carte. */
  picked: number | null
  onPick(p: Passage, a: Analysis): void
  /** Graphique des points clés. */
  keys?: ReactNode
}) {
  const { analysis: a, exposures: e, stale } = props
  if (props.empty) return <p className="empty">Trace un itinéraire : les passages à surveiller s'afficheront ici.</p>
  const sum = a && totals(a)
  return (
    <div className="vigilance">
      <Bulletins avalanche={props.avalanche} start={props.start} retry={props.onRetryAvalanche} />
      {e.state === 'error' ? (
        <p className="problem">
          {e.error instanceof TooLong ? (
            'Trace trop longue pour analyser le relief. Découpe-la en plusieurs sorties.'
          ) : (
            <>
              Le relief n'a pas pu être chargé : <b>aucune analyse n'a été faite</b>. <Retry onClick={props.onRetry} />
            </>
          )}
        </p>
      ) : !a || !sum ? (
        <p className="wait">Analyse du relief…</p>
      ) : (
        <div className={stale ? 'stale' : ''} aria-busy={stale}>
          {stale && <p className="wait">Trace modifiée, nouvelle analyse en cours…</p>}
          <Reduction settings={props.settings} onChange={props.onSettings} analysis={a} levels={props.levels} rose={props.rose} />
          <RiskIndex samples={a.samples} risks={a.risks} />
          {props.keys}
          <Ground analysis={a} />
          <div className="tiles">
            <div className="card">
              <strong>{km(sum.steep)} km</strong>
              <span>dans des pentes de 30° ou plus</span>
              {!stale && <Change now={sum.steep} before={props.before?.steep} />}
            </div>
            <div className="card">
              <strong>{km(sum.above)} km</strong>
              <span>sous des pentes raides</span>
              {!stale && <Change now={sum.above} before={props.before?.above} />}
            </div>
          </div>
          <SafeDistance />
          {a.exposures.some((x) => x.partial) && (
            <p className="problem">Relief en partie inconnu autour de la trace (frontière ?) : analyse incomplète.</p>
          )}
          {a.exposures.some((x) => x.wood === null) && (
            <p className="problem">Hauteur des arbres indisponible par endroits : la forêt n'y est pas prise en compte.</p>
          )}
          <WindSummary weather={props.weather} loading={props.loading} retry={props.onRetryWeather} />
          <h3>{a.passages.length ? `${a.passages.length} passage${a.passages.length > 1 ? 's' : ''} à surveiller` : 'Passages'}</h3>
          {a.passages.length > 0 ? (
            <ol>
              {a.passages.map((p, i) => (
                <PassageItem key={p.from} passage={p} analysis={a} rating={a.ratings?.[i]} method={METHODS[props.settings.method][0]} uncovered={props.uncovered} current={!stale && props.picked === p.from} onPick={() => props.onPick(p, a)} />
              ))}
            </ol>
          ) : (
            <p>Aucun passage signalé par ces critères, ce qui ne veut pas dire que l'itinéraire est sûr.</p>
          )}
        </div>
      )}
      <p className="caveat">
        Aide à la préparation, pas un avis de sécurité. Le niveau du bulletin vaut pour tout un massif, pas pour une pente
        précise. Les pentes de moins de 30°, les très grandes avalanches et le vent local ne sont pas évalués.
      </p>
    </div>
  )
})

function PassageItem({ passage: p, analysis: a, rating: r, method, uncovered, current, onPick }: {
  passage: Passage
  analysis: Analysis
  rating: Rating | undefined
  method: string
  uncovered: boolean
  current: boolean
  onPick(): void
}) {
  const verdict = a.verdicts && worst(a.verdicts.slice(p.from, p.to + 1))
  const span = a.exposures.slice(p.from, p.to + 1)
  const near = Math.min(...span.map((e) => e.near ?? Infinity))
  const rise = Math.max(...span.map((e, i) => (e.top === null ? 0 : e.top - (a.samples[p.from + i].ele ?? e.top))))
  const steep = p.kind === 'steep' ? span.filter((e) => (e.slope ?? 0) >= STEEP) : []
  const wooded = steep.length > 0 && steep.filter((e) => e.wood).length >= steep.length * 0.8
  const grade = Math.max(0, ...a.rings.filter((r) => r.i >= p.from && r.i <= p.to).map((r) => r.grade))
  return (
    <li>
      <button onClick={onPick} aria-current={current || undefined} title="Voir sur la carte et ajuster la trace">
        <span className={`degree c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'}`}>
          {p.kind === 'steep' ? `${Math.round(p.slope)}°` : '▲'}
        </span>
        <span>
          <b>{VERBS[p.kind]}</b>
          {p.aspects.length > 0 && `, versant ${names(p.aspects)}`}
          <small>
            km {km(a.samples[p.from].d)}
            {p.to > p.from && ` à ${km(a.samples[p.to].d)}`}
            {p.low !== null && ` · ${metres(p.low)}–${metres(p.high!)} m`}
            {p.kind === 'above' && near < Infinity && rise >= 10 && ` · 30° ou plus dès ${Math.round(near / 10) * 10} m, jusqu'à ${Math.round(rise / 10) * 10} m plus haut`}
          </small>
          <span className="tags">
            {verdict === 'stop' && <em className="over">{method} : renoncer</em>}
            {verdict === 'slope' && <em className="over">Hors {method} : pente trop raide</em>}
            {verdict === 'above' && <em className="over">Hors {method} : pente dominante</em>}
            {verdict === 'reported' && <em>Danger signalé</em>}
            {verdict === 'far' && <em>Petite pente, à distance</em>}
            {wooded && <em>Forêt dense, neige mieux ancrée</em>}
            {grade > 0 && <em>{GRADES[grade]}</em>}
            {a.walks.some((w) => w.from <= p.to && w.to >= p.from) && <em>À pied probable</em>}
            {p.kind === 'steep' && p.above && <em>Dominé par une pente raide</em>}
            {(p.wind || p.windAbove) && <em>Sous le vent</em>}
            {r && r.level !== null && (
              <em>
                Risque {r.level}/5{r.missing && ' (incomplet)'}
              </em>
            )}
            {r?.named && <em>Orientation signalée</em>}
            {r?.weak && <em className="weak">Couche fragile persistante</em>}
            {r?.remote && (p.above || p.kind === 'above') && <em className="weak">Départ à distance possible</em>}
            {r && r.level === null && <em className="unknown">{uncovered ? 'Risque inconnu à cette date' : 'Risque inconnu'}</em>}
          </span>
        </span>
      </button>
    </li>
  )
}

export const WeatherTable = memo(function WeatherTable({ weather: w, outing, low, high, onRetry }: {
  weather: Async<Weather>
  outing: Outing
  low: Place | null
  high: Place | null
  onRetry(): void
}) {
  if (!low || !high) return <p className="empty">Trace un itinéraire : la météo du point bas et du point haut s'affichera ici.</p>
  if (outing.day > LAST_FORECAST) return <p className="empty">Pas encore de prévision pour cette date : reviens {LAST_FORECAST} jours avant le départ.</p>
  if (w.state === 'error')
    return (
      <p className="problem">
        Météo indisponible. <Retry onClick={onRetry} />
      </p>
    )
  if (w.state !== 'ok') return <p className="wait">Chargement de la météo…</p>
  const d = w.value
  const start = startIndex(d, outing)
  if (start < 0) return <p className="problem">Pas de prévision pour cette heure.</p>
  const hours = Array.from({ length: 12 }, (_, i) => start + i).filter((i) => i < d.time.length)
  const num = (v: number | null | undefined, digits = 0) =>
    v == null ? '?' : (Math.round(v * 10 ** digits) / 10 ** digits + 0).toLocaleString('fr-FR', { maximumFractionDigits: digits })
  const cols: [string, ReactNode, (i: number) => ReactNode][] = [
    ['Ciel au point haut', 'Ciel', (i) => {
      if (d.high.code[i] == null) return '?'
      const [icon, label] = sky(d.high.code[i])
      return <span role="img" aria-label={label} title={label} className="sky">{icon}</span>
    }],
    [`Température au point haut, ${metres(high.ele)} m`, <>Haut<small>°C</small></>, (i) => num(d.high.temperature[i])],
    [`Température au point bas, ${metres(low.ele)} m`, <>Bas<small>°C</small></>, (i) => num(d.low.temperature[i])],
    [`Vent vers ${metres(d.wind.altitude)} m`, <>Vent<small>km/h</small></>, (i) => {
      const from = d.wind.direction[i]
      if (from == null) return '?'
      return (
        <span title={`Vient du ${SECTORS[sector(from)]}`}>
          <span className="arrow" style={{ rotate: `${from + 180}deg` }} aria-hidden>↑</span>
          {num(d.wind.speed[i])}
        </span>
      )
    }],
    ['Rafales près du sol', <>Rafales<small>km/h</small></>, (i) => num(d.high.gusts[i])],
    ['Neige au point haut', <>Neige<small>cm</small></>, (i) => num(d.high.snowfall[i], 1)],
    ['Précipitations au point bas', <>Pluie<small>mm</small></>, (i) => num(d.low.precipitation[i], 1)],
  ]
  const iso = hours.flatMap((i) => (d.freezing[i] == null ? [] : [d.freezing[i]!]))
  const round = (v: number) => metres(Math.round(v / 50) * 50)
  return (
    <>
      <p>
        Point haut {metres(high.ele)} m, point bas {metres(low.ele)} m.{' '}
        {iso.length ? `Isotherme 0 °C entre ${round(Math.min(...iso))} et ${round(Math.max(...iso))} m.` : 'Isotherme 0 °C inconnu.'}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">Heure</th>
            {cols.map(([title, head]) => (
              <th key={title} scope="col" title={title}>{head}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {hours.map((i) => (
            <tr key={i}>
              <th scope="row">{Number(d.time[i].slice(11, 13))} h</th>
              {cols.map(([title, , cell]) => <td key={title}>{cell(i)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="caveat">
        Vent vers {metres(d.wind.altitude)} m, la flèche montre où il va. Données{' '}
        <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a>, modèles Météo-France (isotherme :
        autre modèle). Sur une crête, le vent réel peut être bien plus fort.
      </p>
    </>
  )
})
