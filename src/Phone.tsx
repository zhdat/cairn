import { Ban, Bike, ChartNoAxesColumn, CircleQuestionMark, CircleUserRound, Footprints, LocateFixed, Mountain, MountainSnow, QrCode, RefreshCw, Trash2, UserCheck, TreePine, TriangleAlert, Upload, WandSparkles, Watch } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { AccountDialog } from './AccountDialog'
import { ContactDialog } from './ContactDialog'
import { guideOf, type Content } from './account'
import { createCursor } from './cursor'
import { nextOuting, startTime, type Outing } from './Conditions'
import { DayCompare } from './DayCompare'
import { decisionMarks, decisions, limitAt, type Check, type Decision } from './decision'
import { DecisionList } from './DecisionList'
import { Create, Proposals, type More } from './Create'
import type { Proposal } from './generate'
import { climb, simplify, type LonLat, type Sample } from './geo'
import { parseGpx } from './gpx'
import { slopeClass, type Passage } from './hazard'
import { METHOD, savedMethod, worst } from './method'
import { appKept, canStore } from './offline'
import { portions, upcoming, widen } from './guide'
import { GuideView } from './GuideView'
import { HelpDialog } from './HelpDialog'
import { GlassSwitch } from './theme'
import { OutingPicker, Vigilance, type Analysis } from './Panels'
import { JudgedKey } from './JudgedKey'
import { PhoneMap } from './PhoneMap'
import { km, metres, Profile } from './Profile'
import { active, crossings } from './quiet'
import { QuietNote } from './QuietNote'
import { ReportDialog } from './ReportDialog'
import { ReportNote } from './ReportNote'
import { flush, waiting } from './reports'
import { ReviewDialog } from './ReviewDialog'
import { Rescue } from './Rescue'
import { Scanner } from './Scanner'
import { Sheet, type Snap } from './Sheet'
import { clock, overnight, progress as progressOn, schedule, sightStops, type Plan } from './schedule'
import { BackPicker, ScheduleView } from './ScheduleView'
import { daysTo, today as dayNow, tooFar } from './season'
import { toWatch } from './share'
import { count } from './stats'
import { adopt, hours, paceOf, SPORTS, type Sport } from './sport'
import { Tour, toured } from './Tour'
import { SECTORS, sector, TooLong } from './terrain'
import { alpine, assess, forget, hear, inSeason, loadAll, MOST, opening, ordered, outdated, prepare, ROLES, sameDay, save, type Kept, type Role, type Trip } from './trip'
import { coming, lighten, partsOn } from './oneway'
import { idOf } from './route'
import { clean, codeIn, receiveTrace, type Trace } from './transfer'
import { WatchDialog } from './WatchDialog'
import { usePosition, type Fix, type Trouble } from './usePosition'
import { around, follow, LOST, spotsNear, type Spot } from './where'

