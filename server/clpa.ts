import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import type { Reply } from './bra.ts'

/** Zones d'avalanche de la CLPA (INRAE), par le service WFS de Géorisques. */
const WFS = 'https://mapsref.brgm.fr/wxs/georisques/risques?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=geojson&SRSNAME=EPSG:4326'
/** Le service coupe ses réponses à 500 objets sans le signaler. */
export const CAP = 500
/** Carrés de 1/5 de degré, numérotés depuis (0°, 0°). */
const PER_DEGREE = 5
/** Témoignages et photo-interprétation : zones, puis couloirs dessinés d'un trait. */
const LAYERS = ['zont', 'zonpi', 'lint', 'linpi']
/** La carte est mise à jour une fois par an environ. */
const FRESH = 30 * 86400_000

type Box = [west: number, south: number, east: number, north: number]
type Shape = { type: string; coordinates: unknown }
type Point = [number, number]
/** `areas` : polygones (contour puis trous) ; `lines` : couloirs. */
export type Zones = { areas: Point[][][]; lines: Point[][] }

let running = 0
const waiting: (() => void)[] = []
/** Au plus 6 requêtes à la fois, trois essais chacune. */
async function ask(url: string): Promise<Shape[]> {
  if (running >= 6) await new Promise<void>((go) => waiting.push(go))
  else running++
  try {
    for (let left = 2; ; left--) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(12_000) })
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const text = await res.text()
        if (!text) {
          // Sans aucun objet, le service répond par une page vide : on vérifie que son décompte est bien nul.
          const hits = await fetch(`${url.replace('&OUTPUTFORMAT=geojson', '')}&RESULTTYPE=hits`, { signal: AbortSignal.timeout(12_000) })
          if (hits.ok && (await hits.text()).includes('numberMatched="0"')) return []
          throw new Error('réponse vide')
        }
        const { features } = JSON.parse(text) as { features?: { geometry: Shape }[] }
        if (!Array.isArray(features)) throw new Error('réponse illisible')
        return features.map((f) => f.geometry)
      } catch (e) {
        if (!left) throw e
        await new Promise((r) => setTimeout(r, 400))
      }
    }
  } finally {
    // La place passe directement au suivant.
    const next = waiting.shift()
    if (next) next()
    else running--
  }
}

/** Tous les objets d'une couche dans `box` : une réponse pleine est redemandée en quatre morceaux. */
export async function load(layer: string, box: Box, depth = 0): Promise<Shape[]> {
  const [west, south, east, north] = box
  const found = await ask(`${WFS}&COUNT=${CAP}&TYPENAMES=ms:${layer}&BBOX=${south},${west},${north},${east},urn:ogc:def:crs:EPSG::4326`)
  if (found.length < CAP) return found
  if (depth >= 5) throw new Error('trop de zones au même endroit')
  const [x, y] = [(west + east) / 2, (south + north) / 2]
  const quarters: Box[] = [[west, south, x, y], [x, south, east, y], [west, y, x, north], [x, y, east, north]]
  return (await Promise.all(quarters.map((q) => load(layer, q, depth + 1)))).flat()
}

async function cell(x: number, y: number, range: string): Promise<Zones> {
  const box: Box = [x / PER_DEGREE, y / PER_DEGREE, (x + 1) / PER_DEGREE, (y + 1) / PER_DEGREE]
  const shapes = (await Promise.all(LAYERS.map((l) => load(`${l}_${range}`, box)))).flat()
  // Les quarts se recouvrent : une même zone peut arriver plusieurs fois.
  const unique = [...new Map(shapes.filter(Boolean).map((s) => [JSON.stringify(s.coordinates), s])).values()]
  const all = <T>(single: string, multi: string) =>
    unique.flatMap((s) => (s.type === single ? [s.coordinates as T] : s.type === multi ? (s.coordinates as T[]) : []))
  return { areas: all<Point[][]>('Polygon', 'MultiPolygon'), lines: all<Point[]>('LineString', 'MultiLineString') }
}

const EMPTY = gzipSync(JSON.stringify({ areas: [], lines: [] } satisfies Zones))
const reply = (body: Buffer): Reply => ({ status: 200, type: 'application/json', body, encoding: 'gzip' })

/** Un carré `x,y`, gardé dans `dir` : Géorisques n'est interrogé qu'une fois par mois et par carré. */
export function zones(dir: string): (id: string) => Promise<Reply> {
  const pending = new Map<string, Promise<Reply>>()
  const get = async (id: string, x: number, y: number, range: string): Promise<Reply> => {
    const file = join(dir, `${id}.json.gz`)
    let old: Buffer | null = null
    try {
      old = readFileSync(file)
      gunzipSync(old)
      if (Date.now() - statSync(file).mtimeMs < FRESH) return reply(old)
    } catch {
      old = null // Absent ou abîmé : on le redemande.
    }
    try {
      const body = gzipSync(JSON.stringify(await cell(x, y, range)))
      mkdirSync(dir, { recursive: true })
      writeFileSync(`${file}.tmp`, body)
      renameSync(`${file}.tmp`, file)
      return reply(body)
    } catch (e) {
      console.warn(`CLPA ${id} : ${e instanceof Error ? e.message : e}`)
      return old ? reply(old) : { status: 502, type: 'application/json', body: '{"reason":"upstream"}' }
    }
  }
  return async (id) => {
    const m = /^(-?\d{1,3}),(\d{1,3})$/.exec(id)
    if (!m) return { status: 400, type: 'application/json', body: '{"reason":"cell"}' }
    const [x, y] = [Number(m[1]), Number(m[2])]
    // La CLPA ne couvre que les Alpes et les Pyrénées : ailleurs, rien à demander.
    const alps = x >= 25 && x < 40 && y >= 217 && y < 234
    const pyrenees = x >= -10 && x < 17 && y >= 211 && y < 217
    if (!alps && !pyrenees) return reply(EMPTY)
    let p = pending.get(id)
    if (!p) pending.set(id, (p = get(id, x, y, alps ? 'alp' : 'pyr').finally(() => pending.delete(id))))
    return p
  }
}
