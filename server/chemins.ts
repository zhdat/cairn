/** Chemins et petites routes d'OpenStreetMap, avec leur balisage : de quoi calculer un itinéraire de randonnée. */

/** Carrés d'un quart de degré, numérotés depuis (0°, 0°). */
export const CHEMINS_PER_DEGREE = 4
export type Way = {
  id: number
  /** 0 sentier, 1 chemin, 2 voie revêtue sans voitures, 3 petite route, 4 grande route. */
  k: number
  /** Balisage : 0 aucun, 1 local, 2 GR ou plus. */
  m: number
  /** Passage de difficulté T3. */
  hard: boolean
  /** État d'un sentier ou d'un chemin, d'après `groundOf`. Absent : voie carrossable, ou région installée avant que l'état soit gardé. */
  g?: number
  /** Itinéraires qui passent là, rangs dans `names`. */
  n: number[]
  /** Nom propre de la voie, rang dans `names`. Absent sans nom. */
  w?: number
  /** Longitudes et latitudes en millionièmes de degré, chacune par rapport à la précédente. */
  p: number[]
}
/** Parking d'OpenStreetMap. */
export type Park = {
  /** Longitude et latitude en millionièmes de degré. */
  at: [number, number]
  name?: string
  /** Privé ou réservé : gardé pour ne pas y envoyer quelqu'un d'après une autre source. */
  closed?: true
  /** Emplacements au bord de la route. */
  side?: true
  /** Sol naturel : presque toujours un départ de promenade. */
  wild?: true
  fee?: boolean
  places?: number
}
export function parkOf(t: Record<string, string>, lon: number, lat: number): Park | null {
  if (t.amenity !== 'parking') return null
  const open = /^(yes|public|permissive|designated|destination)$/
  const closed = [t.access, t.motor_vehicle, t.motorcar].some((v) => v && !open.test(v)) || /underground|multi-storey|garage|carport|rooftop|sheds/.test(t.parking ?? '')
  const places = Number(t.capacity)
  return {
    at: [Math.round(lon * 1e6), Math.round(lat * 1e6)],
    ...(t.name && { name: t.name }),
    ...(closed && { closed: true as const }),
    ...(/^(lay_by|street_side|on_kerb|half_on_kerb|shoulder)$/.test(t.parking ?? '') && { side: true as const }),
    ...(/^(unpaved|gravel|fine_gravel|compacted|ground|dirt|earth|grass|sand|pebblestone)/.test(t.surface ?? '') && { wild: true as const }),
    ...(t.fee && { fee: t.fee !== 'no' }),
    ...(Number.isInteger(places) && places > 0 && { places }),
  }
}

/** `signs` : couleur du balisage, par nom d'itinéraire. */
export type Cell = { ways: Way[]; names: string[]; signs?: Record<string, string>; parks?: Park[] }

type Tags = Record<string, string>
export type Element = {
  type: string
  id: number
  tags?: Tags
  geometry?: { lon: number; lat: number }[]
  members?: { type: string; ref: number }[]
}

const WALKED = /^(path|footway|track|bridleway|steps|pedestrian|cycleway|living_street|residential|unclassified|service|tertiary|secondary|primary)$/
export function cheminsQuery(x: number, y: number): string {
  const box = [y, x, y + 1, x + 1].map((v) => v / CHEMINS_PER_DEGREE).join()
  return (
    `way[highway~"${WALKED.source}"]["area"!="yes"]["service"!~"^(driveway|parking_aisle)$"]["footway"!~"^(sidewalk|crossing)$"](${box})->.w;` +
    '.w out body geom qt;rel(bw.w)[type=route][route~"^(hiking|foot)$"];out body qt;'
  )
}

