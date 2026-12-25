import { distance, climb, densify, type LonLat } from './geo'
import type { Camp } from './camp'
import type { Sight } from './sights'
import type { Network } from './trails'

/** Carnet de route d'un parcours créé ici : les chemins à suivre, ce qu'on croise, et des conseils pour ce jour-là. */

export type Mark = { /** Mètres depuis le départ. */ d: number; at: LonLat; kind: 'park' | 'path' | 'turn' | 'sight' | 'night' | 'end'; text: string; /** Place de tente ou de parking, à l'écart de la trace. */ aside?: LonLat }
export type Guide = { marks: Mark[]; tips: string[] }
type Ele = (p: { lon: number; lat: number }) => number | null
type Edge = Network['edges'][number]
type Piece = { from: number; to: number; edge: Edge | null }

const round = (m: number) => (m < 1000 ? `${Math.max(50, Math.round(m / 50) * 50)} m` : `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`)
const kmAt = (m: number) => `km ${(m / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`

const known = new WeakMap<Network, Map<string, number>>()
const nodesOf = (net: Network) => {
  let m = known.get(net)
  // Des nœuds s'ajoutent quand on place les lieux.
  if (!m || m.size < net.nodes.length) known.set(net, (m = new Map(net.nodes.map((p, i) => [p.join(), i]))))
  return m
}
/** Tronçons du réseau suivis par la trace, dans l'ordre. */
export function follow(net: Network, track: LonLat[]): Piece[] {
  const nodes = nodesOf(net)
  const out: Piece[] = []
  let [last, node] = [0, nodes.get(track[0].join())]
  for (let i = 1; i < track.length; i++) {
    const n = nodes.get(track[i].join())
    if (n === undefined && i < track.length - 1) continue
    const middle = track[(last + i) >> 1].join()
    const edge = node === undefined || n === undefined ? undefined
      : net.from[node].map((k) => net.edges[k]).find((e) => (e.a === node ? e.b : e.a) === n && e.path.length === i - last + 1 && e.path.some((p) => p.join() === middle))
    out.push({ from: last, to: i, edge: edge ?? null })
    ;[last, node] = [i, n]
  }
  return out
}

/** Angle (degrés) dont on tourne en `i` : négatif à gauche. */
function turnAt(track: LonLat[], i: number): number {
  const reach = (step: number) => {
    let k = i
    for (let m = 0; m < 30 && track[k + step]; k += step) m += distance(track[k], track[k + step])
    return track[k]
  }
  const bearing = (a: LonLat, b: LonLat) => (Math.atan2((b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180), b[1] - a[1]) * 180) / Math.PI
  return ((bearing(track[i], reach(1)) - bearing(reach(-1), track[i]) + 540) % 360) - 180
}
export function direction(angle: number): string {
  const [size, side] = [Math.abs(angle), angle < 0 ? 'à gauche' : 'à droite']
  return size < 25 ? 'tout droit' : size < 60 ? `légèrement ${side}` : size < 135 ? side : `en épingle ${side}`
}

type Label = { text: string; route: boolean }
const labels = (e: Edge | null): Label[] => (e ? [...e.names.filter((n) => !n.includes('?')).map((text) => ({ text, route: true })), ...(e.title && !e.names.includes(e.title) ? [{ text: e.title, route: false }] : [])] : [])
const GROUND = ['un sentier', 'un chemin', 'une voie revêtue', 'une petite route', 'une route']
const isGr = (t: string) => t.startsWith('GR')

type Run = { from: number; to: number; label: Label | null }
/** Découpe la trace en suites qui portent le même nom : la plus longue possible à chaque fois, malgré de courtes interruptions. */
export function runs(pieces: Piece[], d: number[]): Run[] {
  const GAP = 200
  const has = (p: Piece, l: Label) => labels(p.edge).some((x) => x.text === l.text)
  const reach = (i: number, l: Label) => {
    let end = i
    for (let j = i; j < pieces.length && d[pieces[j].from] - d[pieces[end].to] <= GAP; j++) if (has(pieces[j], l)) end = j
    return end
  }
  const out: Run[] = []
  for (let i = 0; i < pieces.length; ) {
    let best: { end: number; value: number; label: Label } | null = null
    for (const label of labels(pieces[i].edge)) {
      const end = reach(i, label)
      const metres = d[pieces[end].to] - d[pieces[i].from]
      const value = metres * (label.route ? 1.5 : 1) * (isGr(label.text) ? 1.3 : 1)
      if (metres >= 150 && (!best || value > best.value)) best = { end, value, label }
    }
    const old = out.at(-1)
    if (best) {
      out.push({ from: i, to: best.end, label: best.label })
      i = best.end + 1
    } else if (old && !old.label) (old.to = i++)
    else out.push({ from: i, to: i++, label: null })
  }
  // Quelques mètres sans nom entre deux chemins ne méritent pas une ligne.
  return out.filter((r, i) => {
    const short = i > 0 && !r.label && d[pieces[r.to].to] - d[pieces[r.from].from] < 120
    if (short) out[i - 1].to = r.to
    return !short
  })
}

