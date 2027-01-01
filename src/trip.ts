import { covers, fetchBulletin, locate, rate, riskBetween, type Answer } from './bra'
import { closedAlong, type ClosedPath } from './closed'
import { knownAt } from './clpa'
import { densify, simplify, type LonLat, type Sample } from './geo'
import type { Guide } from './guide'
import { judgedLines, passages } from './hazard'
import { pointRisks } from './odds'
import { elevations } from './ign'
import { judgeAll, type Settings } from './method'
import type { Wrong } from './oneway'
import { canStore, dropTiles, keepTiles } from './offline'
import type { Analysis } from './analysis'
import { fetchQuiet, near, type Zone } from './quiet'
import { dangers, fetchReports, meetings, withReports, type Report } from './reports'
import { avalancheSeason } from './season'
import { SPORTS, type Sport } from './sport'
import { summarize } from './summary'
import { analyse, TooLong, type Exposure } from './terrain'
import { onFoot, rings, typical } from './typical'
import { weather, windLoading, type Weather } from './weather'

/** Sortie préparée : tout ce qu'il faut sur le terrain, sans réseau. */
export type Trip = {
  name: string
  line: Sample[]
  /** Départ prévu, heure locale, AAAA-MM-JJTHH:MM. */
  start: string
  exposures: Exposure[] | null
  tooLong: boolean
  /** Points situés dans une zone d'avalanche connue ; null si elles n'ont pas pu être lues. */
  known: boolean[] | null
  /** Zones sensibles autour de la trace, toutes saisons ; null si elles n'ont pas pu être lues. */
  quiet?: Zone[] | null
  /** Sentiers interdits autour de la trace ; null s'ils n'ont pas pu être lus. */
  closed?: ClosedPath[] | null
  /** Signalements autour de la trace, et heure du relevé (ms) ; null s'ils n'ont jamais pu être lus. */
  told?: Told | null
  /** Massif de chaque point, et bulletins. */
  each: (number | null)[]
  answers: Answer[]
  weather: Weather | null
  /** Tuiles de carte qui manquent. */
  missing: number
  /** Carnet de route, si le parcours a été créé par Cairn. */
  guide?: Guide
  /** Inconnu pour un GPX importé, tant qu'il n'a pas été choisi. */
  sport?: Sport
  /** Retour au plus tard, HH:MM ; sans lui, une heure avant la nuit. */
  back?: string
  /** Contresens à vélo ; absent si les sens uniques sont respectés, ou pour un GPX. */
  wrong?: Wrong
}

/** Place d'une sortie parmi celles du même jour. */
export type Role = 'goal' | 'fallback' | 'escape'
export const ROLES: Record<Role, string> = { goal: 'Objectif', fallback: 'Repli', escape: 'Échappatoire' }
/** Sortie gardée sur le téléphone, à côté d'autres. */
export type Kept = Trip & { id: string; role: Role }
/** Chaque sortie garde sa carte, jusqu'à 150 Mo. */
export const MOST = 3

export type Told = { at: number; list: Report[] }
/** Seuls les signalements proches de la trace sont gardés, quel que soit leur âge : la date de départ peut changer. */
export async function hear(line: Sample[]): Promise<Told> {
  const all = await fetchReports()
  const [lons, lats] = [line.map((p) => p.lon), line.map((p) => p.lat)]
  const edge = (v: number[]) => v.reduce(([a, b], x) => [Math.min(a, x), Math.max(b, x)], [Infinity, -Infinity])
  const [[w, e], [s, n]] = [edge(lons), edge(lats)]
  const pad = 0.02
  return { at: Date.now(), list: all.filter((r) => r.lon > w - pad && r.lon < e + pad && r.lat > s - pad && r.lat < n + pad) }
}

type Source = { name: string; points: LonLat[]; guide?: Guide; sport?: Sport; back?: string; wrong?: Wrong } | Trip
const attempts = (signal: AbortSignal) => async <T>(run: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await run()
  } catch (e) {
    signal.throwIfAborted()
    console.error(e)
    return fallback
  }
}

/**
 * Prépare une sortie, ou met à jour une ancienne, et la garde sur le téléphone avec sa carte. `others` : traces des autres
 * sorties gardées, dont la carte doit rester.
 */
export async function prepare(from: Source | Kept, role: Role, start: string, others: Sample[][], signal: AbortSignal, onStep: (text: string) => void): Promise<Kept> {
  const id = 'id' in from ? from.id : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  const trip: Kept = { ...(await gather(from, start, signal, onStep)), id, role }
  onStep('Carte…')
  trip.missing = await attempts(signal)(() => keepTiles(trip.line, others, signal, (done, all) => onStep(`Carte : ${Math.floor((done / all) * 100)} %`)), 1)
  await save(trip)
  return trip
}