/** Interdit à pied d'après OpenStreetMap ; un accès fermé peut rester ouvert aux piétons. */
const barred = (t: Tags) => {
  const closed = (v?: string) => v === 'no' || v === 'private'
  return closed(t.foot) || (closed(t.access) && !/^(yes|designated|permissive)$/.test(t.foot ?? ''))
}
/** Sentier ou chemin interdit au public, à montrer sur la carte. Les rues et allées privées n'apprendraient rien. */
export const isClosed = (t: Tags) => /^(path|footway|track|bridleway|steps)$/.test(t.highway ?? '') && barred(t)
/** Tracé d'un sentier interdit, codé comme `Way.p`. */
export type Closed = { id: number; p: number[] }

const HARD = /^(asphalt|paved|concrete|paving_stones|sett|chipseal)/
/** Nature de la voie ; null si on ne doit pas y envoyer quelqu'un. */
export function kindOf(t: Tags): number | null {
  if (barred(t)) return null
  // Au-delà de T3, ou sentier invisible : personne n'a relu l'itinéraire proposé.
  if (/alpine/.test(t.sac_scale ?? '') || /^(horrible|no)$/.test(t.trail_visibility ?? '')) return null
  const paved = HARD.test(t.surface ?? '')
  switch (t.highway) {
    case 'path': case 'bridleway': case 'steps':
      return paved ? 2 : 0
    case 'track':
      return paved || t.tracktype === 'grade1' ? 2 : 1
    // Sans précision, c'est presque toujours un trottoir ou une allée.
    case 'footway':
      return t.surface && !paved ? 0 : 2
    case 'pedestrian': case 'cycleway':
      return 2
    case 'primary': case 'secondary':
      return 4
    default:
      return t.surface && !paved ? 1 : 3
  }
}

/** Voies à garder : celles qu'on peut suivre à pied, sans les trottoirs ni les allées de parking. Même choix que `cheminsQuery`. */
export const useful = (t: Tags) =>
  WALKED.test(t.highway ?? '') && t.area !== 'yes' && !/^(driveway|parking_aisle)$/.test(t.service ?? '') && !/^(sidewalk|crossing)$/.test(t.footway ?? '')

const COLORS: Record<string, string> = {
  red: 'rouge', blue: 'bleu', green: 'vert', yellow: 'jaune', black: 'noir', white: 'blanc', orange: 'orange', brown: 'marron', purple: 'violet', gray: 'gris',
}
/** Couleur des balises. GR et GR de Pays ont les leurs dans toute la France ; ailleurs, seulement si OpenStreetMap la donne. */
export function signOf(t: Tags): string | null {
  const title = `${t.ref ?? ''} ${t.name ?? ''}`
  if (/\bGR ?P\b|\bGR ?Pays|GR® ?de pays|GR de pays/i.test(title)) return 'jaune et rouge'
  if (/^GR ?\d/.test(t.ref ?? '')) return 'blanc et rouge'
  const front = (t['osmc:symbol'] ?? '').split(':')[2] ?? ''
  return COLORS[/^[a-z]+/.exec(front)?.[0] ?? ''] ?? null
}

export type Marks = { signs: Record<string, string>; names: string[]; of: Map<number, { m: number; n: number[] }> }
/** Balisage de chaque voie, d'après les itinéraires qui l'empruntent. */
export function marking(relations: Pick<Element, 'tags' | 'members'>[]): Marks {
  const names: string[] = []
  const rank = new Map<string, number>()
  const of: Marks['of'] = new Map()
  const signs: Marks['signs'] = {}
  for (const { tags: t = {}, members } of relations) {
    if (t.state === 'proposed') continue
    const gr = t.ref?.startsWith('GR')
    const level = /^(iwn|nwn|rwn)$/.test(t.network ?? '') || gr ? 2 : 1
    const name = gr ? t.ref : (t.name ?? '')
    let at = rank.get(name) ?? -1
    const sign = name && signOf(t)
    if (sign) signs[name] ??= sign
    if (name && at < 0) rank.set(name, (at = names.push(name) - 1))
    for (const { type, ref } of members ?? []) {
      if (type !== 'way') continue
      const old = of.get(ref) ?? { m: 0, n: [] }
      of.set(ref, { m: Math.max(old.m, level), n: at < 0 || old.n.includes(at) ? old.n : [...old.n, at] })
    }
  }
  return { names, of, signs }
}