function named(l: Label, sign: string | undefined): string {
  if (!l.route) return `« ${l.text} »`
  const paint = sign ? ` (balisage ${sign})` : ' (balisé)'
  return isGr(l.text) ? `le ${l.text}${paint}` : `« ${l.text} »${paint}`
}
const upper = (s: string) => s[0].toUpperCase() + s.slice(1)

/** « Place pour 2 tentes à environ 80 m du sentier, au nord-est. » */
export const campText = (c: Camp) => `Place pour ${c.tents > 1 ? `${c.tents} tentes` : 'une tente'} à environ ${Math.max(10, Math.round(c.metres / 10) * 10)} m du sentier, ${c.side}.`

export type Outing = {
  net: Network
  /** Trace exacte, avant simplification ; l'aller seul pour un aller-retour. */
  track: LonLat[]
  back: boolean
  ele: Ele
  sights: Sight[]
  nights?: { at: LonLat; name: string; camp?: Camp }[]
  /** Sources, fontaines et refuges des environs. */
  waters: { at: LonLat; name: string }[]
  /** Marche (h) de la plus longue journée. */
  hours: number
  top: number | null
  date: string
}

export function guideFor(o: Outing): Guide {
  const { net, track, ele } = o
  const d = [0]
  for (let i = 1; i < track.length; i++) d.push(d[i - 1] + distance(track[i - 1], track[i]))
  const total = d.at(-1)!
  const pieces = follow(net, track)
  const marks: Mark[] = []
  const add = (i: number, kind: Mark['kind'], text: string) => marks.push({ d: d[i], at: track[i], kind, text })
  const branches = (i: number) => net.from[nodesOf(net).get(track[i].join()) ?? -1]?.length ?? 0

  for (const [r, run] of runs(pieces, d).entries()) {
    const [from, to] = [pieces[run.from].from, pieces[run.to].to]
    const metres = d[to] - d[from]
    const line = densify(track.slice(from, to + 1), 60).map(ele).filter((z) => z !== null)
    const { up, down } = climb(line)
    const slope = [up >= 50 && `+${Math.round(up / 10) * 10} m`, down >= 50 && `−${Math.round(down / 10) * 10} m`].filter(Boolean).join(', ')
    const kind = run.label ? null : Math.round(pieces.slice(run.from, run.to + 1).reduce((s, p) => s + (p.edge?.kind ?? 0) * (d[p.to] - d[p.from]), 0) / (metres || 1))
    const what = run.label ? named(run.label, net.signs.get(run.label.text)) : GROUND[kind!]
    const verb = r === 0 ? `Pars ${run.label?.route ? 'en suivant' : 'sur'} ${what}` : run.label?.route ? `${upper(direction(turnAt(track, from)))}, suis ${what}` : `${upper(direction(turnAt(track, from)))}, prends ${what}`
    add(from, 'path', `${verb} sur ${round(metres)}${slope && ` (${slope})`}.`)
    if (run.label?.route) continue
    // Sans balise à suivre, chaque vraie bifurcation compte.
    let last = d[from]
    for (const p of pieces.slice(run.from + 1, run.to + 1)) {
      const angle = turnAt(track, p.from)
      if (branches(p.from) < 3 || Math.abs(angle) < 45 || d[p.from] - last < 120) continue
      last = d[p.from]
      add(p.from, 'turn', `Au croisement, ${direction(angle)}.`)
    }
  }
  const index = new Map(track.map((p, i) => [p.join(), i]).toReversed() as [string, number][])
  for (const s of o.sights as (Sight & { node?: number })[]) {
    const i = s.node === undefined ? undefined : index.get(net.nodes[s.node]?.join())
    if (i === undefined) continue
    const z = s.kind === 'summit' || s.kind === 'pass' ? s.ele : null
    add(i, 'sight', `${upper(s.name || (s.kind === 'waterfall' ? 'cascade' : 'point de vue'))}${z === null ? '' : ` (≈ ${Math.round(z)} m)`}`)
  }
  o.nights?.forEach((n, k) => {
    const i = track.reduce((best, p, j) => (distance(p, n.at) < distance(track[best], n.at) ? j : best), 0)
    add(i, 'night', `Nuit ${k + 1} : ${n.name}${n.camp ? `. ${campText(n.camp)}` : ''}`)
    if (n.camp) marks.at(-1)!.aside = n.camp.at
  })
  add(track.length - 1, 'end', o.back ? 'Demi-tour : retour par le même chemin.' : 'Retour au départ.')
  const order = { park: -1, sight: 0, night: 1, path: 2, turn: 3, end: 4 }
  marks.sort((a, b) => a.d - b.d || order[a.kind] - order[b.kind])
  // Un virage juste avant un autre repère de direction ferait doublon.
  const clear = marks.filter((m, i) => m.kind !== 'turn' || !marks.slice(i + 1).some((n) => (n.kind === 'path' || n.kind === 'end') && n.d - m.d < 60))
  return { marks: clear, tips: tips(o, d, pieces, total) }
}

