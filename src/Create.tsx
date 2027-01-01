import { ArrowLeft, Check, LoaderCircle, LocateFixed, MapPin, Milestone, Signpost, Sun, Tent, Trees, WandSparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Distance, Pick, Question, ReliefPicker, Slider, Tiles, type Tile } from './AskFields'
import { createTrek } from './bivouac'
import { comma } from './fit'
import { createOuting, onTrails } from './generate'
import type { Ground, Measure, Night, Proposal, Relief } from './proposal'
import type { LonLat } from './geo'
import { campText } from './guide'
import { searchPlaces, type Place } from './ign'
import { addParking } from './parking'
import { km, metres } from './Profile'
import { CHECKED } from './rules'
import { longDay, today } from './season'
import { summary, type Mood } from './sights'
import { hours, type Sport } from './sport'
import { count } from './stats'
import { MOST_VIA } from './via'

type Start = 'me' | 'place'
const TIMES = [0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8]
/** Distance la plus longue qu'on peut demander (km). */
const LONGEST: Record<Sport, number> = { ski: 40, hike: 50, trail: 80, run: 60, bike: 200 }

/** Dernière demande : on la retrouve en revenant au formulaire, et à la visite suivante. */
const ASKED = 'cairn.ask'
const FIRST = {
  bivouac: false, start: 'me' as Start, place: null as Place | null, unit: 'time' as 'time' | 'km', time: 1, far: 10, relief: 'any' as Relief,
  ground: 'any' as Ground, loop: 'yes' as 'yes' | 'no', drive: 0, days: 2, walk: 5, tents: 1, lake: false, water: false, date: '', mood: 'any' as Mood, via: [] as Place[],
}
type Ask = typeof FIRST
function lastAsk(): Ask {
  let old: Partial<Ask> = {}
  try {
    old = JSON.parse(localStorage.getItem(ASKED) ?? '{}') ?? {}
  } catch {
    // Abîmée : on repart de zéro.
  }
  const ask = { ...FIRST, ...old }
  if (!(ask.date >= today())) ask.date = today()
  // « Centre carte » n'existe plus, mais une ancienne demande peut le porter.
  if (ask.start !== 'place') ask.start = 'me'
  return ask
}

/** Relance la même demande sans redonner ce qui est déjà proposé. */
export type More = (seen: LonLat[][], signal: AbortSignal, onStep: (text: string) => void) => Promise<Proposal[]>
// Une panne de réseau n'a pas de message lisible.
const explain = (e: unknown) =>
  e instanceof Error && !(e instanceof TypeError) && e.name !== 'TimeoutError' ? e.message : 'Un des services de cartes ne répond pas. Réessaie dans un instant.'

function locate(): Promise<LonLat> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation || !isSecureContext) return reject(new Error('Position indisponible ici : choisis un lieu.'))
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve([coords.longitude, coords.latitude]),
      (e) => reject(new Error(e.code === e.PERMISSION_DENIED ? 'Position refusée : autorise-la, ou choisis un lieu.' : 'Position introuvable : réessaie, ou choisis un lieu.')),
      { enableHighAccuracy: true, maximumAge: 60_000, timeout: 15_000 },
    )
  })
}

/** Les lieux trouvés peuvent s'ouvrir sous le bouton « Créer ». */
const reveal = (list: HTMLElement | null) => {
  list?.scrollIntoView({ block: 'nearest' })
}

function PlaceField({ place, label, hint, onChange }: { place: Place | null; label: string; hint: string; onChange(p: Place | null): void }) {
  const [q, setQ] = useState(place?.label ?? '')
  const [found, setFound] = useState<Place[] | null>(null)
  useEffect(() => {
    if (place || q.trim().length < 3) return setFound(null)
    let stale = false
    const t = setTimeout(() => {
      searchPlaces(q.trim()).then((r) => stale || setFound(r), (e) => (console.error(e), stale || setFound([])))
    }, 300)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q, place])
  return (
    <div className="place">
      <input value={q} onChange={(e) => (setQ(e.target.value), onChange(null))} placeholder={hint} aria-label={label} autoComplete="off" />
      {found && (
        <ul ref={reveal}>
          {found.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => (onChange(p), setQ(p.label))}>{p.label}</button>
            </li>
          ))}
          {!found.length && <li>Aucun lieu trouvé</li>}
        </ul>
      )}
    </div>
  )
}

