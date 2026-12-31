import { gunzipSync } from 'node:zlib'
import type { Reply } from './bra.ts'

/** Lieux de montagne d'OpenStreetMap : cols, sommets, points de vue et grottes. Beaucoup manquent à la recherche de l'IGN, comme le Pas de la Demi-Lune. */

export type LieuKind = 'pass' | 'summit' | 'cave' | 'view' | 'rock'
export type Lieu = {
  id: number
  kind: LieuKind
  /** Vide pour une grotte sans nom ; les autres en ont toujours un. */
  name: string
  at: [number, number]
  ele?: number
  /** Accès interdit ou privé. */
  closed?: true
}
/** `where` : commune et département, vide si inconnus. */
export type Match = Lieu & { where: string; /** Ressemblance avec la demande, de 0 à 1. */ score: number }

type Node = { type?: string; id: number; lon?: number; lat?: number; tags?: Record<string, string> }
export const LIEUX_QUERY =
  'area["ISO3166-1"="FR"][admin_level=2]->.a;(node(area.a)[natural~"^(saddle|peak|volcano|arch|rock|stone)$"][name];node(area.a)[mountain_pass=yes][name];' +
  'node(area.a)[tourism=viewpoint][name];node(area.a)[natural=cave_entrance];);out;'

const KINDS: Record<string, LieuKind> = { saddle: 'pass', peak: 'summit', volcano: 'summit', cave_entrance: 'cave', arch: 'rock', rock: 'rock', stone: 'rock' }
export function toLieux(nodes: Node[]): Lieu[] {
  return nodes.flatMap(({ id, lon, lat, tags: t = {} }): Lieu[] => {
    const kind = KINDS[t.natural ?? ''] ?? (t.mountain_pass === 'yes' ? 'pass' : t.tourism === 'viewpoint' ? 'view' : null)
    if (!kind || lon === undefined || lat === undefined || (!t.name && kind !== 'cave')) return []
    const ele = Math.round(parseFloat((t.ele ?? '').replace(',', '.')))
    return [{
      id, kind, name: t.name ?? '', at: [Math.round(lon * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5],
      ...(Number.isFinite(ele) && { ele }), ...(/^(no|private)$/.test(t.access ?? '') && { closed: true as const }),
    }]
  })
}

const SMALL = new Set(['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'et', 'a', 'au', 'aux'])
/** Mots qui comptent, sans accent, tiret ni article : « Pas de la Demi-Lune » donne pas, demi, lune. */
export function words(text: string): string[] {
  const all = text.toLowerCase().replaceAll('œ', 'oe').normalize('NFD').replace(/\p{M}/gu, '').split(/[^a-z0-9]+/).filter(Boolean)
  const kept = all.filter((w) => !SMALL.has(w))
  return kept.length ? kept : all
}
/** 1 si tous les mots sont là et rien d'autre ; 0 s'il en manque un. Un mot en cours de frappe suffit. */
export function likeness(asked: string[], name: string[]): number {
  const left = [...name]
  let letters = 0
  for (const w of asked) {
    const same = left.indexOf(w)
    const i = same < 0 ? left.findIndex((n) => n.startsWith(w)) : same
    if (i < 0) return 0
    letters += w.length
    left.splice(i, 1)
  }
  return letters / name.join('').length
}

const ORDER: LieuKind[] = ['pass', 'summit', 'cave', 'view', 'rock']
const near = (a: Lieu, b: Lieu) => Math.hypot((a.at[0] - b.at[0]) * Math.cos((a.at[1] * Math.PI) / 180), a.at[1] - b.at[1]) * 111_320 < 500
export function search(all: { lieu: Lieu; words: string[] }[], q: string, most = 4): (Lieu & { score: number })[] {
  const asked = words(q)
  if (!asked.length) return []
  const found = all
    .map(({ lieu, words }) => ({ ...lieu, score: likeness(asked, words) }))
    .filter((l) => l.score > 0)
    .sort((a, b) => b.score - a.score || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))
  const kept: typeof found = []
  for (const l of found) {
    if (kept.length >= most) break
    // Un col est souvent aussi noté comme point de vue.
    if (!kept.some((k) => near(k, l) && words(k.name).join() === words(l.name).join())) kept.push(l)
  }
  return kept
}

/** `load` : la liste nationale, telle que `parcours` la garde sur disque. */
export function lieux(load: () => Promise<Reply>): (id: string) => Promise<Reply> {
  let ready: { at: number; list: Promise<{ lieu: Lieu; words: string[] }[]> } | null = null
  const list = () => {
    if (ready && Date.now() - ready.at < 6 * 3600_000) return ready.list
    const next = load().then((r) => {
      if (r.status !== 200) throw new Error(`HTTP ${r.status}`)
      return (JSON.parse(gunzipSync(r.body as Buffer).toString()) as Lieu[]).map((lieu) => ({ lieu, words: words(lieu.name) }))
    })
    const mine = { at: Date.now(), list: next }
    next.catch(() => ready === mine && (ready = null))
    return (ready = mine).list
  }
  const towns = new Map<number, string>()
  /** Commune, pour distinguer les homonymes. Sans réponse rapide, on s'en passe. */
  const where = async ({ id, at }: Lieu): Promise<string> => {
    const known = towns.get(id)
    if (known !== undefined) return known
    try {
      const res = await fetch(`https://geo.api.gouv.fr/communes?lon=${at[0]}&lat=${at[1]}&fields=nom,codeDepartement`, { signal: AbortSignal.timeout(1500) })
      if (!res.ok) return ''
      const [town] = (await res.json()) as { nom: string; codeDepartement: string }[]
      const text = town ? `${town.nom}, ${town.codeDepartement}` : ''
      towns.set(id, text)
      return text
    } catch {
      return ''
    }
  }
  const json = (status: number, value: unknown): Reply => ({ status, type: 'application/json', body: JSON.stringify(value) })
  return async (id) => {
    const asked = /^cherche\/([^/]{1,300})$/.exec(id)
    if (!asked && id !== 'grottes') return json(400, { reason: 'id' })
    try {
      const all = await list()
      if (!asked) return json(200, all.filter((x) => x.lieu.kind === 'cave').map((x) => x.lieu))
      const found = search(all, decodeURIComponent(asked[1]))
      return json(200, await Promise.all(found.map(async (l): Promise<Match> => ({ ...l, where: await where(l) }))))
    } catch (e) {
      if (e instanceof URIError) return json(400, { reason: 'id' })
      console.warn(`Lieux : ${e instanceof Error ? e.message : e}`)
      return json(502, { reason: 'upstream' })
    }
  }
}
