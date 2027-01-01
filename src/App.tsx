import {
  ArrowLeftRight, Bike, Camera, Check, ChevronLeft, ChevronRight, CircleMinus, CircleQuestionMark, CircleUserRound, Download, Eraser, Footprints, Layers, Mountain, MountainSnow, PanelLeftClose, PanelLeftOpen,
  PencilLine, Redo2, Scale, Repeat, RotateCcwSquare, Route, Smartphone, Search as SearchIcon, TreePine, TriangleAlert, Undo2, Upload, WandSparkles, type LucideIcon, Crop, Scissors, Slash, Trash2, X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { nextOuting, startIndex, startTime, useAvalanche, useCaves, useExposures, useKnownZones, useQuiet, useReports, useSeen, useSticky, useWeather, useWebcams } from './Conditions'
import { totals, type Analysis, type Totals } from './analysis'
import { MethodControls } from './MethodControls'
import { OutingPicker } from './OutingPicker'
import { SafeDistance } from './SafeDistance'
import { Vigilance } from './Vigilance'
import { WeatherTable } from './WeatherTable'
import { cause, CAUSES, type Avalanche, type Cause } from './avalanches'
import { createCursor } from './cursor'
import { covers, LEVELS, rate, riskBetween, type Answer } from './bra'
import { Create, Details, Proposals, Stages, type More as Search } from './Create'
import { FAR, NAMED, OUT, UNDER, UNKNOWN, WOODED } from './danger'
import { bulletinAt, COLORS, DANGER, DANGER_ZOOMS } from './dangerTile'
import type { Measure, Night, Proposal } from './proposal'
import { climb, densify, length, simplify, type LonLat, type Sample } from './geo'
import { parseGpx, toGpx } from './gpx'
import { download } from './share'
import { count } from './stats'
import { portions, widen, type Guide } from './guide'
import { GuideView } from './GuideView'
import { GlassSwitch } from './theme'
import { judgedLines, passages, slopeClass } from './hazard'
import { JudgedKey } from './JudgedKey'
import { KeyChart } from './KeyChart'
import { autoName, applies, locateKeys, placeOf, propose, type KeyPoint, type Marked } from './keyPoints'
import { elevations, searchPlaces, type Place } from './ign'
import { loadRoute, routesNear } from './known'
import { BaseChoice, LayersPanel, More, Overlay } from './Layers'
import { loadParcours, PATHS, useParcours, type Bounds, type Kind } from './parcours'
import type { Base, Choice, PastState } from './mapProps'
import { MapView } from './MapView'
import { Menu } from './Menu'
import { judgeAll, levelsOf, METHOD, savedMethod } from './method'
import { choose as chooseSpot, isolate, join, only, spotAt, spotsNear, trim, via, type Picked, type Spot } from './portion'
import { km, metres, Profile } from './Profile'
import {
  add, convert, idOf, isLoop, EMPTY, flatten, insert, move, outAndBack, recall, remember, remove, reverse, straight, useRoutes, type Plan, type Leg,
} from './route'
import { commandOf, TURN_KEY, type Command } from './shortcuts'
import { ShortcutsDialog } from './ShortcutsDialog'
import { useStable } from './useStable'
import { CLOSED_ZOOM } from './closed'
import { useClosed } from './useClosed'
import { useTraces } from './useTraces'
import { AccountDialog } from './AccountDialog'
import { CompareDialog } from './CompareDialog'
import type { Option } from './compare'
import { ReportDialog } from './ReportDialog'
import { ReportNote } from './ReportNote'
import { dangers, flush, meetings, withReports, type Report } from './reports'
import { ReviewDialog } from './ReviewDialog'
import { ContactDialog } from './ContactDialog'
import type { Content } from './account'
import { active, crossings } from './quiet'
import { QuietNote } from './QuietNote'
import { DayCompare } from './DayCompare'
import { decisionMarks, decisions } from './decision'
import { DecisionList } from './DecisionList'
import { isBack, overnight, schedule, sightStops } from './schedule'
import { BackPicker, ScheduleView } from './ScheduleView'
import { track as trackOf } from './oneway'
import { SendDialog } from './SendDialog'
import { isLonLat } from './transfer'
import { PEEK, PEEK_RISK, Sheet, snapHeight, useMedia, type Snap } from './Sheet'
import { HINT, Start, START, START_KNOWN } from './Start'
import { best, passes, type Pass } from './snow'
import { SNOW_ZOOMS } from './snowTile'
import { daylight, parisTime } from './sun'
import { SunBar } from './SunBar'
import { duration, hours, modeFor, networkOf, paceOf, SPORTS, type Sport } from './sport'
import { pointRisks } from './odds'
import { summarize } from './summary'
import { avalancheSeason, daysTo, inDays, LAST_FORECAST } from './season'
import { SECTORS, sector, TooLong } from './terrain'
import { Tour, toured, type TourId } from './Tour'
import { onFoot, rings, typical } from './typical'
import { windLoading } from './weather'
import type { Lieu } from './lieux'
import type { Webcam } from './webcams'

const STORE = 'cairn.track'
const SLOPES = [
  ['30', '#f6e500'],
  ['35', '#f77a1b'],
  ['40', '#f01010'],
  ['45°', '#c987b9'],
]
const ICONS: Record<Sport, LucideIcon> = { ski: MountainSnow, hike: Mountain, trail: TreePine, run: Footprints, bike: Bike }
const WIDTH = 'cairn.panel'
const TILTED = 'cairn.3d'
const SHADOWS = 'cairn.shadows'
const NONE: Avalanche[] = []
const NO_CAMS: Webcam[] = []
const NO_CAVES: Lieu[] = []
const NO_NIGHTS: Night[] = []
const NO_KEYS: LonLat[] = []
const NOTHING: never[] = []
const NO_REPORTS: Report[] = []
/** Étapes d'une randonnée créée ici. `points` : la trace qu'elles décrivent. */
type Trek = { points: string; days: Measure[]; nights: Night[]; guide?: Guide }
const rgb = (code: number) => `rgb(${COLORS[code].slice(0, 3).join(' ')})`

/** Hauteur (px) du bandeau de profil sur ordinateur. */
const STRIP = 172
const TABS = [
  ['stages', 'Étapes'],
  ['guide', 'Carnet'],
  ['profile', 'Trace'],
  ['hazard', 'Vigilance neige'],
  ['weather', 'Météo'],
  ['schedule', 'Horaire'],
] as const

const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })

/** « Belledonne : risque 3 (marqué) au-dessus de 2200 m, 2 en dessous. » */
function centreLevel(name: string, b: Extract<Answer, { bulletin: unknown }>['bulletin']): string {
  const at = (z: number | null) => riskBetween(b, z, z)
  if (b.altitude === null) return `${name} : risque ${at(null) ?? 'non chiffré'}${at(null) ? ` (${LEVELS[at(null)!]})` : ''}.`
  return `${name} : risque ${at(b.altitude)} au-dessus de ${b.altitude} m, ${at(b.altitude - 1)} en dessous.`
}

const PLAN_A = 'cairn.planA'
type PlanA = { option: Option; content: Content; linked: string | null }
function savedPlanA(): PlanA | null {
  try {
    const a = JSON.parse(localStorage.getItem(PLAN_A) ?? 'null')
    return a && a.option.sport in SPORTS && a.option.track.length > 1 && a.option.track.every(isLonLat) && restore(a.content) ? a : null
  } catch {
    return null
  }
}

type Saved = { name: string; plan: Plan; sport: Sport; follow: boolean; anyway?: boolean; trek: Trek | null; date?: string; back?: string | null; marked?: Marked | null; linked?: string | null }
function saved(): Saved {
  try {
    const t = restore(JSON.parse(localStorage.getItem(STORE) ?? ''))
    if (t) return t
  } catch {
    // Aucune trace enregistrée.
  }
  return { name: '', plan: EMPTY, sport: 'ski', follow: false, trek: null }
}
/** Trace enregistrée dans ce navigateur ou dans le compte ; null si elle est illisible. */
function restore(t: any): Saved | null {
  if (typeof t.name === 'string' && Array.isArray(t.points)) {
    const sport: Sport = t.sport in SPORTS ? t.sport : 'ski'
    if (Array.isArray(t.routes)) remember(t.routes)
    const plan = t.modes?.length === Math.max(0, t.points.length - 1) ? { points: t.points, modes: t.modes } : straight(t.points)
    return { name: t.name, plan, sport, follow: t.follow ?? SPORTS[sport].follow, anyway: t.anyway === true, trek: Array.isArray(t.trek?.nights) && Array.isArray(t.trek.days) ? t.trek : null, date: t.date, back: isBack(t.back) ? t.back : null, marked: Array.isArray(t.marked?.keys) && Array.isArray(t.marked.anchor) ? t.marked : null, linked: typeof t.linked === 'string' ? t.linked : null }
  }
  return null
}