/** Formulaire de création automatique. */
export function Create({ sport, sports, multiday, onClose, onDone }: {
  sport: Sport
  sports: ReactNode
  /** Propose aussi plusieurs jours en bivouac, à la randonnée. */
  multiday: boolean
  /** Absent quand il n'y a rien derrière : premier écran d'un onglet du téléphone. */
  onClose?(): void
  onDone(found: Proposal[], more: More): void
}) {
  const [ask, setAsk] = useState(() => lastAsk())
  useEffect(() => localStorage.setItem(ASKED, JSON.stringify(ask)), [ask])
  const { bivouac, start, place, unit, time, far, relief, ground, loop, drive, days, walk, tents, lake, water, date, mood, via } = ask
  const set = <K extends keyof Ask>(key: K) => (value: Ask[K]) => setAsk((a) => ({ ...a, [key]: value }))
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const trek = multiday && sport === 'hike' && bivouac
  /** À la course, le choix route ou trail dit déjà le terrain. */
  const terrain: Ground = sport === 'bike' ? (ground === 'trail' ? 'trail' : 'road') : sport === 'hike' ? ground : sport === 'run' ? 'road' : 'any'
  const length = Math.min(far, LONGEST[sport])
  const drives = trek || sport === 'ski' || sport === 'hike' || sport === 'trail'
  const passes = !trek && sport !== 'ski'
  const run = async () => {
    const { signal } = (abort.current = new AbortController())
    setError(null)
    setStep('Recherche du départ…')
    try {
      const from = start === 'me' ? await locate() : place?.at
      signal.throwIfAborted()
      if (!from) throw new Error('Choisis un lieu de départ dans la liste.')
      const search: More = async (seen, signal, onStep) => {
        const found = await (trek
          ? createTrek({ from, drive, days, hours: walk, loop: loop === 'yes', lake, water, tents, date: date || today(), seen, mood }, signal, onStep)
          : createOuting({
              sport, from, relief, loop: loop === 'yes', seen, mood,
              via: passes ? via.map((p) => ({ name: p.label.split(',')[0], at: p.at })) : [],
              goal: unit === 'time' ? { hours: time } : { km: length },
              ground: terrain,
              drive: drives ? drive : 0,
              date: drives && date ? date : today(),
            }, signal, onStep))
        // Parti de sa propre position, à pied : la voiture n'a rien à faire là.
        if (!trek && !drive && start === 'me') return found
        onStep('Où se garer…')
        return addParking(found, trek || drive > 0, signal)
      }
      const found = await search([], signal, setStep)
      if (signal.aborted) return
      count('Création automatique', { sport })
      onDone(found, search)
    } catch (e) {
      if (signal.aborted) return
      console.error(e)
      setError(explain(e))
    } finally {
      if (!signal.aborted) setStep(null)
    }
  }

  const named = <T extends string | number>(options: [T, string][], v: T) => options.find(([id]) => id === v)?.[1] ?? ''
  const pick = <T extends string | number>(id: string, label: string, value: T, first: T, options: [T, string][], onChange: (v: T) => void): Tile => ({
    id, label, value: named(options, value), changed: value !== first, body: <Pick label={label} value={value} options={options} onChange={onChange} />,
  })
  const tiles: Tile[] = [
    ...(drives ? [{
      id: 'date', label: 'Jour', value: date === today() ? 'Aujourd\'hui' : longDay(date), changed: date !== today(),
      body: <input type="date" value={date} min={today()} onChange={(e) => e.target.value && set('date')(e.target.value)} aria-label="Jour de la sortie" />,
    }, pick('drive', 'Trajet en voiture', drive, 0, [[0, 'Sans'], [1, '1 h'], [2, '2 h'], [3, '3 h'], [4, '4 h']], set('drive'))] : []),
    ...(trek || onTrails(sport, terrain) ? [pick('mood', 'Envie', mood, 'any', [['any', 'Toutes'], ['summit', 'Sommet'], ['ridge', 'Crête'], ['water', 'Eau'], ['heritage', 'Ancien']], set('mood'))] : []),
    ...(trek || sport !== 'ski' ? [pick('loop', 'Retour', loop, 'yes', [['yes', 'Boucle'], ['no', trek ? 'Peu importe' : 'Aller-retour']], set('loop'))] : []),
    ...(!trek && sport === 'hike' ? [pick('ground', 'Terrain', ground, 'any', [['any', 'Tous'], ['road', 'Route'], ['trail', 'Chemins']], set('ground'))] : []),
    ...(passes ? [{
      id: 'via', label: 'Passer par', value: via.map((p) => p.label.split(',')[0]).join(', ') || 'Aucun lieu', changed: via.length > 0,
      body: (
        <div className="via">
          {via.map((p, i) => (
            <button key={i} type="button" className="stop" aria-label={`Retirer ${p.label}`} title="Retirer" onClick={() => set('via')(via.filter((_, j) => j !== i))}>
              <span>{p.label}</span>
              <X size={16} />
            </button>
          ))}
          {via.length < MOST_VIA && (
            // Une nouvelle clé vide le champ après chaque choix.
            <PlaceField key={via.length} place={null} label="Passer par un lieu" hint={via.length ? 'Autre lieu…' : 'Col, grotte, sommet…'} onChange={(p) => p && set('via')([...via, p])} />
          )}
        </div>
      ),
    }] : []),
    ...(trek ? [{
      id: 'nights', label: 'Nuits', value: [`${tents} tente${tents > 1 ? 's' : ''}`, lake && 'lac', water && 'eau'].filter(Boolean).join(', '), changed: tents !== 1 || lake || water,
      body: (
        <>
          <label className="check">
            <select value={tents} onChange={(e) => set('tents')(Number(e.target.value))} aria-label="Nombre de tentes">
              {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            tente{tents > 1 && 's'}
          </label>
          <label className="check">
            <input type="checkbox" checked={lake} onChange={(e) => set('lake')(e.target.checked)} />
            Dormir près d'un lac
          </label>
          <label className="check">
            <input type="checkbox" checked={water} onChange={(e) => set('water')(e.target.checked)} />
            Source, fontaine ou refuge à moins de 800 m
          </label>
        </>
      ),
    }] : []),
  ]

  return (
    <form
      className="create"
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      {onClose && (
        <header>
          <button type="button" className="icon" onClick={onClose} aria-label="Retour" title="Retour">
            <ArrowLeft size={20} />
          </button>
          <h3>Créer un itinéraire</h3>
        </header>
      )}
      <fieldset disabled={step !== null}>
        {sports}
        {multiday && sport === 'hike' && <Pick label="Sortie" value={bivouac ? 'trek' : 'day'} options={[['day', 'À la journée', Sun], ['trek', 'Bivouac', Tent]]} onChange={(v) => set('bivouac')(v === 'trek')} />}
        {sport === 'bike' && <Pick label="Terrain" value={terrain} options={[['road', 'Route', Milestone], ['trail', 'Chemins', Trees]]} onChange={set('ground')} />}
        <Question title="D'où pars-tu ?">
          <Pick label="Départ" value={start} options={[['me', 'Ma position', LocateFixed], ['place', 'Un lieu', MapPin]]} onChange={set('start')} />
          {start === 'place' && <PlaceField place={place} label="Lieu de départ" hint="Village, col, adresse…" onChange={set('place')} />}
        </Question>
        {trek ? (
          <>
            <Question title="Combien de jours ?">
              <Slider label="Jours" values={[2, 3, 4, 5, 6, 7]} value={days} text={(n) => `${n} jours`} onChange={set('days')} />
            </Question>
            <Question title="Combien de marche par jour ?">
              <Slider label="Marche par jour" values={[3, 4, 5, 6, 7, 8]} value={walk} text={(n) => `${n} h`} onChange={set('walk')} />
            </Question>
          </>
        ) : (
          <Question title="Quelle longueur ?" aside={<Pick label="Objectif" value={unit} options={[['time', 'Durée'], ['km', 'Distance']]} onChange={set('unit')} />}>
            {unit === 'time' ? <Slider label="Durée" values={TIMES} value={time} text={hours} onChange={set('time')} />
              : <Distance key={sport} value={length} max={LONGEST[sport]} onChange={set('far')} />}
          </Question>
        )}
        {!trek && sport !== 'ski' && (
          <Question title="Quel relief ?">
            <ReliefPicker value={relief} onChange={set('relief')} />
          </Question>
        )}
        <Question title="Affiner, si tu veux">
          {/* Une nouvelle clé referme la tuile ouverte : elle n'existe pas pour tous les sports. */}
          <Tiles key={`${sport}${trek}`} tiles={tiles} />
        </Question>
      </fieldset>
      {sport === 'ski' && <p>À ski, Cairn propose seulement des itinéraires d'hiver déjà connus. Il ne tient pas compte du risque du jour.</p>}
      {trek && <p>Les nuits évitent les réserves dont la règle est inconnue. Règles relevées en {CHECKED} : vérifie avant de partir.</p>}
      {error && <p className="problem" role="alert">{error}</p>}
      <div className="go">
        {step ? (
          <div className="busy">
            <LoaderCircle size={20} />
            <span role="status">{step}</span>
            <button type="button" className="link" onClick={() => (abort.current?.abort(), setStep(null))}>Annuler</button>
          </div>
        ) : (
          <button className="primary">
            <WandSparkles size={20} />
            Créer
          </button>
        )}
      </div>
    </form>
  )
}

/** « En chercher d'autres » : les nouvelles s'ajoutent aux précédentes. */
export function MoreButton({ found, more, onFound }: { found: Proposal[]; more: More; onFound(all: Proposal[]): void }) {
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])
  const run = async () => {
    const { signal } = (abort.current = new AbortController())
    setError(null)
    setStep('Recherche…')
    try {
      const next = await more(found.map((p) => p.track), signal, (t) => signal.aborted || setStep(t))
      if (!signal.aborted) onFound([...found, ...next])
    } catch (e) {
      if (signal.aborted) return
      console.error(e)
      setError(explain(e))
    } finally {
      if (!signal.aborted) setStep(null)
    }
  }
  if (step)
    return (
      <div className="busy">
        <LoaderCircle size={18} />
        <span role="status">{step}</span>
        <button type="button" className="link" onClick={() => (abort.current?.abort(), setStep(null))}>Annuler</button>
      </div>
    )
  return (
    <>
      <button type="button" className="link" onClick={() => void run()}>En chercher d'autres</button>
      {error && <p className="problem" role="alert">Rien de plus cette fois. {error}</p>}
    </>
  )
}

