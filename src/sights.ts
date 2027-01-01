import { layer, middle, spots, spread, type Box } from './areas'
import { densify, distance, type LonLat } from './geo'
import { explore, type Network } from './trails'

/** Ce qui rend une balade intéressante : où aller, ce qu'on voit en route, et le déroulé. */

export type Mood = 'any' | 'summit' | 'water' | 'ridge' | 'heritage'
type Kind = 'summit' | 'pass' | 'view' | 'lake' | 'waterfall' | 'gorge' | 'cave' | 'heritage'
export type Sight = { kind: Kind; name: string; at: LonLat; ele: number | null; /** Intérêt, de 0 à 2 environ. */ weight: number }
/** Endroit du réseau d'où l'on en profite. */
export type Placed = Sight & { node: number }
type Ele = (p: { lon: number; lat: number }) => number | null

const MOODS: Record<Exclude<Mood, 'any'>, Kind[]> = { summit: ['summit'], water: ['lake', 'waterfall'], ridge: [], heritage: ['heritage'] }
const WEIGHT: Record<Kind, number> = { summit: 0.6, pass: 0.6, view: 0.8, lake: 1.2, waterfall: 1.1, gorge: 0.7, cave: 0.45, heritage: 0.6 }
/** Distance (m) à laquelle le chemin doit passer pour qu'on y soit vraiment. */
const NEAR: Record<Kind, number> = { summit: 70, pass: 90, view: 70, lake: 150, waterfall: 120, gorge: 120, cave: 60, heritage: 60 }
const NATURES: Record<string, Kind> = { Sommet: 'summit', Pic: 'summit', Col: 'pass', Gorge: 'gorge', Grotte: 'cave', Cascade: 'waterfall', 'Point de vue': 'view' }
/** Les églises de village et les monuments aux morts ne font pas une balade. */
const OLD = /^(l['’]|la |le |les )?(ancien\S* )?(chapelle|ermitage|abbaye|prieuré|oratoire|château|fort|tour|ruines|dolmen|menhir|oppidum|borie|commanderie|monastère|chartreuse|vestiges)/i

export async function sightsIn(box: Box, ele: Ele, signal: AbortSignal): Promise<Sight[]> {
  const ask = (type: string, filter: string) => layer(`BDTOPO_V3:${type}`, box, signal, { filter })
  const [ground, falls, places, lakes] = await Promise.all([
    ask('detail_orographique', "nature IN ('Sommet','Pic','Col','Gorge','Grotte')"),
    ask('detail_hydrographique', "nature='Cascade'"),
    ask('zone_d_activite_ou_d_interet', "nature IN ('Point de vue','Culte chrétien','Monument','Ruines','Château','Fort, blockhaus, casemate','Vestige archéologique')"),
    spots('lake', box, signal),
  ])
  const found = [...ground, ...falls, ...places].flatMap(({ properties: p, geometry }): Omit<Sight, 'ele' | 'weight'>[] => {
    const at = middle(geometry)
    const name = typeof p.toponyme === 'string' ? p.toponyme : ''
    const kind = NATURES[String(p.nature)] ?? (OLD.test(name) ? 'heritage' : null)
    // Sans nom, un sommet ou un col n'est souvent qu'une bosse.
    return at && kind && (name || kind === 'waterfall' || kind === 'view') ? [{ kind, name, at }] : []
  })
  return [...found, ...lakes.map(({ at, name }) => ({ kind: 'lake' as const, name, at }))].map((s) => {
    const z = ele({ lon: s.at[0], lat: s.at[1] })
    return { ...s, ele: z, weight: WEIGHT[s.kind] + (s.kind === 'summit' ? Math.min(1, Math.max(0, stands(s.at, z, ele)) / 250) : 0) }
  })
}

/** Point à `east` et `north` mètres. */
const shift = ({ lon, lat }: { lon: number; lat: number }, east: number, north: number) => ({
  lon: lon + east / (111_320 * Math.cos((lat * Math.PI) / 180)), lat: lat + north / 111_320,
})
const TURNS = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => [Math.sin((d * Math.PI) / 180), Math.cos((d * Math.PI) / 180)])
/** De combien un sommet domine ce qui l'entoure à 800 m. */
function stands([lon, lat]: LonLat, z: number | null, ele: Ele): number {
  const all = TURNS.map(([x, y]) => ele(shift({ lon, lat }, 800 * x, 800 * y))).filter((v) => v !== null)
  return z === null || !all.length ? 0 : z - all.reduce((a, b) => a + b, 0) / all.length
}

/**
 * Rattache chaque lieu au point de sentier le plus proche, qui devient un nœud du réseau. Un sommet sans chemin est oublié, comme un
 * col ou un sommet où passe une route.
 */
export function place(net: Network, sights: Sight[]): Placed[] {
  const SIDE = 0.004
  const slots = new Map<string, number[]>()
  const slot = (x: number, y: number) => `${x},${y}`
  sights.forEach(({ at: [lon, lat] }, i) => {
    const [x, y] = [Math.floor(lon / SIDE), Math.floor(lat / SIDE)]
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) (slots.get(slot(x + a, y + b)) ?? slots.set(slot(x + a, y + b), []).get(slot(x + a, y + b))!).push(i)
  })
  const best = sights.map(() => ({ metres: Infinity, edge: -1, at: 0 }))
  const road = sights.map(() => Infinity)
  net.edges.forEach((e, k) =>
    e.path.forEach((p, j) => {
      for (const i of slots.get(slot(Math.floor(p[0] / SIDE), Math.floor(p[1] / SIDE))) ?? []) {
        const d = distance(p, sights[i].at)
        if (e.road) road[i] = Math.min(road[i], d)
        else if (d < best[i].metres) best[i] = { metres: d, edge: k, at: j }
      }
    }),
  )
  const kept = sights.flatMap((s, i) => {
    const { metres, edge, at } = best[i]
    if (metres > NEAR[s.kind] || ((s.kind === 'summit' || s.kind === 'pass') && road[i] < 60)) return []
    return [{ s, point: net.edges[edge].path[at], edge }]
  })
  const cuts = new Map<number, Set<string>>()
  for (const { point, edge } of kept) (cuts.get(edge) ?? cuts.set(edge, new Set()).get(edge)!).add(point.join())
  for (const [k, points] of cuts) split(net, k, points)
  const nodes = new Map(net.nodes.map((p, i) => [p.join(), i]))
  const seen = new Set<string>()
  return kept.flatMap(({ s, point }) => {
    // Le même lieu est parfois décrit deux fois.
    const id = `${s.kind}|${s.name || point.join()}`
    const node = nodes.get(point.join())
    if (node === undefined || seen.has(id)) return []
    seen.add(id)
    return [{ ...s, node }]
  })
}