/** Heure du coucher du soleil ; null là où l'on ne sait pas la calculer. Formule courte, à quelques minutes près. */
export function sunset([lon, lat]: LonLat, date: string): Date | null {
  const rad = Math.PI / 180
  const noon = Date.parse(`${date}T12:00:00Z`)
  const n = Math.round(noon / 86400_000 + 2440587.5 - 2451545)
  const j = n - lon / 360
  const m = (357.5291 + 0.98560028 * j) % 360
  const c = 1.9148 * Math.sin(m * rad) + 0.02 * Math.sin(2 * m * rad)
  const l = (m + c + 282.9372) % 360
  const transit = 2451545 + j + 0.0053 * Math.sin(m * rad) - 0.0069 * Math.sin(2 * l * rad)
  const tilt = Math.asin(Math.sin(l * rad) * Math.sin(23.44 * rad))
  const w = Math.acos((Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(tilt)) / (Math.cos(lat * rad) * Math.cos(tilt)))
  return Number.isNaN(w) ? null : new Date((transit + w / (2 * Math.PI) - 2440587.5) * 86400_000)
}
const clock = (t: Date) => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).replace(':', ' h ')

function tips(o: Outing, d: number[], pieces: Piece[], total: number): string[] {
  const { track, ele, hours, date } = o
  const [month, start] = [Number(date.slice(5, 7)), track[0]]
  const summer = month >= 6 && month <= 8
  const out: string[] = []

  const dusk = sunset(start, date)
  if (dusk) {
    // Un cinquième de pauses, et une heure de marge avant la nuit.
    const QUARTER = 900_000
    const latest = new Date(Math.floor((dusk.getTime() - (hours * 1.2 + 1) * 3600_000) / QUARTER) * QUARTER)
    out.push(`Soleil couché vers ${clock(dusk)} : pars avant ${clock(latest)} au plus tard${summer ? ', et plutôt tôt le matin à cause de la chaleur et des orages' : ''}.`)
  }

  const litres = Math.max(1, Math.round(hours * (summer ? 0.75 : 0.5) * 2) / 2)
  const line = densify(track, 50)
  const near = o.waters.flatMap((w) => {
    let best = { metres: 150, d: -1 }
    for (const p of line) {
      if (Math.abs(p.lat - w.at[1]) > 0.002) continue
      const metres = distance([p.lon, p.lat], w.at)
      if (metres < best.metres) best = { metres, d: p.d }
    }
    return best.d < 0 ? [] : [{ name: w.name || 'source ou fontaine', d: best.d }]
  }).sort((a, b) => a.d - b.d)
  const water = near.slice(0, 4).map((w) => `${w.name} (${kmAt(w.d)})`).join(', ')
  out.push(`Eau : prévois environ ${litres.toLocaleString('fr-FR')} L par personne${o.nights?.length ? ' et par jour' : ''}. ${water ? `Sur le chemin : ${water}. Parfois à sec, à traiter avant de boire.` : 'Aucun point d’eau repéré sur le chemin.'}`)

  const hard = pieces.filter((p) => p.edge?.hard)
  const metres = hard.reduce((s, p) => s + d[p.to] - d[p.from], 0)
  if (metres > 30) out.push(`Passages raides ou exposés (difficulté T3) sur ${round(metres)}, à partir du ${kmAt(d[hard[0].from])} : pied sûr et bonnes chaussures, à éviter mouillé.`)

  const z = line.map(ele)
  let steep = { grade: 0.2, at: 0 }
  // Pente moyenne sur 400 m : de quoi fatiguer les genoux.
  for (let i = 0; i + 8 < line.length; i++) {
    const [a, b] = [z[i], z[i + 8]]
    if (a === null || b === null) continue
    const grade = (o.back ? Math.abs(a - b) : a - b) / (line[i + 8].d - line[i].d)
    if (grade > steep.grade) steep = { grade, at: line[i].d }
  }
  if (steep.at || steep.grade > 0.2) out.push(`Descente raide vers le ${kmAt(steep.at)}${o.back ? ', au retour' : ''} (${steep.grade > 0.45 ? 'plus de 45' : `environ ${Math.round(steep.grade * 20) * 5}`} %) : des bâtons aident, attention si c'est mouillé.`)

  if (!o.nights?.length && total > 5000) {
    const rest = (o.sights as (Sight & { node?: number })[]).flatMap((s) => {
      const p = s.node === undefined ? null : o.net.nodes[s.node]
      const i = p ? track.findIndex((q) => q.join() === p.join()) : -1
      const part = d[i] / total
      return i >= 0 && s.name && s.kind !== 'cave' && part > (o.back ? 0.6 : 0.35) && part < (o.back ? 1.01 : 0.75) ? [{ s, at: d[i] }] : []
    })[0]
    if (rest) out.push(`Bonne pause : ${rest.s.name}, au ${kmAt(rest.at)}.`)
  }

  const south = (start[1] < 44.5 && start[0] > 2.5) || start[1] < 43.1
  if (south && month >= 6 && month <= 9) out.push('Risque d’incendie : de juin à septembre, l’accès aux massifs du Sud peut être interdit du jour au lendemain. Vérifie la carte de la préfecture la veille au soir.')
  if ((month >= 9 || month <= 2)) out.push('Période de chasse : porte une couleur vive et reste sur le chemin.')
  if (month >= 6 && month <= 10 && (o.top ?? 0) > 1300) out.push('Troupeaux possibles : contourne-les largement et calmement, des chiens de protection les gardent souvent.')
  if (summer && (o.top ?? 0) > 1800) out.push('Orages fréquents l’après-midi en altitude : sois redescendu des crêtes en début d’après-midi.')
  return out
}

