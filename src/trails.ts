import { GROUND, type Cell, type Park } from '../server/chemins'
import { around, type Box } from './areas'
import { distance, type LonLat } from './geo'

/**
 * Chemins d'un secteur, calculés ici : contrairement au serveur d'itinéraires, on sait lesquels sont balisés (GR, PR), et on peut
 * préférer un sentier à une route ou éviter de repasser au même endroit.
 */

/** Coût d'un mètre : sentier, chemin, voie revêtue sans voitures, petite route, grande route. */
const COST = [1, 1.1, 2, 5, 14]
/** Réduction sur un itinéraire balisé : aucun, local, GR. */
const MARKED = [1, 0.6, 0.5]
const ROAD = 3
/** Terrain abandonné ou envahi : à éviter pour tout le monde. */
const NEGLECTED = 3
/** En courant, l'état du sentier compte autant que son balisage. Dans l'ordre de `GROUND` ; un sentier balisé est au moins entretenu un peu. */
const RUN = [1, 1.2, 2, 2.5, 5]
const RUN_MARKED = [1, 1.2, 1.3, 2.5, 5]
/** Nœuds ajoutés sur les longs sentiers, pour pouvoir s'y arrêter. */
const STEP = 250

type Edge = { a: number; b: number; path: LonLat[]; metres: number; cost: number; road: boolean; marked: boolean; names: string[]; /** Nature de la voie, de 0 (sentier) à 4 (route). */ kind: number; hard: boolean; /** Terrain difficile ou mal entretenu. */ rough: boolean; /** Ni balisage ni information sur l'état. */ unsure: boolean; /** Nom propre de la voie. */ title: string | null }
export type Network = {
  nodes: LonLat[]
  edges: Edge[]
  /** Tronçons qui partent de chaque nœud. */
  from: number[][]
  /** Itinéraires balisés qui sortent du secteur : on n'en a qu'un bout. */
  cut: Set<string>
  /** Couleur du balisage, par nom d'itinéraire. */
  signs: Map<string, string>
  parks: Park[]
  /** Calculé pour courir. */
  running: boolean
}

const WORLD: Box = [-180, -90, 180, 90]
const within = ([x, y]: LonLat, [w, s, e, n]: Box) => x >= w && x <= e && y >= s && y <= n
/** `running` : préférer les sentiers où l'on peut courir. `box` : ce qui n'y passe pas est laissé de côté, sauf les sentiers balisés. `loaded` : au-delà, on ne sait pas ce qu'il y a. */
export function build(cells: Cell[], box = WORLD, loaded = WORLD, running = false): Network {
  const cut = new Set<string>()
  const ways = new Map<number, { way: Cell['ways'][number]; names: string[]; title: string | null; points: LonLat[] }>()
  const signs = new Map(cells.flatMap((c) => Object.entries(c.signs ?? {})))
  for (const { ways: all, names } of cells)
    for (const way of all) {
      if (ways.has(way.id)) continue
      let [x, y, near, whole] = [0, 0, false, true]
      const points: LonLat[] = []
      for (let i = 0; i < way.p.length; i += 2) {
        const p: LonLat = [(x += way.p[i]) / 1e6, (y += way.p[i + 1]) / 1e6]
        near ||= within(p, box)
        whole &&= within(p, loaded)
        points.push(p)
      }
      const own = way.n.map((i) => names[i])
      if (!whole) for (const name of own) cut.add(name)
      if (near || way.m) ways.set(way.id, { way, points, names: own, title: way.w === undefined ? null : names[way.w] })
    }
  const id = (p: LonLat) => `${p[0]},${p[1]}`
  const uses = new Map<string, number>()
  for (const { points } of ways.values()) for (const p of points) uses.set(id(p), (uses.get(id(p)) ?? 0) + 1)

  const nodes: LonLat[] = []
  const known = new Map<string, number>()
  const from: number[][] = []
  const node = (p: LonLat) => {
    let n = known.get(id(p))
    if (n === undefined) (known.set(id(p), (n = nodes.length)), nodes.push(p), from.push([]))
    return n
  }
  const edges: Edge[] = []
  for (const { way, points, names, title } of ways.values()) {
    let path = [points[0]]
    let metres = 0
    for (let i = 1; i < points.length; i++) {
      metres += distance(points[i - 1], points[i])
      path.push(points[i])
      if (i < points.length - 1 && uses.get(id(points[i])) === 1 && metres < STEP) continue
      const [a, b] = [node(path[0]), node(points[i])]
      if (a !== b) {
        const road = way.k >= ROAD
        // Un GR qui suit une route reste une route.
        // Sans `g`, la région date d'avant : on ne pénalise pas ce qu'on n'a pas lu.
        const ground = way.g ?? GROUND.smooth
        const state = running ? (way.m ? RUN_MARKED : RUN)[ground] : Math.max(way.hard ? 1.5 : 1, ground === GROUND.neglected ? NEGLECTED : 1)
        const cost = metres * COST[way.k] * (road ? Math.max(0.75, MARKED[way.m]) : MARKED[way.m]) * state
        from[a].push(edges.length)
        from[b].push(edges.length)
        edges.push({ a, b, path, metres, cost, road, marked: way.m > 0, names, kind: way.k, hard: way.hard, rough: ground >= GROUND.rough, unsure: ground === GROUND.unknown && !way.m, title })
      }
      path = [points[i]]
      metres = 0
    }
  }
  const parks = cells.flatMap((c) => c.parks ?? []).filter((p) => within([p.at[0] / 1e6, p.at[1] / 1e6], box))
  return { nodes, edges, from, cut, signs, parks, running }
}