/** Coupe un tronçon aux points donnés, qui deviennent des nœuds. */
function split(net: Network, k: number, points: Set<string>) {
  const e = net.edges[k]
  const marks = e.path.flatMap((p, i) => (i > 0 && i < e.path.length - 1 && points.has(p.join()) ? [i] : []))
  if (!marks.length) return
  const bounds = [0, ...marks, e.path.length - 1]
  const ids = [e.a, ...marks.map((i) => (net.from.push([]), net.nodes.push(e.path[i]) - 1)), e.b]
  const parts = bounds.slice(1).map((to, i) => {
    const path = e.path.slice(bounds[i], to + 1)
    const metres = path.reduce((s, p, j) => (j ? s + distance(path[j - 1], p) : 0), 0)
    return { ...e, a: ids[i], b: ids[i + 1], path, metres, cost: (e.cost * metres) / (e.metres || 1) }
  })
  net.from[e.b].splice(net.from[e.b].indexOf(k), 1)
  net.edges[k] = parts[0]
  net.from[parts[0].b].push(k)
  for (const p of parts.slice(1)) {
    const id = net.edges.push(p) - 1
    net.from[p.a].push(id)
    net.from[p.b].push(id)
  }
}

const liked = (kind: Kind, mood: Mood) => (mood === 'any' ? 1 : MOODS[mood].includes(kind) ? 2 : 0.6)
export const suits = (l: Looks, mood: Mood) => mood === 'any' || (mood === 'ridge' ? l.ridge >= 600 : l.sights.some((s) => MOODS[mood].includes(s.kind)))