/** Prochaine indication après `d` mètres, avec la distance qui reste. */
export function upcoming(marks: Mark[], d: number): { mark: Mark; gap: number } | null {
  // Juste après un croisement, le GPS hésite : l'indication reste affichée encore 20 m.
  const mark = marks.find((m) => m.kind !== 'park' && m.d > d - 20)
  return mark ? { mark, gap: Math.max(0, mark.d - d) } : null
}

export type Span = { from: number; to: number }
/** Portion de la trace (rangs dans `line`) que décrit chaque repère ; un seul point pour un lieu ou une nuit. */
export function portions(marks: Mark[], line: { lon: number; lat: number; d: number }[]): Span[] {
  if (!marks.length || line.length < 2) return []
  const [end, total] = [marks.at(-1)!.d, line.at(-1)!.d]
  // Le carnet d'un aller-retour ne décrit que l'aller.
  const back = total > 1.5 * end
  // La trace est simplifiée : ses distances s'écartent peu à peu de celles du carnet.
  const scale = end ? total / (back ? 2 : 1) / end : 1
  const at = marks.map((m) => {
    let [best, least] = [0, Infinity]
    line.forEach((p, i) => {
      // Là où la trace repasse au même endroit, la distance parcourue départage.
      const gap = distance([p.lon, p.lat], m.at) + 0.1 * Math.abs(p.d - m.d * scale)
      if (gap < least) [best, least] = [i, gap]
    })
    return best
  })
  return marks.map((m, k) => {
    const from = at[k]
    if (m.kind === 'end') return { from, to: back ? line.length - 1 : from }
    if (m.kind !== 'path' && m.kind !== 'turn') return { from, to: from }
    const next = marks.findIndex((n, j) => j > k && (n.kind === 'path' || n.kind === 'end' || (m.kind === 'turn' && n.kind === 'turn')))
    return { from, to: Math.max(from, next < 0 ? line.length - 1 : at[next]) }
  })
}
/** Un seul point déborde sur ses voisins, sinon il n'y aurait pas de ligne à montrer. */
export const widen = ({ from, to }: Span, count: number): Span => (from === to ? { from: Math.max(0, from - 1), to: Math.min(count - 1, to + 1) } : { from, to })