const LOCATE = 'cairn.locate'
const REACHED = 'cairn.reached'
const CHECKED = 'cairn.checked'
const CURRENT = 'cairn.current'
const ICONS = { ski: MountainSnow, hike: Mountain, trail: TreePine, run: Footprints, bike: Bike }
const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T').slice(0, 16)
/** Distance arrondie : le GPS ne justifie pas mieux que 10 m. */
const far = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${km(Math.round(m / 100) * 100)} km`)
const failure = (e: unknown) => (e instanceof Error ? e.message : 'Préparation impossible.')

/** Ce qu'on garde du terrain pour chaque sortie : perdu si son départ change. */
function notes(key: string): Record<string, { start: string; value: unknown }> {
  try {
    const all = JSON.parse(localStorage.getItem(key) ?? '{}')
    return all && typeof all === 'object' ? all : {}
  } catch {
    return {}
  }
}
function noted<T>(key: string, trip: Kept, none: T): T {
  const n = notes(key)[trip.id]
  return n?.start === trip.start ? (n.value as T) : none
}
const note = (key: string, { id, start }: Kept, value: unknown) => localStorage.setItem(key, JSON.stringify({ ...notes(key), [id]: { start, value } }))
function forgetNotes(id: string) {
  for (const key of [REACHED, CHECKED]) {
    const { [id]: _, ...rest } = notes(key)
    localStorage.setItem(key, JSON.stringify(rest))
  }
}

const weekday = (start: string) => new Date(`${start.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
const called = (t: { name: string }) => t.name.trim() || 'Sans nom'
/** Le départ déjà choisi pour cette sortie, s'il n'est pas passé. */
const outingOf = (t: Trip): Outing => (daysTo(t.start.slice(0, 10)) < 0 ? nextOuting() : { day: daysTo(t.start.slice(0, 10)), hour: Number(t.start.slice(11, 13)) })

/** La sortie, telle qu'on l'enregistre dans le compte : elle s'ouvrira aussi sur l'ordinateur. */
function contentOf({ name, line, guide, sport, back, wrong }: Trip): Content {
  const all = line.map((p): LonLat => [p.lon, p.lat])
  const { points, wrong: against } = wrong ? lighten(all, partsOn(line, wrong), wrong.sure) : { points: simplify(all), wrong }
  const known = line.flatMap((p) => (p.ele === null ? [] : [p.ele]))
  return { name, ...(sport && { sport }), ...(back && { back }), ...(against && { wrong: against }), points, track: points, distance: line.at(-1)!.d, up: known.length > 1 ? climb(known).up : null, trek: guide ? { points: idOf(points), days: [], nights: [], guide } : null }
}

const NONE: never[] = []
/** Propositions sur la carte : on les compare avant d'en préparer une. */
function Choose(props: { found: Proposal[]; shown: number; more: More; onShow(i: number): void; onFound(all: Proposal[]): void; onChoose(p: Proposal): void; onAgain(): void; onClose(): void }) {
  const { found, shown, onShow } = props
  const [cursor] = useState(createCursor)
  const previews = useMemo(() => ({ tracks: found.map((p) => p.track), shown }), [found, shown])
  const { track } = found[shown]
  const target = useMemo(() => ({ points: track }), [track])
  return (
    <div className="app narrow phone">
      <PhoneMap
        previews={previews} onPreview={onShow} target={target} bottom={innerHeight * 0.5} cursor={cursor}
        line={NONE} points={NONE} judged={NONE} spot={NONE} asides={NONE} quiet={NONE} slopes={false} fix={null} following={false}
        onDrag={() => {}}
      />
      <a className="source" href="https://geoservices.ign.fr" target="_blank" rel="noreferrer" style={{ bottom: 'calc(50dvh + 6px)' }}>
        © IGN
      </a>
      <section className="side sheet" style={{ height: '50dvh' }}>
        <Proposals {...props} />
      </section>
    </div>
  )
}

export function Phone() {
  /** Sorties gardées : l'objectif, ses replis, et celles d'autres jours. */
  const [trips, setTrips] = useState<Kept[]>([])
  const [current, setCurrent] = useState<string | null>(null)
  const trip = trips.find((t) => t.id === current) ?? trips[0] ?? null
  /** Place et remplacement choisis pour la trace importée ; null : ceux proposés. */
  const [role, setRole] = useState<Role | null>(null)
  const [instead, setInstead] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  /** Trace importée, pas encore préparée. */
  const [draft, setDraft] = useState<Trace | null>(null)
  const [scanning, setScanning] = useState(false)
  const [rescue, setRescue] = useState(false)
  const [help, setHelp] = useState<'help' | 'watch' | null>(null)
  // Une trace arrivée par QR code passe avant la visite.
  const [tour, setTour] = useState(() => !toured('home') && !codeIn(location.hash))
  const [creating, setCreating] = useState(false)
  const [account, setAccount] = useState(false)
  const [more, setMore] = useState<More | null>(null)
  const [sport, setSport] = useState<Sport>('run')
  const [found, setFound] = useState<Proposal[] | null>(null)
  const [shown, setShown] = useState(0)
  /** Sport des propositions : le formulaire a pu être rouvert sur un autre. */
  const [asked, setAsked] = useState<Sport>(sport)
  const [outing, setOuting] = useState(nextOuting)
  const [step, setStep] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(console.error)
    loadAll()
      .catch((e) => (console.error(e), []))
      .then((all) => {
        const first = opening(all, localStorage.getItem(CURRENT), dayNow())
        setTrips((old) => (old.length ? old : all))
        if (first) (setCurrent((old) => old ?? first.id), setOuting(outingOf(first)))
        setLoaded(true)
      })
    return () => abort.current?.abort()
  }, [])

  const show = (t: Kept) => {
    setCurrent(t.id)
    localStorage.setItem(CURRENT, t.id)
    setOuting(outingOf(t))
  }
  /** Change une sortie, si elle est encore là, et la garde. */
  const change = (id: string, patch: Partial<Kept>) =>
    setTrips((all) => ordered(all.map((t) => {
      if (t.id !== id) return t
      const next = { ...t, ...patch }
      save(next).catch(console.error)
      return next
    })))
  /** `rest` : les sorties qui restent, dont la carte doit être gardée. */
  const remove = async (id: string, rest: Kept[]) => {
    setTrips((all) => all.filter((t) => t.id !== id))
    forgetNotes(id)
    await forget(id, rest.map((t) => t.line)).catch(console.error)
  }

  // Écrits sans réseau : ils partent dès qu'il revient.
  const [hearing, setHearing] = useState(0)
  useEffect(() => {
    const send = () => void flush().then(({ sent, refused }) => {
      if (refused) setNotice(`Un signalement en attente a été refusé : ${refused}`)
      else if (sent) setNotice(sent > 1 ? 'Tes signalements en attente sont publiés.' : 'Ton signalement en attente est publié.')
      setHearing((n) => n + 1)
    })
    send()
    addEventListener('online', send)
    return () => removeEventListener('online', send)
    // Se connecter peut débloquer un envoi.
  }, [account])
  const kept = trips.map((t) => t.id).join()
  useEffect(() => {
    if (!kept || !hearing) return
    let stale = false
    // Sans réseau, ceux gardés avec la sortie restent affichés. Les replis aussi : on peut en avoir besoin sans réseau.
    for (const { id, line } of trips) hear(line).then((told) => stale || change(id, { told }), (e) => console.warn(e))
    return () => {
      stale = true
    }
  }, [kept, hearing])

  const importFile = async (f: File) => {
    try {
      const { name, points } = parseGpx(await f.text())
      setDraft({ name: name ?? f.name.replace(/\.gpx$/i, ''), points })
      count('Import GPX')
      setNotice(null)
    } catch (e) {
      setNotice(failure(e))
    }
  }
  // Une autre trace : la place et le remplacement sont à proposer de nouveau.
  useEffect(() => (setRole(null), setInstead(null)), [draft])
  const receive = async (code: string) => {
    setScanning(false)
    setNotice('Réception de la trace…')
    try {
      const trace = await receiveTrace(code)
      if (trace.sport && trace.pace) adopt(trace.sport, trace.pace)
      setDraft(trace)
      count('Réception sur le téléphone')
      setNotice(null)
    } catch (e) {
      setNotice(failure(e))
    }
  }
  // QR code lu par l'appareil photo du téléphone : il ouvre l'adresse, avec le code dedans.
  useEffect(() => {
    const open = () => {
      const code = codeIn(location.hash)
      if (!code) return
      history.replaceState(null, '', location.pathname)
      void receive(code)
    }
    open()
    addEventListener('hashchange', open)
    return () => removeEventListener('hashchange', open)
  }, [])
  // Place proposée pour une nouvelle trace : elle prend celle d'une sortie passée, sinon elle s'ajoute.
  const past = trips.find((t) => t.start.slice(0, 10) < dayNow())
  const full = trips.length >= MOST
  const place = instead ?? past?.id ?? (full ? '' : 'none')
  const replaced = trips.find((t) => t.id === place)
  const rival = trips.some((t) => t !== replaced && t.role === 'goal' && sameDay(t, { start: startTime(outing) }))
  const chosenRole = role ?? (rival ? 'fallback' : 'goal')
  /** Prépare une nouvelle trace, ou met à jour une sortie avec celles du même jour : un repli périmé ne servirait à rien. */
  const run = async (from: Kept | Trace) => {
    const again = 'id' in from
    const group = again ? [from, ...trips.filter((t) => t.id !== from.id && sameDay(t, from))] : [from]
    const { signal } = (abort.current = new AbortController())
    setNotice(null)
    setStep('Préparation…')
    try {
      const lacks: string[] = []
      for (const one of group) {
        const named = (text: string) => (group.length > 1 ? `${called(one)} : ${text}` : text)
        const others = trips.filter((o) => !('id' in one) || o.id !== one.id).map((o) => o.line)
        const t = await prepare(one, 'id' in one ? one.role : chosenRole, startTime(outing), others, signal, (text) => setStep(named(text)))
        setTrips((all) => ordered([...all.filter((o) => o.id !== t.id), t]))
        if (!again) {
          if (replaced) await remove(replaced.id, [...trips.filter((o) => o.id !== replaced.id), t])
          show(t)
          setDraft(null)
          setFound(null)
          // « Mettre à jour » n'est pas une nouvelle sortie.
          count('Sortie préparée')
        }
        lacks.push(...[
          !t.exposures && !t.tooLong && "l'analyse du relief",
          t.line.every((p) => p.ele === null) && 'les altitudes',
          t.missing > 0 && 'une partie de la carte',
          alpine(t) && t.answers.some((a) => 'reason' in a && a.reason !== 'none') && 'le bulletin avalanche',
        ].filter((l) => l !== false).map((l) => (group.length > 1 ? `${l} (${called(t)})` : l)))
      }
      setStep('Vérification hors ligne…')
      if (!(await appKept())) lacks.push("l'application elle-même")
      setNotice(lacks.length ? `Pas prêt pour le hors ligne, il manque : ${lacks.join(', ')}. Réessaie avec « Mettre à jour » tant que tu as du réseau.`
        : group.length > 1 ? 'Prêt : les sorties de ce jour s\'ouvriront sans réseau.' : 'Prêt : la sortie s\'ouvrira sans réseau.')
    } catch (e) {
      if (signal.aborted) return
      console.error(e)
      setNotice(failure(e))
    } finally {
      if (!signal.aborted) setStep(null)
    }
  }

  const input = (
    // Sans filtre de type : iOS grise souvent les fichiers GPX.
    <input
      ref={file}
      type="file"
      hidden
      onChange={(e) => {
        const f = e.target.files?.[0]
        if (f) void importFile(f)
        e.target.value = ''
      }}
    />
  )
  const message = notice && (
    <p className="notice" role="status">
      {notice}{' '}
      <button className="link" onClick={() => setNotice(null)}>
        Fermer
      </button>
    </p>
  )
  const scanner = scanning && <Scanner onCode={receive} onClose={() => setScanning(false)} />
  const traces = account && (
    <AccountDialog
      // Une trace venue de l'ordinateur y a plus de détails : ici, on n'enregistre qu'à part.
      current={trip && !draft ? () => contentOf(trip) : null}
      linked={null}
      onOpen={(c) => {
        const t = clean({ name: c.name, points: c.track, guide: guideOf(c), sport: c.sport, back: c.back, wrong: c.wrong })
        if (t) (setDraft(t), setNotice(null))
        else setNotice('Cette trace enregistrée est illisible.')
      }}
      onSaved={() => {}}
      onClose={() => setAccount(false)}
    />
  )
  if (!loaded) return null
  if (creating)
    return (
      <main className="welcome short">
        <Create
          sport={sport}
          sports={
            <div className="sport">
              <div role="radiogroup" aria-label="Sport">
                {(Object.keys(SPORTS) as Sport[]).map((id) => {
                  const Icon = ICONS[id]
                  return (
                    <button key={id} type="button" role="radio" aria-checked={sport === id} onClick={() => setSport(id)}>
                      <Icon size={20} />
                      {SPORTS[id].label}
                    </button>
                  )
                })}
              </div>
            </div>
          }
          centre={null}
          multiday={false}
          onClose={() => setCreating(false)}
          onDone={(all, again) => (setCreating(false), setFound(all), setShown(0), setAsked(sport), setMore(() => again))}
        />
      </main>
    )
  if (found && more && !draft)
    return (
      <Choose
        found={found}
        shown={shown}
        more={more}
        onShow={setShown}
        onFound={setFound}
        onChoose={(p) => (setOuting({ day: Math.max(0, daysTo(p.date)), hour: 8 }), setDraft({ name: p.name, points: p.track, guide: p.guide, sport: asked }))}
        onAgain={() => setCreating(true)}
        onClose={() => setFound(null)}
      />
    )
  if (trip && !draft)
    return (
      <>
        {input}
        {scanner}
        {traces}
        <Field
          key={`${trip.id}|${trip.line.length}`}
          trip={trip}
          trips={trips}
          onSwitch={show}
          days={(answers) => <DayCompare line={trip.line} sport={trip.sport ?? (inSeason(trip) ? 'ski' : 'hike')} back={trip.back} outing={outing} each={trip.each} answers={answers} onPick={setOuting} />}
          step={step}
          notice={message}
          outing={<OutingPicker outing={outing} onChange={setOuting} />}
          onChange={(patch) => change(trip.id, patch)}
          onUpdate={() => run(trip)}
          onReported={(text) => (setNotice(text), setHearing((n) => n + 1))}
          onWatch={async (marks) => {
            const done = await toWatch(trip, marks)
            if (done !== 'cancelled') count('Export GPX')
            return done
          }}
          onImport={() => file.current!.click()}
          onScan={() => setScanning(true)}
          onCreate={() => setCreating(true)}
          onAccount={() => setAccount(true)}
          onForget={() => {
            if (!confirm(`Supprimer « ${trip.name} » de ce téléphone ?`)) return
            const next = trips.find((t) => t.id !== trip.id && sameDay(t, trip)) ?? trips.find((t) => t.id !== trip.id)
            void remove(trip.id, trips.filter((t) => t.id !== trip.id))
            if (next) show(next)
          }}
        />
      </>
    )
  const elsewhere = !matchMedia('(display-mode: standalone)').matches && canStore()
  return (
    <main className="welcome short">
      {input}
      {scanner}
      {traces}
      {draft ? (
        <>
          <h1>{draft.name}</h1>
          <OutingPicker outing={outing} onChange={setOuting} />
          <p>L'analyse{alpine(draft) && ', le bulletin'} et la carte autour de la trace vont être gardés sur ce téléphone. Compte quelques dizaines de Mo, de préférence en Wi-Fi. Tu pourras ensuite envoyer l'itinéraire vers ta montre.</p>
          {elsewhere && <p className="problem">Tu es dans le navigateur. Si Cairn est sur ton écran d'accueil, ouvre-le et scanne le code depuis là : la sortie préparée ici ne s'y retrouvera peut-être pas.</p>}
          {trips.length > 0 && (
            <>
              <label className="outing">
                <span>Place</span>
                <select value={chosenRole} onChange={(e) => setRole(e.target.value as Role)}>
                  {(Object.keys(ROLES) as Role[]).map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
                </select>
              </label>
              <label className="outing">
                <span>Remplacer</span>
                <select value={place} onChange={(e) => setInstead(e.target.value)}>
                  {full ? <option value="" disabled>Choisir…</option> : <option value="none">Rien, garder les autres</option>}
                  {trips.map((t) => <option key={t.id} value={t.id}>{called(t)}, {weekday(t.start)}</option>)}
                </select>
              </label>
              {full && <p>{MOST} sorties au plus sur ce téléphone : celle que tu remplaces sera effacée.</p>}
            </>
          )}
          <button className="primary" disabled={step !== null || !place} onClick={() => run(draft)}>
            {step ?? 'Préparer la sortie'}
          </button>
          <button
            className="link"
            onClick={() => {
              abort.current?.abort()
              setStep(null)
              setDraft(null)
            }}
          >
            {found ? 'Voir les autres itinéraires' : 'Annuler'}
          </button>
        </>
      ) : (
        <>
          <h1>Cairn</h1>
          {rescue && <Rescue onClose={() => setRescue(false)} />}
          <p>Trouve un itinéraire, prépare-le chez toi, puis suis-le sur ton téléphone, même sans réseau, ou sur ta montre.</p>
          <button className="primary to-create" onClick={() => setCreating(true)}>
            <WandSparkles size={20} />
            Créer un itinéraire
          </button>
          <button className="second to-import" onClick={() => file.current!.click()}>
            <Upload size={20} />
            Importer un GPX
          </button>
          <button className="second" onClick={() => setAccount(true)}>
            <CircleUserRound size={20} />
            Mes traces
          </button>
          <button className="second help-button" onClick={() => setHelp('help')}>
            <CircleQuestionMark size={20} />
            Aide
          </button>
          <p>Itinéraire préparé sur un ordinateur ? Touche-y « Envoyer sur le téléphone », à côté du nom de la trace, puis <button className="link" onClick={() => setScanning(true)}>scanne le QR code</button>.</p>
          {elsewhere && <p>Ajoute d'abord Cairn à ton écran d'accueil et ouvre-le de là : une sortie préparée dans le navigateur peut ne pas s'y retrouver.</p>}
          <button className="link" onClick={() => setRescue(true)}>Secours : appeler et donner ma position</button>
          {!canStore() && <p className="problem">Adresse sans HTTPS : ni la position ni le hors ligne ne fonctionneront ici.</p>}
          <GlassSwitch />
          <a href="/?complet">Ouvrir le site complet</a>
          {help === 'help' && <HelpDialog onWatch={() => setHelp('watch')} onTour={() => (setHelp(null), setTour(true))} onClose={() => setHelp((h) => (h === 'help' ? null : h))} />}
          {help === 'watch' && <WatchDialog onClose={() => setHelp(null)} />}
          {tour && !scanning && !account && <Tour id="home" onClose={() => setTour(false)} />}
        </>
      )}
      {message}
    </main>
  )
}

function Field({ trip, trips, step, notice, outing, days, onSwitch, onChange, onUpdate, onReported, onWatch, onImport, onScan, onCreate, onAccount, onForget }: {
  trip: Kept
  /** Toutes les sorties gardées, celle-ci comprise. */
  trips: Kept[]
  step: string | null
  notice: React.ReactNode
  outing: React.ReactNode
  days(answers: Trip['answers']): React.ReactNode
  onSwitch(t: Kept): void
  onChange(patch: Partial<Pick<Kept, 'sport' | 'back' | 'role'>>): void
  onUpdate(): void
  onReported(notice: string | null): void
  onWatch(marks: { name: string; at: LonLat }[]): ReturnType<typeof toWatch>
  onImport(): void
  onScan(): void
  onCreate(): void
  onAccount(): void
  onForget(): void
}) {
  const { line } = trip
  const [settings, setSettings] = useState(savedMethod)
  useEffect(() => localStorage.setItem(METHOD, JSON.stringify(settings)), [settings])
  const { analysis, loading, rose, levels, summary, judged, met } = useMemo(() => assess(trip, settings), [trip, settings])
  const bands = useMemo(
    () => (analysis?.passages ?? []).map((p) => ({ ...p, color: `var(--c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'})` })),
    [analysis],
  )
  const path = useMemo(() => line.map((p): LonLat => [p.lon, p.lat]), [line])

  const [locate, setLocate] = useState(() => localStorage.getItem(LOCATE) === '1')
  const { fix, trouble } = usePosition(locate)
  const [following, setFollowing] = useState(true)
  // L'heure avance même sans nouvelle position : une position ou un bulletin vieillit.
  const [, tick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(t)
  }, [])

  const [reached, setReached] = useState(() => noted(REACHED, trip, 0))
  const spots = useMemo(() => (fix ? spotsNear(line, fix.at) : []), [fix, line])
  const spot = follow(line, spots, reached)
  const on = spot && spot.away <= LOST ? spot : undefined
  const progress = (d: number) => {
    setReached(d)
    note(REACHED, trip, d)
  }
  useEffect(() => {
    if (on) progress(line[on.i].d)
  }, [fix])

  /** Sans sport connu (GPX importé), la saison en propose un, à corriger dans le volet. */
  const sport = trip.sport ?? (inSeason(trip) ? 'ski' : 'hike')
  const pace = paceOf(sport)
  const nights = overnight(trip.guide)
  const plan = useMemo(() => (nights ? null : schedule(line, sport, trip.start, trip.back)), [nights, line, sport, trip.start, trip.back, pace])
  // Sortie faite un autre jour que prévu : la nuit est celle d'aujourd'hui, et le retard n'a plus de sens.
  const today = now().slice(0, 10)
  const planned = today === trip.start.slice(0, 10)
  const live = useMemo(() => (nights ? null : planned ? plan : schedule(line, sport, today + trip.start.slice(10), trip.back)), [nights, planned, plan, line, sport, today, trip.start, trip.back, pace])
  const stops = useMemo(
    () => [
      ...sightStops(trip.guide, line),
      ...[...(analysis?.passages ?? [])].sort((a, b) => b.slope - a.slope).slice(0, 5)
        .map((p) => ({ i: p.from, name: p.kind === 'steep' ? `Pente raide, ${Math.round(p.slope)}°` : 'Sous une pente raide' })),
    ],
    [trip.guide, line, analysis],
  )

  const decided = useMemo(
    () => (analysis && inSeason(trip) ? decisions(line, analysis.exposures, analysis.passages, analysis.verdicts) : []),
    [analysis, line, trip.start, trip.sport],
  )
  const stands = useMemo(() => decided.map((d): LonLat => [line[d.i].lon, line[d.i].lat]), [decided, line])
  const [checked, setChecked] = useState(() => noted<Record<number, Check[]>>(CHECKED, trip, {}))
  const toggle = (d: Decision, c: Check) => {
    const old = checked[d.i] ?? []
    const next = { ...checked, [d.i]: old.includes(c) ? old.filter((x) => x !== c) : [...old, c] }
    setChecked(next)
    note(CHECKED, trip, next)
  }
  const rivals = useMemo(() => trips.filter((t) => t.id !== trip.id && sameDay(t, trip)), [trips, trip.id, trip.start])
  const otherLines = useMemo(() => rivals.map((t) => t.line.map((p): LonLat => [p.lon, p.lat])), [rivals])
  const [comparing, setComparing] = useState(false)

  const quiet = useMemo(() => (trip.quiet ?? []).filter((z) => active(z, trip.start)), [trip.quiet, trip.start])
  const crossed = useMemo(() => crossings(line, quiet, trip.start), [line, quiet, trip.start])
  const calm = on && crossed.find((c) => c.spans.some((s) => s.from <= on.i && s.to >= on.i))
  // À pied, on peut remonter un sens unique.
  const wrong = sport === 'bike' ? trip.wrong : undefined
  const against = useMemo(() => (wrong ? partsOn(line, wrong).map(([a, b]) => path.slice(a, b + 1)) : []), [wrong, line, path])
  const oneway = wrong && on && fix ? coming(wrong, line[on.i].d, Math.min(60, Math.max(20, fix.accuracy))) : null
  const [barred, setBarred] = useState(true)
  const [placing, setPlacing] = useState(false)
  const [reporting, setReporting] = useState<{ at: LonLat } | { id: string } | null>(null)
  const openReport = reporting && 'id' in reporting ? trip.told?.list.find((r) => r.id === reporting.id) : undefined
  const signal = () => {
    if (placing) return setPlacing(false)
    // Une position ancienne ou imprécise placerait le danger au mauvais endroit : on le choisit alors sur la carte.
    if (fix && fix.accuracy <= 50 && Date.now() - fix.time < 120_000) setReporting({ at: fix.at })
    else (setPlacing(true), setSnap('peek'))
  }
  const [rescue, setRescue] = useState(false)
  const [contact, setContact] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [snap, setSnap] = useState<Snap>('peek')
  // Qui s'est déjà situé sur une trace connaît l'application.
  const [tour, setTour] = useState(() => !locate && !toured('field'))
  const [help, setHelp] = useState<'help' | 'watch' | null>(null)
  const [slopes, setSlopes] = useState(false)
  const [cursor] = useState(createCursor)
  const [picked, setPicked] = useState<number | null>(null)
  const [target, setTarget] = useState<{ points: LonLat[] } | null>(() => ({ points: path }))
  const card = useRef<HTMLDivElement>(null)
  const [peek, setPeek] = useState(190)
  useEffect(() => {
    const o = new ResizeObserver(() => card.current && setPeek(card.current.offsetHeight + 22))
    o.observe(card.current!)
    return () => o.disconnect()
  }, [])
  const parts = useMemo(() => (trip.guide ? portions(trip.guide.marks, line).map((p) => widen(p, line.length)) : []), [trip.guide, line])
  const asides = useMemo(() => trip.guide?.marks.flatMap((m) => (m.aside ? [{ at: m.aside, park: m.kind === 'park' }] : [])) ?? [], [trip.guide])
  /** Repère du carnet montré sur la carte ; il remplace le passage choisi, et inversement. */
  const [stage, setStage] = useState<number | null>(null)
  useEffect(() => setStage(null), [trip.guide])
  const part = stage === null ? undefined : parts[stage]
  const showStage = (i: number) => {
    setFollowing(false)
    setPicked(null)
    setStage(i)
    if (snap === 'full') setSnap('half')
    const aside = trip.guide?.marks[i].aside
    setTarget({ points: [...path.slice(parts[i].from, parts[i].to + 1), ...(aside ? [aside] : [])] })
  }
  const show = (p: Passage) => {
    setFollowing(false)
    setStage(null)
    setPicked(p.from)
    if (snap === 'full') setSnap('half')
    setTarget({ points: path.slice(p.from, p.to + 1) })
  }
  const halo = useMemo(() => {
    const p = part ?? analysis?.passages.find((q) => q.from === picked)
    if (!p) return []
    const { from, to } = widen(p, path.length)
    return path.slice(from, to + 1)
  }, [analysis, picked, path, part])
  const season = inSeason(trip)
  /** Départ lointain : ni bulletin ni météo de demain. Un niveau choisi à la main reste possible. */
  const later = season && tooFar(trip.start) && settings.level === null
  const old = season && !later ? outdated(trip, now()) : null

  return (
    <div className="app narrow phone">
      <PhoneMap
        asides={asides} quiet={quiet} closed={barred ? (trip.closed ?? undefined) : undefined} against={against} line={path} judged={judged} spot={halo} slopes={slopes} fix={fix} following={following} target={target}
        cursor={cursor} points={line} others={otherLines} stops={stands}
        reports={trip.told?.list} day={trip.start.slice(0, 10)} placing={placing}
        onPlace={(at) => (setPlacing(false), setReporting({ at }))} onReport={(id) => setReporting({ id })}
        bottom={snap === 'peek' ? peek : innerHeight * 0.5}
        onDrag={() => setFollowing(false)}
      />
      <div className="map-buttons" style={{ bottom: snap === 'peek' ? peek + 12 : 'calc(50dvh + 12px)' }}>
        <button aria-pressed={slopes} onClick={() => setSlopes(!slopes)} aria-label="Carte des pentes">
          <Mountain size={22} />
        </button>
        <button aria-pressed={barred} onClick={() => setBarred(!barred)} aria-label="Sentiers interdits">
          <Ban size={22} />
        </button>
        <button
          aria-pressed={locate && following}
          aria-label="Me situer"
          onClick={() => {
            localStorage.setItem(LOCATE, '1')
            setLocate(true)
            setFollowing(true)
            setPicked(null)
            setStage(null)
          }}
        >
          <LocateFixed size={22} />
        </button>
        <button aria-pressed={placing} onClick={signal} aria-label="Signaler un endroit">
          <TriangleAlert size={22} />
        </button>
        <button className="sos" onClick={() => setRescue(true)} aria-label="Secours">SOS</button>
      </div>
      {snap === 'peek' && (
        <button className="help-button" onClick={() => setHelp('help')} aria-label="Aide">
          <CircleQuestionMark size={22} />
        </button>
      )}
      {judged.length > 0 && (
        <div className="legend" aria-label="Légende de la trace">
          <JudgedKey judged={judged} method={settings.method} />
        </div>
      )}
      <a className="source" href="https://geoservices.ign.fr" target="_blank" rel="noreferrer" style={{ bottom: snap === 'peek' ? peek + 6 : 'calc(50dvh + 6px)' }}>
        © IGN
      </a>
      <div className="notices">
        {placing && (
          <p className="notice" role="status">
            Touche la carte à l'endroit à signaler.{' '}
            <button className="link" onClick={() => setPlacing(false)}>Annuler</button>
          </p>
        )}
        {step && <p className="notice" role="status">{step}</p>}
        {!step && notice}
      </div>
      <Sheet snap={snap} peek={peek} onSnap={setSnap}>
        <div ref={card} className="now" data-grab>
          {trips.length > 1 && (
            <div className="plans" role="group" aria-label="Sorties gardées">
              {trips.map((t) => (
                <button key={t.id} aria-pressed={t.id === trip.id} onClick={() => t.id !== trip.id && onSwitch(t)}>
                  <small>{ROLES[t.role]}{trips.some((o) => !sameDay(o, t)) && `, ${weekday(t.start)}`}</small>
                  <span>{called(t)}</span>
                </button>
              ))}
            </div>
          )}
          {!locate ? (
            <button className="primary" onClick={() => (localStorage.setItem(LOCATE, '1'), setLocate(true))}>
              <LocateFixed size={20} />
              Me situer sur la trace
            </button>
          ) : (
            <Now trip={trip} analysis={analysis} fix={fix} trouble={trouble} spot={spot} onShow={show} method={settings.method.toUpperCase()} />
          )}
          {on && fix && live && <Clock plan={live} i={on.i} seen={fix.time} planned={planned && trip.role === 'goal'} away={line[on.i].d} left={line.at(-1)!.d - line[on.i].d} />}
          {on && <Ahead list={decided} line={line} plan={live} i={on.i} onOpen={(k) => {
            setSnap('full')
            // Le volet doit être ouvert avant de défiler dedans.
            setTimeout(() => {
              const item = document.querySelectorAll('#decisions li')[k]
              item?.querySelector('details')?.setAttribute('open', '')
              item?.scrollIntoView({ block: 'start' })
            }, 250)
          }} />}
          {oneway && (
            <p className="calm-here closed" role="status">
              <b>{oneway.gap ? `Contresens dans ${far(oneway.gap)}, sur ${far(oneway.left)}` : `Contresens ici, encore ${far(oneway.left)}`}</b> Marche à côté du vélo.
            </p>
          )}
          {calm && <p className={`calm-here ${calm.zone.closed ? 'closed' : ''}`} role="status"><b>{calm.zone.closed ? 'Zone interdite à pied' : 'Zone sensible'}</b> {calm.zone.name}</p>}
          {on && spots.length > 1 && (
            <button className="again" onClick={() => progress(line[spots[(spots.indexOf(on) + 1) % spots.length].i].d)}>
              La trace passe {spots.length} fois ici, tu es au km {km(line[on.i].d)}. <u>Changer</u>
            </button>
          )}
          {alpine(trip) && (
            <button className={`risk-line ${old ? 'unknown' : summary.tone}`} onClick={() => setSnap(snap === 'peek' ? 'half' : 'peek')}>
              {old && <TriangleAlert size={18} />}
              {levels.map((l) => (
                <b key={l} className={`level l${l}`} aria-label={`Risque ${l} sur 5${settings.level === null ? '' : ', choisi à la main'}.`}>
                  {l}
                </b>
              ))}
              <span>
                {later ? 'Avalanches : à vérifier la veille du départ' : (old ?? summary.text)}
                {settings.level !== null && ' (niveau forcé)'}
              </span>
            </button>
          )}
        </div>
        <div className="analysis">
          <h2>{trip.name}</h2>
          <button className="watch to-watch" onClick={() => setHelp('watch')}>
            <Watch size={18} />
            Envoyer vers ma montre
          </button>
          {trips.length > 1 && (
            <label className="outing">
              <span>Place</span>
              <select value={trip.role} onChange={(e) => onChange({ role: e.target.value as Role })}>
                {(Object.keys(ROLES) as Role[]).map((r) => <option key={r} value={r}>{ROLES[r]}</option>)}
              </select>
            </label>
          )}
          <Profile
            climbs={sport === 'bike'}
            stops={decided.map((d) => d.i)}
            samples={line}
            cursor={cursor}
            rest={on?.i}
            message="Altitudes indisponibles."
            bands={bands}
            focus={part}
            note={(i) => {
              const e = analysis?.exposures[i]
              return e?.slope == null ? '' : ` · terrain ${Math.round(e.slope)}° ${SECTORS[sector(e.aspect)]}`
            }}
          />
          <div className="update">
            {outing}
            <button onClick={onUpdate} disabled={step !== null}>
              <RefreshCw size={18} />
              {step ? 'En cours…' : 'Mettre à jour'}
            </button>
          </div>
          {rivals.length > 0 && <p>« Mettre à jour » vaut aussi pour {rivals.map((t) => `« ${called(t)} »`).join(' et ')}, le même jour.</p>}
          {!nights && (comparing ? days(trip.answers) : <button className="link" onClick={() => setComparing(true)}>Comparer les prochains jours</button>)}
          <ReportNote met={met} line={line} onPick={(m) => {
            setFollowing(false)
            if (snap === 'full') setSnap('half')
            setTarget({ points: [[m.report.lon, m.report.lat]] })
            setReporting({ id: m.report.id })
          }} />
          <p>
            {trip.told
              ? `Signalements des utilisateurs relevés le ${new Date(trip.told.at).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
              : 'Signalements des utilisateurs non vérifiés : touche « Mettre à jour » avec du réseau.'}
            {waiting().length > 0 && ` ${waiting().length} à toi en attente de réseau ou de connexion.`}
          </p>
          <QuietNote found={crossed} line={line} onPick={(points) => {
            setFollowing(false)
            if (snap === 'full') setSnap('half')
            setTarget({ points })
          }} />
          {wrong && wrong.spans.length > 0 && (
            <p>
              <b>À vélo, {wrong.spans.length > 1 ? `${wrong.spans.length} passages` : '1 passage'} à contresens</b>, {far(wrong.spans.reduce((sum, [a, b]) => sum + b - a, 0))} en tout, en rouge
              sur la carte : le code de la route l'interdit. Marche à côté du vélo.
            </p>
          )}
          {wrong && !wrong.sure && <p>Les sens uniques sont ignorés et les contresens n'ont pas pu être repérés partout : regarde les panneaux.</p>}
          {!trip.closed && <p>Sentiers interdits au public non vérifiés : touche « Mettre à jour » avec du réseau.</p>}
          {!trip.quiet && <p>Zones sensibles pour la faune non vérifiées : touche « Mettre à jour » avec du réseau.</p>}
          {!nights && (
            <section className="timing">
              <div className="outing">
                <h3>Horaire</h3>
                <select value={sport} onChange={(e) => onChange({ sport: e.target.value as Sport })} aria-label="Sport, pour l'allure et l'analyse">
                  {(Object.keys(SPORTS) as Sport[]).map((id) => <option key={id} value={id}>{SPORTS[id].label}</option>)}
                </select>
              </div>
              <BackPicker back={trip.back ?? null} start={trip.start} onChange={(b) => onChange({ back: b ?? undefined })} />
              {plan ? <ScheduleView paced={!!pace} plan={plan} line={line} stops={stops} />
                : <p>{line.some((p) => p.ele !== null) ? 'Trop long pour une seule journée : pas d\'horaire.' : 'Altitudes indisponibles : pas d\'horaire.'}</p>}
            </section>
          )}
          <DecisionList
            list={decided} line={line} plan={plan} method={settings.method.toUpperCase()}
            onPick={(d) => {
              setFollowing(false)
              setStage(null)
              setPicked(d.passage.from)
              if (snap === 'full') setSnap('half')
              setTarget({ points: path.slice(d.i, d.passage.to + 1) })
            }}
            done={(d) => checked[d.i] ?? []} onToggle={toggle}
            onSwitch={rivals.filter((t) => t.role !== 'goal').map((t) => ({ name: called(t), go: () => onSwitch(t) }))}
          />
          <button className="watch to-contact" onClick={() => setContact(true)}>
            <UserCheck size={18} />
            Prévenir un proche
          </button>
          {trip.guide && <GuideView guide={trip.guide} start={[line[0].lon, line[0].lat]} here={on ? line[on.i].d : undefined} picked={stage} onPick={showStage} />}
          {later && <p>Le bulletin avalanche paraît la veille : mets à jour à ce moment-là. Rien ici ne dit que le parcours est sûr.</p>}
          {season && !later && <Vigilance
            empty={false}
            exposures={analysis ? { state: 'ok', value: analysis.exposures } : { state: 'error', error: trip.tooLong ? new TooLong() : null }}
            analysis={analysis}
            stale={false}
            before={null}
            weather={trip.weather ? { state: 'ok', value: trip.weather } : { state: 'error', error: null }}
            loading={loading}
            avalanche={{ state: 'ok', value: { each: trip.each, answers: trip.answers } }}
            uncovered={old !== null}
            start={trip.start}
            settings={settings}
            onSettings={setSettings}
            levels={levels}
            rose={rose}
            onRetry={onUpdate}
            onRetryWeather={onUpdate}
            onRetryAvalanche={onUpdate}
            picked={picked}
            onPick={show}
          />}
          <button className="watch" onClick={() => setReviewing(true)}>
            <ChartNoAxesColumn size={18} />
            Retour de sortie
          </button>
          <button className="watch" onClick={onAccount}>
            <CircleUserRound size={18} />
            Mes traces
          </button>
          <h3>Ajouter un repli ou une autre sortie</h3>
          <div className="others">
            <button onClick={onCreate}>
              <WandSparkles size={18} />
              Créer
            </button>
            <button onClick={onScan}>
              <QrCode size={18} />
              Scanner
            </button>
            <button onClick={onImport}>
              <Upload size={18} />
              GPX
            </button>
            <button onClick={onForget} disabled={step !== null}>
              <Trash2 size={18} />
              Supprimer
            </button>
          </div>
          <GlassSwitch />
          <button className="link" onClick={() => setHelp('help')}>Aide et tutoriel</button>
        </div>
      </Sheet>
      {reporting && ('at' in reporting || openReport) && (
        <ReportDialog
          key={'at' in reporting ? 'new' : reporting.id}
          {...('at' in reporting ? { at: reporting.at, onMove: () => (setReporting(null), setPlacing(true), setSnap('peek')) } : { report: openReport })}
          date={trip.start}
          onAccount={onAccount}
          onChanged={onReported}
          onClose={() => setReporting(null)}
        />
      )}
      {rescue && <Rescue line={line} onClose={() => setRescue(false)} />}
      {reviewing && <ReviewDialog sport={sport} onPace={() => tick((n) => n + 1)} onClose={() => setReviewing(false)} />}
      {contact && <ContactDialog name={trip.name} sport={sport} line={line} start={trip.start} plan={plan} others={rivals} onClose={() => setContact(false)} />}
      {help === 'help' && <HelpDialog onWatch={() => setHelp('watch')} onTour={() => (setHelp(null), setSnap('peek'), setTour(true))} onClose={() => setHelp((h) => (h === 'help' ? null : h))} />}
      {help === 'watch' && <WatchDialog onSend={() => onWatch(decisionMarks(decided, line, plan))} onClose={() => setHelp(null)} />}
      {tour && <Tour id="field" onInside={(inside) => setSnap(inside ? 'half' : 'peek')} onClose={() => (setSnap('peek'), setTour(false))} />}
    </div>
  )
}

/** Point de décision tout proche : l'heure limite, et la liste à ouvrir. */
function Ahead({ list, line, plan, i, onOpen }: { list: Decision[]; line: Sample[]; plan: Plan | null; i: number; onOpen(k: number): void }) {
  const k = list.findIndex((d) => line[d.i].d - line[i].d > -60 && line[d.i].d - line[i].d < 300)
  if (k < 0) return null
  const limit = limitAt(plan, list[k].i)
  const gap = line[list[k].i].d - line[i].d
  const over = limit !== null && Date.now() > limit
  return (
    <button className={`ahead ${over ? 'over' : ''}`} onClick={() => onOpen(k)}>
      <i>{k + 1}</i>
      <span>
        <b>{gap < 60 ? 'Point de décision' : `Décision dans ${far(gap)}`}</b>
        <small>{limit === null ? 'À vérifier avant de continuer' : over ? `Heure limite dépassée (${clock(limit, true)}) : rentre` : `À quitter avant ${clock(limit, true)}`}</small>
      </span>
    </button>
  )
}

/** L'heure sur le terrain : point haut, arrivée, retard et demi-tour. */
function Clock({ plan, i, seen, planned, away, left }: { plan: Plan; i: number; seen: number; planned: boolean; /** Mètres depuis le départ. */ away: number; /** Mètres jusqu'à l'arrivée. */ left: number }) {
  // Au départ avant l'heure prévue, ou déjà arrivé : rien à annoncer.
  if (left < 100 || (away < 200 && Date.now() < plan.begin)) return null
  const { delay, end, pivot, alert } = progressOn(plan, i, seen, Date.now())
  const place = plan.top ? 'Point haut' : 'Mi-parcours'
  const gap = Math.abs(delay) >= 10 * 60_000 && `${hours(Math.abs(delay) / 3600_000)} ${delay > 0 ? 'de retard' : 'd\'avance'}`
  const limit = plan.turn !== null && clock(plan.turn, true)
  return (
    <div className={`clock ${alert ? 'alert' : ''}`} role="status">
      <p>
        {[pivot !== null && `${place} vers ${clock(pivot)}`, `${pivot === null ? 'Arrivée' : 'arrivée'} vers ${clock(end)}`, planned && gap].filter(Boolean).join(' · ')}
      </p>
      {alert === 'over' ? <b>Heure limite de demi-tour dépassée ({limit}) : rentre.</b>
        : alert === 'late' ? <b>Tu n'y seras pas avant l'heure limite : demi-tour à {limit} au plus tard.</b>
        : alert === 'end' ? <b>{plan.dusk !== null && end > plan.dusk ? `Arrivée après le coucher du soleil (${clock(plan.dusk)}).` : plan.chosen ? `Arrivée après ton heure de retour (${clock(plan.limit!)}).` : `Arrivée moins d'une heure avant le coucher du soleil (${clock(plan.dusk!)}).`}</b>
        : pivot !== null && limit && <p>Demi-tour au plus tard à {limit}</p>}
    </div>
  )
}

