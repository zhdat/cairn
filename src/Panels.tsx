import type { ReactNode } from 'react'
import { covers, LEVELS, type Bulletin, type Rating, type Reason } from './bra'
import { startIndex, type Async, type Avalanche, type Outing } from './Conditions'
import type { Sample } from './geo'
import { lengthWhere, slopeClass, type Passage } from './hazard'
import { LIMITS, STOP, worst, type Group, type Method, type Settings, type Verdict } from './method'
import { km, metres } from './Profile'
import { SECTORS, sector, STEEP, TooLong, type Exposure } from './terrain'
import { sky, TRANSPORT, type Loading, type Place, type Weather } from './weather'

export type Analysis = {
  line: unknown
  samples: Sample[]
  exposures: Exposure[]
  passages: Passage[]
  ratings: Rating[] | null
  /** Verdict de la méthode de réduction en chaque point ; null tant que le bulletin charge. */
  verdicts: Verdict[] | null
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
      <select value={outing.day} onChange={(e) => onChange({ ...outing, day: Number(e.target.value) })} aria-label="Jour de départ">
        {[0, 1, 2, 3].map((n) => (
          <option key={n} value={n}>
            {label(n)}
          </option>
        ))}
      </select>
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

function Reduction({ settings: s, onChange, analysis: a, levels }: {
  settings: Settings
  onChange(s: Settings): void
  analysis: Analysis
  /** Niveaux en vigueur sur la trace, du plus bas au plus haut. */
  levels: number[]
}) {
  const name = METHODS[s.method][0]
  const long = (...v: Verdict[]) => (a.verdicts ? lengthWhere(a.samples, a.exposures, (_, i) => v.includes(a.verdicts![i])) : 0)
  const [slope, above, stop, unknown] = [long('slope'), long('above'), long('stop'), long('unknown')]
  const has = (v: Verdict) => a.verdicts?.includes(v)
  return (
    <section className="card method">
      <h3>Méthode de réduction du risque</h3>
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
      {s.method === 'mrp' && (
        <>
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
            {has('unknown') && (
              <p className="problem">
                Non évalué sur {km(unknown)} km : niveau de risque ou relief inconnu.
                {s.level === null && ' Tu peux choisir un niveau à la main.'}
              </p>
            )}
            {a.verdicts.every((v) => v === 'ok') && (
              <p>Aucun point hors des limites de la {name}, ce qui ne veut pas dire que l'itinéraire est sûr.</p>
            )}
          </>
        )}
      </div>
    </section>
  )
}

const VERBS = { steep: 'Pente traversée', above: 'Pente raide au-dessus' }

export function Vigilance(props: {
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
  onRetry(): void
  onRetryWeather(): void
  onRetryAvalanche(): void
  /** Premier point du passage montré sur la carte. */
  picked: number | null
  onPick(p: Passage, a: Analysis): void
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
          <Reduction settings={props.settings} onChange={props.onSettings} analysis={a} levels={props.levels} />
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
          {a.exposures.some((x) => x.partial) && (
            <p className="problem">Relief en partie inconnu autour de la trace (frontière ?) : analyse incomplète.</p>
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
}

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
          </small>
          <span className="tags">
            {verdict === 'stop' && <em className="over">{method} : renoncer</em>}
            {verdict === 'slope' && <em className="over">Hors {method} : pente trop raide</em>}
            {verdict === 'above' && <em className="over">Hors {method} : pente dominante</em>}
            {p.kind === 'steep' && p.above && <em>Dominé par une pente raide</em>}
            {(p.wind || p.windAbove) && <em>Sous le vent</em>}
            {r && r.level !== null && (
              <em>
                Risque {r.level}/5{r.missing && ' (incomplet)'}
              </em>
            )}
            {r?.named && <em>Orientation signalée</em>}
            {r && r.level === null && <em className="unknown">{uncovered ? 'Risque inconnu à cette date' : 'Risque inconnu'}</em>}
          </span>
        </span>
      </button>
    </li>
  )
}

export function WeatherTable({ weather: w, outing, low, high, onRetry }: {
  weather: Async<Weather>
  outing: Outing
  low: Place | null
  high: Place | null
  onRetry(): void
}) {
  if (!low || !high) return <p className="empty">Trace un itinéraire : la météo du point bas et du point haut s'affichera ici.</p>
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
}
