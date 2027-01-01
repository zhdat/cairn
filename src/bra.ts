import type { LonLat, Sample } from './geo'
import type { Passage } from './hazard'
import type { Exposure } from './terrain'

export type Risk = { level: number; later: number | null }
export type Bulletin = {
  massif: string
  /** Heures locales, format AAAA-MM-JJTHH:MM:SS. */
  issued: string
  until: string
  amended: boolean
  /** Une valeur, ou deux si le risque varie. `null` : risque non chiffré. */
  risks: Risk[] | null
  /** Limite entre risks[0] (en dessous) et risks[1] (au-dessus). null : séparation non altitudinale. */
  altitude: number | null
  /** Orientations les plus dangereuses, dans l'ordre de SECTORS. */
  rose: number[]
  roseNote: string
  comment: string
  warning: string
  summary: string
  stability: string
  quality: string
  /** Situations avalancheuses typiques, la principale d'abord (clés de PROBLEMS). Absent des sorties gardées par une ancienne version. */
  problems?: number[]
  /** Phrases du bulletin qui parlent de déclenchement à distance. */
  remote?: string[]
  next: { day: string; level: number | null; text: string }
}

/** Codes SAT de Météo-France, dans l'ordre de son guide avalanche ; 6 = aucune situation prédominante. */
export const PROBLEMS: Record<number, string> = {
  1: 'Neige fraîche', 2: 'Neige ventée', 3: 'Couche fragile persistante', 4: 'Neige humide', 5: 'Avalanches de fond',
}
export const PERSISTENT = 3

/**
 * Phrases sur le déclenchement à distance : le bulletin n'a pas de champ pour cela. Elles sont citées telles quelles, même négatives
 * (« peu probable à distance »), sans en tirer de conclusion.
 */
