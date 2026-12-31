import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Reply } from './bra.ts'
import { cheminsQuery, toCell, type Cell, type Element } from './chemins.ts'
import { LIEUX_QUERY, toLieux, type Lieu } from './lieux.ts'
import { installedCell, installedClosed } from './sentiers.ts'

/**
 * Parcours de trail, sentiers balisés et circuits de vélo de route : relations `route` d'OpenStreetMap, demandées à Overpass, et
 * circuits publiés par des parcs et départements avec Geotrek. Gardés un mois sur disque.
 */
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']
/** Geotrek : pratiques retenues, par numéro. `road` : vélo de route ; VTT et gravel sont laissés de côté. */
export const GEOTREK: { api: string; by: string; practices: Record<number, Kind> }[] = [
  { api: 'https://geotrek-admin.ecrins-parcnational.fr/api/v2', by: 'Parc national des Écrins', practices: { 8: 'trail', 14: 'road' } },
  { api: 'https://geotrek-admin.cevennes-parcnational.net/api/v2', by: 'Parc national des Cévennes', practices: { 5: 'trail', 8: 'road' } },
  { api: 'https://admin.cheminsdesparcs.fr/api/v2', by: 'Chemins des parcs', practices: { 2: 'road' } },
  { api: 'https://admin48.openig.org/api/v2', by: 'Lozère', practices: { 5: 'trail', 2: 'road' } },
  { api: 'https://admin-rando.loire-atlantique.fr/api/v2', by: 'Loire-Atlantique', practices: { 2: 'road' } },
]
const FRESH = 30 * 86400_000
/** Carrés d'un demi-degré, numérotés depuis (0°, 0°). */
export const PER_DEGREE = 2
/** Au-delà, mieux vaut refuser que faire attendre des minutes. */
const LINE_UP = 40

type Point = [number, number]
/** `path` : sentier de randonnée balisé, bon pour courir sans être un parcours de trail. */
export type Kind = 'trail' | 'path' | 'road'
export type Parcours = {
  /** `r123` : OpenStreetMap ; `g0-123` : Geotrek, première source. */
  id: string
  name: string
  kind: Kind
  /** Longueur annoncée (km) ; null si OpenStreetMap ne la donne pas. */
  km: number | null
  /** Organisme qui balise le parcours, vide si inconnu. */
  by: string
  lines: Point[][]
}
/** Un parcours prêt à charger. `partial` : des morceaux manquent ou ne se rejoignent pas. */
export type Whole = { name: string; points: Point[]; partial: boolean }

type Member = { type: string; role?: string; geometry?: ({ lon: number; lat: number } | null)[] }
export type Relation = { id: number; tags?: Record<string, string>; members?: Member[] }

const KINDS: Record<string, Kind> = { running: 'trail', bicycle: 'road', hiking: 'path', foot: 'path' }
const same = (a: Point, b: Point) => a[0] === b[0] && a[1] === b[1]
/** Distance approchée en mètres : suffisante à cette échelle. */
const gap = (a: Point, b: Point) => Math.hypot((a[0] - b[0]) * Math.cos((a[1] * Math.PI) / 180), a[1] - b[1]) * 111_320
const size = (p: Point[]) => p.reduce((sum, q, i) => (i ? sum + gap(p[i - 1], q) : 0), 0)

/** Tronçons de la relation, coupés là où le carré demandé s'arrête. */
function pieces(r: Relation): Point[][] {
  const out: Point[][] = []
  for (const m of r.members ?? []) {
    // Variantes, accès et raccourcis : le parcours principal s'en passe.
    if (m.type !== 'way' || /alternat|excursion|approach|connection|variant|shortcut|link/i.test(m.role ?? '')) continue
    let run: Point[] = []
    for (const p of [...(m.geometry ?? []), null]) {
      if (p) run.push([p.lon, p.lat])
      else {
        if (run.length > 1) out.push(run)
        run = []
      }
    }
  }
  return out
}

