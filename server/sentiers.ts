import { createWriteStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { constants, setPriority } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { CHEMINS_PER_DEGREE, encode, groundOf, isClosed, isHard, kindOf, marking, merge, parkOf, useful, type Cell, type Closed, type Element, type Park } from './chemins.ts'
import { openPbf } from './pbf.ts'

/**
 * Tous les chemins de France et leur balisage, préparés ici : chaque région d'OpenStreetMap est téléchargée une fois par mois chez
 * Geofabrik, puis découpée en carrés. Plus aucun service à interroger quand on crée un itinéraire.
 * À la main : `npm run sentiers` (tout), ou `npm run sentiers corse` (une région).
 */

/** Les régions de montagne d'abord. */
export const REGIONS = [
  'provence-alpes-cote-d-azur', 'rhone-alpes', 'midi-pyrenees', 'languedoc-roussillon', 'corse', 'auvergne', 'franche-comte', 'aquitaine', 'alsace',
  'lorraine', 'limousin', 'bourgogne', 'bretagne', 'ile-de-france', 'pays-de-la-loire', 'centre', 'basse-normandie', 'haute-normandie', 'picardie',
  'nord-pas-de-calais', 'champagne-ardenne', 'poitou-charentes',
]
const FRESH = 30 * 86400_000
/** Rang d'une voie interdite, à part des natures de `kindOf`. */
const CLOSED = 16
/** Présent dans une région installée avec ses sentiers interdits ; sans lui, elle est à refaire. */
const COMPLETE = 'interdits'
/** De même pour l'état des sentiers. */
const GROUNDED = 'etat'

/** Liste de nombres qui grandit sans objets : une région compte des millions de points. */
class Numbers {
  data = new Float64Array(1 << 20)
  size = 0
  push(n: number) {
    if (this.size === this.data.length) {
      const wider = new Float64Array(this.size * 2)
      wider.set(this.data)
      this.data = wider
    }
    this.data[this.size++] = n
  }
}

/** Découpe un fichier en carrés, donnés un par un : `x-y` et son contenu. */
export function cut(file: string, give: (cell: string, value: Cell, closed: Closed[]) => void) {
  const pbf = openPbf(file)
  try {
    const routes: Pick<Element, 'tags' | 'members'>[] = []
    pbf.relations('route', (_, tags, members) => {
      const t = tags()
      if (t.type === 'route' && /^(hiking|foot)$/.test(t.route)) routes.push({ tags: t, members: members() })
    })
    const { names, of, signs } = marking(routes)

    // Chaque voie : ses points sont dans `refs`, de `start[i]` à `start[i + 1]`.
    const [ids, kinds, grounds, titles, start, refs] = [new Numbers(), new Numbers(), new Numbers(), new Numbers(), new Numbers(), new Numbers()]
    const ranks = new Map(names.map((n, i) => [n, i]))
    pbf.ways('highway', (id, tags, points) => {
      const t = tags()
      const k = !useful(t) ? null : isClosed(t) ? CLOSED : kindOf(t)
      const own = k === null ? [] : points()
      if (k === null || own.length < 2) return
      ids.push(id)
      kinds.push(k + (k !== CLOSED && isHard(t) ? 8 : 0))
      grounds.push(k < 2 ? groundOf(t) : -1)
      if (t.name && !ranks.has(t.name)) ranks.set(t.name, names.push(t.name) - 1)
      titles.push(t.name ? ranks.get(t.name)! : -1)
      start.push(refs.size)
      for (const r of own) refs.push(r)
    })
    start.push(refs.size)
    // Un parking est dessiné par son contour, ou marqué d'un simple point.
    const lots: { tags: Record<string, string>; ring: number[] }[] = []
    pbf.ways('amenity', (_, tags, points) => {
      const t = tags()
      if (t.amenity !== 'parking') return
      const ring = [...new Set(points())]
      lots.push({ tags: t, ring })
      for (const r of ring) refs.push(r)
    })
    const parks: Park[] = []
    const addPark = (p: Park | null) => void (p && parks.push(p))

    // Position des seuls nœuds utiles.
    const nodes = refs.data.slice(0, refs.size).sort()
    let count = 0
    for (const n of nodes) if (!count || nodes[count - 1] !== n) nodes[count++] = n
    const [lon, lat] = [new Int32Array(count).fill(2 ** 31 - 1), new Int32Array(count)]
    let at = 0
    pbf.nodes((id, x, y) => {
      while (at < count && nodes[at] < id) at++
      if (nodes[at] === id && at < count) [lon[at], lat[at]] = [Math.round(x * 1e6), Math.round(y * 1e6)]
    }, 'amenity', (t, x, y) => addPark(parkOf(t, x, y)))
    const find = (id: number) => {
      let [low, high] = [0, count - 1]
      while (low < high) {
        const mid = (low + high) >> 1
        if (nodes[mid] < id) low = mid + 1
        else high = mid
      }
      return low
    }

    for (const { tags, ring } of lots) {
      const own = ring.map(find).filter((n) => lon[n] !== 2 ** 31 - 1)
      if (own.length) addPark(parkOf(tags, own.reduce((s, n) => s + lon[n], 0) / own.length / 1e6, own.reduce((s, n) => s + lat[n], 0) / own.length / 1e6))
    }
    const parked = new Map<string, Park[]>()
    for (const p of parks) {
      const cell = p.at.map((v) => Math.floor((v / 1e6) * CHEMINS_PER_DEGREE)).join('-')
      parked.set(cell, [...(parked.get(cell) ?? []), p])
    }

    const cells = new Map<string, number[]>()
    const line = (w: number) => {
      const out: { lon: number; lat: number }[] = []
      for (let i = start.data[w]; i < start.data[w + 1]; i++) {
        const n = find(refs.data[i])
        if (lon[n] !== 2 ** 31 - 1) out.push({ lon: lon[n] / 1e6, lat: lat[n] / 1e6 })
      }
      return out
    }
    for (let w = 0; w < ids.size; w++) {
      const touched = new Set(line(w).map((p) => `${Math.floor(p.lon * CHEMINS_PER_DEGREE)}-${Math.floor(p.lat * CHEMINS_PER_DEGREE)}`))
      for (const c of touched) {
        const own = cells.get(c)
        if (own) own.push(w)
        else cells.set(c, [w])
      }
    }
    for (const [cell, list] of cells) {
      const own: string[] = []
      const rank = new Map<number, number>()
      const closed = list.flatMap((w): Closed[] => {
        const points = kinds.data[w] === CLOSED ? line(w) : []
        return points.length < 2 ? [] : [{ id: ids.data[w], p: encode(points) }]
      })
      const ways = list.flatMap((w) => {
        if (kinds.data[w] === CLOSED) return []
        const points = line(w)
        if (points.length < 2) return []
        const mark = of.get(ids.data[w])
        const local = (g: number) => {
          if (!rank.has(g)) rank.set(g, own.push(names[g]) - 1)
          return rank.get(g)!
        }
        const n = (mark?.n ?? []).map(local)
        const title = titles.data[w]
        const g = grounds.data[w]
        return [{ id: ids.data[w], k: kinds.data[w] & 7, m: mark?.m ?? 0, hard: kinds.data[w] >= 8, ...(g >= 0 && { g }), n, ...(title >= 0 && { w: local(title) }), p: encode(points) }]
      })
      give(cell, { ways, names: own, signs: Object.fromEntries(own.flatMap((n) => (signs[n] ? [[n, signs[n]]] : []))), parks: parked.get(cell) ?? [] }, closed)
    }
  } finally {
    pbf.close()
  }
}

async function install(dir: string, region: string) {
  const file = join(dir, `${region}.osm.pbf`)
  const next = join(dir, `${region}.new`)
  const old = join(dir, `${region}.old`)
  mkdirSync(dir, { recursive: true })
  for (const d of [next, old]) rmSync(d, { recursive: true, force: true })
  mkdirSync(next)
  try {
    const res = await fetch(`https://download.geofabrik.de/europe/france/${region}-latest.osm.pbf`, {
      headers: { 'User-Agent': 'route-viewer/1.0' }, signal: AbortSignal.timeout(3600_000),
    })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), createWriteStream(file))
    let count = 0
    cut(file, (cell, value, closed) => {
      count++
      writeFileSync(join(next, `${cell}.json.gz`), gzipSync(JSON.stringify(value)))
      if (closed.length) writeFileSync(join(next, `${cell}.interdits.json.gz`), gzipSync(JSON.stringify(closed)))
    })
    for (const f of [COMPLETE, GROUNDED]) writeFileSync(join(next, f), '')
    if (!count) throw new Error('aucun chemin trouvé')
    // L'ancienne version sert jusqu'au dernier moment.
    if (existsSync(join(dir, region))) renameSync(join(dir, region), old)
    renameSync(next, join(dir, region))
    return count
  } finally {
    for (const f of [file, next, old]) rmSync(f, { recursive: true, force: true })
  }
}

