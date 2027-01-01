import { Camera, CircleQuestionMark, CircleUserRound, Layers, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Content } from './account'
import { AccountDialog } from './AccountDialog'
import type { Snow } from './advice'
import type { Analysis } from './analysis'
import { CompareDialog } from './CompareDialog'
import { nextOuting, startTime, useQuiet, useSticky } from './Conditions'
import { ContactDialog } from './ContactDialog'
import { Create, Details, Proposals, Stages, type More as Search } from './Create'
import { asksCreate, forgetEntry } from './entry'
import { createCursor } from './cursor'
import { DANGER } from './dangerTile'
import { DayCompare } from './DayCompare'
import { decisionMarks } from './decision'
import { DecisionList } from './DecisionList'
import { BAR, DRAWER, MapRail, PanelHead, RAIL, ToolRail, TopBar } from './Desk'
import { densify, simplify, type LonLat } from './geo'
import { parseGpx, toGpx } from './gpx'
import { Grip } from './Grip'
import { portions, widen, type Guide } from './guide'
import { GuideView } from './GuideView'
import type { Place } from './ign'
import { KeyChart } from './KeyChart'
import { autoName, type KeyPoint, type Marked } from './keyPoints'
import { loadRoute, routesNear } from './known'
import { LayersMenu } from './LayersMenu'
import { Legends } from './Legends'
import type { Lieu } from './lieux'
import type { Choice } from './mapProps'
import { MapView } from './MapView'
import { METHOD, savedMethod, STOP } from './method'
import { track as trackOf } from './oneway'
import { OutingPicker } from './OutingPicker'
import { loadParcours, type Bounds } from './parcours'
import { DayAdvice, Overview } from './Overview'
import { PlaceSearch } from './PlaceSearch'
import { spotAt, spotsNear, via } from './portion'
import { km, metres, Profile } from './Profile'
import type { Night, Proposal } from './proposal'
import { active, crossings } from './quiet'
import { QuietNote } from './QuietNote'
import { ReportDialog } from './ReportDialog'
import { ReportNote } from './ReportNote'
import type { Report } from './reports'
import { ReviewDialog } from './ReviewDialog'
import { RiskLine } from './RiskLine'
import { add, convert, flatten, idOf, insert, move, recall, remember, remove, straight, useRoutes } from './route'
import { RecentTraces } from './RecentTraces'
import { PLAN_A, restore, saved, savedPlanA, STORE, type PlanA } from './saved'
import { overnight, schedule, sightStops } from './schedule'
import { BackPicker, ScheduleView } from './ScheduleView'
import { avalancheSeason, daysTo, inDays, LAST_FORECAST, longDay } from './season'
import { SendDialog } from './SendDialog'
import { download } from './share'
import { PEEK, PEEK_RISK, Sheet, snapHeight, useMedia, type Snap } from './Sheet'
import { ShortcutsDialog } from './ShortcutsDialog'
import { SNOW_ZOOMS } from './snowTile'
import { duration, hours, modeFor, networkOf, paceOf, SPORTS, type Sport } from './sport'
import { running, SportPicker } from './SportPicker'
import { HINT, Start, START, START_KNOWN, VARIANT } from './Start'
import { count } from './stats'
import { SunBar } from './SunBar'
import { tabsOf, type Tab } from './tabs'
import { SECTORS, sector } from './terrain'
import { Tips } from './Tips'
import { Tour, toured, type TourId } from './Tour'
import { Figures, TraceHead } from './TraceHead'
import { TraceNotices } from './TraceNotices'
import { PartToolbar, TraceToolbar } from './TraceToolbar'
import { useAltitudes } from './useAltitudes'
import { useAnalysis } from './useAnalysis'
import { useCommands, useEditKeys } from './useKeyboard'
import { useLayers, type View } from './useLayers'
import { usePlanHistory } from './usePlanHistory'
import { usePortion } from './usePortion'
import { useScenery } from './useScenery'
import { useSnowPasses } from './useSnowPasses'
import { useStable } from './useStable'
import { useUserReports } from './useUserReports'
import { Vigilance } from './Vigilance'
import { WeatherTable } from './WeatherTable'
import type { Webcam } from './webcams'

const WIDTH = 'cairn.panel'
const NO_TRACE = 'Il faut d\'abord une trace : crée, trace ou importe un itinéraire.'
const NO_CAMS: Webcam[] = []
const NO_CAVES: Lieu[] = []
const NO_NIGHTS: Night[] = []
const NO_KEYS: LonLat[] = []
const NOTHING: never[] = []
const NO_REPORTS: Report[] = []

/** Hauteur (px) du bandeau de profil sur ordinateur. */
const STRIP = 190

