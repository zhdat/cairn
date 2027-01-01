import { ArrowLeft, Check, LoaderCircle, Signpost, WandSparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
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
import { today } from './season'
import { summary, type Mood } from './sights'
import { hours, type Sport } from './sport'
import { count } from './stats'
import { MOST_VIA } from './via'

type Start = 'me' | 'map' | 'place'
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
function lastAsk(centre: LonLat | null): Ask {
  let old: Partial<Ask> = {}
  try {
    old = JSON.parse(localStorage.getItem(ASKED) ?? '{}') ?? {}
  } catch {
    // Abîmée : on repart de zéro.
  }
  const ask = { ...FIRST, ...old }
  if (!(ask.date >= today())) ask.date = today()
  if (ask.start === 'map' && !centre) ask.start = 'me'
  return ask
}

/** Relance la même demande sans redonner ce qui est déjà proposé. */
export type More = (seen: LonLat[][], signal: AbortSignal, onStep: (text: string) => void) => Promise<Proposal[]>
// Une panne de réseau n'a pas de message lisible.
const explain = (e: unknown) =>
  e instanceof Error && !(e instanceof TypeError) && e.name !== 'TimeoutError' ? e.message : 'Un des services de cartes ne répond pas. Réessaie dans un instant.'

/** Un choix parmi quelques-uns, tous visibles. */
function Pick<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [NoInfer<T>, string][]; onChange(v: NoInfer<T>): void }) {
  return (
    <div className="pick">
      <span>{label}</span>
      <div className="switch" role="radiogroup" aria-label={label}>
        {options.map(([id, text]) => (
          <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Distance au demi-kilomètre près. */
function Distance({ value, max, onChange }: { value: number; max: number; onChange(km: number): void }) {
  // Le texte en cours de frappe peut être vide ou hors bornes : la demande garde alors la dernière distance valable.
  const [text, setText] = useState(String(value))
  return (
    <label className="km">
      <input
        type="number"
        inputMode="decimal"
        min={1}
        max={max}
        step={0.5}
        required
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const n = Number(e.target.value)
          if (n >= 1 && n <= max) onChange(n)
        }}
        aria-label="Distance en kilomètres"
      />
      km
    </label>
  )
}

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
        <ul>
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
export function Create({ sport, sports, centre, multiday, onClose, onDone }: {
  sport: Sport
  sports: ReactNode
  /** Centre de la carte ; null s'il n'y a pas de carte. */
  centre: LonLat | null
  /** Propose aussi plusieurs jours en bivouac, à la randonnée. */
  multiday: boolean
  onClose(): void
  onDone(found: Proposal[], more: More): void
}) {
  const [ask, setAsk] = useState(() => lastAsk(centre))
  useEffect(() => localStorage.setItem(ASKED, JSON.stringify(ask)), [ask])
  const { bivouac, start, place, unit, time, far, relief, ground, loop, drive, days, walk, tents, lake, water, date, mood, via } = ask
  const set = <K extends keyof Ask>(key: K) => (value: Ask[K]) => setAsk((a) => ({ ...a, [key]: value }))
  const [step, setStep] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  useEffect(() => () => abort.current?.abort(), [])

  const trek = multiday && sport === 'hike' && bivouac
  const length = Math.min(far, LONGEST[sport])
  const drives = trek || sport === 'ski' || sport === 'hike' || sport === 'trail'
  const passes = !trek && sport !== 'ski'
  const run = async () => {
    const { signal } = (abort.current = new AbortController())
    setError(null)
    setStep('Recherche du départ…')
    try {
      const from = start === 'me' ? await locate() : start === 'map' ? centre : place?.at
      signal.throwIfAborted()
      if (!from) throw new Error('Choisis un lieu de départ dans la liste.')
      const search: More = async (seen, signal, onStep) => {
        const found = await (trek
          ? createTrek({ from, drive, days, hours: walk, loop: loop === 'yes', lake, water, tents, date: date || today(), seen, mood }, signal, onStep)
          : createOuting({
              sport, from, relief, loop: loop === 'yes', seen, mood,
              via: passes ? via.map((p) => ({ name: p.label.split(',')[0], at: p.at })) : [],
              goal: unit === 'time' ? { hours: time } : { km: length },
              ground: sport === 'bike' && ground === 'any' ? 'road' : ground,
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
      // La carte va se recentrer sur le résultat : on garde le point demandé.
      if (start === 'map') localStorage.setItem(ASKED, JSON.stringify({ ...ask, start: 'place', place: { label: 'Point choisi sur la carte', at: from } }))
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

  return (
    <form
      className="create"
      onSubmit={(e) => {
        e.preventDefault()
        void run()
      }}
    >
      <header>
        <button type="button" className="icon" onClick={onClose} aria-label="Retour" title="Retour">
          <ArrowLeft size={20} />
        </button>
        <h3>Créer un itinéraire</h3>
      </header>
      <fieldset disabled={step !== null}>
        {sports}
        {multiday && sport === 'hike' && <Pick label="Sortie" value={bivouac ? 'trek' : 'day'} options={[['day', 'À la journée'], ['trek', 'Bivouac']]} onChange={(v) => set('bivouac')(v === 'trek')} />}
        <Pick label="Départ" value={start} options={[['me', 'Ma position'], ...(centre ? [['map', 'Centre carte'] as [Start, string]] : []), ['place', 'Un lieu']]} onChange={set('start')} />
        {start === 'place' && <PlaceField place={place} label="Lieu de départ" hint="Village, col, adresse…" onChange={set('place')} />}
        {drives && <Pick label="Voiture" value={drive} options={[[0, 'Sans'], [1, '1 h'], [2, '2 h'], [3, '3 h'], [4, '4 h']]} onChange={set('drive')} />}
        {passes && (
          <div className="pick via">
            <span>Passer par</span>
            <div>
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
          </div>
        )}
        {trek ? (
          <>
            <div className="fields">
              <label>
                Date
                <input type="date" value={date} min={today()} onChange={(e) => set('date')(e.target.value)} />
              </label>
              <label>
                Jours
                <select value={days} onChange={(e) => set('days')(Number(e.target.value))}>
                  {[2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n} jours</option>)}
                </select>
              </label>
              <label>
                Marche par jour
                <select value={walk} onChange={(e) => set('walk')(Number(e.target.value))}>
                  {[3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n} h</option>)}
                </select>
              </label>
              <label>
                Tentes
                <select value={tents} onChange={(e) => set('tents')(Number(e.target.value))}>
                  {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </label>
            </div>
            <label className="check">
              <input type="checkbox" checked={lake} onChange={(e) => set('lake')(e.target.checked)} />
              Dormir près d'un lac
            </label>
            <label className="check">
              <input type="checkbox" checked={water} onChange={(e) => set('water')(e.target.checked)} />
              Source, fontaine ou refuge à moins de 800 m
            </label>
          </>
        ) : (
          <>
            {drives && (
              <label className="pick">
                <span>Date</span>
                <input type="date" value={date} min={today()} onChange={(e) => set('date')(e.target.value)} />
              </label>
            )}
            <div className="pick">
              <span>Objectif</span>
              <div className="goal">
                <div className="switch" role="radiogroup" aria-label="Objectif">
                  <button type="button" role="radio" aria-checked={unit === 'time'} onClick={() => set('unit')('time')}>Durée</button>
                  <button type="button" role="radio" aria-checked={unit === 'km'} onClick={() => set('unit')('km')}>Distance</button>
                </div>
                {unit === 'time' ? (
                  <select value={time} onChange={(e) => set('time')(Number(e.target.value))} aria-label="Durée">
                    {TIMES.map((h) => <option key={h} value={h}>{hours(h)}</option>)}
                  </select>
                ) : (
                  <Distance key={sport} value={length} max={LONGEST[sport]} onChange={set('far')} />
                )}
              </div>
            </div>
            {sport !== 'ski' && (
              <>
                <Pick label="Relief" value={relief} options={[['any', 'Tous'], ['flat', 'Plat'], ['hilly', 'Vallonné'], ['steep', 'Raide']]} onChange={set('relief')} />
                {sport === 'bike' ? (
                  <Pick label="Terrain" value={ground === 'trail' ? 'trail' : 'road'} options={[['road', 'Route'], ['trail', 'Chemins']]} onChange={set('ground')} />
                ) : (
                  <Pick label="Terrain" value={ground} options={[['any', 'Tous'], ['road', 'Route'], ['trail', 'Chemins']]} onChange={set('ground')} />
                )}
              </>
            )}
          </>
        )}
        {(trek || onTrails(sport, ground)) && <Pick label="Envie" value={mood} options={[['any', 'Toutes'], ['summit', 'Sommet'], ['ridge', 'Crête'], ['water', 'Eau'], ['heritage', 'Ancien']]} onChange={set('mood')} />}
        {(trek || sport !== 'ski') && <Pick label="Retour" value={loop} options={[['yes', 'Boucle'], ['no', trek ? 'Peu importe' : 'Aller-retour']]} onChange={set('loop')} />}
      </fieldset>
      {sport === 'ski' && <p>À ski, Cairn propose seulement des itinéraires d'hiver déjà connus. Il ne tient pas compte du risque du jour.</p>}
      {trek && <p>Les nuits évitent les réserves dont la règle est inconnue. Règles relevées en {CHECKED} : vérifie avant de partir.</p>}
      {error && <p className="problem" role="alert">{error}</p>}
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