export const Origin = ({ p }: { p: Proposal }) => (
  <small className={`origin ${p.origin}`}>
    {p.origin === 'known' ? <Signpost size={13} /> : <WandSparkles size={13} />}
    {p.origin === 'known' ? 'Parcours existant' : 'Inédit'}
  </small>
)

/** Secteur et points forts. */
export function Sights({ p }: { p: Proposal }) {
  const text = [p.place, p.sights && summary({ sights: p.sights, ridge: p.ridge ?? 0 })].filter(Boolean).join(' · ')
  return text ? <span className="sights">{text}</span> : null
}

/** Ce qu'il faut savoir d'une proposition, en plus de sa carte. */
export function Details({ p }: { p: Proposal }) {
  const named = p.sights?.filter((s) => s.name) ?? []
  const facts = [
    p.drive !== null && `≈ ${hours(p.drive)} de voiture`,
    p.paved !== null && `${Math.round(p.paved * 100)} % sur revêtement dur`,
    p.trail && `${Math.round(p.trail.marked * 100)} % balisé, ${Math.round(p.trail.road * 100)} % sur route`,
  ].filter(Boolean)
  return (
    <>
      {facts.length > 0 && <p>{facts.join(' · ')}</p>}
      {named.length > 0 && <p>À voir : {named.slice(0, 6).map((s) => s.name + (s.kind === 'summit' && s.ele !== null ? ` (${metres(s.ele)} m)` : '')).join(', ')}</p>}
      {p.trail && p.trail.names.length > 0 && <p>Suit : {p.trail.names.join(', ')}</p>}
      {p.remarks.map((r) => <p key={r} className="problem">{r}</p>)}
    </>
  )
}