/** Le coup d'œil : où j'en suis, ce que je traverse, ce qui vient. */
function Now({ trip, analysis: a, fix, trouble, spot, method, onShow }: {
  trip: Trip
  analysis: Analysis | null
  fix: Fix | null
  trouble: Trouble | null
  spot: Spot | undefined
  method: string
  onShow(p: Passage): void
}) {
  const { line } = trip
  if (!fix || !spot)
    return (
      <p className="where" role="status">
        {trouble === 'refused' ? "Position refusée : autorise-la pour Cairn dans les réglages du téléphone, puis rouvre l'application."
          : trouble === 'unsupported' ? 'Position indisponible : le site doit être ouvert en HTTPS.'
          : 'Recherche de ta position…'}
      </p>
    )
  const age = Math.floor((Date.now() - fix.time) / 60_000)
  const doubt = [age >= 1 && `position d'il y a ${age} min`, fix.accuracy > 50 && `GPS précis à ${far(fix.accuracy)} près`].filter(Boolean).join(', ')
  const apart = spot.away > Math.max(50, fix.accuracy)
  if (spot.away > LOST)
    return (
      <p className="where" role="status">
        <b>Tu es à {far(spot.away)} de la trace</b>
        {doubt && <small>{doubt}</small>}
      </p>
    )
  const here = line[spot.i]
  const soon = trip.guide && upcoming(trip.guide.marks, here.d)
  const rest = line.slice(spot.i).flatMap((p) => (p.ele === null ? [] : [p.ele]))
  const { here: inside, next, gap } = around(line, a?.passages ?? [], spot.i, Math.min(60, Math.max(20, fix.accuracy)))
  const row = (p: Passage, when: string) => {
    const verdict = a?.verdicts && worst(a.verdicts.slice(p.from, p.to + 1))
    return (
      <button className="passage" onClick={() => onShow(p)}>
        <span className={`degree c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'}`}>{p.kind === 'steep' ? `${Math.round(p.slope)}°` : '▲'}</span>
        <span>
          <b>{when}</b>
          <small>
            {p.kind === 'steep' ? 'Pente raide' : 'Sous une pente raide'}
            {p.aspects.length > 0 && `, versant ${p.aspects.map((s) => SECTORS[s]).join(', ')}`}
            {p.to > p.from && `, sur\u00a0${far(line[p.to].d - line[p.from].d).replace(' ', '\u00a0')}`}
          </small>
        </span>
        {verdict === 'stop' ? <em>Renoncer</em> : (verdict === 'slope' || verdict === 'above') && <em>Hors {method}</em>}
        {verdict === 'reported' && <em>Danger signalé</em>}
        {verdict === 'far' && <em>Pente à distance</em>}
      </button>
    )
  }
  return (
    <>
      <p className="where">
        <b>{here.ele === null ? `km ${km(here.d)}` : `${metres(here.ele)} m`}</b>
        <span>
          reste {km(line.at(-1)!.d - here.d)} km{rest.length > 1 && `, ${metres(climb(rest).up)} m de montée`}
        </span>
        {(apart || doubt) && <small>{[apart && `À ${far(spot.away)} de la trace`, doubt].filter(Boolean).join(', ')}</small>}
      </p>
      {soon && (
        <p className="soon">
          <b>{soon.gap < 30 ? 'Ici' : `Dans ${far(soon.gap)}`}</b> {soon.mark.text}
        </p>
      )}
      {inside && row(inside, 'Ici')}
      {next && row(next, `Dans ${far(gap)}`)}
      {!a ? <p className="none">Relief non analysé : aucun passage ne peut être signalé.</p>
        : inSeason(trip) && !inside && !next && <p className="none">Plus de passage repéré d'ici l'arrivée. Reste attentif : l'analyse ne voit pas tout.</p>}
    </>
  )
}
