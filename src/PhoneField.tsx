import { Ban, ChartNoAxesColumn, CircleQuestionMark, CircleUserRound, LocateFixed, Mountain, QrCode, RefreshCw, Trash2, TriangleAlert, Upload, UserCheck, WandSparkles, Watch } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ContactDialog } from './ContactDialog'
import { createCursor } from './cursor'
import { decisionMarks, decisions, type Check, type Decision } from './decision'
import { DecisionList } from './DecisionList'
import type { LonLat } from './geo'
import { portions, widen } from './guide'
import { GuideView } from './GuideView'
import { slopeClass, type Passage } from './hazard'
import { HelpDialog } from './HelpDialog'
import { JudgedKey } from './JudgedKey'
import { METHOD, savedMethod } from './method'
import { CHECKED, note, noted, REACHED } from './notes'
import { coming, partsOn } from './oneway'
import { Vigilance } from './Vigilance'
import { PhoneMap } from './PhoneMap'
import { Ahead, Clock, far, Now } from './PhoneNow'
import { km, Profile } from './Profile'
import { active, crossings } from './quiet'
import { QuietNote } from './QuietNote'
import { ReportDialog } from './ReportDialog'
import { ReportNote } from './ReportNote'
import { waiting } from './reports'
import { Rescue } from './Rescue'
import { ReviewDialog } from './ReviewDialog'
import { overnight, schedule, sightStops } from './schedule'
import { BackPicker, ScheduleView } from './ScheduleView'
import { tooFar } from './season'
import { toWatch } from './share'
import { Sheet, type Snap } from './Sheet'
import { paceOf, SPORTS, type Sport } from './sport'
import { sector, SECTORS, TooLong } from './terrain'
import { GlassSwitch } from './theme'
import { Tour, toured } from './Tour'
import { alpine, assess, inSeason, outdated, ROLES, sameDay, type Kept, type Role, type Trip } from './trip'
import { usePosition } from './usePosition'
import { WatchDialog } from './WatchDialog'
import { follow, LOST, spotsNear } from './where'

const LOCATE = 'cairn.locate'

const now = () => new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T').slice(0, 16)

export const weekday = (start: string) => new Date(`${start.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })
export const called = (t: { name: string }) => t.name.trim() || 'Sans nom'

export function Field({ trip, trips, step, notice, outing, days, onSwitch, onChange, onUpdate, onReported, onWatch, onImport, onScan, onCreate, onAccount, onForget }: {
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
