import { CircleQuestionMark, CircleUserRound, Upload, WandSparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { guideOf, type Content } from './account'
import { AccountDialog } from './AccountDialog'
import { nextOuting, startTime, type Outing } from './Conditions'
import { Create, type More } from './Create'
import { asksCreate, forgetEntry } from './entry'
import { DayCompare } from './DayCompare'
import type { Proposal } from './proposal'
import { climb, simplify, type LonLat } from './geo'
import { parseGpx } from './gpx'
import { HelpDialog } from './HelpDialog'
import { forgetNotes } from './notes'
import { appKept, canStore } from './offline'
import { lighten, partsOn } from './oneway'
import { OutingPicker } from './OutingPicker'
import { Choose } from './PhoneChoose'
import { called, Field, weekday } from './PhoneField'
import { flush } from './reports'
import { Rescue } from './Rescue'
import { idOf } from './route'
import { Scanner } from './Scanner'
import { today as dayNow, daysTo } from './season'
import { toWatch } from './share'
import { SportPicker } from './SportPicker'
import { adopt, type Sport } from './sport'
import { count } from './stats'
import { GlassSwitch } from './theme'
import { Tour, toured } from './Tour'
import { clean, codeIn, receiveTrace, type Trace } from './transfer'
import { alpine, forget, hear, inSeason, loadAll, MOST, opening, ordered, prepare, ROLES, sameDay, save, type Kept, type Role, type Trip } from './trip'
import { WatchDialog } from './WatchDialog'

const CURRENT = 'cairn.current'
const failure = (e: unknown) => (e instanceof Error ? e.message : 'Préparation impossible.')

/** Le départ déjà choisi pour cette sortie, s'il n'est pas passé. */
const outingOf = (t: Trip): Outing => (daysTo(t.start.slice(0, 10)) < 0 ? nextOuting() : { day: daysTo(t.start.slice(0, 10)), hour: Number(t.start.slice(11, 13)) })

/** La sortie, telle qu'on l'enregistre dans le compte : elle s'ouvrira aussi sur l'ordinateur. */
function contentOf({ name, line, guide, sport, back, wrong }: Trip): Content {
  const all = line.map((p): LonLat => [p.lon, p.lat])
  const { points, wrong: against } = wrong ? lighten(all, partsOn(line, wrong), wrong.sure) : { points: simplify(all), wrong }
  const known = line.flatMap((p) => (p.ele === null ? [] : [p.ele]))
  return { name, ...(sport && { sport }), ...(back && { back }), ...(against && { wrong: against }), points, track: points, distance: line.at(-1)!.d, up: known.length > 1 ? climb(known).up : null, trek: guide ? { points: idOf(points), days: [], nights: [], guide } : null }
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
  const [creating, setCreating] = useState(asksCreate)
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
  useEffect(forgetEntry, [])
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
          sports={<SportPicker sport={sport} onChange={setSport} />}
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
          <a href="/carte?complet">Ouvrir le site complet</a>
          {help === 'help' && <HelpDialog onWatch={() => setHelp('watch')} onTour={() => (setHelp(null), setTour(true))} onClose={() => setHelp((h) => (h === 'help' ? null : h))} />}
          {help === 'watch' && <WatchDialog onClose={() => setHelp(null)} />}
          {tour && !scanning && !account && <Tour id="home" onClose={() => setTour(false)} />}
        </>
      )}
      {message}
    </main>
  )
}
