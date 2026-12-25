import { ZONES, type Zone } from '../server/zones'
import { distance, type LonLat } from './geo'

/** Secteurs à portée de voiture, et ce que la BD TOPO de l'IGN sait autour d'un point. */

export const shuffle = <T>(all: T[], random = Math.random): T[] =>
  all.map((v) => [random(), v] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v)

/** Le mois où la montagne haute est en général sous la neige : novembre à mai. */
export const wintry = (date: string) => [11, 12, 1, 2, 3, 4, 5].includes(Number(date.slice(5, 7)))

const rad = Math.PI / 180
/** Point à `metres` d'un autre, dans une direction donnée en degrés (0 : nord, 90 : est). */
export function offset([lon, lat]: LonLat, metres: number, bearing: number): LonLat {
  const d = metres / 111_195
  return [lon + (d * Math.sin(bearing * rad)) / Math.cos(lat * rad), lat + d * Math.cos(bearing * rad)]
}
/** Ouest, sud, est, nord. */
export type Box = [number, number, number, number]
export const around = (at: LonLat, metres: number): Box => {
  const [dy, dx] = [metres / 111_195, metres / 111_195 / Math.cos(at[1] * rad)]
  return [at[0] - dx, at[1] - dy, at[0] + dx, at[1] + dy]
}

/** Polygones au format GeoJSON : pour chacun, le contour puis ses trous. */
export type Polygons = LonLat[][][]
export function inside([x, y]: LonLat, polygons: Polygons): boolean {
  return polygons.some((rings) => {
    let odd = false
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [[ax, ay], [bx, by]] = [ring[i], ring[j]]
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd
      }
    return odd
  })
}

type Geometry = { type: string; coordinates: unknown }
export const polygonsOf = (g: Geometry | null): Polygons =>
  g?.type === 'Polygon' ? [g.coordinates as LonLat[][]] : g?.type === 'MultiPolygon' ? (g.coordinates as Polygons) : []

/** L'IGN refuse les rafales : cinq demandes à la fois, les suivantes attendent. */
const queue: (() => void)[] = []
let busy = 0
async function inTurn<T>(run: () => Promise<T>): Promise<T> {
  if (busy >= 5) await new Promise<void>((go) => queue.push(go))
  else busy++
  try {
    return await run()
  } finally {
    const next = queue.shift()
    if (next) next()
    else busy--
  }
}

export type Feature = { properties: Record<string, unknown>; geometry: Geometry | null }
/** Objets d'une couche de la Géoplateforme. Une liste coupée est refusée si `whole` : elle ferait croire à une absence. */
export const layer = (type: string, box: Box, signal: AbortSignal, options: { filter?: string; whole?: boolean } = {}): Promise<Feature[]> => inTurn(() => (signal.throwIfAborted(), ask(type, box, signal, options)))
async function ask(type: string, box: Box, signal: AbortSignal, { filter, whole }: { filter?: string; whole?: boolean }): Promise<Feature[]> {
  const count = 1000
  const [w, s, e, n] = box.map((v) => v.toFixed(5))
  // Dans un filtre, il faut nommer le champ de géométrie, qui change d'une couche à l'autre ; `filter` ne sert qu'à la BD TOPO.
  const where = filter ? `CQL_FILTER=${encodeURIComponent(`BBOX(geometrie,${w},${s},${e},${n},'EPSG:4326') AND ${filter}`)}` : `BBOX=${w},${s},${e},${n},EPSG:4326`
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(
      `https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&TYPENAMES=${type}&COUNT=${count}&${where}`,
      { signal: AbortSignal.any([signal, AbortSignal.timeout(25_000)]) },
    )
    if (res.ok) {
      const { features } = (await res.json()) as { features: Feature[] }
      if (whole && features.length >= count) throw new Error(`${type} : liste incomplète`)
      return features
    }
    if (attempt >= (res.status === 429 ? 4 : 2) || (res.status !== 429 && res.status < 500)) throw new Error(`Données IGN : HTTP ${res.status}`)
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)))
    signal.throwIfAborted()
  }
}