/** Différences successives, en millionièmes de degré. */
export function encode(points: { lon: number; lat: number }[]): number[] {
  let [x, y] = [0, 0]
  return points.flatMap((g) => {
    const [lon, lat] = [Math.round(g.lon * 1e6), Math.round(g.lat * 1e6)]
    const step = [lon - x, lat - y]
    ;[x, y] = [lon, lat]
    return step
  })
}
export const isHard = (t: Tags) => t.sac_scale === 'demanding_mountain_hiking'

/** États d'un sentier. */
export const GROUND = { smooth: 0, fair: 1, unknown: 2, rough: 3, neglected: 4 } as const
/** Ce qu'OpenStreetMap dit du terrain. Un sentier sans aucune précision est « inconnu », pas bon : c'est souvent une simple trace dans les fourrés. */
export function groundOf(t: Tags): number {
  const lost = [t.overgrown, t.abandoned, t.disused].some((v) => v && v !== 'no')
  if (lost || /vegetation|fallen_tree/.test(t.obstacle ?? '') || /^(bad|horrible|no)$/.test(t.trail_visibility ?? '') || t.smoothness === 'impassable') return GROUND.neglected
  if (
    isHard(t) || /alpine/.test(t.sac_scale ?? '') || /^(very_)?horrible$/.test(t.smoothness ?? '') || /^(rock|bare_rock|stone|scree|pebblestone|mud|sand)$/.test(t.surface ?? '') ||
    t.trail_visibility === 'intermediate' || t.tracktype === 'grade5' || t.informal === 'yes' || /^[3-6]/.test(t['mtb:scale'] ?? '') || t.highway === 'steps'
  ) return GROUND.rough
  if (t.sac_scale === 'mountain_hiking') return GROUND.fair
  if (t.highway === 'track' || t.sac_scale === 'hiking' || /^(compacted|fine_gravel|dirt|earth|ground|grass)$/.test(t.surface ?? '') || /^[01]/.test(t['mtb:scale'] ?? '')) return GROUND.smooth
  return t.trail_visibility || t.surface || t.smoothness || t['mtb:scale'] ? GROUND.fair : GROUND.unknown
}

const own = (name: string | undefined, names: string[]) => (name ? { w: (names.indexOf(name) + 1 || names.push(name)) - 1 } : {})
/** Une réponse d'Overpass. */
export function toCell(elements: Element[]): Cell {
  const { names, of, signs } = marking(elements.filter((e) => e.type === 'relation'))
  const ways = elements.flatMap((w): Way[] => {
    const k = w.type === 'way' ? kindOf(w.tags ?? {}) : null
    if (k === null || !w.geometry || w.geometry.length < 2) return []
    return [{ id: w.id, k, ...(of.get(w.id) ?? { m: 0, n: [] }), hard: isHard(w.tags ?? {}), ...(k < 2 && { g: groundOf(w.tags ?? {}) }), ...own(w.tags?.name, names), p: encode(w.geometry) }]
  })
  return { ways, names, signs }
}

/** Un carré à cheval sur plusieurs régions : une voie présente dans deux fichiers n'est gardée qu'une fois. */
export function merge(cells: Cell[]): Cell {
  const names: string[] = []
  const ways = new Map<number, Way>()
  for (const c of cells) {
    const at = c.names.map((n) => (names.indexOf(n) + 1 || names.push(n)) - 1)
    for (const w of c.ways) if (!ways.has(w.id)) ways.set(w.id, { ...w, n: w.n.map((i) => at[i]), ...(w.w !== undefined && { w: at[w.w] }) })
  }
  return { ways: [...ways.values()], names, signs: Object.assign({}, ...cells.map((c) => c.signs)), parks: [...new Map(cells.flatMap((c) => c.parks ?? []).map((p) => [p.at.join(), p])).values()] }
}