/** Rend la montée coûteuse : `weight` mètres de chemin par mètre de dénivelé, dans les deux sens puisqu'on ignore lequel sera pris. */
export function avoidClimbs(net: Network, ele: (p: { lon: number; lat: number }) => number | null, weight: number) {
  const z = net.nodes.map(([lon, lat]) => ele({ lon, lat }))
  for (const e of net.edges) {
    const [a, b] = [z[e.a], z[e.b]]
    if (a !== null && b !== null && e.metres) e.cost *= 1 + (weight * Math.abs(b - a)) / e.metres
  }
}

const PER_DEGREE = 4
export function cellsOf([w, s, e, n]: Box): string[] {
  const out: string[] = []
  for (let x = Math.floor(w * PER_DEGREE); x <= Math.floor(e * PER_DEGREE); x++)
    for (let y = Math.floor(s * PER_DEGREE); y <= Math.floor(n * PER_DEGREE); y++) out.push(`${x},${y}`)
  return out
}

/** Tous les chemins autour d'un point. */
export async function loadNetwork(at: LonLat, metres: number, signal: AbortSignal, running = false): Promise<Network> {
  const box = around(at, metres)
  const cells = await Promise.all(
    cellsOf(box).map(async (c): Promise<Cell> => {
      const res = await fetch(`/api/parcours/chemins/${c}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(100_000)]) }).catch((e) => {
        signal.throwIfAborted()
        console.error(e)
        return null
      })
      if (!res?.ok) throw new Error('Les sentiers (OpenStreetMap) ne se chargent pas. Réessaie dans une minute.')
      return res.json()
    }),
  )
  const corners = [box.slice(0, 2), box.slice(2)].map((c) => c.map((v) => Math.floor(v * PER_DEGREE)))
  const loaded: Box = [corners[0][0], corners[0][1], corners[1][0] + 1, corners[1][1] + 1].map((v) => v / PER_DEGREE) as Box
  return build(cells, box, loaded, running)
}

/** Nœud le plus proche, hors route ; un sentier balisé est préféré à un autre un peu plus proche ; `sure` : en courant, un sentier douteux ne sert qu'à défaut. */
export function nearest(net: Network, at: LonLat, metres: number, { marked = false, road = false, sure = false } = {}): number | null {
  const [w, s, e, n] = around(at, metres)
  let [best, score] = [null as number | null, Infinity]
  net.nodes.forEach((p, i) => {
    if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) return
    const d = distance(p, at)
    if (d > metres) return
    const own = net.from[i].map((k) => net.edges[k])
    const sign = own.some((x) => x.marked && !x.road)
    if (marked ? !sign : !road && own.every((x) => x.road)) return
    const doubtful = sure && net.running && own.every((x) => x.rough || x.unsure)
    const value = (sign ? d * 0.5 : d) + (doubtful ? metres : 0)
    if (value < score) [best, score] = [i, value]
  })
  return best
}

export type Reach = { cost: Float64Array; metres: Float64Array; /** Mètres désagréables : ceux de route, plus une fraction de ceux sans balisage. */ poor: Float64Array; by: Int32Array }
/** Meilleurs chemins depuis un nœud, jusqu'à `limit` mètres. `used` : tronçons déjà pris, qu'on préfère ne pas refaire. */
export function explore(net: Network, start: number, limit: number, { used, goal }: { used?: Set<number>; goal?: number } = {}): Reach {
  const size = net.nodes.length
  const cost = new Float64Array(size).fill(Infinity)
  const [metres, poor, by] = [new Float64Array(size), new Float64Array(size), new Int32Array(size).fill(-1)]
  cost[start] = 0
  // Tas binaire : [coût, nœud].
  const heap: [number, number][] = [[0, start]]
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()!
    if (heap.length) {
      let i = 0
      for (;;) {
        let c = 2 * i + 1
        if (c >= heap.length) break
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++
        if (heap[c][0] >= last[0]) break
        heap[i] = heap[c]
        i = c
      }
      heap[i] = last
    }
    return top
  }
  while (heap.length) {
    const [c, n] = pop()
    if (c > cost[n]) continue
    if (n === goal) break
    for (const k of net.from[n]) {
      const e = net.edges[k]
      const to = e.a === n ? e.b : e.a
      const next = c + e.cost * (used?.has(k) ? 4 : 1)
      if (next >= cost[to] || metres[n] + e.metres > limit) continue
      cost[to] = next
      metres[to] = metres[n] + e.metres
      poor[to] = poor[n] + e.metres * (e.road ? 1 : e.marked ? 0 : 0.35)
      by[to] = k
      let i = heap.push([next, to]) - 1
      while (i > 0) {
        const up = (i - 1) >> 1
        if (heap[up][0] <= next) break
        heap[i] = heap[up]
        heap[up] = [next, to]
        i = up
      }
    }
  }
  return { cost, metres, poor, by }
}

export type Quality = { /** Parts, de 0 à 1. */ marked: number; road: number; /** Terrain difficile ou mal entretenu. */ rough: number; /** État inconnu, sans balisage. */ unsure: number; /** GR et sentiers les plus suivis. */ names: string[] }
/** Relie des nœuds dans l'ordre, en évitant de repasser par le même chemin. null s'il en manque un morceau. */
export function link(net: Network, stops: number[], limit: number): { legs: LonLat[][]; quality: Quality } | null {
  const used = new Set<number>()
  const legs: LonLat[][] = []
  const names = new Map<string, number>()
  let [total, marked, road, rough, unsure] = [0, 0, 0, 0, 0]
  for (let i = 1; i < stops.length; i++) {
    const { by } = explore(net, stops[i - 1], limit, { used, goal: stops[i] })
    const own: LonLat[][] = []
    for (let n = stops[i]; n !== stops[i - 1]; ) {
      const k = by[n]
      if (k < 0) return null
      const e = net.edges[k]
      own.push(e.b === n ? e.path : e.path.toReversed())
      used.add(k)
      total += e.metres
      if (e.marked) marked += e.metres
      if (e.road) road += e.metres
      if (e.rough) rough += e.metres
      if (e.unsure) unsure += e.metres
      for (const name of e.names) names.set(name, (names.get(name) ?? 0) + e.metres)
      n = e.b === n ? e.a : e.b
    }
    if (!own.length) return null
    legs.push(own.toReversed().flatMap((p, j) => (j ? p.slice(1) : p)))
  }
  const followed = [...names].filter(([name, m]) => m > 1000 && !name.includes('?')).sort((a, b) => Number(b[0].startsWith('GR')) - Number(a[0].startsWith('GR')) || b[1] - a[1])
  return { legs, quality: { marked: marked / total, road: road / total, rough: rough / total, unsure: unsure / total, names: followed.slice(0, 3).map(([n]) => n) } }
}

export type Known = { name: string; /** Nœuds et tronçons dans l'ordre de marche. */ nodes: number[]; edges: number[]; closed: boolean; metres: number; quality: Quality }
/**
 * Itinéraires balisés entiers du secteur, remis dans l'ordre : une boucle, avec ses petits accès faits à l'aller et au retour, ou une
 * ligne d'un bout à l'autre. Un court raccourci est ignoré ; au-delà, l'itinéraire est laissé de côté : on ne saurait pas quoi suivre.
 */
export function waymarked(net: Network): Known[] {
  const byName = new Map<string, number[]>()
  net.edges.forEach((e, k) => {
    for (const name of e.names) {
      if (net.cut.has(name) || name.includes('?')) continue
      const own = byName.get(name)
      if (own) own.push(k)
      else byName.set(name, [k])
    }
  })
  const out: Known[] = []
  for (const [name, all] of byName) {
    const at = new Map<number, number[]>()
    const put = (n: number, k: number) => void (at.get(n)?.push(k) ?? at.set(n, [k]))
    for (const k of all) (put(net.edges[k].a, k), put(net.edges[k].b, k))
    const seen = new Set<number>()
    const groups: number[][] = []
    for (const first of all) {
      if (seen.has(first)) continue
      const group = [first]
      seen.add(first)
      for (const k of group)
        for (const n of [net.edges[k].a, net.edges[k].b])
          for (const next of at.get(n)!) if (!seen.has(next)) (seen.add(next), group.push(next))
      groups.push(group)
    }
    for (const group of groups) {
      const known = walk(net, name, group, at)
      // Une ligne en plusieurs morceaux est incomplète ; deux boucles de même nom sont deux balades.
      if (known && (known.closed || groups.length === 1)) out.push(known)
    }
  }
  return out
}

function walk(net: Network, name: string, group: number[], around: Map<number, number[]>): Known | null {
  const other = (k: number, n: number) => (net.edges[k].a === n ? net.edges[k].b : net.edges[k].a)
  const metresOf = (l: number[]) => l.reduce((s, k) => s + net.edges[k].metres, 0)
  const once = metresOf(group)
  const all = [...new Set(group.flatMap((k) => [net.edges[k].a, net.edges[k].b]))]
  /** Nombre de passages sur chaque tronçon : 1, puis 2 pour un accès, 0 pour un raccourci ignoré. */
  const times = new Map(group.map((k) => [k, 1]))
  const at = (n: number) => around.get(n)!.filter((k) => times.get(k))
  /** Suite de tronçons jusqu'au prochain croisement. */
  const chain = (n: number, k: number) => {
    const out = [k]
    for (n = other(k, n); at(n).length === 2 && out.length <= group.length; n = other(k, n)) out.push((k = at(n).find((x) => x !== k)!))
    return { out, end: n }
  }
  const ends = all.filter((n) => at(n).length === 1)
  const line = ends.length === 2 && all.every((n) => at(n).length <= 2)
  if (!line) {
    for (const end of ends) for (const k of chain(end, at(end)[0]).out) times.set(k, 2)
    const odd = (n: number) => at(n).reduce((s, k) => s + times.get(k)!, 0) % 2 === 1
    for (let left = once * 0.2; ; ) {
      const bad = new Set(all.filter(odd))
      if (!bad.size) break
      const links = [...bad].flatMap((n) => at(n).filter((k) => times.get(k) === 1).map((k) => chain(n, k))).filter((c) => bad.has(c.end))
      const least = links.map((c) => ({ ...c, metres: metresOf(c.out) })).sort((a, b) => a.metres - b.metres)[0]
      if (!least || (left -= least.metres) < 0) return null
      for (const k of least.out) times.set(k, 0)
    }
  }
  const twice = metresOf(group.filter((k) => times.get(k) === 2))
  const metres = metresOf(group.filter((k) => times.get(k))) + twice
  if (twice > once * 0.25) return null
  // Parcours qui prend chaque tronçon une fois (algorithme de Hierholzer).
  const left = new Map<number, number[]>()
  for (const n of all) left.set(n, around.get(n)!.flatMap((k) => Array<number>(times.get(k)!).fill(k)))
  const stack: { n: number; by: number }[] = [{ n: line ? ends[0] : all.find((n) => at(n).length)!, by: -1 }]
  const nodes: number[] = []
  const edges: number[] = []
  while (stack.length) {
    const { n, by } = stack.at(-1)!
    const k = left.get(n)!.pop()
    if (k === undefined) {
      stack.pop()
      nodes.push(n)
      if (by >= 0) edges.push(by)
      continue
    }
    const to = other(k, n)
    left.get(to)!.splice(left.get(to)!.indexOf(k), 1)
    stack.push({ n: to, by: k })
  }
  // Un raccourci ignoré a pu couper le reste en deux.
  if (edges.length !== group.reduce((s, k) => s + times.get(k)!, 0)) return null
  const part = (test: (e: Edge) => boolean) => edges.reduce((s, k) => s + (test(net.edges[k]) ? net.edges[k].metres : 0), 0) / metres
  return { name, nodes, edges, closed: !line, metres, quality: { marked: part((e) => e.marked), road: part((e) => e.road), rough: part((e) => e.rough), unsure: part((e) => e.unsure), names: [] } }
}

/** Trace d'une suite de tronçons, à partir du nœud de rang `start` pour une boucle. */
export function tracing(net: Network, { nodes, edges, closed }: Known, start = 0): LonLat[] {
  const turn = closed ? start : 0
  const order = [...edges.slice(turn), ...edges.slice(0, turn)]
  let n = nodes[turn]
  return order.flatMap((k, i) => {
    const e = net.edges[k]
    const path = e.a === n ? e.path : e.path.toReversed()
    n = e.a === n ? e.b : e.a
    return i ? path.slice(1) : path
  })
}

/** Rend la main au navigateur entre deux calculs. */
export const breathe = (signal: AbortSignal) => new Promise<void>((r) => setTimeout(r, 0)).then(() => signal.throwIfAborted())