export type Spot = { kind: 'lake' | 'water' | 'hut' | 'parking'; name: string; at: LonLat; /** Refuge gardé, parking aménagé pour la promenade, ou source naturelle. */ main: boolean }

export function middle(g: Geometry | null): LonLat | null {
  if (g?.type === 'Point') return (g.coordinates as number[]).slice(0, 2) as LonLat
  const ring = polygonsOf(g)[0]?.[0]
  if (!ring) return null
  const [x, y] = ring.reduce((a, p) => [a[0] + p[0], a[1] + p[1]], [0, 0])
  return [x / ring.length, y / ring.length]
}

const LAYERS: Record<Spot['kind'], { type: string; filter: string }> = {
  // Les retenues sans nom sont surtout des bassins de neige de culture.
  lake: { type: 'BDTOPO_V3:plan_d_eau', filter: "nature IN ('Lac','Retenue','Retenue-barrage') AND toponyme IS NOT NULL" },
  water: { type: 'BDTOPO_V3:detail_hydrographique', filter: "nature IN ('Source','Source captée','Fontaine')" },
  hut: { type: 'BDTOPO_V3:zone_d_activite_ou_d_interet', filter: "nature IN ('Refuge','Abri de montagne')" },
  parking: { type: 'BDTOPO_V3:equipement_de_transport', filter: "nature='Parking'" },
}

export async function spots(kind: Spot['kind'], box: Box, signal: AbortSignal): Promise<Spot[]> {
  const { type, filter } = LAYERS[kind]
  const found = await layer(type, box, signal, { filter })
  return found.flatMap(({ properties: p, geometry }) => {
    const at = middle(geometry)
    const detail = String(p.nature_detaillee ?? '')
    // Un réservoir n'est pas un lac où l'on va dormir.
    if (!at || /souterrain|couvert|camping/i.test(detail) || (kind === 'lake' && /^(réserve|réservoir|bassin|retenue)/i.test(String(p.toponyme ?? '')))) return []
    return [{ kind, at, name: typeof p.toponyme === 'string' ? p.toponyme : '', main: detail === 'Refuge gardé' || detail === 'Parking touristique' || p.nature === 'Source' }]
  })
}

/** Nombre de bâtiments à moins de `metres` environ. */
export const buildings = async (at: LonLat, metres: number, signal: AbortSignal) => (await layer('BDTOPO_V3:batiment', around(at, metres), signal)).length

/** Garde les premiers points, en écartant ceux à moins de `metres` d'un point déjà gardé. */
export function spread<T extends { at: LonLat }>(all: T[], metres: number, max: number): T[] {
  const kept: T[] = []
  for (const s of all) {
    if (kept.length >= max) break
    if (kept.every((k) => distance(k.at, s.at) >= metres)) kept.push(s)
  }
  return kept
}

/** Ce qu'on atteint en voiture en `hours` heures. */
export async function reachable(from: LonLat, hours: number, signal: AbortSignal): Promise<Polygons> {
  const res = await fetch(
    `https://data.geopf.fr/navigation/isochrone?point=${from.map((v) => v.toFixed(5)).join()}&resource=bdtopo-valhalla&costValue=${hours * 60}&costType=time` +
      '&timeUnit=minute&profile=car&direction=departure&crs=EPSG:4326',
    { signal: AbortSignal.any([signal, AbortSignal.timeout(60_000)]) },
  )
  if (!res.ok) throw new Error("Le calcul du trajet en voiture (IGN) ne répond pas. Réessaie, ou choisis un départ sur place.")
  return polygonsOf((await res.json()).geometry)
}

/** Secteurs à portée de voiture, dans le désordre ; l'hiver, la haute montagne en dernier. */
export function zonesIn(reach: Polygons, date: string, lake: boolean, random = Math.random): Zone[] {
  const last = (z: Zone) => Number(!!z.high && wintry(date))
  // Le centre d'un massif est loin des routes : il suffit que ses abords soient à portée.
  const near = ({ at }: Zone) => [0, 45, 90, 135, 180, 225, 270, 315].some((turn) => inside(offset(at, 8000, turn), reach))
  return shuffle(ZONES.filter((z) => near(z) && (!lake || z.lakes)), random).sort((a, b) => last(a) - last(b))
}
