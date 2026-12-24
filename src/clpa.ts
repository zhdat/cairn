import type { Zones } from '../server/clpa'

/** Zones d'avalanche connues, dessinées dans le navigateur en images d'une seule couleur. */
export const CLPA = 'clpa://{z}/{x}/{y}'
export const CLPA_COLOR = '#6d28d9'
const SIZE = 512
const PER_DEGREE = 5

const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180
const latOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI

/** Carrés de données (1/5 de degré) touchés par une tuile, avec une petite marge pour l'épaisseur des traits. */
export function cellsOf(z: number, x: number, y: number): string[] {
  const m = 0.02
  const [west, east] = [lonOf(x - m, z), lonOf(x + 1 + m, z)].map((v) => Math.floor(v * PER_DEGREE))
  const [north, south] = [latOf(y - m, z), latOf(y + 1 + m, z)].map((v) => Math.floor(v * PER_DEGREE))
  const out: string[] = []
  for (let c = west; c <= east; c++) for (let r = south; r <= north; r++) out.push(`${c},${r}`)
  return out
}

const cells = new Map<string, Promise<Zones>>()
function cell(id: string): Promise<Zones> {
  let p = cells.get(id)
  if (!p) {
    p = fetch(`/api/clpa/${id}`, { signal: AbortSignal.timeout(60_000) }).then((res) => {
      if (!res.ok) throw new Error(`Zones d'avalanche : HTTP ${res.status}`)
      return res.json()
    })
    cells.set(id, p)
    p.catch(() => cells.delete(id))
    if (cells.size > 150) cells.delete(cells.keys().next().value!)
  }
  return p
}

/** Dessine une tuile. Tout est opaque : les zones superposées forment une seule tache, la transparence vient du calque. */
export async function drawTile(z: number, x: number, y: number): Promise<ArrayBuffer> {
  const data = await Promise.all(cellsOf(z, x, y).map(cell))
  const canvas = new OffscreenCanvas(SIZE, SIZE)
  const ctx = canvas.getContext('2d')!
  const scale = 2 ** z * SIZE
  const trace = (path: Path2D, points: [number, number][]) =>
    points.forEach(([lon, lat], i) => {
      const px = ((lon + 180) / 360) * scale - x * SIZE
      const py = (0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) * scale - y * SIZE
      if (i) path.lineTo(px, py)
      else path.moveTo(px, py)
    })
  ctx.fillStyle = ctx.strokeStyle = CLPA_COLOR
  ctx.lineCap = ctx.lineJoin = 'round'
  // Les couloirs connus par un simple trait ont une largeur fixe d'une trentaine de mètres, 2 px au moins.
  ctx.lineWidth = Math.max(2, (30 / (40075016 * Math.cos((latOf(y + 0.5, z) * Math.PI) / 180))) * scale)
  for (const { areas, lines } of data) {
    for (const rings of areas) {
      const path = new Path2D()
      rings.forEach((r) => trace(path, r))
      ctx.fill(path, 'evenodd')
    }
    const path = new Path2D()
    lines.forEach((l) => trace(path, l))
    ctx.stroke(path)
  }
  return (await canvas.convertToBlob()).arrayBuffer()
}