/** Propositions trouvées : la carte montre celle qu'on regarde, rien n'est chargé avant « Choisir ». */
export function Proposals({ found, shown, more, onShow, onFound, onChoose, onAgain, onClose }: {
  found: Proposal[]
  shown: number
  more: More
  onShow(i: number): void
  onFound(all: Proposal[]): void
  onChoose(p: Proposal): void
  onAgain(): void
  onClose(): void
}) {
  const list = useRef<HTMLDivElement>(null)
  // Choisie en touchant la carte, elle peut être hors de vue dans la liste.
  useEffect(() => {
    list.current?.querySelector('[aria-checked="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [shown])
  return (
    <div className="proposals">
      <header>
        <button className="icon" onClick={onClose} aria-label="Retour" title="Retour">
          <ArrowLeft size={20} />
        </button>
        <h3>Choisis un itinéraire</h3>
        <button className="link" onClick={onAgain}>Changer la demande</button>
      </header>
      <div className="scroll">
        <div ref={list} className="choices" role="radiogroup" aria-label="Propositions">
          {found.map((q, i) => (
            <div key={i}>
              <button role="radio" aria-checked={i === shown} onClick={() => onShow(i)}>
                <b>{q.name}</b>
                <Origin p={q} />
                <span>{brief(q)}</span>
                <Sights p={q} />
              </button>
              {i === shown && <Details p={q} />}
            </div>
          ))}
        </div>
        <MoreButton found={found} more={more} onFound={onFound} />
      </div>
      <button className="primary" onClick={() => onChoose(found[shown])}>
        <Check size={20} />
        Choisir cet itinéraire
      </button>
    </div>
  )
}

const TONES = { free: 'À confirmer en mairie', limited: 'Permis sous conditions', hour: 'Permis sous conditions', hut: 'Près du refuge seulement', no: 'Interdit', unknown: 'À vérifier' }

/** Étapes et nuits d'une randonnée de plusieurs jours. */
export function Stages({ days, nights, onNight }: { days: Measure[]; nights: Night[]; onNight(n: Night): void }) {
  return (
    <ol className="stages">
      {days.map((d, i) => {
        const n = nights[i]
        return (
          <li key={i}>
            <p>
              <b>Jour {i + 1}</b> {km(d.metres)} km · +{metres(d.up)} m · −{metres(d.down)} m · ≈ {hours(d.hours)}
            </p>
            {n && (
              <div className="card">
                <button onClick={() => onNight(n)}>
                  <b>Nuit {i + 1} : {n.name}</b>
                  {n.ele !== null && ` · ${metres(n.ele)} m`}
                </button>
                <p>{n.camp ? `${campText(n.camp)} Terrain dégagé, pente ${Math.max(1, Math.round(n.camp.slope))} %.` : 'Place de tente non vérifiée : terrain à juger sur place.'}</p>
                <p>{n.water ? `Eau : ${n.water.name}, à ${Math.round(n.water.metres / 10) * 10} m` : n.lake ? 'Eau : seulement le lac ou ses ruisseaux' : 'Pas d’eau repérée à moins de 800 m'}. À traiter avant de boire.</p>
                <p>
                  <b>{TONES[n.rule.status]}</b> ({n.rule.where}). {n.rule.text}{' '}
                  {n.rule.link && <a href={n.rule.link} target="_blank" rel="noreferrer">Règle officielle</a>}
                </p>
              </div>
            )}
          </li>
        )
      })}
      <li className="caveat">
        Règles relevées en {CHECKED}, à vérifier avant de partir. Les sources peuvent être à sec. Cairn ne connaît ni les arrêtés municipaux, ni
        les zones de captage, ni les sites classés, ni les troupeaux. Les places viennent du relevé LiDAR de l’IGN : cailloux, sol humide et clôtures n’y
        apparaissent pas.
      </li>
    </ol>
  )
}

export const brief = (p: Proposal) => `${comma(p.total.metres / 1000)} km · +${metres(p.total.up)} m · ≈ ${hours(p.total.hours)}`