/**
 * Tout ce qu'il faut pour juger une sortie, carte non comprise. Seule la lecture de la trace peut tout arrêter : le reste est
 * facultatif, et ce qui manque est signalé. Une mise à jour ratée garde l'ancien bulletin, avec sa date.
 */
export async function gather(from: Source, start: string, signal: AbortSignal, onStep: (text: string) => void): Promise<Trip> {
  const old = 'line' in from ? from : null
  const attempt = attempts(signal)
  // Les contresens sont en mètres le long des points reçus, déjà allégés : on ne les allège pas une seconde fois.
  const bare: Sample[] = 'line' in from ? from.line : densify(from.wrong ? from.points : simplify(from.points)).map((p) => ({ ...p, ele: null }))

  onStep('Altitudes…')
  const line = bare.some((p) => p.ele !== null)
    ? bare
    : await attempt(async () => (await elevations(bare, signal)).map((ele, i) => ({ ...bare[i], ele })), bare)

  onStep('Relief autour de la trace…')
  let tooLong = false
  const exposures =
    old?.exposures ??
    (await attempt(
      () => analyse(line, signal).catch((e) => {
        tooLong = e instanceof TooLong
        throw e
      }),
      null,
    ))
  const known = old?.known ?? (await attempt<boolean[] | null>(() => knownAt(line), null))

  const quiet = await attempt<Zone[] | null>(async () => near(line, await fetchQuiet()), old?.quiet ?? null)

  const closed = await attempt<ClosedPath[] | null>(() => closedAlong(line), old?.closed ?? null)

  const told = await attempt<Told | null>(() => hear(line), old?.told ?? null)

  onStep('Bulletin avalanche et météo…')
  const { each, massifs } = await locate(line)
  const fetched = await Promise.all(massifs.map((m) => fetchBulletin(m, signal)))
  const answers = fetched.map((a) => ('bulletin' in a ? a : (old?.answers.find((o) => o.id === a.id && 'bulletin' in o) ?? a)))
  const high = line.reduce((a, b) => ((b.ele ?? -Infinity) > (a.ele ?? -Infinity) ? b : a))
  const low = line.reduce((a, b) => ((b.ele ?? Infinity) < (a.ele ?? Infinity) ? b : a))
  const place = (p: Sample) => ({ lon: p.lon, lat: p.lat, ele: p.ele! })
  const forecast = high.ele === null ? null : await attempt<Weather | null>(() => weather(place(low), place(high)), old?.weather ?? null)

  return { name: from.name, line, start, exposures, tooLong, known, quiet, closed, told, each, answers, weather: forecast, missing: 0, guide: from.guide, sport: from.sport, back: from.back, wrong: from.wrong }
}

const STORE = 'cairn-trip'
/** Avant, une seule sortie était gardée. */
const OLD = '/sortie.json'
const DIR = '/sorties/'
export async function save(trip: Kept) {
  if (!canStore()) return
  await (await caches.open(STORE)).put(`${DIR}${trip.id}.json`, new Response(JSON.stringify(trip)))
  // Demande au navigateur de ne pas faire le ménage tout seul.
  void navigator.storage?.persist?.()
}
export async function loadAll(): Promise<Kept[]> {
  if (!canStore()) return []
  const cache = await caches.open(STORE)
  const old = await cache.match(OLD)
  if (old) {
    await save({ ...((await old.json()) as Trip), id: 'ancienne', role: 'goal' })
    await cache.delete(OLD)
  }
  const files = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith(DIR))
  const all = await Promise.all(
    files.map(async (f): Promise<Kept | null> => {
      try {
        return await (await cache.match(f))!.json()
      } catch (e) {
        // Une sortie illisible ne doit pas cacher les autres.
        console.error(e)
        return null
      }
    }),
  )
  return ordered(all.filter((t) => t !== null))
}
/** Efface une sortie, et la partie de carte dont les autres n'ont pas besoin. */
export async function forget(id: string, others: Sample[][]) {
  if (!canStore()) return
  await (await caches.open(STORE)).delete(`${DIR}${id}.json`)
  await dropTiles(others)
}

const dayOf = (t: Pick<Trip, 'start'>) => t.start.slice(0, 10)
export const sameDay = (a: Pick<Trip, 'start'>, b: Pick<Trip, 'start'>) => dayOf(a) === dayOf(b)
const RANK = Object.keys(ROLES)
/** Par jour, l'objectif d'abord. */
export const ordered = <T extends Pick<Kept, 'id' | 'role' | 'start'>>(all: T[]): T[] =>
  [...all].sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || RANK.indexOf(a.role) - RANK.indexOf(b.role) || a.id.localeCompare(b.id))