export function App() {
  const [initial] = useState(saved)
  const [name, setName] = useState(initial.name)
  const [cursor] = useState(createCursor)
  const [selected, setSelected] = useState<number | null>(null)
  const { past: before, plan, future, commit, undo, redo } = usePlanHistory(initial.plan, () => {
    setSelected(null)
    cursor.set(null)
  })
  const { points } = plan
  const { legs, shown, retry: retryRoutes } = useRoutes(plan)
  const routing = legs.some((l) => l.state === 'pending')
  const [sport, setSport] = useState(initial.sport)
  const [follow, setFollow] = useState(initial.follow)
  /** Sens uniques ignorés à vélo. La trace fait foi, pour qu'Annuler rétablisse aussi ce choix ; sans tronçon calculé, le dernier choix vaut. */
  const [wish, setWish] = useState(initial.anyway === true)
  const anyway = plan.modes.includes('bikeAny') || (wish && !plan.modes.includes('bike'))
  const [drawing, setDrawing] = useState(false)
  const [creating, setCreating] = useState(asksCreate)
  useEffect(forgetEntry, [])
  /** `open` : on les compare sur la carte, la trace en cours est mise de côté. */
  const [proposals, setProposals] = useState<{ found: Proposal[]; shown: number; more: Search; sport: Sport; open: boolean } | null>(null)
  const picking = !creating && proposals?.open === true
  const previews = useMemo(() => (picking ? { tracks: proposals!.found.map((p) => p.track), shown: proposals!.shown } : null), [picking, proposals])
  // Les étapes ne valent que pour la trace créée : elles disparaissent dès qu'on la modifie, et reviennent avec Annuler.
  const [made, setMade] = useState(initial.trek)
  const trek = useMemo(() => (made && made.points === idOf(points) ? made : null), [made, points])
  /** Points clés corrigés à la main ; null = ceux que Cairn propose. */
  const [marked, setMarked] = useState<Marked | null>(initial.marked ?? null)
  /** Trace du compte d'où vient celle-ci. */
  const [linked, setLinked] = useState<string | null>(initial.linked ?? null)
  const [account, setAccount] = useState(false)
  const [hidePoints, setHidePoints] = useState(false)
  // Pour prolonger la trace, il faut voir ses points : ils reviennent le temps du tracé.
  const bare = hidePoints && !drawing
  const [view, setView] = useState<View | null>(null)
  const [target, setTarget] = useState<{ points: LonLat[]; close?: boolean } | null>(null)
  const [picked, setPicked] = useState<{ line: unknown; from: number; to: number } | null>(null)
  /** Repère du carnet montré sur la carte et le profil. */
  const [step, setStep] = useState<{ guide: Guide; i: number } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  // Ordinateur : panneau à gauche, profil en bas, barres d'outils autour. Téléphone : volet, le profil y est un onglet.
  const wide = useMedia('(min-width: 900px)')
  /** Assez large pour que les calques poussent la carte au lieu de la couvrir. */
  const roomy = useMedia('(min-width: 1200px)')
  const [chosen, setTab] = useState<Tab>('profile')
  const [snap, setSnap] = useState<Snap>(creating ? 'full' : 'peek')
  const [strip, setStrip] = useState(true)
  const [layersOpen, setLayersOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [open, setOpen] = useState(true)
  const [width, setWidth] = useState(() => Number(localStorage.getItem(WIDTH)) || 400)
  useEffect(() => localStorage.setItem(WIDTH, String(width)), [width])
  const [outing, setOuting] = useState(() => {
    // Une date déjà choisie reste, tant qu'elle n'est pas passée.
    const day = initial.date ? daysTo(initial.date) : 0
    return day > 0 ? { day, hour: 8 } : nextOuting()
  })
  /** Retour au plus tard, HH:MM ; null : une heure avant la nuit. */
  const [back, setBack] = useState(initial.back ?? null)
  const [settings, setSettings] = useState(savedMethod)
  useEffect(() => localStorage.setItem(METHOD, JSON.stringify(settings)), [settings])
  const [searched, setSearched] = useState<Place | null>(null)
  const [choice, setChoice] = useState<Choice | null>(null)
  /** `placing` : on choisit l'endroit sur la carte. `reporting` : endroit choisi, ou signalement ouvert. */
  const [placing, setPlacing] = useState(false)
  const [reporting, setReporting] = useState<{ at: LonLat } | { id: string } | null>(null)
  const heard = useUserReports((why) => setNotice(`Un signalement en attente a été refusé : ${why}`))
  const openReport = reporting && 'id' in reporting ? heard.list.find((r) => r.id === reporting.id) : undefined
  /** Itinéraire mis de côté pour le comparer au suivant. */
  const [planA, setPlanA] = useState(savedPlanA)
  useEffect(() => {
    try {
      if (planA) localStorage.setItem(PLAN_A, JSON.stringify(planA))
      else localStorage.removeItem(PLAN_A)
    } catch {
      // Trop long pour ce navigateur : il reste gardé jusqu'à la fermeture de la page.
    }
  }, [planA])

  const start = startTime(outing)
  const day = start.slice(0, 10)
  const mode = modeFor(sport, follow, anyway)
  const layers = useLayers(sport, view)
  const { alpine, base, setBase, slopes, setSlopes, danger, setDanger, paths } = layers
  const snow = useSnowPasses(base === 'snow', view?.center)
  const scenery = useScenery({
    base, setBase, sport, view, day,
    onPhoto: () => (setDrawing(false), setSelected(null), setLayersOpen(false)),
    onNotice: setNotice,
  })
  const { scenic, tilted, tilt, photo, leaveScenic } = scenery

  const line = useMemo(() => densify(flatten(points, legs)), [points, legs])
  const { samples, stats, settled, failed, retry: retryAltitudes } = useAltitudes(line)
  const portion = usePortion({ plan, legs, shown, line, past: before, drawing, setDrawing, commit, mode })
  const { retrace } = portion

  /** Tout ce qu'il faut pour rouvrir et modifier cette trace. */
  const kit = () => ({ name, ...plan, sport, follow, anyway, trek: made, marked, date: day, back, routes: recall(plan) })
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...kit(), linked }))
    } catch {
      setNotice("La trace n'a pas pu être enregistrée dans ce navigateur. Exporte-la en GPX pour la garder.")
    }
  }, [name, plan, legs, sport, follow, anyway, made, marked, outing, back, linked])

  useEditKeys({
    // La trace n'est pas affichée : on la changerait sans le voir.
    off: picking,
    undo, redo,
    onDelete: () => selected !== null && commit((p) => remove(p, selected)),
    onEscape: () => (setPlacing(false), setSelected(null), setDrawing(false), portion.quit(), setPicked(null), setStep(null)),
  })

  /** La saison et l'altitude laissent penser qu'une avalanche est possible. À ski, toujours. */
  const risky = alpine && (sport === 'ski' || avalancheSeason(inDays(outing.day), stats.max))
  /** Trop loin pour un bulletin : celui de demain ne dit rien d'un départ dans des semaines. Un niveau choisi à la main reste possible. */
  const later = outing.day > LAST_FORECAST && settings.level === null
  const tabs = tabsOf({ wide, stages: !!trek?.nights.length, guide: !!trek?.guide, risky, overnight: overnight(trek?.guide) })
  const tab = tabs.some(([id]) => id === chosen) ? chosen : tabs[0][0]
  useEffect(() => {
    if (stats.ready) setSlopes(risky && !danger ? 0.5 : 0)
  }, [risky, stats.ready])

  const snowy = risky && !later
  const analysis = useAnalysis({
    line, samples, settled, routing, outing, settings, allReports: heard.list, marked, snowy,
    // En traçant, le résumé attend : chaque point relancerait une prévision.
    wantsWeather: (tab === 'hazard' || tab === 'weather' || (wide && tab === 'profile' && !drawing)) && outing.day <= LAST_FORECAST,
    // Le résumé du risque s'affiche dans tous les onglets.
    wantsBulletin: snowy || (risky && tab === 'weather'),
  })
  const { ends, exposures, avalanche, found, met, bulletins, places, keyPoints, fresh, decided, judged, ringed, walked, kept, forgetKept } = analysis
  const [quiet, retryQuiet] = useQuiet(layers.calm || line.length > 1)
  const crossed = useMemo(() => (quiet.state === 'ok' && line.length > 1 ? crossings(line, quiet.value, start) : NOTHING), [quiet, line, start])
  // Une zone traversée se voit toujours ; les autres, avec leur calque.
  const calmed = useMemo(() => (layers.calm && quiet.state === 'ok' ? quiet.value.filter((z) => active(z, start)) : crossed.map((c) => c.zone)), [layers.calm, quiet, crossed, start])
  const pace = paceOf(sport)
  const timetable = useMemo(() => ((tab === 'schedule' || (wide && tab === 'profile')) && settled && !routing ? schedule(samples, sport, start, back) : null), [tab, wide, settled, routing, samples, sport, start, back, pace])
  const stops = useMemo(
    () => [
      ...sightStops(trek?.guide, samples),
      ...(keyPoints && exposures.state === 'ok' ? keyPoints.located.map((k) => ({ i: k.i, name: k.name || autoName({ ...samples[k.i], ele: null }, exposures.value[k.i], places?.[k.i] ?? null) })) : []),
    ],
    [trek, samples, keyPoints, exposures, places],
  )
  const dangerTiles = useMemo(() => (danger ? DANGER({ settings, start }) : null), [danger, settings, start])

  // Passage choisi dans la liste : oublié dès que la trace change ou qu'on quitte l'onglet.
  const focus = picked?.line === line && tab === 'hazard' && snowy ? picked : null
  // Tous les passages sont donnés à la carte d'avance : en choisir un ne change que ce qu'elle montre.
  // La clé évite de tout redonner quand seule la météo des passages change.
  const spans = found.map((p) => `${p.from}-${p.to}`).join()
  const guide = tab === 'guide' ? trek?.guide : undefined
  const parts = useMemo(() => (guide ? portions(guide.marks, samples).map((p) => widen(p, samples.length)) : null), [guide, samples])
  const stepAt = step && step.guide === guide ? step.i : null
  const spots = useMemo<LonLat[][]>(
    () =>
      (parts ?? found.map((p) => widen(p, line.length))).map(({ from, to }) => line.slice(from, to + 1).map((q) => [q.lon, q.lat])),
    [spans, line, parts],
  )
  const spot = parts ? (stepAt ?? -1) : focus ? found.findIndex((p) => p.from === focus.from) : -1
  const showStep = (i: number) => {
    if (!guide || !parts?.[i]) return
    if (snap === 'full') setSnap('half')
    setDrawing(false)
    setStep({ guide, i })
    const { aside } = guide.marks[i]
    setTarget({ points: aside ? [...spots[i], aside] : spots[i], close: true })
  }

  const keyed = useMemo(() => (tab === 'hazard' && snowy && keyPoints ? keyPoints.located.map((k): LonLat => [line[k.i].lon, line[k.i].lat]) : tab === 'schedule' && decided.length ? decided.map((d): LonLat => [line[d.i].lon, line[d.i].lat]) : NO_KEYS), [tab, snowy, keyPoints, line, decided])
  // Gardé tel quel entre deux analyses : suivre le profil du doigt ne doit pas tout redessiner.
  const keyChart = useMemo(() => {
    if (!keyPoints || !places || exposures.state !== 'ok' || !line.length) return null
    const change = (next: KeyPoint[] | null) => setMarked(next && { anchor: [line[0].lon, line[0].lat], keys: next })
    return (
      <KeyChart
        samples={samples}
        exposures={exposures.value}
        places={places}
        {...keyPoints}
        forced={settings.level !== null}
        wet={[...bulletins.values()].some((b) => b.problems?.some((p) => p === 4 || p === 5))}
        onChange={change}
        onHover={cursor.set}
        onShow={(i) => {
          setSnap((s) => (s === 'full' ? 'half' : s))
          setDrawing(false)
          cursor.set(i)
          setTarget({ points: line.slice(Math.max(0, i - 8), i + 9).map((q) => [q.lon, q.lat]), close: true })
        }}
      />
    )
  }, [keyPoints, places, exposures, samples, line, bulletins, settings.level])

  // Itinéraires connus : seule la dernière demande compte.
  const lookup = useRef(0)
  const look = async (at: LonLat, radius: number) => {
    const n = ++lookup.current
    setChoice(null)
    try {
      const names = await routesNear(at, radius)
      // Rien ici : on n'ouvre pas de menu vide.
      if (n === lookup.current && names.length) setChoice({ at, routes: names.map((name) => ({ name })) })
    } catch (e) {
      console.error(e)
      if (n === lookup.current) setNotice("Les itinéraires connus n'ont pas pu être chargés. Réessaie.")
    }
  }
  const choose = async ({ name: title, id }: Choice['routes'][number], at: LonLat) => {
    const n = ++lookup.current
    setChoice(null)
    setNotice(`Chargement de « ${title} »…`)
    try {
      const whole = id === undefined ? null : await loadParcours(id)
      const { points: found, tricky } = whole ? { points: whole.points, tricky: false } : await loadRoute(title, at)
      if (n !== lookup.current) return
      if (found.length < 2) throw new Error('Parcours vide')
      const light = simplify(found)
      commit(() => straight(light))
      setProposals(null)
      setProposals(null)
      setName(title)
      setLinked(null)
      forgetKept()
      setTarget({ points: light })
      setNotice(
        (whole
          ? `« ${title} » chargé.${whole.partial ? ' Il est incomplet dans OpenStreetMap : seule sa plus longue partie est là.' : ''}`
          : `« ${title} » chargé : montée seule, par la variante la plus courte.`) +
          (tricky ? ' Elle comporte un passage délicat (glissade dangereuse, crevasses, séracs…).' : '') +
          (enough ? ' Ta trace précédente se retrouve avec Annuler.' : ''),
      )
    } catch (e) {
      console.error(e)
      if (n === lookup.current) setNotice(`« ${title} » n'a pas pu être chargé.`)
    }
  }

  // Tracer demande les points et les pentes.
  useEffect(() => {
    if (drawing || portion.active) leaveScenic()
  }, [drawing, portion.active, leaveScenic])
  useEffect(() => {
    if (creating || picking || placing || points.length < 2) portion.quit()
  }, [creating, picking, placing, points])
  const startPart = () => {
    portion.start()
    setDrawing(false)
    setSelected(null)
    setPlacing(false)
    setPicked(null)
    setStep(null)
    setChoice(null)
    if (snap === 'full') setSnap('half')
  }

  const showProposal = (found: Proposal[], shown: number, more: Search, asked: Sport) => {
    setProposals({ found, shown, more, sport: asked, open: true })
    setDrawing(false)
    setSelected(null)
    setTarget({ points: found[shown].track })
  }
  const closeProposals = () => {
    setProposals((old) => old && (taken ? { ...old, open: false } : null))
    if (enough) setTarget({ points: flatten(points, legs) })
  }
  const takeProposal = (p: Proposal) => {
    setProposals((old) => old && { ...old, open: false })
    // Déjà chargée : on y revient sans perdre ce qui a été réglé depuis.
    if (p === taken) return
    // Le formulaire a pu être rouvert sur un autre sport entre-temps.
    if (proposals && proposals.sport !== sport) (setSport(proposals.sport), setFollow(SPORTS[proposals.sport].follow))
    remember(p.routes)
    commit(() => p.plan)
    setName(p.name)
    setOuting((o) => ({ ...o, day: Math.max(0, daysTo(p.date)) }))
    setMade(p.nights.length || p.guide ? { points: idOf(p.plan.points), days: p.days, nights: p.nights, guide: p.guide } : null)
    setLinked(null)
    forgetKept()
    setTarget({ points: p.track })
    if (p.nights.length) setTab('stages')
    else if (p.guide?.marks.some((m) => m.kind === 'path') && wide) setTab('guide')
  }

  /** Trace affichée, avec de quoi la rouvrir et la comparer. */
  const asPlan = (): PlanA => {
    const track = simplify(flatten(points, legs))
    return { option: { name, sport, track, back }, content: { ...kit(), ...tracked(), distance: stats.distance, up: stats.ready ? stats.up : null }, linked }
  }
  const compare = () => {
    if (planA && idOf(planA.option.track) !== idOf(simplify(flatten(points, legs)))) return setComparing(true)
    setPlanA(asPlan())
    setNotice(`« ${name.trim() || 'Sans nom'} » est gardé comme plan A. Trace, crée ou ouvre un autre itinéraire, puis choisis « Comparer au plan A » dans le menu « Modifier ».`)
  }

  const importFile = async (f: File) => {
    try {
      const gpx = parseGpx(await f.text())
      const light = simplify(gpx.points)
      commit(() => straight(light))
      setName(gpx.name ?? f.name.replace(/\.gpx$/i, ''))
      count('Import GPX')
      setDrawing(false)
      setProposals(null)
      setLinked(null)
      forgetKept()
      setTarget({ points: light })
      setNotice(
        gpx.segments > 1
          ? `Ce GPX contenait ${gpx.segments} segments : ils ont été reliés par des lignes droites.`
          : null,
      )
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Import impossible.')
    }
  }
  const openSaved = (content: Content, id: string | null) => {
    const t = restore(content)
    if (!t) return setNotice('Cette trace enregistrée est illisible.')
    setDrawing(false)
    commit(() => t.plan)
    setName(t.name)
    setSport(t.sport)
    setFollow(t.follow)
    setWish(t.anyway === true)
    setMade(t.trek)
    setMarked(t.marked ?? null)
    setBack(t.back ?? null)
    const day = t.date ? daysTo(t.date) : 0
    if (day > 0) setOuting((o) => ({ ...o, day }))
    setLinked(id)
    forgetKept()
    setProposals(null)
    setCreating(false)
    setDrawing(false)
    setTarget({ points: content.track })
  }
  const exportFile = () => {
    const title = name.trim() || 'Trace'
    const places = trek?.guide ? trek.guide.marks.map((m) => ({ name: m.text, at: m.aside ?? m.at })) : (trek?.nights.map((n, i) => ({ name: `Nuit ${i + 1} : ${n.name}`, at: n.at })) ?? [])
    const plan = trek?.nights.length || overnight(trek?.guide) ? null : schedule(samples, sport, start, back)
    download(title, toGpx(title, samples, [...places, ...decisionMarks(decided, samples, plan)]))
    count('Export GPX')
  }

  const enough = points.length > 1
  /** Proposition d'où vient la trace, tant qu'on ne l'a pas modifiée. */
  const taken = proposals?.found.find((p) => p.plan.points === points)
  const time = stats.ready ? duration(sport, stats.distance, stats.up, stats.down) : null
  const changeSport = (next: Sport) => {
    const { follow } = SPORTS[next]
    const network = networkOf(next, anyway)
    setSport(next)
    setFollow(follow)
    if (network !== networkOf(sport, anyway)) {
      if (plan.modes.some((m) => m !== 'line')) commit((p) => convert(p, network))
    }
    if (SPORTS[next].snow !== alpine) {
      setSlopes(SPORTS[next].snow && !layers.dangerOn ? 0.5 : 0)
      setChoice(null)
    }
  }
  const changeAnyway = () => {
    setWish(!anyway)
    if (plan.modes.some((m) => m !== 'line')) commit((p) => convert(p, networkOf('bike', !anyway)))
  }
  /** Trace telle qu'on la suit, pour le compte : le téléphone y lit aussi les contresens. */
  const tracked = () => {
    const { points: all, wrong } = trackOf(points, legs)
    return { track: all, wrong }
  }
  const [keys, setKeys] = useState(false)
  const [contact, setContact] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [, repace] = useState(0)
  const [comparing, setComparing] = useState(false)
  const [tour, setTour] = useState<TourId | null>(null)
  const guideMe = useStable((id: TourId = enough ? 'trace' : 'start') => {
    setLayersOpen(false)
    setOpen(true)
    if (id === 'trace') {
      // Les chiffres ne se voient en détail que là ; sur téléphone, le nom et l'export aussi, volet ouvert.
      setTab('profile')
      setSnap('half')
    }
    setTour(id)
  })
  // La première fois, puis à la première trace. Une trace déjà là sans tutoriel vu : quelqu'un qui connaît le site.
  useEffect(() => {
    if (tour || drawing || creating || picking || sending || account || layersOpen || keys) return
    if (!enough) {
      if (!toured('start')) guideMe('start')
    } else if (stats.ready && !routing && toured('start') && !toured('trace')) guideMe('trace')
  }, [tour, drawing, creating, picking, sending, account, layersOpen, keys, enough, stats.ready, routing, guideMe])
  useEffect(() => {
    if (enough) setNotice((n) => (n === NO_TRACE ? null : n))
  }, [enough])
  const openTab = (id: Tab) => {
    if (wide && !creating && open && tab === id) return setOpen(false)
    setCreating(false)
    setTab(id)
    setOpen(true)
    if (snap === 'peek') setSnap('half')
  }
  /** Au clavier : un outil grisé ou absent dit pourquoi, sinon la touche semblerait en panne. */
  const showTool = (id: Tab) => {
    if (picking) return setNotice('Choisis d\'abord un itinéraire.')
    if (!enough && (id !== 'profile' || !wide)) return setNotice(NO_TRACE)
    if (!tabs.some(([t]) => t === id)) return setNotice('Cet outil n\'est pas proposé pour cette sortie.')
    openTab(id)
  }
  /** Chaque raccourci fait ce que fait son bouton, et rien quand ce bouton n'est pas là. */
  useCommands({
    draw: () => !creating && !picking && (setDrawing(!drawing), setSelected(null)),
    part: () => enough && !creating && !picking && (portion.active ? portion.quit() : startPart()),
    follow: () => drawing && setFollow(!follow),
    create: () => !drawing && (setCreating(true), setOpen(true), setSnap('full')),
    import: () => !creating && !picking && !drawing && file.current!.click(),
    export: () => enough && settled && !routing && !creating && !picking && exportFile(),
    search: () => document.querySelector<HTMLInputElement>('.search input')?.focus(),
    layers: () => setLayersOpen(!layersOpen),
    tilt,
    photo,
    slopes: () => (leaveScenic(), setSlopes(slopes ? 0 : 0.5), setDanger(false)),
    base: () => setBase(base === 'plan' ? 'photo' : base === 'photo' ? 'snow' : 'plan'),
    panel: () => wide && !creating && !picking && setOpen(!open),
    keys: () => setKeys(true),
    trace: () => showTool('profile'),
    hazard: () => showTool('hazard'),
    weather: () => showTool('weather'),
    // Une sortie de plusieurs jours a des étapes à la place de l'horaire.
    schedule: () => showTool(tabs.some(([id]) => id === 'stages') ? 'stages' : 'schedule'),
    guide: () => showTool('guide'),
    strip: () => (enough ? wide && !picking && setStrip(!strip) : setNotice(NO_TRACE)),
    report: () => setPlacing(!placing),
  })
  const message = failed ? 'Profil indisponible.' : settled ? 'Aucune altitude connue sur cette trace.' : 'Calcul du profil…'

  /** Itinéraires proposés pour ce sport, affichés ou non ; null s'il n'y en a pas. */
  const listed = sport === 'trail' ? layers.trails : sport === 'bike' ? layers.rides : alpine ? layers.known : null

  const tools = !picking && (drawing || enough || before.length > 0 || future.length > 0)
  const peek = alpine ? PEEK_RISK : PEEK
  const sheet = enough || creating || picking ? snapHeight(snap === 'full' ? 'half' : snap, peek) : drawing ? HINT : (listed ? START_KNOWN : START) + (running(sport) ? VARIANT : 0)
  // Créer ou choisir se fait dans le panneau : il s'ouvre, même replié.
  const docked = wide && (open || creating || picking)
  const left = docked ? width : 0
  const right = wide && roomy && layersOpen ? DRAWER : 0
  const bottom = wide ? (strip && enough && !picking ? STRIP : 0) : sheet + (tools ? 60 : 0)
  const inset = useMemo(() => ({ left, right, bottom }), [left, right, bottom])
  const shownWeather = useSticky(analysis.forecast)
  const shownAvalanche = useSticky(avalanche)
  const profile = (
    <Profile
      climbs={sport === 'bike'}
      samples={samples}
      cursor={cursor}
      message={message}
      bands={analysis.bands}
      stops={tab === 'schedule' ? decided.map((d) => d.i) : undefined}
      focus={portion.span ?? (stepAt === null ? null : parts?.[stepAt])}
      onPick={portion.active ? (i) => {
        const spot = line[i] && spotAt(legs, line[i].d)
        if (spot) portion.pick([spot])
      } : undefined}
      note={(i) => {
        const e = exposures.state === 'ok' ? exposures.value[i] : undefined
        return e?.slope == null ? '' : ` · terrain ${Math.round(e.slope)}° ${SECTORS[sector(e.aspect)]}`
      }}
    />
  )

  const toolbar = portion.active ? <PartToolbar portion={portion} plan={plan} sport={sport} anyway={anyway} /> : tools && (
    <TraceToolbar
      plan={plan} sport={sport} wide={wide} drawing={drawing} follow={follow} anyway={anyway} commit={commit}
      canUndo={before.length > 0} canRedo={future.length > 0} onUndo={undo} onRedo={redo}
      compareLabel={planA ? 'Comparer au plan A' : 'Garder pour comparer'} canCompare={!routing && settled} onCompare={compare}
      onDraw={() => (setDrawing(!drawing), setSelected(null))}
      onFollow={() => setFollow(!follow)}
      onAnyway={changeAnyway}
      onPart={startPart}
      onCreate={() => (setCreating(true), setSnap('full'))}
      onClear={() => (setLinked(null), forgetKept(), setProposals(null))}
    />
  )

  const again = { exposures: useStable(analysis.retryExposures), weather: useStable(analysis.retryForecast), avalanche: useStable(analysis.retryAvalanche) }
  const pick = useStable((p: { from: number; to: number }, a: Analysis) => {
    if (snap === 'full') setSnap('half')
    setDrawing(false)
    setPicked({ line: a.line, from: p.from, to: p.to })
    setTarget({ points: a.samples.slice(p.from, p.to + 1).map((q): LonLat => [q.lon, q.lat]), close: true })
  })

  // Sur ordinateur, l'onglet Vigilance donne déjà le détail juste en dessous.
  const detailed = wide && tab === 'hazard'
  const riskLine = detailed ? null : snowy ? (
    <RiskLine
      summary={analysis.summary}
      levels={analysis.levels}
      forced={settings.level !== null}
      onOpen={() => {
        setTab('hazard')
        if (snap === 'peek') setSnap('half')
      }}
    />
  ) : alpine && stats.ready && (
    <p className="risk-line">
      <span>{risky ? 'Avalanches : à vérifier la veille du départ' : 'Avalanches : hors saison à cette date et cette altitude'}</span>
    </p>
  )
  const sports = <SportPicker sport={sport} onChange={changeSport} />
  const openFile = () => file.current!.click()
  const computed = settled && !routing
  const nights = trek?.nights.length || overnight(trek?.guide)
  const head = (
    <TraceHead
      name={name} locked={creating || picking} canExport={enough && computed} canSend={enough && !routing}
      onName={setName} onImport={openFile} onExport={exportFile}
      onSend={wide ? () => setSending(true) : undefined}
    />
  )
  const snowState: Snow = !risky ? { state: 'none' } : !snowy ? { state: 'unknown' }
    : exposures.state !== 'error' && !fresh?.verdicts ? { state: 'waiting' }
    : analysis.summary.tone === 'unknown' ? { state: 'unknown' }
    : { state: analysis.summary.tone === 'over' ? 'over' : 'within', text: analysis.summary.text }
  /** L'essentiel de la trace : chiffres, risque et ce qu'elle traverse. */
  const summary = (
    <>
      {sports}
      <Figures sport={sport} distance={stats.distance} up={stats.ready ? stats.up : null} down={stats.ready ? stats.down : null} time={time} />
      {proposals && taken && (
        <div className="taken">
          <Details p={taken} />
          <button className="link" onClick={() => showProposal(proposals.found, proposals.found.indexOf(taken), proposals.more, proposals.sport)}>Voir les autres propositions</button>
        </div>
      )}
      {riskLine}
      <ReportNote met={met} line={samples} onPick={(m) => (setTarget({ points: [[m.report.lon, m.report.lat]], close: true }), setReporting({ id: m.report.id }))} />
      {heard.state === 'error' && <p className="quiet-off">Signalements des utilisateurs non {heard.stale ? 'mis à jour' : 'vérifiés'}. <button className="link" onClick={heard.retry}>Réessayer</button></p>}
      <QuietNote found={crossed} line={samples} onPick={(p) => setTarget({ points: p, close: true })} />
      {quiet.state === 'error' && <p className="quiet-off">Zones sensibles pour la faune non vérifiées. <button className="link" onClick={retryQuiet}>Réessayer</button></p>}
      {wide && (
        <Overview
          picker={<OutingPicker outing={outing} onChange={setOuting} />}
          advice={computed && !drawing && !nights && timetable && (
            <DayAdvice
              line={samples} sport={sport} back={back} outing={outing} weather={analysis.forecast} plan={timetable} snow={snowState} stop={STOP[settings.method]} onPick={setOuting}
              each={avalanche.state === 'ok' ? avalanche.value.each : NOTHING} answers={avalanche.state === 'ok' ? avalanche.value.answers : NOTHING}
            />
          )}
          outing={outing} weather={shownWeather} plan={nights ? null : timetable} waiting={!computed}
          nights={trek?.nights.length || (trek?.guide?.marks.filter((m) => m.kind === 'night').length ?? 0)}
          guide={trek?.guide?.marks.length ?? 0}
          onOpen={setTab}
        />
      )}
    </>
  )
  const analysisView = (
    <div key={tab} className="analysis" id="analysis" {...(wide ? {} : { role: 'tabpanel', 'aria-labelledby': `tab-${tab}` })}>
      {tab === 'stages' && trek && <Stages days={trek.days} nights={trek.nights} onNight={(n) => setTarget({ points: n.camp ? [n.at, n.camp.at] : [n.at], close: true })} />}
      {tab === 'guide' && trek?.guide && <GuideView guide={trek.guide} start={points[0]} picked={stepAt} onPick={showStep} />}
      {(tab === 'hazard' || tab === 'weather' || tab === 'schedule') && <OutingPicker outing={outing} onChange={setOuting} />}
      {tab === 'profile' && !wide && profile}
      {tab === 'hazard' && !snowy && (
        <p>
          De la neige est possible à cette date sur ce parcours. Le bulletin avalanche paraît la veille : l'analyse se fera à ce moment-là. Rien ici
          ne dit que le parcours est sûr.
        </p>
      )}
      {tab === 'hazard' && snowy && (
        <Vigilance
          empty={!enough}
          exposures={exposures}
          analysis={fresh ?? (exposures.state === 'error' ? null : (kept?.now ?? null))}
          stale={!fresh}
          before={drawing ? null : (kept?.before ?? null)}
          weather={shownWeather}
          loading={analysis.loading}
          avalanche={shownAvalanche}
          uncovered={analysis.uncovered}
          start={start}
          settings={settings}
          onSettings={setSettings}
          levels={analysis.levels}
          rose={analysis.rose}
          onRetry={again.exposures}
          onRetryWeather={again.weather}
          onRetryAvalanche={again.avalanche}
          picked={focus?.from ?? null}
          onPick={pick}
          keys={keyChart}
        />
      )}
      {tab === 'weather' && (
        <WeatherTable weather={shownWeather} outing={outing} low={ends.low} high={ends.high} onRetry={again.weather} />
      )}
      {tab === 'weather' && ends.high && computed && !nights && (
        <DayCompare line={samples} sport={sport} back={back} outing={outing} each={avalanche.state === 'ok' ? avalanche.value.each : NOTHING} answers={avalanche.state === 'ok' ? avalanche.value.answers : NOTHING} onPick={setOuting} />
      )}
      {tab === 'schedule' && <BackPicker back={back} start={start} onChange={setBack} />}
      {tab === 'schedule' && (timetable ? <ScheduleView paced={!!pace} plan={timetable} line={samples} stops={stops} /> : (
        <p className="empty">{!computed ? 'Calcul en cours…' : stats.ready ? 'Trop long pour une seule journée : pas d\'horaire.' : 'Altitudes indisponibles : pas d\'horaire.'}</p>
      ))}
      {tab === 'schedule' && computed && (
        <DecisionList list={decided} line={samples} plan={timetable} method={settings.method.toUpperCase()} onPick={(d) => setTarget({ points: line.slice(d.i, d.passage.to + 1).map((p): LonLat => [p.lon, p.lat]), close: true })} />
      )}
      {tab === 'schedule' && computed && <button className="link" onClick={() => setContact(true)}>Prévenir un proche</button>}
      {tab === 'schedule' && <button className="link" onClick={() => setReviewing(true)}>Retour de sortie : adapter à mon rythme</button>}
    </div>
  )
  const panel = creating ? (
    <Create
      sport={sport}
      sports={sports}
      multiday
      onClose={() => (setCreating(false), setSnap('half'))}
      onDone={(found, more) => (setCreating(false), setSnap('half'), showProposal(found, 0, more, sport))}
    />
  ) : proposals && picking ? (
    <Proposals
      {...proposals}
      onShow={(i) => showProposal(proposals.found, i, proposals.more, proposals.sport)}
      onFound={(all) => setProposals((old) => old && { ...old, found: all })}
      onChoose={takeProposal}
      onAgain={() => (setCreating(true), setSnap('full'))}
      onClose={closeProposals}
    />
  ) : !enough ? (
    drawing ? (
      <p className="hint" role="status">
        <b>{points.length ? 'Pose le point suivant' : 'Touche la carte pour poser le départ'}</b>
        {points.length ? 'La distance et le dénivelé s\'afficheront ici.' : 'Puis ajoute les points un par un.'}
      </p>
    ) : (
      <Start
        sports={sports}
        known={listed}
        hint={sport !== 'trail' && sport !== 'bike' ? 'Zoome sur un massif, puis touche un itinéraire pour le charger.' : paths[sport] === 'loading' ? 'Chargement des parcours…' : paths[sport] === 'error' ? 'Une partie manque : réessaie dans « Calques ».' : paths[sport] === 'far' ? 'Zoome pour en voir davantage, puis touche un parcours.' : 'Touche un parcours pour le charger.'}
        recent={wide && <RecentTraces paused={account} onOpen={openSaved} onAccount={() => setAccount(true)} />}
        onCreate={() => (setCreating(true), setSnap('full'))}
        onDraw={() => setDrawing(true)}
        onImport={openFile}
        onKnown={() => ((sport === 'trail' ? layers.setTrails : sport === 'bike' ? layers.setRides : layers.setKnown)(!listed), setChoice(null))}
      />
    )
  ) : wide ? (
    <>
      {tab === 'profile' ? <div className="summary">{summary}</div> : riskLine}
      {tab !== 'profile' && analysisView}
    </>
  ) : (
    <>
      {head}
      {summary}
      <div className="tabs" role="tablist" aria-label="Analyse de la trace">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls="analysis"
            onClick={() => {
              setTab(id)
              if (snap === 'peek') setSnap('half')
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {analysisView}
    </>
  )

  const search = <PlaceSearch onPick={(p) => (setTarget({ points: [p.at] }), setSearched(p))} />
  const controls = useMemo(
    () => (
      <>
        <button aria-pressed={tilted} onClick={tilt} aria-label="Vue 3D" title="Vue 3D (V)">
          3D
        </button>
        <button aria-pressed={scenic} onClick={photo} aria-label="Vue photo" title="Vue photo : relief, soleil et ombres (O)">
          <Camera size={21} />
        </button>
        <button aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)} aria-label="Calques" title="Calques (C)">
          <Layers size={21} />
        </button>
        <button aria-pressed={placing} onClick={() => setPlacing(!placing)} aria-label="Signaler un endroit" title="Signaler un danger ou l'état de la neige">
          <TriangleAlert size={21} />
        </button>
        <button onClick={() => setAccount(true)} aria-label="Mes traces" title="Mes traces enregistrées">
          <CircleUserRound size={21} />
        </button>
        <button onClick={() => guideMe()} aria-label="Aide" title="Aide : revoir le tutoriel">
          <CircleQuestionMark size={21} />
        </button>
      </>
    ),
    [tilted, scenic, layersOpen, placing, tilt, photo, guideMe],
  )
  const figures = `${km(stats.distance)} km${stats.ready ? ` · +${metres(stats.up)} m` : ''}${time === null ? '' : ` · ≈ ${hours(time)}`}`
  // Des fonctions qui ne changent jamais : la carte n'est redessinée que si ce qu'elle montre change.
  const onMap = {
    onPreview: useStable((i: number) => proposals && showProposal(proposals.found, i, proposals.more, proposals.sport)),
    onLook: useStable(look),
    onChoose: useStable(choose),
    onChoice: setChoice,
    onPlace: useStable((at: LonLat) => (setPlacing(false), setReporting({ at }))),
    onReport: useStable((id: string) => setReporting({ id })),
    onForget: useStable(() => setSearched(null)),
    onPastState: layers.setPastState,
    onLayerError: useStable(() => setNotice('Itinéraires connus : une partie de la carte ne se charge pas.')),
    onReliefError: useStable(() => setNotice('Vue 3D : une partie du relief ne se charge pas, elle peut paraître plate à tort.')),
    onSnowError: useStable(() => setNotice('Images satellites : une partie ne se charge pas. Change de fond puis reviens pour réessayer.')),
    onSunError: useStable(() => setNotice('Vue photo : une partie des ombres ne se calcule pas. Une zone claire peut donc être à l\'ombre.')),
    onDangerState: layers.setDangerState,
    onView: useStable((center: LonLat, zoom: number, bounds: Bounds) => setView({ center, zoom, bounds })),
    onReliefLoading: scenery.setReliefLoading,
    onPart: useStable((at: LonLat, reach: number) => portion.pick(spotsNear(legs, at, reach))),
    onAdd: useStable((p: LonLat) => commit((all) => (retrace ? via(all, retrace.to, p, mode) : add(all, p, mode)))),
    onInsert: useStable((i: number, p: LonLat) => (commit((all) => insert(all, i, p)), setSelected(drawing ? null : i))),
    onMove: useStable((i: number, p: LonLat) => commit((all) => move(all, i, p))),
    onLink: useStable((i: number) => {
      if (!retrace) return commit((all) => add(all, all.points[i], mode))
      // Toucher l'autre bout de la portion termine ; retoucher le dernier passage ne fait rien.
      const [at, end, last] = [points[i], points[retrace.to], points[retrace.to - 1]]
      if (at[0] === end[0] && at[1] === end[1]) return setDrawing(false)
      if (at[0] !== last[0] || at[1] !== last[1]) commit((all) => via(all, retrace.to, at, mode))
    }),
    onRemove: useStable((i: number) => commit((all) => remove(all, i))),
    onSelect: useStable((i: number | null) => (setSelected(i), setPicked(null), setStep(null))),
    onSlopeError: useStable(() => layers.setSlopeError(true)),
    onSlopeLoading: layers.setSlopeLoading,
  }
  /** Hors de la vue photo, et du choix d'une proposition : la trace et ses repères. */
  const traced = !scenic && !picking

  const css = { '--left': `${inset.left + (wide ? RAIL : 0) + 12}px`, '--bottom': `${inset.bottom}px`, '--sheet': `${sheet}px`, '--strip': `${STRIP}px`, '--rail': `${RAIL}px`, '--bar': `${BAR}px`, '--drawer': `${inset.right}px` }
  return (
    <div className={`app ${wide ? 'wide' : 'narrow'}`} data-tab={tab} style={css as CSSProperties}>
      <MapView
        previews={previews}
        points={picking ? NOTHING : shown}
        legs={picking ? NOTHING : legs}
        drawing={drawing}
        parting={portion.active}
        portion={portion.shown}
        retrace={retrace}
        bare={bare || scenic}
        selected={selected}
        base={base}
        snowDay={snow.day}
        slopes={scenic ? 0 : slopes}
        danger={scenic ? null : dangerTiles}
        rings={traced ? ringed : NOTHING}
        walks={traced ? walked : NOTHING}
        keys={traced ? keyed : NOTHING}
        webcams={!scenic && layers.cams && layers.webcams.state === 'ok' ? layers.webcams.value : NO_CAMS}
        caves={!scenic && layers.holes && layers.caves.state === 'ok' ? layers.caves.value : NO_CAVES}
        massifs={!scenic && layers.ranges && layers.massifs.state === 'ok' ? layers.massifs.value : NOTHING}
        relief={tilted}
        sun={scenery.shadows ? scenery.time : null}
        shadows={scenery.shadows}
        hd={scenic}
        winter={scenery.winter}
        cursor={cursor}
        line={line}
        target={target}
        inset={inset}
        controls={wide ? null : controls}
        judged={traced ? judged : NOTHING}
        spots={traced ? spots : NOTHING}
        spot={traced && !portion.shown ? spot : -1}
        known={layers.known && !scenic}
        traces={layers.traces}
        past={layers.past && !scenic}
        quiet={traced ? calmed : NOTHING}
        closed={scenic ? NOTHING : layers.closed.paths}
        seen={scenic ? NOTHING : layers.reported}
        reports={scenic || !layers.told ? NO_REPORTS : heard.list}
        day={day}
        placing={placing}
        nights={(traced && trek?.nights) || NO_NIGHTS}
        park={traced ? trek?.guide?.marks.find((m) => m.kind === 'park')?.aside : undefined}
        choice={choice}
        parcours={scenic ? NOTHING : paths.shown}
        found={scenic ? null : searched}
        {...onMap}
      />

      {wide ? (
        <>
          <TopBar head={head} toolbar={toolbar} search={search} onAccount={() => setAccount(true)} onHelp={() => guideMe()} />
          <ToolRail
            tabs={tabs} shown={open && !creating && !picking ? tab : null} creating={creating} ready={enough} busy={picking} drawing={drawing} strip={strip}
            mark={enough && (met.length > 0 || crossed.length > 0 || heard.state === 'error' || quiet.state === 'error')}
            onTab={openTab}
            onCreate={() => setCreating(!creating)}
            onStrip={() => setStrip(!strip)}
          />
          <MapRail
            tilted={tilted} scenic={scenic} layersOpen={layersOpen} placing={placing}
            onTilt={tilt} onPhoto={photo} onLayers={() => setLayersOpen(!layersOpen)} onPlace={() => setPlacing(!placing)}
          />
        </>
      ) : (
        <>
          <div className="top">{search}</div>
          {toolbar}
        </>
      )}
      <input
        ref={file}
        type="file"
        accept=".gpx,application/gpx+xml,application/xml,text/xml"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importFile(f)
          e.target.value = ''
        }}
      />

      <div className="notices">
        {placing && (
          <p className="notice" role="status">
            Touche la carte à l'endroit à signaler.{' '}
            <button className="link" onClick={() => setPlacing(false)}>Annuler</button>
          </p>
        )}
        {retrace && (
          <p className="notice" role="status">
            Pose les passages dans l'ordre, entre les deux bouts.
          </p>
        )}
        {portion.chosen && <p className="notice" role="status">Touche ailleurs sur la trace pour ajuster.</p>}
        {routing && <p className="notice" role="status">Calcul de l'itinéraire…</p>}
        {tilted && scenery.reliefLoading && <p className="notice" role="status">Chargement du relief…</p>}
        {notice && (
          <p className="notice" role="status">
            {notice}{' '}
            <button className="link" onClick={() => setNotice(null)}>
              Fermer
            </button>
          </p>
        )}
        <TraceNotices legs={legs} sport={sport} failed={failed} gaps={stats.gaps} onRespect={changeAnyway} onRetryRoutes={retryRoutes} onRetryAltitudes={retryAltitudes} />
      </div>

      <Tips />
      {tour && <Tour id={tour} onClose={() => setTour(null)} />}
      {keys && <ShortcutsDialog onClose={() => setKeys(false)} />}
      {account && (
        <AccountDialog
          current={enough && computed ? () => ({ ...kit(), ...tracked(), distance: stats.distance, up: stats.ready ? stats.up : null }) : null}
          linked={linked}
          onOpen={openSaved}
          onSaved={setLinked}
          onClose={() => setAccount(false)}
        />
      )}
      {reporting && ('at' in reporting || openReport) && (
        <ReportDialog
          key={'at' in reporting ? 'new' : reporting.id}
          {...('at' in reporting ? { at: reporting.at, onMove: () => (setReporting(null), setPlacing(true)) } : { report: openReport })}
          date={start}
          onAccount={() => setAccount(true)}
          onChanged={(text) => (setNotice(text), layers.setTold(true), heard.refresh())}
          onClose={() => setReporting(null)}
        />
      )}
      {reviewing && <ReviewDialog sport={sport} onPace={() => repace((n) => n + 1)} onClose={() => setReviewing(false)} />}
      {comparing && planA && (
        <CompareDialog
          a={planA.option}
          b={{ name, sport, track: simplify(flatten(points, legs)), back }}
          start={start}
          settings={settings}
          onSwap={() => {
            const next = asPlan()
            openSaved(planA.content, planA.linked)
            setPlanA(next)
          }}
          onForget={() => setPlanA(null)}
          onClose={() => setComparing(false)}
        />
      )}
      {contact && <ContactDialog name={name} sport={sport} line={samples} start={start} plan={timetable} onClose={() => setContact(false)} />}
      {sending && (
        <SendDialog trace={{ name: name.trim() || 'Trace', ...trackOf(points, legs), guide: trek?.guide, sport, back: back ?? undefined, pace }} onClose={() => setSending(false)} />
      )}
      {layersOpen && (
        <LayersMenu
          layers={layers} view={view} snow={snow} scenic={scenic} bare={bare} outing={outing} settings={settings} heard={heard} quiet={quiet} retryQuiet={retryQuiet}
          onLeaveScenic={leaveScenic}
          onBare={(on) => {
            setHidePoints(on)
            setSelected(null)
            if (on) setDrawing(false)
          }}
          onOuting={setOuting}
          onSettings={setSettings}
          onTouch={() => setDrawing(false)}
          onForgetChoice={() => setChoice(null)}
          onPlace={() => (setLayersOpen(false), setPlacing(true))}
          onKeys={wide ? () => setKeys(true) : undefined}
          onClose={() => setLayersOpen(false)}
        />
      )}

      {base === 'snow' && !scenic && (
        <p className="snow-date" role="status">
          {view && view.zoom < SNOW_ZOOMS.minzoom ? 'Zoome pour voir la neige'
            : snow.pass ? `Satellite, ${longDay(snow.pass.day)}`
            : snow.state === 'loading' ? 'Chargement…' : 'Date inconnue'}
        </p>
      )}
      {scenic && (
        <SunBar
          day={day} hours={scenery.hours} minute={scenery.minute} onChange={scenery.setMinute}
          image={base === 'snow' && snow.pass ? `Neige vue par satellite le ${longDay(snow.pass.day)}. ` : ''}
          winter={base === 'snow' ? scenery.winter : null} onWinter={scenery.setWinter}
          shadows={scenery.shadows} onShadows={scenery.setShadows}
        />
      )}
      {!scenic && <Legends layers={layers} view={view} method={settings.method} judged={picking ? NOTHING : judged} ringed={!picking && ringed.length > 0} walked={!picking && walked.length > 0} />}

      {wide && enough && !picking && strip && (
        <section className="strip" aria-label="Profil">
          {profile}
          <button className="link" onClick={() => setStrip(false)}>
            Masquer
          </button>
        </section>
      )}

      {docked ? (
        <section className={`side ${enough || creating || picking ? '' : 'short'}`} style={{ width }}>
          {!creating && !picking && <PanelHead title={enough ? tabs.find(([id]) => id === tab)![1] : 'Nouvelle sortie'} figures={enough && tab !== 'profile' ? figures : null} onFold={() => setOpen(false)} />}
          {panel}
          <Grip width={width} from={RAIL} onChange={setWidth} />
        </section>
      ) : wide ? null : !enough && !creating && !picking ? (
        <section className="side short sheet" style={{ height: sheet }}>
          {panel}
        </section>
      ) : (
        <Sheet snap={snap} peek={peek} onSnap={setSnap}>
          {panel}
        </Sheet>
      )}
    </div>
  )
}
