import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Reply } from './bra.ts'

/** Flux public proposé par data-avalanche.org : les 20 dernières avalanches saisies. */
const FEED = 'https://www.data-avalanche.org/feed'
const FRESH = 60 * 60_000
/** Après un échec, on n'insiste pas à chaque visite. */
const RETRY = 5 * 60_000

export type Avalanche = {
  id: string
  /** Jour de l'avalanche, heure de Paris (AAAA-MM-JJ). */
  date: string
  place: string
  lat: number
  lon: number
  /** N, NE, E… ou chaîne vide. */
  aspect: string
  start: number | null
  stop: number | null
  text: string
}
/** `since` : début des relevés ; `checked` : dernier relevé réussi (ISO). */
export type Store = { since: string; checked: string; avalanches: Avalanche[] }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, name) => {
    const code = hex ? parseInt(hex, 16) : dec ? Number(dec) : 0
    return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : '') : (ENTITIES[name] ?? all)
  })

export function parseFeed(xml: string): Avalanche[] {
  if (!/<feed[\s>]/.test(xml)) throw new Error('flux illisible')
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry]) => {
    const tag = (n: string) => decode(entry.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`))?.[1] ?? '').trim()
    const num = (n: string) => (/^-?\d+(\.\d+)?$/.test(tag(n)) ? Number(tag(n)) : null)
    const id = entry.match(/href="[^"]*\/avalanche\/(\d+)"/)?.[1]
    const [lat, lon] = [num('geo:lat'), num('geo:long')]
    const when = new Date(tag('avalanche:date_event'))
    if (!id || lat === null || lon === null || Number.isNaN(when.getTime())) return []
    return [{
      id, lat, lon,
      date: when.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
      place: tag('title').replace(/^Avalanche le [\d/]+ : /, ''),
      aspect: tag('avalanche:orientation'),
      start: num('avalanche:altitude_start'),
      stop: num('avalanche:altitude_stop'),
      text: tag('summary').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    }]
  })
}

function load(file: string): Store | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (e) {
    // Un fichier abîmé n'est jamais écrasé : seul un fichier absent fait repartir de zéro.
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
}

/** Relève le flux au plus une fois par heure et garde tout ce qui a été vu dans `file`. */
export function history(file: string): () => Promise<Reply> {
  let next = 0
  let running: Promise<void> | null = null
  const collect = async () => {
    next = Date.now() + RETRY
    try {
      const res = await fetch(FEED, { signal: AbortSignal.timeout(12_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const found = parseFeed(await res.text())
      const old = load(file)
      const now = new Date().toISOString()
      // Une avalanche corrigée sur le site remplace sa version précédente.
      const all = new Map([...(old?.avalanches ?? []), ...found].map((a) => [a.id, a]))
      const avalanches = [...all.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(`${file}.tmp`, JSON.stringify({ since: old?.since ?? now, checked: now, avalanches } satisfies Store))
      renameSync(`${file}.tmp`, file)
      next = Date.now() + FRESH
    } catch (e) {
      console.warn(`Avalanches : ${e instanceof Error ? e.message : e}`)
    }
  }
  return async () => {
    if (Date.now() >= next) running ??= collect().finally(() => (running = null))
    await running
    try {
      const store = load(file)
      if (store) return { status: 200, type: 'application/json', body: JSON.stringify(store) }
    } catch (e) {
      console.warn(`Avalanches : ${e instanceof Error ? e.message : e}`)
    }
    return { status: 502, type: 'application/json', body: '{"reason":"upstream"}' }
  }
}