export function App() {
  const [initial] = useState(saved)
  const [name, setName] = useState(initial.name)
  const [history, setHistory] = useState({ past: [] as Plan[], plan: initial.plan, future: [] as Plan[] })
  const { plan } = history
  const { points } = plan
  const { legs, shown, retry: retryRoutes } = useRoutes(plan)
  const routing = legs.some((l) => l.state === 'pending')
  const [sport, setSport] = useState(initial.sport)
  const [follow, setFollow] = useState(initial.follow)
  /** Sens uniques ignorés à vélo. La trace fait foi, pour qu'Annuler rétablisse aussi ce choix ; sans tronçon calculé, le dernier choix vaut. */
  const [wish, setWish] = useState(initial.anyway === true)
  const anyway = plan.modes.includes('bikeAny') || (wish && !plan.modes.includes('bike'))
  const [drawing, setDrawing] = useState(false)
  const [creating, setCreating] = useState(false)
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
  const [selected, setSelected] = useState<number | null>(null)
  const [hidePoints, setHidePoints] = useState(false)
  // Pour prolonger la trace, il faut voir ses points : ils reviennent le temps du tracé.
  const bare = hidePoints && !drawing
  /** Choix d'une portion à modifier. Il ne vaut que pour les tronçons où il a été fait. */
  const [part, setPart] = useState<{ legs: Leg[]; picked: Picked | null } | null>(null)
  const portion = part?.legs === legs ? part.picked : null
  const chosenPart = portion && 'from' in portion ? portion : null
  /** Portion en cours de retraçage : son premier point, le nombre de points après elle, et la trace d'avant. */
  const [redraw, setRedraw] = useState<{ from: number; after: number; before: Plan } | null>(null)
  // Annuler jusqu'à la trace d'avant met fin au retraçage.
  const redrawing = redraw !== null && history.past.includes(redraw.before)
  const retrace = useMemo(() => (drawing && redraw && redrawing ? { from: redraw.from, to: points.length - 1 - redraw.after } : null), [drawing, redraw, redrawing, points])
  useEffect(() => {
    if (redraw && !redrawing) setDrawing(false)
  }, [redraw, redrawing])
  useEffect(() => {
    if (drawing) setPart(null)
    else setRedraw(null)
  }, [drawing])
  const [base, setBase] = useState<Base>('plan')
  const [slopes, setSlopes] = useState(SPORTS[initial.sport].snow ? 0.5 : 0)
  const [view, setView] = useState<{ center: LonLat; zoom: number; bounds: Bounds } | null>(null)
  const [snowPasses, setSnowPasses] = useState<Pass[] | 'error' | null>(null)
  const [pickedDay, setPickedDay] = useState<string | null>(null)
  const [tilted, setTilted] = useState(false)
  /** Vue photo : ce qui était affiché avant, pour y revenir ; null = vue ordinaire. */
  const [before, setBefore] = useState<{ base: Base; tilted: boolean } | null>(null)
  const scenic = before !== null
  const [winter, setWinter] = useState(true)
  const [shadows, setShadows] = useState(() => localStorage.getItem(SHADOWS) !== 'off')
  useEffect(() => localStorage.setItem(SHADOWS, shadows ? 'on' : 'off'), [shadows])
  const [sunMinute, setSunMinute] = useState(10 * 60)
  const [reliefLoading, setReliefLoading] = useState(false)
  const [slopeLoading, setSlopeLoading] = useState(true)
  // Annoncé seulement si ça dure : à chaque mouvement de carte, le mot clignoterait.
  const [slopeWait, setSlopeWait] = useState(false)
  useEffect(() => {
    if (!slopeLoading) return setSlopeWait(false)
    const t = setTimeout(() => setSlopeWait(true), 600)
    return () => clearTimeout(t)
  }, [slopeLoading])
  const [slopeError, setSlopeError] = useState(false)
  const [cursor] = useState(createCursor)
  const [target, setTarget] = useState<{ points: LonLat[]; close?: boolean } | null>(null)
  const [picked, setPicked] = useState<{ line: unknown; from: number; to: number } | null>(null)
  /** Repère du carnet montré sur la carte et le profil. */
  const [step, setStep] = useState<{ guide: Guide; i: number } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  // Ordinateur : panneau latéral et profil sur la carte. Téléphone : volet, le profil y est un onglet.
  const wide = useMedia('(min-width: 900px)')
  const [chosen, setTab] = useState<(typeof TABS)[number][0]>('profile')
  const [snap, setSnap] = useState<Snap>('peek')
  const [strip, setStrip] = useState(true)
  const [layers, setLayers] = useState(false)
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
  /** Course et vélo : les calques d'hiver et d'avalanche sont masqués, et reviennent avec un sport de neige. */
  const alpine = SPORTS[sport].snow
  const [knownOn, setKnown] = useState(false)
  const known = knownOn && alpine
  const [trails, setTrails] = useState(false)
  const [rides, setRides] = useState(false)
  const paths = useParcours(trails, rides, view)
  const traces = useTraces(known, view)
  const [barred, setBarred] = useState(true)
  const closed = useClosed(barred, view)
  const [searched, setSearched] = useState<Place | null>(null)
  const [pastOn, setPast] = useState(false)
  const past = pastOn && alpine
  const [pastState, setPastState] = useState<PastState>('loading')
  const [seenOn, setSeen] = useState(false)
  const seen = seenOn && alpine
  const [reports, retryReports] = useSeen(seen)
  const reported = useMemo(() => (seen && reports.state === 'ok' ? reports.value.avalanches : NONE), [seen, reports])
  /** Signalements des utilisateurs : toujours chargés, car ils comptent dans l'analyse même calque masqué. */
  const [told, setTold] = useState(true)
  const [hearing, setHearing] = useState(0)
  const [heard, retryHeard] = useReports(hearing)
  const lastHeard = useSticky(heard)
  const allReports = lastHeard.state === 'ok' ? lastHeard.value : NO_REPORTS
  /** `placing` : on choisit l'endroit sur la carte. `reporting` : endroit choisi, ou signalement ouvert. */
  const [placing, setPlacing] = useState(false)
  const [reporting, setReporting] = useState<{ at: LonLat } | { id: string } | null>(null)
  const openReport = reporting && 'id' in reporting ? allReports.find((r) => r.id === reporting.id) : undefined
  useEffect(() => {
    // Écrits sans réseau : ils partent dès qu'il revient.
    const send = () => void flush().then(({ sent, refused }) => {
      if (sent) setHearing((n) => n + 1)
      if (refused) setNotice(`Un signalement en attente a été refusé : ${refused}`)
    })
    send()
    addEventListener('online', send)
    return () => removeEventListener('online', send)
  }, [])
  const [choice, setChoice] = useState<Choice | null>(null)
  const [dangerOn, setDanger] = useState(false)
  const danger = dangerOn && alpine
  const [dangerState, setDangerState] = useState<PastState>('loading')
  const [cams, setCams] = useState(false)
  const [webcams, retryWebcams] = useWebcams(cams)
  const [holes, setHoles] = useState(false)
  const [caves, retryCaves] = useCaves(holes)
  const [calm, setCalm] = useState(false)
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
  /** Bulletin au centre de la carte ; `undefined` tant qu'il charge, null hors des massifs suivis. */
  const [centre, setCentre] = useState<Answer | null | undefined>()
  useEffect(() => {
    if (!danger || !view) return
    let stale = false
    bulletinAt(view.center).then(
      (a) => stale || setCentre(a),
      (e) => (console.error(e), stale || setCentre(null)),
    )
    return () => {
      stale = true
    }
  }, [danger, view])

  /** Tout ce qu'il faut pour rouvrir et modifier cette trace. */
  const kit = () => ({ name, ...plan, sport, follow, anyway, trek: made, marked, date: startTime(outing).slice(0, 10), back, routes: recall(plan) })
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ ...kit(), linked }))
    } catch {
      setNotice("La trace n'a pas pu être enregistrée dans ce navigateur. Exporte-la en GPX pour la garder.")
    }
  }, [name, plan, legs, sport, follow, anyway, made, marked, outing, back, linked])

  const commit = useCallback((change: (p: Plan) => Plan) => {
    setHistory((h) => ({ past: [...h.past.slice(-99), h.plan], plan: change(h.plan), future: [] }))
    setSelected(null)
    cursor.set(null)
  }, [])
  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length ? { past: h.past.slice(0, -1), plan: h.past.at(-1)!, future: [h.plan, ...h.future] } : h,
    )
    setSelected(null)
    cursor.set(null)
  }, [])
  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length ? { past: [...h.past, h.plan], plan: h.future[0], future: h.future.slice(1) } : h,
    )
    setSelected(null)
    cursor.set(null)
  }, [])
  const removeSelected = useCallback(() => {
    if (selected !== null) commit((p) => remove(p, selected))
  }, [selected, commit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Une fenêtre ouverte (tutoriel, QR code, raccourcis) garde ses touches.
      if (document.querySelector('dialog[open]')) return
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      // La trace n'est pas affichée : on la changerait sans le voir.
      if (picking) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') (e.preventDefault(), redo())
      else if (e.key === 'Delete' || e.key === 'Backspace') removeSelected()
      else if (e.key === 'Escape') (setPlacing(false), setSelected(null), setDrawing(false), setPart(null), setPicked(null), setStep(null))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, removeSelected, picking])

  // Dates des images satellites au centre de la carte
  const [lon, lat] = view?.center.map((v) => Math.round(v * 20) / 20) ?? []
  useEffect(() => {
    if (base !== 'snow' || lon === undefined || lat === undefined) return
    const abort = new AbortController()
    const t = setTimeout(async () => {
      try {
        setSnowPasses(await passes([lon, lat], abort.signal))
      } catch (e) {
        if (abort.signal.aborted) return
        console.error(e)
        setSnowPasses('error')
      }
    }, 300)
    return () => {
      clearTimeout(t)
      abort.abort()
    }
  }, [base, lon, lat])
  const days = Array.isArray(snowPasses) ? snowPasses : []
  // Une date choisie ailleurs ne vaut que si le satellite est aussi passé ici ce jour-là.
  const bestDay = best(days, Date.now())
  const snowDay = days.some((p) => p.day === pickedDay) ? pickedDay : bestDay
  const snowAt = days.findIndex((p) => p.day === snowDay)
  const snowPass = days[snowAt]

  // Altitudes : chaque résultat reste lié aux points qui l'ont demandé.
  const line = useMemo(() => densify(flatten(points, legs)), [points, legs])
  const [relief, setRelief] = useState<{ line: typeof line | null; ele: (number | null)[] | null }>({
    line: null,
    ele: null,
  })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (line.length < 2) return
    const abort = new AbortController()
    const t = setTimeout(async () => {
      try {
        setRelief({ line, ele: await elevations(line, abort.signal) })
      } catch (e) {
        if (abort.signal.aborted) return
        console.error(e)
        setRelief({ line, ele: null })
      }
    }, 350)
    return () => {
      clearTimeout(t)
      abort.abort()
    }
  }, [line, retry])
  const settled = relief.line === line
  const failed = settled && relief.ele === null && line.length > 1
  const samples = useMemo<Sample[]>(
    () => line.map((s, i) => ({ ...s, ele: settled ? (relief.ele?.[i] ?? null) : null })),
    [line, settled, relief],
  )
  const stats = useMemo(() => {
    const known = samples.flatMap((s) => (s.ele === null ? [] : [s.ele]))
    return {
      distance: samples.at(-1)?.d ?? 0,
      ...climb(known),
      max: known.length ? known.reduce((a, b) => Math.max(a, b)) : null,
      gaps: known.length > 0 && known.length < samples.length,
      ready: known.length > 1,
    }
  }, [samples])

  /** La saison et l'altitude laissent penser qu'une avalanche est possible. À ski, toujours. */
  const risky = alpine && (sport === 'ski' || avalancheSeason(inDays(outing.day), stats.max))
  /** Trop loin pour un bulletin : celui de demain ne dit rien d'un départ dans des semaines. Un niveau choisi à la main reste possible. */
  const later = outing.day > LAST_FORECAST && settings.level === null
  const tabs = TABS.filter(([id]) => (id !== 'stages' || trek?.nights.length) && (id !== 'guide' || trek?.guide) && (id !== 'profile' || !wide) && (id !== 'hazard' || risky) && (id !== 'schedule' || !(trek?.nights.length || overnight(trek?.guide))))
  const tab = tabs.some(([id]) => id === chosen) ? chosen : tabs[0][0]
  useEffect(() => {
    if (stats.ready) setSlopes(risky && !danger ? 0.5 : 0)
  }, [risky, stats.ready])

  // Météo au point bas et au point haut
  const ends = useMemo(() => {
    const known = samples.flatMap((s) => (s.ele === null ? [] : [{ lon: s.lon, lat: s.lat, ele: s.ele }]))
    if (known.length < 2) return { low: null, high: null }
    return { low: known.reduce((a, b) => (b.ele < a.ele ? b : a)), high: known.reduce((a, b) => (b.ele > a.ele ? b : a)) }
  }, [samples])
  const [forecast, retryForecast] = useWeather(ends.low, ends.high, tab !== 'profile' && tab !== 'stages' && tab !== 'guide' && tab !== 'schedule' && outing.day <= LAST_FORECAST)
  const loading = useMemo(() => {
    if (forecast.state !== 'ok') return null
    const start = startIndex(forecast.value, outing)
    return start < 0 ? null : windLoading(forecast.value, start)
  }, [forecast, outing])
  // Le résumé du risque s'affiche dans tous les onglets.
  const snowy = risky && !later
  const [exposures, retryExposures] = useExposures(line, snowy && !routing)
  const [zones] = useKnownZones(line, snowy && !routing)
  const ground = useMemo(() => {
    if (exposures.state !== 'ok') return { rings: [], walks: [] }
    const grades = exposures.value.map((e, i) => typical(e, zones.state === 'ok' && zones.value[i]))
    return { rings: rings(samples, grades, exposures.value.map((e) => e.slope ?? 0)), walks: onFoot(samples, exposures.value) }
  }, [exposures, zones, samples])
  const found = useMemo(
    () => (exposures.state === 'ok' ? passages(samples, exposures.value, loading?.sectors ?? []) : []),
    [samples, exposures, loading],
  )
  const [avalanche, retryAvalanche] = useAvalanche(line, snowy || (risky && tab === 'weather'))
  const start = startTime(outing)
  const [quiet, retryQuiet] = useQuiet(calm || line.length > 1)
  const crossed = useMemo(() => (quiet.state === 'ok' && line.length > 1 ? crossings(line, quiet.value, start) : NOTHING), [quiet, line, start])
  // Une zone traversée se voit toujours ; les autres, avec leur calque.
  const calmed = useMemo(() => (calm && quiet.state === 'ok' ? quiet.value.filter((z) => active(z, start)) : crossed.map((c) => c.zone)), [calm, quiet, crossed, start])
  const met = useMemo(() => (line.length > 1 ? meetings(line, allReports, start) : NOTHING), [line, allReports, start])
  // Un bulletin qui ne couvre pas la sortie n'est appliqué nulle part.
  const bulletins = useMemo(() => {
    const answers = avalanche.state === 'ok' ? avalanche.value.answers : []
    return new Map(answers.flatMap((a) => ('bulletin' in a && covers(a.bulletin, start) === 'yes' ? [[a.id, a.bulletin]] : [])))
  }, [avalanche, start])
  const ratings = useMemo(() => {
    if (avalanche.state !== 'ok' || exposures.state !== 'ok') return null
    return found.map((p) => rate(p, samples, exposures.value, avalanche.value.each, bulletins))
  }, [avalanche, exposures, found, samples, bulletins])
  const verdicts = useMemo(() => {
    // Les altitudes décident de la tranche du bulletin : on les attend. En cas d'échec, le niveau le plus haut s'applique.
    if (exposures.state !== 'ok' || !settled) return null
    if (settings.level === null && avalanche.state !== 'ok' && avalanche.state !== 'error') return null
    return withReports(judgeAll(samples, exposures.value, avalanche.state === 'ok' ? avalanche.value.each : null, bulletins, settings), met)
  }, [avalanche, exposures, samples, settled, bulletins, settings, met])
  const risks = useMemo(
    () => (verdicts && exposures.state === 'ok' ? pointRisks(samples, exposures.value, avalanche.state === 'ok' ? avalanche.value.each : null, bulletins, settings) : null),
    [avalanche, exposures, samples, verdicts, bulletins, settings],
  )
  // Comme les verdicts, on attend les altitudes et le bulletin.
  const places = useMemo(
    () =>
      verdicts && exposures.state === 'ok'
        ? samples.map((p, i) => placeOf(p.ele, exposures.value[i], bulletins.get((avalanche.state === 'ok' ? avalanche.value.each[i] : null) ?? -1), settings.level))
        : null,
    [avalanche, exposures, samples, verdicts, bulletins, settings.level],
  )
  const keyPoints = useMemo(() => {
    if (!places || exposures.state !== 'ok') return null
    const own = marked && applies(marked, samples)
    const list = own ? marked.keys : propose(samples, exposures.value, places)
    return { own: !!own, list, located: locateKeys(list, samples) }
  }, [marked, samples, exposures, places])
  const pace = paceOf(sport)
  const timetable = useMemo(() => (tab === 'schedule' && settled && !routing ? schedule(samples, sport, start, back) : null), [tab, settled, routing, samples, sport, start, back, pace])
  const stops = useMemo(
    () => [
      ...sightStops(trek?.guide, samples),
      ...(keyPoints && exposures.state === 'ok' ? keyPoints.located.map((k) => ({ i: k.i, name: k.name || autoName({ ...samples[k.i], ele: null }, exposures.value[k.i], places?.[k.i] ?? null) })) : []),
    ],
    [trek, samples, keyPoints, exposures, places],
  )
  const rose = useMemo(() => [...new Set([...bulletins.values()].flatMap((b) => b.rose))].sort(), [bulletins])
  const dangerTiles = useMemo(() => (danger ? DANGER({ settings, start }) : null), [danger, settings, start])
  const levels = useMemo(() => {
    if (settings.level !== null) return [settings.level]
    if (avalanche.state !== 'ok') return []
    const all = samples.map((p, i) => {
      const b = bulletins.get(avalanche.value.each[i] ?? -1)
      return b ? riskBetween(b, p.ele, p.ele) : null
    })
    return [...new Set(all)].filter((l) => l !== null).sort()
  }, [avalanche, bulletins, samples, settings.level])
  // La dernière analyse reste lisible, marquée comme périmée, pendant qu'on ajuste la trace.
  const fresh = useMemo<Analysis | null>(
    () => (exposures.state === 'ok' ? { line, samples, exposures: exposures.value, passages: found, ratings, verdicts, risks, ...ground, zones: zones.state === 'ok' ? true : zones.state === 'error' ? false : null } : null),
    [exposures, line, samples, found, ratings, verdicts, risks, ground, zones],
  )
  const decided = useMemo(() => (fresh && !routing ? decisions(samples, fresh.exposures, fresh.passages, fresh.verdicts) : []), [fresh, routing, samples])
  const [kept, setKept] = useState<{ now: Analysis; before: Totals | null } | null>(null)
  useEffect(() => {
    if (fresh) setKept((k) => ({ now: fresh, before: !k ? null : k.now.line === fresh.line ? k.before : totals(k.now) }))
  }, [fresh])
  const uncovered =
    avalanche.state === 'ok' && avalanche.value.answers.some((a) => 'bulletin' in a && covers(a.bulletin, start) !== 'yes')
  const judged = useMemo(() => (verdicts && snowy ? judgedLines(line, verdicts) : []), [verdicts, line, snowy])

  const ringed = useMemo(() => ground.rings.map((r) => ({ at: [line[r.i].lon, line[r.i].lat] as LonLat, grade: r.grade })), [ground, line])
  const walked = useMemo(() => ground.walks.map((w) => line.slice(w.from, w.to + 1).map((q): LonLat => [q.lon, q.lat])), [ground, line])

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
      setName(title)
      setLinked(null)
      setKept(null)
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

  const leaveScenic = useStable(() => {
    if (!before) return
    setBase(before.base)
    setTilted(before.tilted)
    setBefore(null)
  })
  const photo = useStable(() => {
    if (before) return leaveScenic()
    setBefore({ base, tilted })
    if (base === 'plan') setBase(SPORTS[sport].snow ? 'snow' : 'photo')
    setTilted(true)
    setDrawing(false)
    setSelected(null)
    setLayers(false)
  })
  // Tracer demande les points et les pentes.
  const parting = part !== null
  useEffect(() => {
    if (drawing || parting) leaveScenic()
  }, [drawing, parting, leaveScenic])
  useEffect(() => {
    if (creating || picking || placing || points.length < 2) setPart(null)
  }, [creating, picking, placing, points])
  const startPart = () => {
    setPart({ legs, picked: null })
    setDrawing(false)
    setSelected(null)
    setPlacing(false)
    setPicked(null)
    setStep(null)
    setChoice(null)
    if (snap === 'full') setSnap('half')
  }
  const pickPart = (spots: Spot[]) => part && setPart({ legs, picked: chooseSpot(portion, spots) })
  /** Isole la portion choisie, puis la remplace. */
  const editPart = (change: (p: Plan, from: number, to: number) => Plan) => {
    if (!chosenPart) return null
    const cut = isolate(plan, legs, chosenPart.from, chosenPart.to)
    remember(cut.routes)
    const next = change(cut.plan, cut.from, cut.to)
    commit(() => next)
    setPart(null)
    return cut
  }
  const retracePart = () => {
    const cut = editPart((p, from, to) => join(p, from, to, modeFor(sport, follow, anyway), true))
    if (!cut) return
    setRedraw({ from: cut.from, after: cut.plan.points.length - 1 - cut.to, before: plan })
    setDrawing(true)
  }
  const partShown = useMemo(() => {
    if (retrace) return { path: flatten([], legs.slice(retrace.from, retrace.to)), ends: [shown[retrace.from], shown[retrace.to]] }
    if (!portion) return null
    if ('first' in portion) return { path: [], ends: [portion.first[0].at] }
    const { from, to } = portion
    const inner = line.filter((q) => q.d > from.d && q.d < to.d).map((q): LonLat => [q.lon, q.lat])
    return { path: [from.at, ...inner, to.at], ends: [from.at, to.at] }
  }, [retrace, portion, legs, shown, line])
  const partSpan = useMemo(() => {
    if (!chosenPart) return null
    const from = line.findIndex((q) => q.d >= chosenPart.from.d)
    const to = line.findIndex((q) => q.d >= chosenPart.to.d - 0.01)
    return { from: Math.max(0, from), to: to < 0 ? line.length - 1 : to }
  }, [chosenPart, line])
  // Le soleil change à peine d'un bout à l'autre d'un massif : ses heures suivent la carte au degré près.
  const [sunLon, sunLat] = view ? view.center.map(Math.round) : [6, 45]
  const sunDay = start.slice(0, 10)
  const sunHours = useMemo(() => daylight(sunDay, sunLon, sunLat), [sunDay, sunLon, sunLat])
  const sunAtMinute = Math.min(sunHours[1], Math.max(sunHours[0], sunMinute))
  // Pendant le glissement du curseur, seule l'heure affichée suit.
  const [sunTime, setSunTime] = useState<number | null>(null)
  useEffect(() => {
    if (!scenic) return setSunTime(null)
    const time = parisTime(sunDay, sunAtMinute)
    const t = setTimeout(() => setSunTime(time), sunTime === null ? 0 : 250)
    return () => clearTimeout(t)
  }, [scenic, sunDay, sunAtMinute])

  const tilt = useStable(() => {
    if (before) return (setBase(before.base), setBefore(null), setTilted(false))
    setTilted(!tilted)
    if (tilted || localStorage.getItem(TILTED)) return
    localStorage.setItem(TILTED, '1')
    setNotice(
      matchMedia('(pointer: coarse)').matches
        ? 'Vue 3D : tourne avec deux doigts, incline en les glissant ensemble vers le haut ou le bas.'
        : `Vue 3D : glisse en tenant ${TURN_KEY}, ou avec le bouton droit, pour tourner et incliner.`,
    )
  })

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
    setKept(null)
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
    setNotice(`« ${name.trim() || 'Sans nom'} » est gardé comme plan A. Trace, crée ou ouvre un autre itinéraire, puis choisis « Comparer au plan A » dans le même menu.`)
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
      setKept(null)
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
    setKept(null)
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

  const value = (v: number | null) => (stats.ready && v !== null ? `${metres(v)} m` : '–')
  const enough = points.length > 1
  /** Proposition d'où vient la trace, tant qu'on ne l'a pas modifiée. */
  const taken = proposals?.found.find((p) => p.plan.points === points)
  const lost = legs.filter((l) => l.state === 'none').length
  const loose = legs.some((l) => l.loose)
  const against = legs.flatMap((l) => l.against ?? []).reduce((sum, path) => sum + length(path), 0)
  const unchecked = legs.some((l) => l.against === null)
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
      setSlopes(SPORTS[next].snow && !dangerOn ? 0.5 : 0)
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
    setLayers(false)
    setOpen(true)
    if (id === 'trace' && !wide) {
      // Sur téléphone, le nom et l'export ne se voient que dans cet onglet, volet ouvert.
      setTab('profile')
      setSnap('half')
    }
    setTour(id)
  })
  // La première fois, puis à la première trace. Une trace déjà là sans tutoriel vu : quelqu'un qui connaît le site.
  useEffect(() => {
    if (tour || drawing || creating || picking || sending || account || layers || keys) return
    if (!enough) {
      if (!toured('start')) guideMe('start')
    } else if (stats.ready && !routing && toured('start') && !toured('trace')) guideMe('trace')
  }, [tour, drawing, creating, picking, sending, account, layers, keys, enough, stats.ready, routing, guideMe])
  /** Chaque raccourci fait ce que fait son bouton, et rien quand ce bouton n'est pas là. */
  const command = useStable((c: Command) => {
    const run: Record<Command, () => void> = {
      draw: () => !creating && !picking && (setDrawing(!drawing), setSelected(null)),
      part: () => enough && !creating && !picking && (part ? setPart(null) : startPart()),
      follow: () => drawing && setFollow(!follow),
      create: () => !drawing && (setCreating(true), setOpen(true), setSnap('full')),
      import: () => !creating && !picking && !drawing && file.current!.click(),
      export: () => enough && settled && !routing && !creating && !picking && exportFile(),
      search: () => document.querySelector<HTMLInputElement>('.search input')?.focus(),
      layers: () => setLayers(!layers),
      tilt,
      photo,
      slopes: () => (leaveScenic(), setSlopes(slopes ? 0 : 0.5), setDanger(false)),
      base: () => setBase(base === 'plan' ? 'photo' : base === 'photo' ? 'snow' : 'plan'),
      panel: () => wide && enough && !creating && !picking && setOpen(!open),
      keys: () => setKeys(true),
    }
    run[c]()
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const c = document.querySelector('dialog[open]') ? null : commandOf(e)
      if (!c) return
      // Sinon la lettre s'écrirait dans le champ de recherche qui vient de s'ouvrir.
      e.preventDefault()
      command(c)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [command])
  const message = failed ? 'Profil indisponible.' : settled ? 'Aucune altitude connue sur cette trace.' : 'Calcul du profil…'

  /** Itinéraires proposés pour ce sport, affichés ou non ; null s'il n'y en a pas. */
  const listed = sport === 'trail' ? trails : sport === 'bike' ? rides : SPORTS[sport].snow ? known : null

  const tools = !picking && (drawing || enough || history.past.length > 0 || history.future.length > 0)
  const peek = SPORTS[sport].snow ? PEEK_RISK : PEEK
  const sheet = enough || creating || picking ? snapHeight(snap === 'full' ? 'half' : snap, peek) : drawing ? HINT : listed ? START_KNOWN : START
  const left = wide && open ? width + 12 : 0
  const bottom = wide ? (strip && enough && !picking ? STRIP + 12 : 0) : sheet + (tools ? 60 : 0)
  const inset = useMemo(() => ({ left, bottom }), [left, bottom])
  const shownWeather = useSticky(forecast)
  const shownAvalanche = useSticky(avalanche)
  const bands = useMemo(
    () => (fresh?.passages ?? []).map((p) => ({ ...p, color: `var(--c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'})` })),
    [fresh],
  )
  const profile = (
    <Profile
      climbs={sport === 'bike'}
      samples={samples}
      cursor={cursor}
      message={message}
      bands={bands}
      stops={tab === 'schedule' ? decided.map((d) => d.i) : undefined}
      focus={partSpan ?? (stepAt === null ? null : parts?.[stepAt])}
      onPick={part ? (i) => {
        const spot = line[i] && spotAt(legs, line[i].d)
        if (spot) pickPart([spot])
      } : undefined}
      note={(i) => {
        const e = exposures.state === 'ok' ? exposures.value[i] : undefined
        return e?.slope == null ? '' : ` · terrain ${Math.round(e.slope)}° ${SECTORS[sector(e.aspect)]}`
      }}
    />
  )

  const tool = (label: string, Icon: LucideIcon, onClick: () => void, disabled = false) => (
    <button key={label} onClick={onClick} disabled={disabled} aria-label={label} title={label}>
      <Icon size={19} />
    </button>
  )
  const network = sport === 'bike' ? 'routes' : 'chemins'
  // En traçant : corriger, choisir le mode, terminer. Ensuite : prolonger ou transformer la trace.
  const partbar = part && (
    <div className="toolbar" role="toolbar" aria-label="Modifier une partie">
      {tool('Quitter la sélection', X, () => setPart(null))}
      <span className="told" role="status">
        {chosenPart ? `${km(chosenPart.to.d - chosenPart.from.d)} km` : portion ? 'Touche la fin de la partie' : 'Touche le début, sur la trace'}
      </span>
      {chosenPart && (
        <>
          <Menu
            label="Autres modifications de la partie"
            actions={[
              { label: `Recalculer par les ${network}`, icon: Route, run: () => editPart((p, a, b) => join(p, a, b, modeFor(sport, true, anyway))) },
              { label: 'Mettre en ligne droite', icon: Slash, run: () => editPart((p, a, b) => join(p, a, b, 'line')) },
              { label: 'Ne garder que cette partie', icon: Crop, run: () => editPart(only) },
              {
                label: 'Supprimer cette partie',
                icon: Trash2,
                run: () => editPart(trim),
                // Au milieu, la trace serait coupée en deux.
                disabled: (chosenPart.from.vertex === 0) === (chosenPart.to.vertex === points.length - 1),
              },
            ]}
          />
          <button className="draw" onClick={retracePart}>
            <PencilLine size={19} />
            Retracer
          </button>
        </>
      )}
    </div>
  )
  const toolbar = partbar || tools && (
    <div className="toolbar" role="toolbar" aria-label="Outils de tracé">
      {tool('Annuler', Undo2, undo, !history.past.length)}
      {tool('Rétablir', Redo2, redo, !history.future.length)}
      {drawing && (
        <button
          className="follow"
          aria-pressed={follow}
          onClick={() => setFollow(!follow)}
          aria-label={`Suivre les ${network}`}
          title={`Suivre les ${network}${sport === 'trail' ? ', en évitant les routes' : ''} : s'applique aux prochains points posés`}
        >
          <Route size={18} />
          <span>Suivre<span className="what"> les {network}</span></span>
        </button>
      )}
      {drawing && sport === 'bike' && follow && (
        <button
          className="follow oneway"
          aria-pressed={!anyway}
          onClick={changeAnyway}
          aria-label="Respecter les sens uniques"
          title={anyway ? 'Respecter les sens uniques, sur toute la trace' : 'Sens uniques respectés. Désactiver : la trace peut les prendre à contresens'}
        >
          <CircleMinus size={18} />
          <span>Sens uniques</span>
        </button>
      )}
      {!drawing && enough && wide && (
        <button className="follow" onClick={startPart} title="Choisir une partie de la trace, pour la retracer ou la retirer">
          <Scissors size={18} />
          <span>Modifier une partie</span>
        </button>
      )}
      {!drawing && enough && (
        <Menu
          label="Transformer la trace"
          actions={[
            // Sur téléphone, la barre n'a pas la place d'un bouton de plus.
            ...(wide ? [] : [{ label: 'Modifier une partie', icon: Scissors, run: startPart }]),
            {
              label: 'Fermer la boucle',
              icon: RotateCcwSquare,
              run: () => commit((p) => add(p, p.points[0], modeFor(sport, follow, anyway))),
              disabled: points.length < 3 || isLoop(plan),
            },
            { label: 'Aller-retour', icon: Repeat, run: () => commit(outAndBack) },
            { label: 'Inverser le sens', icon: ArrowLeftRight, run: () => commit(reverse) },
            ...(sport === 'bike' && plan.modes.some((m) => m !== 'line')
              ? [{ label: anyway ? 'Respecter les sens uniques' : 'Autoriser les contresens', icon: CircleMinus, run: changeAnyway }]
              : []),
            { label: 'Créer un autre itinéraire', icon: WandSparkles, run: () => (setCreating(true), setSnap('full')) },
            { label: planA ? 'Comparer au plan A' : 'Garder pour comparer', icon: Scale, run: compare, disabled: routing || !settled },
            { label: 'Tout effacer', icon: Eraser, run: () => (commit(() => EMPTY), setLinked(null), setKept(null), setProposals(null)) },
          ]}
        />
      )}
      {(drawing || enough) && (
        <button className="draw" autoFocus={drawing} aria-pressed={drawing} onClick={() => (setDrawing(!drawing), setSelected(null))}>
          {drawing ? <Check size={19} /> : <PencilLine size={19} />}
          {drawing ? 'Terminer' : 'Prolonger'}
        </button>
      )}
    </div>
  )

  const again = { exposures: useStable(retryExposures), weather: useStable(retryForecast), avalanche: useStable(retryAvalanche) }
  const pick = useStable((p: { from: number; to: number }, a: Analysis) => {
    if (snap === 'full') setSnap('half')
    setDrawing(false)
    setPicked({ line: a.line, from: p.from, to: p.to })
    setTarget({ points: a.samples.slice(p.from, p.to + 1).map((q): LonLat => [q.lon, q.lat]), close: true })
  })

  const summary = useMemo(() => {
    const state =
      exposures.state === 'ok' ? { exposures: exposures.value, verdicts }
      : exposures.state === 'error' ? (exposures.error instanceof TooLong ? 'too-long' : 'error')
      : 'loading'
    return summarize(samples, state, settings.method, ground.rings.filter((r) => r.grade >= 2).length, dangers(met))
  }, [samples, exposures, verdicts, settings.method, ground, met])
  // Sur ordinateur, l'onglet Vigilance donne déjà le détail juste en dessous.
  const riskLine = !snowy ? (
    SPORTS[sport].snow && stats.ready && !(wide && tab === 'hazard') && (
      <p className="risk-line">
        <span>{risky ? 'Avalanches : à vérifier la veille du départ' : 'Avalanches : hors saison à cette date et cette altitude'}</span>
      </p>
    )
  ) : !(wide && tab === 'hazard') && (
    <button
      className={`risk-line ${summary.tone}`}
      onClick={() => {
        setTab('hazard')
        if (snap === 'peek') setSnap('half')
      }}
    >
      {levels.map((l) => (
        <b key={l} className={`level l${l}`} aria-label={`Risque ${l} sur 5${settings.level === null ? '' : ', choisi à la main'}.`}>
          {l}
        </b>
      ))}
      <span>
        {summary.text}
        {settings.level !== null && ' (niveau forcé)'}
      </span>
      <ChevronRight size={18} />
    </button>
  )

  const figure = (label: string, v: string, title?: string) => (
    <div title={title}>
      <dt>{label}</dt>
      <dd>{v}</dd>
    </div>
  )
  const sports = (
    <div className="sport">
      <div role="radiogroup" aria-label="Sport">
        {(Object.keys(SPORTS) as Sport[]).map((id) => {
          const Icon = ICONS[id]
          return (
            <button key={id} type="button" role="radio" aria-checked={sport === id} onClick={() => changeSport(id)}>
              <Icon size={20} />
              {SPORTS[id].label}
            </button>
          )
        })}
      </div>
    </div>
  )
  const panel = creating ? (
    <Create
      sport={sport}
      sports={sports}
      centre={view?.center ?? null}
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
        onCreate={() => (setCreating(true), setSnap('full'))}
        onDraw={() => setDrawing(true)}
        onImport={() => file.current!.click()}
        onKnown={() => ((sport === 'trail' ? setTrails : sport === 'bike' ? setRides : setKnown)(!listed), setChoice(null))}
      />
    )
  ) : (
    <>
      <div className="head">
        <input
          className="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nouvelle sortie"
          aria-label="Nom de la trace"
        />
        <button className="icon" onClick={() => file.current!.click()} aria-label="Importer un GPX" title="Importer un GPX">
          <Upload size={18} />
        </button>
        <button
          className="icon"
          onClick={exportFile}
          disabled={!enough || !settled || routing}
          aria-label="Exporter en GPX"
          title="Exporter en GPX"
        >
          <Download size={18} />
        </button>
        {wide && (
          <button className="icon" onClick={() => setSending(true)} disabled={routing} aria-label="Envoyer sur le téléphone" title="Envoyer sur le téléphone">
            <Smartphone size={18} />
          </button>
        )}
        {wide && (
          <button className="icon" onClick={() => setOpen(false)} aria-label="Replier le panneau" title="Replier le panneau">
            <PanelLeftClose size={18} />
          </button>
        )}
      </div>
      {sports}
      <dl>
        {figure('Distance', enough ? `${km(stats.distance)} km` : '–')}
        {figure('Montée', value(stats.up))}
        {figure('Descente', value(stats.down))}
        {figure('Durée', time === null ? '–' : `≈ ${hours(time)}`, `Estimation sans pause : ${SPORTS[sport].pace}${pace ? `, × ${pace.factor.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} d'après tes sorties` : ''}`)}
      </dl>
      {proposals && taken && (
        <div className="taken">
          <Details p={taken} />
          <button className="link" onClick={() => showProposal(proposals.found, proposals.found.indexOf(taken), proposals.more, proposals.sport)}>Voir les autres propositions</button>
        </div>
      )}
      {riskLine}
      <ReportNote met={met} line={samples} onPick={(m) => (setTarget({ points: [[m.report.lon, m.report.lat]], close: true }), setReporting({ id: m.report.id }))} />
      {heard.state === 'error' && <p className="quiet-off">Signalements des utilisateurs non {lastHeard.state === 'ok' ? 'mis à jour' : 'vérifiés'}. <button className="link" onClick={retryHeard}>Réessayer</button></p>}
      <QuietNote found={crossed} line={samples} onPick={(p) => setTarget({ points: p, close: true })} />
      {quiet.state === 'error' && <p className="quiet-off">Zones sensibles pour la faune non vérifiées. <button className="link" onClick={retryQuiet}>Réessayer</button></p>}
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
      <div key={tab} className="analysis" id="analysis" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === 'stages' && trek && <Stages days={trek.days} nights={trek.nights} onNight={(n) => setTarget({ points: n.camp ? [n.at, n.camp.at] : [n.at], close: true })} />}
        {tab === 'guide' && trek?.guide && <GuideView guide={trek.guide} start={points[0]} picked={stepAt} onPick={showStep} />}
        {(tab === 'hazard' || tab === 'weather' || tab === 'schedule') && <OutingPicker outing={outing} onChange={setOuting} />}
        {tab === 'profile' && profile}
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
            loading={loading}
            avalanche={shownAvalanche}
            uncovered={uncovered}
            start={start}
            settings={settings}
            onSettings={setSettings}
            levels={levels}
            rose={rose}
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
        {tab === 'weather' && ends.high && settled && !routing && !(trek?.nights.length || overnight(trek?.guide)) && (
          <DayCompare line={samples} sport={sport} back={back} outing={outing} each={avalanche.state === 'ok' ? avalanche.value.each : NOTHING} answers={avalanche.state === 'ok' ? avalanche.value.answers : NOTHING} onPick={setOuting} />
        )}
        {tab === 'schedule' && <BackPicker back={back} start={start} onChange={setBack} />}
        {tab === 'schedule' && (timetable ? <ScheduleView paced={!!pace} plan={timetable} line={samples} stops={stops} /> : (
          <p className="empty">{!settled || routing ? 'Calcul en cours…' : stats.ready ? 'Trop long pour une seule journée : pas d\'horaire.' : 'Altitudes indisponibles : pas d\'horaire.'}</p>
        ))}
        {tab === 'schedule' && settled && !routing && (
          <DecisionList list={decided} line={samples} plan={timetable} method={settings.method.toUpperCase()} onPick={(d) => setTarget({ points: line.slice(d.i, d.passage.to + 1).map((p): LonLat => [p.lon, p.lat]), close: true })} />
        )}
        {tab === 'schedule' && settled && !routing && <button className="link" onClick={() => setContact(true)}>Prévenir un proche</button>}
        {tab === 'schedule' && <button className="link" onClick={() => setReviewing(true)}>Retour de sortie : adapter à mon rythme</button>}
      </div>
    </>
  )

  // Repères de la trace : la carte ne les montre qu'à partir de ce zoom.
  const near = !view || view.zoom >= 11.5
  const marks = !picking && (judged.length > 0 || (near && (ringed.length > 0 || walked.length > 0))) && (
    <>
      <JudgedKey judged={judged} method={settings.method} />
      {near && walked.length > 0 && <span className="mark"><i className="walk" />À pied probable</span>}
      {near && ringed.length > 0 && <span className="mark"><i className="ring" />Terrain avalancheux</span>}
    </>
  )

  const controls = useMemo(
    () => (
      <>
        <button aria-pressed={tilted} onClick={tilt} aria-label="Vue 3D" title="Vue 3D (V)">
          3D
        </button>
        <button aria-pressed={scenic} onClick={photo} aria-label="Vue photo" title="Vue photo : relief, soleil et ombres (O)">
          <Camera size={21} />
        </button>
        <button aria-expanded={layers} onClick={() => setLayers(!layers)} aria-label="Calques" title="Calques (C)">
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
    [tilted, scenic, layers, placing, tilt, photo, guideMe],
  )
  // Des fonctions qui ne changent jamais : la carte n'est redessinée que si ce qu'elle montre change.
  const onMap = {
    onPreview: useStable((i: number) => proposals && showProposal(proposals.found, i, proposals.more, proposals.sport)),
    onLook: useStable(look),
    onChoose: useStable(choose),
    onChoice: setChoice,
    onPlace: useStable((at: LonLat) => (setPlacing(false), setReporting({ at }))),
    onReport: useStable((id: string) => setReporting({ id })),
    onForget: useStable(() => setSearched(null)),
    onPastState: setPastState,
    onLayerError: useStable(() => setNotice('Itinéraires connus : une partie de la carte ne se charge pas.')),
    onReliefError: useStable(() => setNotice('Vue 3D : une partie du relief ne se charge pas, elle peut paraître plate à tort.')),
    onSnowError: useStable(() => setNotice('Images satellites : une partie ne se charge pas. Change de fond puis reviens pour réessayer.')),
    onSunError: useStable(() => setNotice('Vue photo : une partie des ombres ne se calcule pas. Une zone claire peut donc être à l\'ombre.')),
    onDangerState: setDangerState,
    onView: useStable((center: LonLat, zoom: number, bounds: Bounds) => setView({ center, zoom, bounds })),
    onReliefLoading: setReliefLoading,
    onPart: useStable((at: LonLat, reach: number) => pickPart(spotsNear(legs, at, reach))),
    onAdd: useStable((p: LonLat) => commit((all) => (retrace ? via(all, retrace.to, p, modeFor(sport, follow, anyway)) : add(all, p, modeFor(sport, follow, anyway))))),
    onInsert: useStable((i: number, p: LonLat) => (commit((all) => insert(all, i, p)), setSelected(drawing ? null : i))),
    onMove: useStable((i: number, p: LonLat) => commit((all) => move(all, i, p))),
    onLink: useStable((i: number) => {
      const mode = modeFor(sport, follow, anyway)
      if (!retrace) return commit((all) => add(all, all.points[i], mode))
      // Toucher l'autre bout de la portion termine ; retoucher le dernier passage ne fait rien.
      const [at, end, last] = [points[i], points[retrace.to], points[retrace.to - 1]]
      if (at[0] === end[0] && at[1] === end[1]) return setDrawing(false)
      if (at[0] !== last[0] || at[1] !== last[1]) commit((all) => via(all, retrace.to, at, mode))
    }),
    onRemove: useStable((i: number) => commit((all) => remove(all, i))),
    onSelect: useStable((i: number | null) => (setSelected(i), setPicked(null), setStep(null))),
    onSlopeError: useStable(() => setSlopeError(true)),
    onSlopeLoading: setSlopeLoading,
  }

  const css = { '--left': `${inset.left + 12}px`, '--bottom': `${inset.bottom}px`, '--sheet': `${sheet}px`, '--strip': `${STRIP}px` }
  return (
    <div className={`app ${wide ? 'wide' : 'narrow'}`} data-tab={tab} style={css as CSSProperties}>
      <MapView
        previews={previews}
        points={picking ? NOTHING : shown}
        legs={picking ? NOTHING : legs}
        drawing={drawing}
        parting={parting}
        portion={partShown}
        retrace={retrace}
        bare={bare || scenic}
        selected={selected}
        base={base}
        snowDay={snowDay}
        slopes={scenic ? 0 : slopes}
        danger={scenic ? null : dangerTiles}
        rings={scenic || picking ? NOTHING : ringed}
        walks={scenic || picking ? NOTHING : walked}
        keys={scenic || picking ? NOTHING : keyed}
        webcams={!scenic && cams && webcams.state === 'ok' ? webcams.value : NO_CAMS}
        caves={!scenic && holes && caves.state === 'ok' ? caves.value : NO_CAVES}
        relief={tilted}
        sun={shadows ? sunTime : null}
        shadows={shadows}
        hd={scenic}
        winter={winter}
        cursor={cursor}
        line={line}
        target={target}
        inset={inset}
        controls={controls}
        judged={scenic || picking ? NOTHING : judged}
        spots={scenic || picking ? NOTHING : spots}
        spot={scenic || picking || partShown ? -1 : spot}
        known={known && !scenic}
        traces={traces}
        past={past && !scenic}
        quiet={scenic || picking ? NOTHING : calmed}
        closed={scenic ? NOTHING : closed.paths}
        seen={scenic ? NOTHING : reported}
        reports={scenic || !told ? NO_REPORTS : allReports}
        day={start.slice(0, 10)}
        placing={placing}
        nights={(!scenic && !picking && trek?.nights) || NO_NIGHTS}
        park={scenic || picking ? undefined : trek?.guide?.marks.find((m) => m.kind === 'park')?.aside}
        choice={choice}
        parcours={scenic ? NOTHING : paths.shown}
        found={scenic ? null : searched}
        {...onMap}
      />

      <div className="top">
        <Search onPick={(p) => (setTarget({ points: [p.at] }), setSearched(p))} />
        {wide && toolbar}
      </div>
      {!wide && toolbar}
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
        {chosenPart && <p className="notice" role="status">Touche ailleurs sur la trace pour ajuster.</p>}
        {routing && <p className="notice" role="status">Calcul de l'itinéraire…</p>}
        {tilted && reliefLoading && <p className="notice" role="status">Chargement du relief…</p>}
        {notice && (
          <p className="notice" role="status">
            {notice}{' '}
            <button className="link" onClick={() => setNotice(null)}>
              Fermer
            </button>
          </p>
        )}
        {lost > 0 && (
          <p className="notice" role="status">
            {lost > 1 ? `${lost} tronçons en ligne droite` : '1 tronçon en ligne droite'} (en pointillés) :{' '}
            {sport === 'bike' ? 'aucune route ouverte' : 'aucun chemin ouvert'} au public à moins de 250 m, ou détour démesuré. Un chemin visible
            sur la carte peut être interdit (terrain militaire, propriété privée…) : vérifie avant d'y aller.
          </p>
        )}
        {against > 0 && (
          <p className="notice" role="status">
            <b>Contresens sur {Math.max(10, Math.round(against / 10) * 10).toLocaleString('fr-FR')} m</b>, en rouge sur la carte : à vélo, le code de la route l'interdit.
            Descends et marche à côté du vélo, ou{' '}
            <button className="link" onClick={changeAnyway}>respecte les sens uniques</button>.
          </p>
        )}
        {unchecked && (
          <p className="notice" role="status">
            Les sens uniques sont ignorés et les contresens n'ont pas pu être repérés partout : vérifie sur place.
          </p>
        )}
        {loose && !lost && (
          <p className="notice" role="status">
            Les pointillés rejoignent un point à l'écart du chemin, en ligne droite : rien ne dit que ça passe, ni que c'est autorisé.
          </p>
        )}
        {legs.some((l) => l.state === 'error') && (
          <p className="notice" role="status">
            Le calcul d'itinéraire ne répond pas : les pointillés sont des lignes droites.{' '}
            <button className="link" onClick={retryRoutes}>
              Réessayer
            </button>
          </p>
        )}
        {failed && (
          <p className="notice" role="status">
            Les altitudes IGN n'ont pas pu être chargées : dénivelé et profil indisponibles, et le GPX serait sans altitude.{' '}
            <button className="link" onClick={() => setRetry(retry + 1)}>
              Réessayer
            </button>
          </p>
        )}
        {stats.gaps && (
          <p className="notice" role="status">
            Altitude inconnue sur une partie de la trace : le dénivelé est incomplet.
          </p>
        )}
      </div>

      {tour && <Tour id={tour} onClose={() => setTour(null)} />}
      {keys && <ShortcutsDialog onClose={() => setKeys(false)} />}
      {account && (
        <AccountDialog
          current={enough && settled && !routing ? () => ({ ...kit(), ...tracked(), distance: stats.distance, up: stats.ready ? stats.up : null }) : null}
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
          onChanged={(text) => (setNotice(text), setTold(true), setHearing((n) => n + 1))}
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
      {layers && (
        <LayersPanel onClose={() => setLayers(false)}>
          <BaseChoice base={base} onChange={setBase} />
          {scenic && (
            <p role="status">
              Vue photo : les calques ci-dessous sont masqués.{' '}
              <button className="link" onClick={leaveScenic}>Quitter la vue photo</button>
            </p>
          )}
          {base === 'snow' && (
            <div className="snow-choice">
              <div className="passes">
                <button
                  className="icon"
                  aria-label="Image plus ancienne"
                  title="Image plus ancienne"
                  disabled={snowAt < 0 || snowAt >= days.length - 1}
                  onClick={() => setPickedDay(days[snowAt + 1].day)}
                >
                  <ChevronLeft size={18} />
                </button>
                <span role="status">
                  {snowPass ? (
                    <>
                      <b>{day(snowPass.day)}</b>
                      <br />
                      {Math.round(snowPass.clouds)} % de nuages{snowPass.cover < 0.95 && `, image partielle (${Math.round(100 * snowPass.cover)} %)`}
                    </>
                  ) : snowPasses === null ? 'Chargement…' : snowPasses === 'error' ? 'Dates indisponibles' : 'Aucune image récente'}
                </span>
                <button
                  className="icon"
                  aria-label="Image plus récente"
                  title="Image plus récente"
                  disabled={snowAt <= 0}
                  onClick={() => setPickedDay(days[snowAt - 1].day)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              {snowDay !== bestDay && (
                <button className="link" onClick={() => setPickedDay(null)}>
                  Revenir à l'image conseillée
                </button>
              )}
              <p>Neige vue par satellite, à 10 m près. Il a pu neiger ou fondre depuis. Rien ici ne renseigne sur l'épaisseur ni la stabilité.</p>
              <More>
                <p>
                  De près, les détails viennent d'une photo IGN d'été et du relief : ils ne montrent pas la neige du jour. La date conseillée
                  dépend du centre de la carte. Les nuages sont teintés en rose, mais certains peuvent échapper au tri : compare deux dates.
                  Hachures : pas d'image ce jour-là, essaie une autre date.
                </p>
              </More>
            </div>
          )}
          <Overlay
            label="Masquer les points de la trace"
            on={bare}
            onChange={(on) => {
              setHidePoints(on)
              setSelected(null)
              if (on) setDrawing(false)
            }}
          >
            <p>La trace ne se modifie plus sur la carte. Les points reviennent quand tu la prolonges.</p>
          </Overlay>
          {alpine && (
            <Overlay
              label="Risque selon le bulletin"
              on={danger}
              onChange={(on) => {
                setDanger(on)
                // Deux échelles de couleur superposées seraient illisibles.
                setSlopes(on ? 0 : 0.5)
              }}
            >
              <div className="method">
                <p role="status">
                  {settings.level !== null ? `Risque ${settings.level} forcé sur toute la carte.`
                    : centre === undefined ? 'Chargement du bulletin…'
                    : centre === null ? 'Pas de bulletin au centre de la carte. Tu peux forcer un niveau.'
                    : !('bulletin' in centre) ? `${centre.name} : bulletin indisponible. Tu peux forcer un niveau.`
                    : covers(centre.bulletin, start) !== 'yes' ? `${centre.name} : le bulletin ne couvre pas ton départ (${start.slice(8, 10)}/${start.slice(5, 7)} à ${outing.hour} h).`
                    : centreLevel(centre.name, centre.bulletin)}
                </p>
                <OutingPicker outing={outing} onChange={setOuting} />
                <MethodControls
                  settings={settings}
                  onChange={setSettings}
                  rose={centre && 'bulletin' in centre && covers(centre.bulletin, start) === 'yes' ? centre.bulletin.rose : []}
                  levels={settings.level !== null ? [settings.level] : centre && 'bulletin' in centre && covers(centre.bulletin, start) === 'yes' ? levelsOf(centre.bulletin) : []}
                />
                <p>
                  Chaque pente est comparée à la limite de la méthode, au niveau du bulletin pour son massif et son altitude. Sans couleur ne veut
                  pas dire sûr.
                </p>
                <More>
                  <p>
                    « Signalé » : pente hors limites tournée vers une orientation signalée. « Dessous » : zone qu'une avalanche partie d'une pente
                    hors limites pourrait atteindre, montrée à partir du risque 3 ; « à distance » : sous une petite pente, à plus de
                    70 m. « Forêt dense » : pente hors limites, mais où les arbres
                    retiennent la neige ; aucune avalanche n'est supposée en partir. « Inconnu » : pente raide sans bulletin valable, ou relief manquant.
                  </p>
                </More>
                <SafeDistance />
              </div>
            </Overlay>
          )}
          <Overlay label="Pentes" on={slopes > 0} onChange={(on) => (setSlopes(on ? 0.5 : 0), on && setDanger(false))}>
            <label className="opacity">
              Opacité
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={slopes}
                onChange={(e) => setSlopes(Number(e.target.value))}
                aria-label="Opacité de la carte des pentes"
              />
            </label>
            <p>Sans couleur : moins de 30° ou pas de donnée. La carte des pentes ne dit rien de l'état de la neige.</p>
          </Overlay>
          {alpine && (
            <Overlay
              label="Itinéraires d'hiver connus"
              on={known}
              onChange={(on) => {
                setKnown(on)
                setChoice(null)
                // Sinon, toucher un itinéraire poserait un point.
                if (on) setDrawing(false)
              }}
            >
              <p>Hors mode Tracer, touche un itinéraire pour le charger.</p>
            </Overlay>
          )}
          {([['Parcours de trail', 'trail', trails, setTrails, ['trail', 'path']], ['Parcours de vélo de route', 'bike', rides, setRides, ['road']]] as const).map(([label, id, on, set, kinds]) => (
            <Overlay
              key={id}
              label={label}
              on={on}
              onChange={(next) => {
                set(next)
                setChoice(null)
                // Sinon, toucher un parcours poserait un point.
                if (next) setDrawing(false)
              }}
            >
              <p role="status">
                {paths[id] === 'loading' && <b>Chargement, parfois une minute la première fois… </b>}
                {paths[id] === 'far' && <b>{id === 'trail' ? 'Zoome pour voir aussi les sentiers balisés.' : 'Zoome pour voir tous les parcours.'} </b>}
                {paths[id] === 'error' && (
                  <>
                    <b>Une partie manque, OpenStreetMap ne répond pas. </b>
                    <button className="link" onClick={paths.retry}>
                      Réessayer
                    </button>{' '}
                  </>
                )}
                {(kinds as readonly Kind[]).map((k) => (
                  <span key={k} className="path-key">
                    <i style={{ background: PATHS[k].color }} />
                    {PATHS[k].label}
                  </span>
                ))}
              </p>
              <p>Hors mode Tracer, touche un parcours pour le charger. Relevés par les contributeurs d'OpenStreetMap et des parcs : la liste n'est pas complète.</p>
            </Overlay>
          ))}
          <Overlay label="Signalements des utilisateurs" on={told} onChange={setTold}>
            <p role="status">
              {heard.state === 'loading' && <b>Chargement… </b>}
              {heard.state === 'error' && <><b>Le serveur ne répond pas. </b><button className="link" onClick={retryHeard}>Réessayer</button> </>}
              <b>Triangle brun</b> : danger, qui compte dans l'analyse des traces passant à moins de 100 m. <b>Rond gris</b> : simple information, comme un manque de
              neige. Estompé : trop ancien pour le jour de ta sortie.
            </p>
            <button className="link" onClick={() => (setLayers(false), setPlacing(true))}>Signaler un endroit</button>
            <More>
              <p>
                Écrits par les utilisateurs, sans vérification : un signalement peut être faux ou mal placé, et un endroit sans signalement n'est pas un endroit
                sûr. L'état de la neige compte 3 à 5 jours, une corniche 14, des chutes de pierres ou un passage coupé 30. Une confirmation relance ce délai.
                Masquer le calque ne change pas l'analyse.
              </p>
            </More>
          </Overlay>
          {alpine && (
            <Overlay
              label="Avalanches signalées"
              on={seen}
              onChange={(on) => {
                setSeen(on)
                if (on) setDrawing(false)
              }}
            >
              {reports.state === 'loading' && <p>Chargement…</p>}
              {reports.state === 'error' && (
                <p>
                  data-avalanche.org ne répond pas.{' '}
                  <button className="link" onClick={retryReports}>
                    Réessayer
                  </button>
                </p>
              )}
              {reports.state === 'ok' && (
                <>
                  <p>
                    <b className="recent">5 derniers jours</b>, <b className="season">6 derniers mois</b> ou plus anciennes. Beaucoup d'avalanches ne
                    sont signalées par personne.
                  </p>
                  <More>
                    <p>
                      {reports.value.avalanches.length} avalanches relevées sur data-avalanche.org depuis le {day(reports.value.since)}, à jour le{' '}
                      {day(reports.value.checked)}.
                      <br />
                      Causes d'après les récits :{' '}
                      {(Object.keys(CAUSES) as Cause[])
                        .map((c) => `${CAUSES[c].toLowerCase()} ${reported.filter((a) => cause(a.text) === c).length}`)
                        .join(', ')}
                      . Les tirs préventifs sont rarement signalés ici : pour savoir s'il y en a, demande à la station.
                    </p>
                  </More>
                </>
              )}
            </Overlay>
          )}
          {alpine && (
            <Overlay label="Zones d'avalanche connues" on={past} onChange={(on) => (setPast(on), setPastState('loading'))}>
              <p>
                {pastState === 'loading' && <b>Chargement… </b>}
                {pastState === 'error' && <b>Une partie manque, nouvel essai dans quelques secondes. </b>}
                <span className="zone">En violet</span> : une avalanche est déjà descendue jusque-là. Une zone sans couleur n'est pas une zone sûre.
              </p>
              <More>
                <p>D'après les témoignages, photos et traces au sol de la carte CLPA.</p>
              </More>
            </Overlay>
          )}
          <Overlay label="Zones sensibles pour la faune" on={calm} onChange={setCalm}>
            <p>
              {quiet.state === 'loading' && <b>Chargement… </b>}
              {quiet.state === 'error' && <><b>Biodiv'Sports ne répond pas. </b><button className="link" onClick={retryQuiet}>Réessayer</button> </>}
              <span className="calm">En vert sombre</span> : zones de quiétude et espaces réglementés le jour de ta sortie. Touche une zone pour en savoir plus.
            </p>
            <More>
              <p>D'après Biodiv'Sports (LPO et gestionnaires d'espaces naturels). Une zone absente de la carte peut quand même être protégée.</p>
            </More>
          </Overlay>
          <Overlay label="Sentiers interdits" on={barred} onChange={setBarred}>
            <p>
              {view && view.zoom < CLOSED_ZOOM ? (
                <b>Zoome pour les voir. </b>
              ) : (
                <>
                  {closed.state === 'loading' && <b>Chargement… </b>}
                  {closed.state === 'error' && <b>Données pas disponibles ici pour l'instant. </b>}
                </>
              )}
              <span className="barred">En pointillés rouges</span> : interdits à pied, même sans panneau sur place.
            </p>
            <More>
              <p>D'après OpenStreetMap, qui peut être incomplet ou en retard : un sentier sans rouge n'est pas forcément autorisé.</p>
            </More>
          </Overlay>
          <Overlay label="Grottes" on={holes} onChange={(on) => (setHoles(on), on && setDrawing(false))}>
            {caves.state === 'loading' && <p>Chargement…</p>}
            {caves.state === 'error' && (
              <p>
                La liste des grottes ne répond pas.{' '}
                <button className="link" onClick={retryCaves}>
                  Réessayer
                </button>
              </p>
            )}
            {caves.state === 'ok' && <p>Zoome pour toutes les voir, puis touche une grotte pour son nom. Entrées relevées dans OpenStreetMap : ni l'accès ni le danger ne sont vérifiés.</p>}
          </Overlay>
          <Overlay label="Webcams" on={cams} onChange={(on) => (setCams(on), on && setDrawing(false))}>
            {webcams.state === 'loading' && <p>Chargement…</p>}
            {webcams.state === 'error' && (
              <p>
                Camptocamp ne répond pas.{' '}
                <button className="link" onClick={retryWebcams}>
                  Réessayer
                </button>
              </p>
            )}
            {webcams.state === 'ok' && <p>Touche une caméra pour ouvrir l'image chez son exploitant. Liste tenue par les membres de Camptocamp, incomplète.</p>}
          </Overlay>
          <GlassSwitch />
          {wide && <button className="link show-keys" onClick={() => setKeys(true)}>Raccourcis clavier</button>}
        </LayersPanel>
      )}

      {base === 'snow' && !scenic && (
        <p className="snow-date" role="status">
          {view && view.zoom < SNOW_ZOOMS.minzoom
            ? 'Zoome pour voir la neige'
            : snowPass
              ? `Satellite, ${day(snowPass.day)}`
              : snowPasses === null
                ? 'Chargement…'
                : 'Date inconnue'}
        </p>
      )}
      {scenic && <SunBar day={sunDay} hours={sunHours} minute={sunAtMinute} image={base === 'snow' && snowPass ? `Neige vue par satellite le ${day(snowPass.day)}. ` : ''} onChange={setSunMinute} winter={base === 'snow' ? winter : null} onWinter={setWinter} shadows={shadows} onShadows={setShadows} />}
      {danger && !scenic && (
        <div className="legend" aria-label="Légende du risque">
          {view && view.zoom < DANGER_ZOOMS.minzoom - 0.5 ? (
            <span role="status">Zoome pour voir le risque</span>
          ) : (
            <>
              <span><i style={{ background: rgb(OUT) }} />Hors {settings.method.toUpperCase()}</span>
              {settings.method !== 'mrd' && <span><i style={{ background: rgb(NAMED) }} />Signalé</span>}
              <span><i style={{ background: rgb(UNDER), opacity: 0.6 }} />Dessous</span>
              <span><i style={{ background: rgb(FAR), opacity: 0.4 }} />Dessous, à distance</span>
              <span><i style={{ background: rgb(WOODED), opacity: 0.35 }} />Forêt dense</span>
              <span><i style={{ background: rgb(UNKNOWN), opacity: 0.6 }} />Inconnu</span>
              {marks}
              {dangerState === 'error' ? <span role="status">Incomplet, nouvel essai…</span> : slopeWait && <span role="status">Calcul…</span>}
            </>
          )}
        </div>
      )}
      {!scenic && !danger && !slopes && marks && <div className="legend" aria-label="Légende de la trace">{marks}</div>}
      {slopes > 0 && !scenic && (
        <div className="legend" aria-label="Légende des pentes">
          {SLOPES.map(([label, color]) => (
            <span key={label}>
              <i style={{ background: color }} />
              {label}
            </span>
          ))}
          {marks}
          <span role="status">
            {slopeWait ? 'Chargement…' : slopeError ? (
              <button className="link" onClick={() => location.reload()}>
                Pentes incomplètes, recharger
              </button>
            ) : null}
          </span>
        </div>
      )}

      {wide && enough && !picking && (strip ? (
        <section className="strip" aria-label="Profil">
          {profile}
          <button className="link" onClick={() => setStrip(false)}>
            Masquer
          </button>
        </section>
      ) : (
        <button className="show-strip" onClick={() => setStrip(true)}>
          Afficher le profil
        </button>
      ))}

      {!enough && !creating && !picking && (!wide || open) ? (
        <section className={`side short ${wide ? '' : 'sheet'}`} style={wide ? { width } : { height: sheet }}>
          {panel}
        </section>
      ) : !wide ? (
        <Sheet snap={snap} peek={peek} onSnap={setSnap}>
          {panel}
        </Sheet>
      ) : open ? (
        <section className="side" style={{ width }}>
          {panel}
          <Grip width={width} onChange={setWidth} />
        </section>
      ) : (
        <button className="icon reopen" onClick={() => setOpen(true)} aria-label="Ouvrir le panneau" title="Ouvrir le panneau">
          <PanelLeftOpen size={19} />
        </button>
      )}
    </div>
  )
}

/** Bord droit du panneau : on le tire pour l'élargir. */
function Grip({ width, onChange }: { width: number; onChange(w: number): void }) {
  const set = (w: number) => onChange(Math.round(Math.min(Math.min(720, innerWidth * 0.6), Math.max(350, w))))
  return (
    <div
      className="grip"
      role="separator"
      aria-orientation="vertical"
      aria-label="Largeur du panneau"
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && set(e.clientX - 12)}
      onDoubleClick={() => set(400)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') set(width - 20)
        if (e.key === 'ArrowRight') set(width + 20)
      }}
    />
  )
}

function Search({ onPick }: { onPick(p: Place): void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Place[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (q.trim().length < 3) return setFound(null)
    let stale = false
    const t = setTimeout(async () => {
      try {
        const r = await searchPlaces(q.trim())
        if (!stale) (setFound(r), setError(false))
      } catch {
        if (!stale) (setFound([]), setError(true))
      }
    }, 300)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q])
  const pick = (p: Place) => (onPick(p), setQ(''))
  return (
    <form
      className="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (found?.[0]) pick(found[0])
      }}
    >
      <SearchIcon size={18} />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') (setQ(''), e.currentTarget.blur())
        }}
        placeholder="Sommet, col, grotte, village…"
        aria-label="Rechercher un lieu"
      />
      {found && (
        <ul>
          {found.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => pick(p)}>
                {p.label}
              </button>
            </li>
          ))}
          {!found.length && <li className="none">{error ? 'Recherche indisponible' : 'Aucun lieu trouvé'}</li>}
        </ul>
      )}
    </form>
  )
}
