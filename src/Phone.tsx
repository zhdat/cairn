import { LocateFixed, Mountain, QrCode, RefreshCw, Trash2, TriangleAlert, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { nextOuting, startTime } from './Conditions'
import { climb, type LonLat } from './geo'
import { parseGpx } from './gpx'
import { slopeClass, type Passage } from './hazard'
import { METHOD, savedMethod, worst } from './method'
import { appKept, canStore } from './offline'
import { OutingPicker, Vigilance, type Analysis } from './Panels'
import { JudgedKey } from './JudgedKey'
import { PhoneMap } from './PhoneMap'
import { km, metres, Profile } from './Profile'
import { Scanner } from './Scanner'
import { Sheet, type Snap } from './Sheet'
import { SECTORS, sector, TooLong } from './terrain'
import { assess, forget, load, outdated, prepare, type Trip } from './trip'
import { codeIn, receiveTrace, type Trace } from './transfer'
import { usePosition, type Fix, type Trouble } from './usePosition'
import { around, follow, LOST, spotsNear, type Spot } from './where'

const LOCATE = 'cairn.locate'
const REACHED = 'cairn.reached'
const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T').slice(0, 16)
/** Distance arrondie : le GPS ne justifie pas mieux que 10 m. */
const far = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${km(Math.round(m / 100) * 100)} km`)
const failure = (e: unknown) => (e instanceof Error ? e.message : 'Préparation impossible.')

/** Distance déjà atteinte sur cette sortie : départage l'aller et le retour. */
function savedReached(trip: Trip): number {
  try {
    const r = JSON.parse(localStorage.getItem(REACHED) ?? '')
    if (r.trip === `${trip.name}|${trip.start}`) return r.d
  } catch {
    // Pas encore parti.
  }
  return 0
}

export function Phone() {
  const [trip, setTrip] = useState<Trip | null>(null)
  const [loaded, setLoaded] = useState(false)
  /** Trace importée, pas encore préparée. */
  const [draft, setDraft] = useState<Trace | null>(null)
  const [scanning, setScanning] = useState(false)
  const [outing, setOuting] = useState(nextOuting)
  const [step, setStep] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (import.meta.env.PROD) navigator.serviceWorker?.register('/sw.js').catch(console.error)
    load()
      .catch((e) => (console.error(e), null))
      .then((t) => (setTrip((old) => old ?? t), setLoaded(true)))
    return () => abort.current?.abort()
  }, [])

  const importFile = async (f: File) => {
    try {
      const { name, points } = parseGpx(await f.text())
      setDraft({ name: name ?? f.name.replace(/\.gpx$/i, ''), points })
      setNotice(null)
    } catch (e) {
      setNotice(failure(e))
    }
  }
  const receive = async (code: string) => {
    setScanning(false)
    setNotice('Réception de la trace…')
    try {
      setDraft(await receiveTrace(code))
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
  const run = async (from: Trip | Trace) => {
    const { signal } = (abort.current = new AbortController())
    setNotice(null)
    setStep('Préparation…')
    try {
      const t = await prepare(from, startTime(outing), signal, setStep)
      setTrip(t)
      setDraft(null)
      setStep('Vérification hors ligne…')
      const lacks = [
        !t.exposures && !t.tooLong && "l'analyse du relief",
        t.line.every((p) => p.ele === null) && 'les altitudes',
        t.missing > 0 && 'une partie de la carte',
        t.answers.some((a) => 'reason' in a && a.reason !== 'none') && 'le bulletin avalanche',
        !(await appKept()) && "l'application elle-même",
      ].filter(Boolean)
      setNotice(lacks.length ? `Pas prêt pour le hors ligne, il manque : ${lacks.join(', ')}. Réessaie avec « Mettre à jour » tant que tu as du réseau.` : 'Prêt : la sortie s\'ouvrira sans réseau.')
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
  if (!loaded) return null
  if (trip && !draft)
    return (
      <>
        {input}
        {scanner}
        <Field
          key={`${trip.name}|${trip.line.length}`}
          trip={trip}
          step={step}
          notice={message}
          outing={<OutingPicker outing={outing} onChange={setOuting} />}
          onUpdate={() => run(trip)}
          onImport={() => file.current!.click()}
          onScan={() => setScanning(true)}
          onForget={() => {
            if (!confirm(`Supprimer « ${trip.name} » de ce téléphone ?`)) return
            void forget()
            localStorage.removeItem(REACHED)
            setTrip(null)
          }}
        />
      </>
    )
  const elsewhere = !matchMedia('(display-mode: standalone)').matches && canStore()
  return (
    <main className="welcome short">
      {input}
      {scanner}
      {draft ? (
        <>
          <h1>{draft.name}</h1>
          <OutingPicker outing={outing} onChange={setOuting} />
          <p>L'analyse, le bulletin et la carte autour de la trace vont être gardés sur ce téléphone. Compte quelques dizaines de Mo, de préférence en Wi-Fi.</p>
          {elsewhere && <p className="problem">Tu es dans le navigateur. Si Cairn est sur ton écran d'accueil, ouvre-le et scanne le code depuis là : la sortie préparée ici ne s'y retrouvera peut-être pas.</p>}
          <button className="primary" disabled={step !== null} onClick={() => run(draft)}>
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
            Annuler
          </button>
        </>
      ) : (
        <>
          <h1>Cairn</h1>
          <p>Importe la trace préparée sur ton ordinateur. Sur le terrain, tu verras où tu en es et les passages à surveiller, même sans réseau.</p>
          <button className="primary" onClick={() => setScanning(true)}>
            <QrCode size={20} />
            Scanner le QR code
          </button>
          <button className="second" onClick={() => file.current!.click()}>
            <Upload size={20} />
            Importer un GPX
          </button>
          <p>Le QR code s'affiche sur l'ordinateur avec « Envoyer sur le téléphone », à côté du nom de la trace.</p>
          {elsewhere && <p>Ajoute d'abord Cairn à ton écran d'accueil et ouvre-le de là : une sortie préparée dans le navigateur peut ne pas s'y retrouver.</p>}
          {!canStore() && <p className="problem">Adresse sans HTTPS : ni la position ni le hors ligne ne fonctionneront ici.</p>}
          <a href="/?complet">Ouvrir le site complet</a>
        </>
      )}
      {message}
    </main>
  )
}

function Field({ trip, step, notice, outing, onUpdate, onImport, onScan, onForget }: {
  trip: Trip
  step: string | null
  notice: React.ReactNode
  outing: React.ReactNode
  onUpdate(): void
  onImport(): void
  onScan(): void
  onForget(): void
}) {
  const { line } = trip
  const [settings, setSettings] = useState(savedMethod)
  useEffect(() => localStorage.setItem(METHOD, JSON.stringify(settings)), [settings])
  const { analysis, loading, rose, levels, summary, judged } = useMemo(() => assess(trip, settings), [trip, settings])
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

  const [reached, setReached] = useState(() => savedReached(trip))
  const spots = useMemo(() => (fix ? spotsNear(line, fix.at) : []), [fix, line])
  const spot = follow(line, spots, reached)
  const on = spot && spot.away <= LOST ? spot : undefined
  const progress = (d: number) => {
    setReached(d)
    localStorage.setItem(REACHED, JSON.stringify({ trip: `${trip.name}|${trip.start}`, d }))
  }
  useEffect(() => {
    if (on) progress(line[on.i].d)
  }, [fix])

  const [snap, setSnap] = useState<Snap>('peek')
  const [slopes, setSlopes] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const [target, setTarget] = useState<{ points: LonLat[] } | null>(() => ({ points: path }))
  const card = useRef<HTMLDivElement>(null)
  const [peek, setPeek] = useState(190)
  useEffect(() => {
    const o = new ResizeObserver(() => setPeek(card.current!.offsetHeight + 22))
    o.observe(card.current!)
    return () => o.disconnect()
  }, [])
  const show = (p: Passage) => {
    setFollowing(false)
    setPicked(p.from)
    if (snap === 'full') setSnap('half')
    setTarget({ points: path.slice(p.from, p.to + 1) })
  }
  const halo = useMemo(() => {
    const p = analysis?.passages.find((q) => q.from === picked)
    if (!p) return []
    // Un passage d'un seul point déborde sur ses voisins, sinon il n'y aurait pas de ligne à montrer.
    const pad = p.from === p.to ? 1 : 0
    return path.slice(Math.max(0, p.from - pad), p.to + 1 + pad)
  }, [analysis, picked, path])
  const old = outdated(trip, now())
  const shown = hover ?? on?.i ?? null

  return (
    <div className="app narrow phone">
      <PhoneMap
        line={path} judged={judged} spot={halo} slopes={slopes} fix={fix} following={following} target={target}
        cursor={hover === null ? null : path[hover]}
        bottom={snap === 'peek' ? peek : innerHeight * 0.5}
        onDrag={() => setFollowing(false)}
      />
      <div className="map-buttons" style={{ bottom: snap === 'peek' ? peek + 12 : 'calc(50dvh + 12px)' }}>
        <button aria-pressed={slopes} onClick={() => setSlopes(!slopes)} aria-label="Carte des pentes">
          <Mountain size={22} />
        </button>
        <button
          aria-pressed={locate && following}
          aria-label="Me situer"
          onClick={() => {
            localStorage.setItem(LOCATE, '1')
            setLocate(true)
            setFollowing(true)
            setPicked(null)
          }}
        >
          <LocateFixed size={22} />
        </button>
      </div>
      {judged.length > 0 && (
        <div className="legend" aria-label="Légende de la trace">
          <JudgedKey judged={judged} method={settings.method} />
        </div>
      )}
      <a className="source" href="https://geoservices.ign.fr" target="_blank" rel="noreferrer" style={{ bottom: snap === 'peek' ? peek + 6 : 'calc(50dvh + 6px)' }}>
        © IGN
      </a>
      <div className="notices">
        {step && <p className="notice" role="status">{step}</p>}
        {!step && notice}
      </div>
      <Sheet snap={snap} peek={peek} onSnap={setSnap}>
        <div ref={card} className="now" data-grab>
          {!locate ? (
            <button className="primary" onClick={() => (localStorage.setItem(LOCATE, '1'), setLocate(true))}>
              <LocateFixed size={20} />
              Me situer sur la trace
            </button>
          ) : (
            <Now trip={trip} analysis={analysis} fix={fix} trouble={trouble} spot={spot} onShow={show} method={settings.method.toUpperCase()} />
          )}
          {on && spots.length > 1 && (
            <button className="again" onClick={() => progress(line[spots[(spots.indexOf(on) + 1) % spots.length].i].d)}>
              La trace passe {spots.length} fois ici, tu es au km {km(line[on.i].d)}. <u>Changer</u>
            </button>
          )}
          <button className={`risk-line ${old ? 'unknown' : summary.tone}`} onClick={() => setSnap(snap === 'peek' ? 'half' : 'peek')}>
            {old && <TriangleAlert size={18} />}
            {levels.map((l) => (
              <b key={l} className={`level l${l}`} aria-label={`Risque ${l} sur 5${settings.level === null ? '' : ', choisi à la main'}.`}>
                {l}
              </b>
            ))}
            <span>
              {old ?? summary.text}
              {settings.level !== null && ' (niveau forcé)'}
            </span>
          </button>
        </div>
        <div className="analysis">
          <h2>{trip.name}</h2>
          <Profile
            samples={line}
            hover={shown}
            onHover={setHover}
            message="Altitudes indisponibles."
            bands={bands}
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
          <Vigilance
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
          />
          <div className="others">
            <button onClick={onScan}>
              <QrCode size={18} />
              Scanner
            </button>
            <button onClick={onImport}>
              <Upload size={18} />
              GPX
            </button>
            <button onClick={onForget}>
              <Trash2 size={18} />
              Supprimer
            </button>
          </div>
        </div>
      </Sheet>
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
      {inside && row(inside, 'Ici')}
      {next && row(next, `Dans ${far(gap)}`)}
      {!a ? <p className="none">Relief non analysé : aucun passage ne peut être signalé.</p>
        : !inside && !next && <p className="none">Plus de passage repéré d'ici l'arrivée. Reste attentif : l'analyse ne voit pas tout.</p>}
    </>
  )
}