/** Sortie à montrer à l'ouverture : la dernière regardée, sauf si une autre est prévue aujourd'hui. */
export function opening<T extends Pick<Kept, 'id' | 'role' | 'start'>>(all: T[], last: string | null, today: string): T | undefined {
  const known = all.find((t) => t.id === last)
  if (known && dayOf(known) === today) return known
  return all.find((t) => dayOf(t) === today) ?? known ?? all.find((t) => dayOf(t) > today) ?? all[0]
}

/** Faut-il parler d'avalanches pour ce sport ? Oui tant qu'il est inconnu. */
export const alpine = ({ sport }: Pick<Trip, 'sport'>) => !sport || SPORTS[sport].snow
/** Hors saison, ou en course et à vélo, ni verdict ni passage à surveiller. */
export const inSeason = ({ line, start, sport }: Pick<Trip, 'line' | 'start' | 'sport'>) =>
  alpine({ sport }) && avalancheSeason(start, line.reduce<number | null>((a, p) => (p.ele === null ? a : Math.max(a ?? -Infinity, p.ele)), null))

/** Jugement de la trace d'après les données gardées : se refait sans réseau quand la méthode change. */
export function assess(trip: Trip, settings: Settings) {
  const { line, exposures, known, start, each, answers } = trip
  const bulletins = new Map(answers.flatMap((a) => ('bulletin' in a && covers(a.bulletin, start) === 'yes' ? [[a.id, a.bulletin] as const] : [])))
  const at = trip.weather?.time.indexOf(start) ?? -1
  const loading = trip.weather && at >= 0 ? windLoading(trip.weather, at) : null
  const rose = [...new Set([...bulletins.values()].flatMap((b) => b.rose))].sort()
  const all = line.map((p, i) => {
    const b = bulletins.get(each[i] ?? -1)
    return settings.level ?? (b ? riskBetween(b, p.ele, p.ele) : null)
  })
  const levels = [...new Set(all)].filter((l) => l !== null).sort()
  const met = meetings(line, trip.told?.list ?? [], start)
  if (!inSeason(trip))
    return {
      analysis: exposures && { line, samples: line, exposures, passages: [], ratings: null, verdicts: null, risks: null, rings: [], walks: [], zones: known !== null } as Analysis | null,
      loading, rose: [], levels: [], judged: [], met,
      summary: { tone: 'neutral' as const, text: 'Avalanches : hors saison à cette date et cette altitude' },
    }
  let analysis: Analysis | null = null
  if (exposures) {
    const found = passages(line, exposures, loading?.sectors ?? [])
    const grades = exposures.map((e, i) => typical(e, known?.[i] ?? false))
    analysis = {
      line, samples: line, exposures, passages: found,
      ratings: found.map((p) => rate(p, line, exposures, each, bulletins)),
      verdicts: withReports(judgeAll(line, exposures, each, bulletins, settings), met),
      risks: pointRisks(line, exposures, each, bulletins, settings),
      rings: rings(line, grades, exposures.map((e) => e.slope ?? 0)),
      walks: onFoot(line, exposures),
      zones: known !== null,
    }
  }
  const summary = summarize(
    line,
    analysis ? { exposures: analysis.exposures, verdicts: analysis.verdicts } : trip.tooLong ? 'too-long' : 'error',
    settings.method,
    analysis?.rings.filter((r) => r.grade >= 2).length,
    dangers(met),
  )
  return {
    analysis, loading, rose, levels, summary, met,
    judged: analysis ? judgedLines(line, analysis.verdicts!) : [],
  }
}

const local = (t: string) => new Date(`${t.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
/** Ce qui rend l'analyse périmée à `now` (heure locale, AAAA-MM-JJTHH:MM) ; null si rien. */
export function outdated({ answers, start }: Pick<Trip, 'answers' | 'start'>, now: string): string | null {
  const bulletins = answers.flatMap((a) => ('bulletin' in a ? [a.bulletin] : []))
  const over = bulletins.find((b) => now > b.until)
  if (over) return `Bulletin périmé depuis ${local(over.until)} à ${Number(over.until.slice(11, 13))} h.`
  if (bulletins.some((b) => covers(b, start) !== 'yes')) return `Le bulletin ne couvre pas ton départ de ${local(start)}.`
  if (now.slice(0, 10) > start.slice(0, 10)) return `Analyse faite pour ${local(start)}.`
  return null
}