export function remoteIn(text: string): string[] {
  const found = text.split(/(?<=[.!?])\s+|\n+/).filter((s) => /(^|[^\p{L}])à distance(?! (?:de|des|du|d['’]))(?!\p{L})/iu.test(s))
  return [...new Set(found.map((s) => s.replace(/^[\s*=>•-]+/, '').trim()))]
}
/** Une phrase au moins annonce la possibilité, sans la nier. */
export const remotePossible = (b: Bulletin) =>
  (b.remote ?? []).some((s) => !/(^|[^\p{L}])(pas|aucun|sans|improbables?|exclus?|peu (?:probable|possible)s?)([^\p{L}]|$)/iu.test(s))

const ROSE = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export const LEVELS = ['', 'faible', 'limité', 'marqué', 'fort', 'très fort']

export function parseBulletin(xml: string): Bulletin {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  const risk = doc.querySelector('CARTOUCHERISQUE > RISQUE')
  if (root.tagName !== 'BULLETINS_NEIGE_AVALANCHE' || !risk) throw new Error('Bulletin avalanche illisible')
  const attr = (n: string) => risk.getAttribute(n)?.trim() ?? ''
  const level = (n: string) => (/^[1-5]$/.test(attr(n)) ? Number(attr(n)) : null)
  const text = (s: string) => doc.querySelector(s)?.textContent?.trim() ?? ''
  const pair = (i: 1 | 2): Risk | null => {
    const l = level(`RISQUE${i}`)
    return l === null ? null : { level: l, later: level(`EVOLURISQUE${i}`) }
  }
  const [a, b] = [pair(1), pair(2)]
  const slope = doc.querySelector('CARTOUCHERISQUE > PENTE')
  const types = doc.querySelector('STABILITE > SitAvalTyp')
  return {
    massif: root.getAttribute('MASSIF') ?? '',
    issued: root.getAttribute('DATEBULLETIN') ?? '',
    until: root.getAttribute('DATEVALIDITE') || (root.getAttribute('DATEECHEANCE') ?? ''),
    amended: root.getAttribute('AMENDEMENT') === 'true',
    risks: a ? (b ? [a, b] : [a]) : null,
    altitude: b && attr('LOC1').startsWith('<') && /^\d+$/.test(attr('ALTITUDE')) ? Number(attr('ALTITUDE')) : null,
    rose: ROSE.flatMap((s, i) => (slope?.getAttribute(s) === 'true' ? [i] : [])),
    roseNote: slope?.getAttribute('COMMENTAIRE')?.trim() ?? '',
    comment: attr('COMMENTAIRE'),
    warning: text('CARTOUCHERISQUE > AVIS'),
    summary: text('CARTOUCHERISQUE > RESUME'),
    stability: text('STABILITE > TEXTE'),
    quality: text('QUALITE > TEXTE'),
    problems: ['SAT1', 'SAT2'].map((n) => Number(types?.getAttribute(n))).filter((n) => n in PROBLEMS),
    remote: remoteIn([text('CARTOUCHERISQUE > RESUME'), text('STABILITE > TEXTE')].join('\n')),
    next: { day: attr('DATE_RISQUE_J2').slice(0, 10), level: level('RISQUEMAXIJ2'), text: text('CommentaireRisqueJ2') },
  }
}

export type Reason = 'key-missing' | 'key-expired' | 'key-refused' | 'none' | 'upstream'
export type Answer = { id: number; name: string } & ({ bulletin: Bulletin } | { reason: Reason })

export async function fetchBulletin(m: { id: number; name: string }, signal: AbortSignal): Promise<Answer> {
  const { id, name } = m
  try {
    const res = await fetch(`/api/bra/${id}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) })
    if (res.ok) return { id, name, bulletin: parseBulletin(await res.text()) }
    return { id, name, reason: (await res.json()).reason ?? 'upstream' }
  } catch (e) {
    signal.throwIfAborted()
    console.error(e)
    return { id, name, reason: 'upstream' }
  }
}

/** Le bulletin concerne-t-il ce départ (AAAA-MM-JJTHH:MM, heure locale) ? */
export function covers(b: Bulletin, start: string): 'yes' | 'too-late' | 'too-early' {
  if (!b.until || start > b.until) return 'too-late'
  return start >= b.issued || start.slice(0, 10) === b.until.slice(0, 10) ? 'yes' : 'too-early'
}

/** Risque le plus élevé entre deux altitudes, avant puis après l'évolution annoncée. Dans le doute, le plus élevé du massif. */
export function levelsBetween(b: Bulletin, low: number | null, high: number | null): { now: number; later: number } | null {
  if (!b.risks) return null
  const kept = b.risks.filter((_, i) => {
    if (b.altitude === null || low === null || high === null) return true
    return i === 0 ? low < b.altitude : high >= b.altitude
  })
  const now = Math.max(...kept.map((r) => r.level))
  return { now, later: Math.max(now, ...kept.map((r) => r.later ?? 0)) }
}
/** Risque le plus élevé, évolution comprise. */
export const riskBetween = (b: Bulletin, low: number | null, high: number | null): number | null => levelsBetween(b, low, high)?.later ?? null

export type Rating = {
  level: number | null
  /** Une orientation en cause figure dans la rose du bulletin. */
  named: boolean
  /** Au moins un point sans bulletin applicable. */
  missing: boolean
  /** Le bulletin signale une couche fragile persistante. */
  weak: boolean
  /** Le bulletin parle de déclenchements possibles à distance. */
  remote: boolean
}

export function rate(
  p: Passage, samples: Sample[], exposures: Exposure[], massifs: (number | null)[], bulletins: Map<number, Bulletin>,
): Rating {
  const r: Rating = { level: null, named: false, missing: false, weak: false, remote: false }
  for (let i = p.from; i <= p.to; i++) {
    const b = bulletins.get(massifs[i] ?? -1)
    const z = samples[i].ele
    // Une avalanche venue d'au-dessus part plus haut que la trace.
    const level = b ? riskBetween(b, z, z === null ? null : Math.max(z, exposures[i].top ?? z)) : null
    if (!b || level === null) {
      r.missing = true
      continue
    }
    r.level = Math.max(r.level ?? 0, level)
    r.weak ||= b.problems?.includes(PERSISTENT) ?? false
    r.remote ||= remotePossible(b)
    if (b.rose.some((s) => p.aspects.includes(s) || (exposures[i].above >> s) & 1)) r.named = true
  }
  return r
}

export type Massif = { id: number; name: string; polygons: LonLat[][][] }

export const inside = ([x, y]: LonLat, ring: LonLat[]) => {
  let odd = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[xi, yi], [xj, yj]] = [ring[i], ring[j]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd
  }
  return odd
}

/** Massif de chaque point (contours officiels Météo-France) ; null hors des massifs suivis. */
export async function locate(points: { lon: number; lat: number }[]): Promise<{
  each: (number | null)[]
  massifs: { id: number; name: string }[]
}> {
  const all = (await import('./massifs.json')).default as unknown as Massif[]
  const has = (m: Massif, p: LonLat) => m.polygons.some(([outer, ...holes]) => inside(p, outer) && !holes.some((h) => inside(p, h)))
  let last: Massif | undefined
  const found = new Map<number, string>()
  const each = points.map(({ lon, lat }) => {
    const p: LonLat = [lon, lat]
    if (!last || !has(last, p)) last = all.find((m) => has(m, p))
    if (last) found.set(last.id, last.name)
    return last?.id ?? null
  })
  return { each, massifs: [...found].map(([id, name]) => ({ id, name })) }
}