/** Met bout à bout les tronçons qui se suivent dans la liste, puis ceux qui se touchent. */
export function chain(parts: Point[][]): Point[][] {
  const out: Point[][] = []
  parts.forEach((part, k) => {
    let path = out.at(-1)
    if (path) {
      // Premier tronçon d'une suite : c'est le suivant qui dit dans quel sens il se parcourt.
      const alone = path === parts[k - 1]
      if (alone && !same(path.at(-1)!, part[0]) && !same(path.at(-1)!, part.at(-1)!) && (same(path[0], part[0]) || same(path[0], part.at(-1)!)))
        out[out.length - 1] = path = path.toReversed()
      const next = same(path.at(-1)!, part[0]) ? part : same(path.at(-1)!, part.at(-1)!) ? part.toReversed() : null
      if (next) {
        out[out.length - 1] = [...path, ...next.slice(1)]
        return
      }
    }
    out.push(part)
  })
  for (let again = true; again; ) {
    again = false
    for (let i = 0; i < out.length && !again; i++)
      for (let j = i + 1; j < out.length && !again; j++) {
        const [a, b] = [out[i], out[j]]
        const joined = same(a.at(-1)!, b[0]) ? [...a, ...b.slice(1)]
          : same(a.at(-1)!, b.at(-1)!) ? [...a, ...b.toReversed().slice(1)]
          : same(a[0], b.at(-1)!) ? [...b, ...a.slice(1)]
          : same(a[0], b[0]) ? [...b.toReversed(), ...a.slice(1)]
          : null
        if (joined) (out[i] = joined, out.splice(j, 1), (again = true))
      }
  }
  return out
}

/** Un morceau qui touche le milieu de la ligne : boucle ajoutée en route, ou accès à une boucle, parcouru à l'aller et au retour. */
function graft(line: Point[], p: Point[]): Point[] | null {
  const closed = (q: Point[]) => same(q[0], q.at(-1)!)
  if (closed(p)) {
    const at = line.findIndex((q) => p.some((r) => same(q, r)))
    if (at < 0) return null
    const turn = p.findIndex((r) => same(r, line[at]))
    return [...line.slice(0, at), ...p.slice(turn), ...p.slice(1, turn + 1), ...line.slice(at + 1)]
  }
  if (!closed(line)) return null
  for (const stem of [p, p.toReversed()]) {
    const at = line.findIndex((q) => same(q, stem.at(-1)!))
    if (at >= 0) return [...stem, ...line.slice(at + 1), ...line.slice(1, at + 1), ...stem.toReversed().slice(1)]
  }
  return null
}

/** Une seule ligne à suivre. Un trou de moins de 300 m est comblé tout droit ; au-delà, on garde la plus longue partie. */
export function follow(parts: Point[][]): { points: Point[]; partial: boolean } {
  const left = chain(parts).sort((a, b) => size(b) - size(a))
  const all = left.reduce((sum, p) => sum + size(p), 0)
  let line = left.shift() ?? []
  while (left.length && line.length) {
    const g = left.findIndex((p) => graft(line, p))
    if (g >= 0) {
      line = graft(line, left[g])!
      left.splice(g, 1)
      continue
    }
    let best = { d: Infinity, i: 0, make: (): Point[] => line }
    left.forEach((p, i) => {
      const [a, z] = [line[0], line.at(-1)!]
      const options: [number, () => Point[]][] = [
        [gap(z, p[0]), () => [...line, ...p]],
        [gap(z, p.at(-1)!), () => [...line, ...p.toReversed()]],
        [gap(a, p.at(-1)!), () => [...p, ...line]],
        [gap(a, p[0]), () => [...p.toReversed(), ...line]],
      ]
      for (const [d, make] of options) if (d < best.d) best = { d, i, make }
    })
    if (best.d > 300) break
    line = best.make()
    left.splice(best.i, 1)
  }
  const partial = size(line) < all * 0.95
  // Arrivé au croisement où la boucle a commencé : on revient au départ par le même accès, s'il est court. Long, c'est plutôt une
  // boucle presque fermée, à ne pas doubler.
  const back = (q: Point[]) => {
    const at = q.findIndex((r) => same(r, q.at(-1)!))
    return at > 0 && at < q.length - 1 && size(q.slice(0, at + 1)) < size(q) * 0.35 ? [...q, ...q.slice(0, at).reverse()] : q
  }
  if (line.length < 2) return { points: line, partial }
  const [there, other] = [back(line), back(line.toReversed())]
  return { points: there.length > line.length || other.length === line.length ? there : other, partial }
}