export type Looks = {
  /** Lieux où passe la trace, les plus intéressants d'abord. */
  sights: Sight[]
  /** Mètres sur une crête. */
  ridge: number
  /** Note d'ensemble, de 0 à 3 environ, déroulé compris. */
  value: number
  /** Place du point le plus haut, de 0 (départ) à 1. */
  peak: number
}
/** Ce que vaut une trace. `way` : l'aller seul pour un aller-retour. */
export function looks(way: LonLat[], placed: Placed[], net: Network, ele: Ele, mood: Mood, loop: boolean): Looks {
  const on = new Set(way.map((p) => p.join()))
  const sights = placed.filter((s) => on.has(net.nodes[s.node].join())).sort((a, b) => b.weight * liked(b.kind, mood) - a.weight * liked(a.kind, mood))
  const line = densify(way, 50)
  const total = line.at(-1)!.d || 1
  const z = line.map(ele)
  let [ridge, top] = [0, 0]
  line.forEach((p, i) => {
    if (z[i] !== null && z[i]! > (z[top] ?? -Infinity)) top = i
    if (i && z[i] !== null && isRidge(p, z[i]!, ele)) ridge += p.d - line[i - 1].d
  })
  const stops = new Set(sights.map((s) => net.nodes[s.node].join()))
  const sum = sights.reduce((s, x) => s + x.weight * liked(x.kind, mood), 0)
  const peak = line[top].d / total
  // Le point fort au milieu, ou un peu après : ni dès le départ, ni juste avant de rentrer.
  const late = loop ? Math.max(0, Math.abs(peak - 0.55) - 0.15) : 0
  const value = 1.8 * (1 - Math.exp(-sum / 1.8)) + (mood === 'ridge' ? 1.6 : 0.8) * Math.min(1, ridge / total / 0.35) - 0.8 * late - 4 * (hooks(line, z, stops) / total)
  return { sights, ridge, value, peak }
}

/** Le terrain descend nettement des deux côtés. */
function isRidge(p: { lon: number; lat: number }, z: number, ele: Ele): boolean {
  return TURNS.slice(0, 4).some(([x, y]) => [150, -150].every((m) => z - (ele(shift(p, m * x, m * y)) ?? Infinity) > 22))
}

/** Mètres perdus en crochets : la trace revient tout près d'où elle était, à la même altitude, sans rien avoir à y voir. */
export function hooks(line: { lon: number; lat: number; d: number }[], z: (number | null)[], stops: Set<string>): number {
  let lost = 0
  for (let i = 0; i < line.length; i++)
    for (let j = Math.min(line.length - 1, i + 30); j > i + 7; j--) {
      const [a, b] = [line[i], line[j]]
      if (distance([a.lon, a.lat], [b.lon, b.lat]) > 40 || Math.abs((z[i] ?? 0) - (z[j] ?? 0)) > 12) continue
      // Le départ et l'arrivée d'une boucle se touchent, c'est normal.
      if (i === 0 && j === line.length - 1) continue
      if (!line.slice(i, j + 1).some((p) => stops.has(`${p.lon},${p.lat}`))) lost += b.d - a.d
      i = j
      break
    }
  return lost
}

/** Coût d'un trajet à pied entre deux lieux : part de la demande qu'il remplit. */
export type Share = (metres: number, dz: number) => number
export type Idea = { door: number; stops: number[]; rank: number }
/**
 * Balades qui relient de beaux endroits : un à trois lieux, depuis l'un des départs, pour remplir à peu près la demande. `share` :
 * part de la demande (1 = exactement) prise par un trajet. `away` : écart au relief voulu, d'après la longueur et la montée.
 */