const installed = (dir: string, region: string) => statSync(join(dir, region), { throwIfNoEntry: false })?.mtimeMs ?? 0
export const stale = (dir: string) => REGIONS.filter((r) => Date.now() - installed(dir, r) > FRESH || [COMPLETE, GROUNDED].some((f) => !existsSync(join(dir, r, f))))

/** Contenu d'un carré, déjà compressé ; null s'il manque et que toutes les régions ne sont pas encore là. */
export function installedCell(dir: string, x: number, y: number): Buffer | null {
  const found: Buffer[] = []
  for (const r of REGIONS)
    try {
      found.push(readFileSync(join(dir, r, `${x}-${y}.json.gz`)))
    } catch {
      // Ce carré n'est pas dans cette région.
    }
  if (found.length === 1) return found[0]
  if (!found.length && REGIONS.some((r) => !installed(dir, r))) return null
  return gzipSync(JSON.stringify(merge(found.map((b) => JSON.parse(gunzipSync(b).toString()) as Cell))))
}

/** Sentiers interdits d'un carré, compressés ; null si on ne les connaît pas encore. */
export function installedClosed(dir: string, x: number, y: number): Buffer | null {
  const found = REGIONS.map((r) => join(dir, r, `${x}-${y}.interdits.json.gz`)).filter((f) => existsSync(f)).map((f) => readFileSync(f))
  if (found.length === 1) return found[0]
  if (!found.length && REGIONS.some((r) => !existsSync(join(dir, r, COMPLETE)))) return null
  const all = found.flatMap((b) => JSON.parse(gunzipSync(b).toString()) as Closed[])
  return gzipSync(JSON.stringify([...new Map(all.map((w) => [w.id, w])).values()]))
}

if (import.meta.main) {
  // Le site passe avant.
  setPriority(constants.priority.PRIORITY_LOW)
  const dir = join(process.env.DATA_DIR ?? 'data', 'chemins')
  const asked = process.argv.slice(2)
  const unknown = asked.filter((r) => !REGIONS.includes(r))
  if (unknown.length) throw new Error(`Région inconnue : ${unknown.join(', ')}`)
  for (const region of asked.length ? asked : stale(dir)) {
    const t = Date.now()
    try {
      const n = await install(dir, region)
      const mo = Math.round(process.resourceUsage().maxRSS / 1024)
      const size = readdirSync(join(dir, region)).reduce((s, f) => s + statSync(join(dir, region, f)).size, 0)
      console.log(`Sentiers ${region} : ${n} carrés, ${Math.round(size / 1e6)} Mo, ${Math.round((Date.now() - t) / 1000)} s, mémoire ${mo} Mo`)
    } catch (e) {
      process.exitCode = 1
      console.warn(`Sentiers ${region} : ${e instanceof Error ? e.message : e}`)
    }
  }
}