/** Allège une ligne : écart de 4 m au plus, invisible au zoom où elle est montrée. */
function lighten(p: Point[]): Point[] {
  const keep = new Uint8Array(p.length)
  keep[0] = keep[p.length - 1] = 1
  const open: [number, number][] = [[0, p.length - 1]]
  for (let s = open.pop(); s; s = open.pop()) {
    const [a, b] = s
    const k = Math.cos((p[a][1] * Math.PI) / 180)
    const [ux, uy] = [(p[b][0] - p[a][0]) * k, p[b][1] - p[a][1]]
    let [far, at] = [0, 0]
    for (let i = a + 1; i < b; i++) {
      const [x, y] = [(p[i][0] - p[a][0]) * k, p[i][1] - p[a][1]]
      const t = Math.max(0, Math.min(1, (x * ux + y * uy) / (ux * ux + uy * uy || 1)))
      const d = Math.hypot(x - t * ux, y - t * uy) * 111_320
      if (d > far) [far, at] = [d, i]
    }
    if (far > 4) (keep[at] = 1, open.push([a, at], [at, b]))
  }
  return p.filter((_, i) => keep[i]).map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5])
}

const COLORS: Record<string, string> = {
  red: 'rouge', blue: 'bleu', green: 'vert', yellow: 'jaune', black: 'noir', white: 'blanc', orange: 'orange', brown: 'marron', purple: 'violet', gray: 'gris',
}
const SHAPES: Record<string, string> = {
  bar: 'trait', dot: 'point', circle: 'cercle', cross: 'croix', x: 'croix', triangle: 'triangle', diamond: 'losange', rectangle: 'rectangle', stripe: 'trait',
}
/** Beaucoup de sentiers n'ont pas de nom, seulement un numéro (« Jaune 2 » dans les Calanques) ou une balise. */
function nameOf(t: Record<string, string>): string {
  if (t.name) return t.name
  if (t.route !== 'hiking' && t.route !== 'foot') return ''
  if (t.ref) return `Sentier ${t.ref}`
  const mark = (t['osmc:symbol'] ?? '').split(':').slice(2).map((s) => /^([a-z]+)_([a-z]+)/.exec(s)).find((m) => m && COLORS[m[1]] && SHAPES[m[2]])
  return mark ? `Sentier balisé : ${SHAPES[mark[2]]} ${COLORS[mark[1]]}` : ''
}

export function toParcours(r: Relation): Parcours | null {
  const kind = KINDS[r.tags?.route ?? '']
  const lines = chain(pieces(r)).map(lighten)
  const name = nameOf(r.tags ?? {})
  if (!kind || !name || !lines.length) return null
  // Lignes d'un réseau de ville, liaisons, et boucles tout-terrain rangées avec le vélo.
  if (kind === 'road' && /^(ligne|liaison|link|jonction|accès)(?!\p{L})|(^|[^\p{L}])(vtt|gravel|mtb)([^\p{L}]|$)/iu.test(name)) return null
  const km = parseFloat((r.tags?.distance ?? '').replace(',', '.'))
  return { id: `r${r.id}`, name, kind, km: km > 0 ? km : null, by: r.tags?.operator ?? '', lines }
}

type Line = { last: Promise<unknown>; queued: number; seconds: number; tries?: number }
/** Ce qu'on regarde sur la carte, une question à la fois : Overpass est un service public gratuit, souvent saturé. */
const map: Line = { last: Promise.resolve(), queued: 0, seconds: 25 }
/** La liste nationale, longue à calculer : à part, pour ne jamais faire attendre la carte. */
const nation: Line = { last: Promise.resolve(), queued: 0, seconds: 90 }
/** Les chemins d'un secteur, tant que `sentiers.ts` n'a pas fini d'installer la France. Deux essais seulement. */
const ways: Line = { last: Promise.resolve(), queued: 0, seconds: 25, tries: 2 }
function ask(query: string, line = map): Promise<Relation[]> {
  if (line.queued >= LINE_UP) return Promise.reject(new Error('trop de demandes en attente'))
  line.queued++
  const turn = line.last.then(async () => {
    for (let n = 0; ; n++) {
      try {
        const res = await fetch(SERVERS[n % SERVERS.length], {
          method: 'POST',
          headers: { 'User-Agent': 'route-viewer/1.0' },
          body: new URLSearchParams({ data: `[out:json][timeout:${line.seconds}];${query}` }),
          signal: AbortSignal.timeout((line.seconds + 5) * 1000),
        })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const { elements, remark } = (await res.json()) as { elements?: Relation[]; remark?: string }
        // Un calcul interrompu répond 200, avec une liste tronquée et une remarque.
        if (!Array.isArray(elements) || /error|timed out/i.test(remark ?? '')) throw new Error(remark ?? 'réponse illisible')
        return elements
      } catch (e) {
        if (n >= (line.tries ?? 4) - 1) throw e
        await new Promise((r) => setTimeout(r, 1500 * (n + 1)))
      }
    }
  })
  line.last = turn.catch(() => {}).finally(() => line.queued--)
  return turn
}