export function ideas(net: Network, doors: number[], placed: Placed[], ele: Ele, share: Share, limit: number, loop: boolean, mood: Mood, max: number, random = Math.random, away: (metres: number, up: number) => number = () => 0): Idea[] {
  const close = placed.filter((s) => doors.some((d) => distance(net.nodes[d], net.nodes[s.node]) < limit * 0.5))
  // Un peu de hasard : la même demande ne redonne pas toujours les mêmes.
  const ranked = close.map((s) => ({ s, w: s.weight * liked(s.kind, mood) * (0.75 + 0.5 * random()) })).sort((a, b) => b.w - a.w)
  const goals = spread(ranked.map((r) => ({ ...r, at: net.nodes[r.s.node] })), 200, 26)
  if (!goals.length) return []
  const height = (n: number) => ele({ lon: net.nodes[n][0], lat: net.nodes[n][1] }) ?? 0
  const from = goals.map((g) => explore(net, g.s.node, limit * 0.7))
  const between = (i: number, n: number) => (from[i].cost[n] === Infinity ? null : { metres: from[i].metres[n], poor: from[i].poor[n], dz: height(n) - height(goals[i].s.node) })
  const inner = goals.map((_, i) => goals.map((g) => between(i, g.s.node)))
  const out: (Idea & { goals: number[] })[] = []
  for (const door of doors) {
    const start = goals.map((_, i) => between(i, door))
    const go = (path: number[], metres: number, part: number, poor: number, value: number, up: number) => {
      const last = path.at(-1)!
      const back = start[last]
      if (!back) return
      const [all, whole, bad] = loop ? [metres + back.metres, part + share(back.metres, back.dz), poor + back.poor] : [2 * metres, part + share(metres, height(door) - height(goals[last].s.node)), 2 * poor]
      // À l'aller et retour, chaque descente se remonte ; une boucle revient à son altitude de départ.
      const climbed = loop ? up + Math.max(0, back.dz) : up + Math.max(0, up - (height(goals[last].s.node) - height(door)))
      // Un seul but : le retour, par un autre chemin, est plus long que l'aller.
      const size = loop && path.length === 1 ? whole * 1.12 : whole
      const gap = Math.abs(Math.log(size))
      const far = Math.max(...path.map((i) => start[i]?.metres ?? 0))
      // Des buts alignés donnent un aller-retour, pas une boucle.
      const flat = loop && path.length > 1 ? Math.max(0, 1.25 - all / (2 * far || 1)) : loop ? 0.12 : 0
      if (gap < 0.35) out.push({ door, stops: path.map((i) => goals[i].s.node), goals: path, rank: 2 * gap + 2 * flat + 1.5 * (bad / all) - 1.8 * (1 - Math.exp(-value / 1.8)) + away(all, climbed) })
      if (path.length === 3 || whole > 1.3) return
      for (let next = 0; next < goals.length; next++) {
        const leg = path.includes(next) ? null : inner[last][next]
        if (leg) go([...path, next], metres + leg.metres, part + share(leg.metres, leg.dz), poor + leg.poor, value + goals[next].w, up + Math.max(0, leg.dz))
      }
    }
    for (let i = 0; i < goals.length; i++) {
      const leg = start[i]
      if (leg) go([i], leg.metres, share(leg.metres, -leg.dz), leg.poor, goals[i].w, Math.max(0, -leg.dz))
    }
  }
  out.sort((a, b) => a.rank - b.rank)
  const uses = new Map<number, number>()
  const kept: Idea[] = []
  const done = new Set<string>()
  for (const o of out) {
    if (kept.length >= max) break
    const id = [...o.goals].sort().join()
    // Pas toujours le même sommet.
    if (done.has(id) || o.goals.some((g) => (uses.get(g) ?? 0) >= 3)) continue
    done.add(id)
    for (const g of o.goals) uses.set(g, (uses.get(g) ?? 0) + 1)
    kept.push(o)
  }
  return kept
}

const LABELS: Record<Kind, [string, string]> = {
  summit: ['sommet', 'sommets'], pass: ['col', 'cols'], view: ['point de vue', 'points de vue'], lake: ['lac', 'lacs'], waterfall: ['cascade', 'cascades'],
  gorge: ['gorge', 'gorges'], cave: ['grotte', 'grottes'], heritage: ['lieu ancien', 'lieux anciens'],
}
/** « 2 sommets, 1 cascade, 1,8 km de crête ». */
export function summary({ sights, ridge }: Pick<Looks, 'sights' | 'ridge'>): string {
  const counts = (Object.keys(LABELS) as Kind[]).flatMap((k) => {
    const n = sights.filter((s) => s.kind === k).length
    return n ? [`${n} ${LABELS[k][n > 1 ? 1 : 0]}`] : []
  })
  if (ridge >= 500) counts.push(`${(ridge / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km de crête`)
  return counts.join(', ')
}
/** Titre d'après les un ou deux plus beaux lieux, pas deux bosses voisines. Vide s'ils n'ont pas de nom, sauf une cascade. */
export function title(sights: Sight[]): string {
  const named = spread(sights.filter((s) => s.name), 700, 2).map((s) => s.name[0].toUpperCase() + s.name.slice(1))
  return named.join(' et ') || (sights.some((s) => s.kind === 'waterfall') ? 'Vers la cascade' : '')
}