type Trek = { id: number; name: string; length_2d: number | null; practice: number; geometry: { type: string; coordinates: unknown } | null }
async function trek<T>(url: string): Promise<T> {
  for (let left = 2; ; left--) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'route-viewer/1.0' }, signal: AbortSignal.timeout(20_000) })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return (await res.json()) as T
    } catch (e) {
      if (!left) throw e
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}
const FIELDS = 'language=fr&fields=id,name,length_2d,practice,geometry'
/** Geotrek donne aussi l'altitude de chaque point : elle est recalculée plus tard, comme pour toute trace. */
function trekLines({ geometry: g }: Trek): Point[][] {
  const lines = (g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : []) as number[][][]
  return lines.filter((l) => l.length > 1).map((l) => l.map(([x, y]): Point => [x, y]))
}

const reply = (body: Buffer): Reply => ({ status: 200, type: 'application/json', body, encoding: 'gzip' })
const refuse = (status: number, reason: string): Reply => ({ status, type: 'application/json', body: JSON.stringify({ reason }) })

/**
 * Ce que veut dire l'adresse : `trails` et `lieux` (toute la France), `geotrek/0` (une source), `sentier/x,y` et `route/x,y` (un carré), `chemins/x,y` (tous les chemins d'un quart de degré),
 * `r123` et `g0-123` (un parcours entier).
 */
function plan(id: string, keep: (id: string, value: Whole) => void): (() => Promise<Parcours[] | Whole | Cell | Lieu[]>) | null {
  const whole = (r: Relation): Whole => ({ name: nameOf(r.tags ?? {}), ...follow(pieces(r)) })
  const list = async (query: string, line = map) => {
    const found = await ask(query, line)
    const out: Parcours[] = []
    // Les parcours reçus en entier sont rangés tout de suite : les charger ne redemandera rien.
    for (const [i, r] of found.entries()) {
      if (r.members?.every((m) => m.type !== 'way' || (m.geometry && !m.geometry.includes(null)))) keep(`r${r.id}`, whole(r))
      const p = toParcours(r)
      if (p) out.push(p)
      // Mille sentiers d'un coup figeraient le serveur : il répond aux autres entre deux.
      if (i % 20 === 19) await new Promise((next) => setImmediate(next))
    }
    return out
  }
  if (id === 'trails') return () => list('area["ISO3166-1"="FR"][admin_level=2]->.a;rel[type=route][route=running][name](area.a);out geom;', nation)
  if (id === 'lieux')
    return async () => {
      const all = toLieux(await ask(LIEUX_QUERY, nation))
      // Une liste vide gardée un mois priverait la recherche de tous ses cols.
      if (!all.length) throw new Error('liste vide')
      return all
    }
  const paths = /^chemins\/(-?\d{1,2}),(\d{1,3})$/.exec(id)
  if (paths) {
    const [x, y] = [Number(paths[1]), Number(paths[2])]
    if (x < -22 || x > 39 || y < 164 || y > 205) return async () => ({ ways: [], names: [] })
    return async () => toCell((await ask(cheminsQuery(x, y), ways)) as unknown as Element[])
  }
  const cell = /^(sentier|route)\/(-?\d{1,2}),(\d{1,3})$/.exec(id)
  if (cell) {
    const [x, y] = [Number(cell[2]), Number(cell[3])]
    if (x < -11 || x > 19 || y < 82 || y > 102) return async () => []
    const box = [y, x, y + 1, x + 1].map((v) => v / PER_DEGREE).join()
    // Les grandes traversées (GR nationaux, chemins européens) ne se courent pas d'une traite.
    const what = cell[1] === 'route' ? '[route=bicycle][name]' : '[route~"^(hiking|foot)$"][network!~"^(iwn|nwn)$"]["network:type"!=node_network]'
    return () => list(`rel[type=route]${what}(${box});out geom(${box});`)
  }
  const source = /^geotrek\/(\d)$/.exec(id)
  const from = source && GEOTREK[Number(source[1])]
  if (from)
    return async () => {
      const out: Parcours[] = []
      let next: string | null = `${from.api}/trek/?practices=${Object.keys(from.practices).join()}&page_size=100&${FIELDS}`
      // Seulement le même service : la suite de la liste est une adresse qu'il nous donne.
      while (next) {
        const page: { next: string | null; results: Trek[] } = await trek(next)
        for (const t of page.results) {
          const lines = trekLines(t)
          const kind = from.practices[t.practice]
          if (!lines.length || !kind || !t.name) continue
          const key = `g${source[1]}-${t.id}`
          keep(key, { name: t.name, ...follow(lines) })
          out.push({ id: key, name: t.name, kind, km: t.length_2d ? Math.round(t.length_2d / 100) / 10 : null, by: from.by, lines: lines.map(lighten) })
        }
        next = page.next && new URL(page.next).host === new URL(from.api).host ? page.next.replace(/^http:/, 'https:') : null
      }
      return out
    }
  const single = /^g(\d)-([1-9]\d{0,9})$/.exec(id)
  const api = single && GEOTREK[Number(single[1])]?.api
  if (api)
    return async () => {
      const t = await trek<Trek>(`${api}/trek/${single[2]}/?${FIELDS}`)
      return { name: t.name, ...follow(trekLines(t)) }
    }
  const one = /^r([1-9]\d{0,11})$/.exec(id)
  if (one)
    return async () => {
      const [r] = await ask(`rel(${one[1]})[type=route][route~"^(running|bicycle|hiking|foot)$"];out geom;`)
      if (!r) throw new Error('parcours introuvable')
      return whole(r)
    }
  return null
}

export function parcours(dir: string): (id: string) => Promise<Reply> {
  const pending = new Map<string, Promise<Reply>>()
  const path = (id: string) => join(dir, `${id.replace('/', '-')}.json.gz`)
  const save = (id: string, value: unknown) => {
    const body = gzipSync(JSON.stringify(value))
    mkdirSync(dir, { recursive: true })
    writeFileSync(`${path(id)}.tmp`, body)
    renameSync(`${path(id)}.tmp`, path(id))
    return body
  }
  const get = async (id: string, load: () => Promise<unknown>): Promise<Reply> => {
    const file = path(id)
    let old: Buffer | null = null
    try {
      old = readFileSync(file)
      gunzipSync(old)
      if (Date.now() - statSync(file).mtimeMs < FRESH) return reply(old)
    } catch {
      old = null // Absent ou abîmé : on le redemande.
    }
    try {
      return reply(save(id, await load()))
    } catch (e) {
      console.warn(`Parcours ${id} : ${e instanceof Error ? e.message : e}`)
      return old ? reply(old) : refuse(502, 'upstream')
    }
  }
  return async (id) => {
    // Sentiers interdits : préparés avec les chemins, jamais demandés à Overpass.
    const closed = /^interdits\/(-?\d{1,2}),(\d{1,3})$/.exec(id)
    if (closed) {
      const body = installedClosed(join(dir, '../chemins'), Number(closed[1]), Number(closed[2]))
      return body ? reply(body) : refuse(503, 'installing')
    }
    const load = plan(id, save)
    if (!load) return refuse(400, 'id')
    const chemins = /^chemins\/(-?\d+),(\d+)$/.exec(id)
    const ready = chemins && installedCell(join(dir, '../chemins'), Number(chemins[1]), Number(chemins[2]))
    if (ready) return reply(ready)
    let p = pending.get(id)
    if (!p) pending.set(id, (p = get(id, load).finally(() => pending.delete(id))))
    return p
  }
}
