import { riskBetween, type Bulletin } from './bra'
import { DOMINANT, exceeds, raise, type Settings } from './method'
import { NEARBY, REACH, RUNOUT, sector, STEEP, WIDE } from './terrain'

/** Carte du risque : la méthode de réduction appliquée à chaque maille du relief, comme le fait YETI. */
export const CLEAR = 0
/** Pente hors des limites. */
export const OUT = 1
/** Pente hors des limites, dans une orientation signalée. */
export const NAMED = 2
/** Terrain qu'une avalanche partie d'une pente hors des limites peut atteindre. */
export const UNDER = 3
/** Pente raide sans niveau de risque connu, ou relief manquant. */
export const UNKNOWN = 4
/** Pente hors des limites, mais en forêt dense : la méthode n'en tient pas compte, un départ y est peu probable. */
export const WOODED = 5
/** Comme `UNDER`, mais sous une petite pente à plus de `NEARBY` mètres, au risque 3 : hors de la règle, à garder en tête. */
export const FAR = 6

/** Une pente isolée de moins de 6 mailles (300 m²) est du bruit : talus, rocher. */
const SMALL = 6
/** Le massif est cherché toutes les 16 mailles, soit une centaine de mètres. */
export const STRIDE = 16

export type Job = {
  /** Altitudes d'un carré de `width` mailles de côté, du sud au nord ; NaN = inconnue. */
  z: Float32Array
  width: number
  /** Mailles de marge à retirer de chaque côté du résultat. */
  margin: number
  /** Taille réelle d'une maille (m). */
  cell: number
  /** Massif toutes les `STRIDE` mailles ; -1 = hors des massifs suivis. */
  massifs: Int32Array
  bulletins: [number, Bulletin][]
  settings: Settings
  /** 1 en forêt dense, aux mêmes mailles que `z`. */
  wood?: Uint8Array
}

/** Niveau de risque selon le massif et l'altitude, calculé une fois par tranche. */
function levels(bulletins: [number, Bulletin][], s: Settings) {
  const known = new Map(
    bulletins.map(([id, b]) => {
      const at = (z: number | null) => raise(s.level ?? riskBetween(b, z, z), s)
      const { altitude } = b
      const [low, high] = altitude === null ? [at(null), at(null)] : [at(altitude - 1), at(altitude)]
      return [id, { low, high, altitude: altitude ?? 0, rose: s.rose ?? b.rose }] as const
    }),
  )
  const none = { low: raise(s.level, s), high: raise(s.level, s), altitude: 0, rose: s.rose ?? [] }
  return (massif: number) => known.get(massif) ?? none
}

/** Une valeur par maille du carré sans sa marge, du sud au nord. */
export function dangerMap({ z, width: w, margin, cell, massifs, bulletins, settings, wood }: Job): Uint8Array {
  const of = levels(bulletins, settings)
  const coarse = Math.ceil(w / STRIDE)
  const code = new Uint8Array(w * w)
  const source = new Uint8Array(w * w)
  /** Toute pente raide hors forêt dense : la taille d'une pente ne dépend pas de la limite de la méthode. */
  const open = new Uint8Array(w * w)
  const steep = Math.tan((STEEP * Math.PI) / 180) ** 2
  // Méthode de Horn, comme `slopeAt`, écrite sans appel intermédiaire : 200 000 mailles par carré.
  for (let r = 1; r < w - 1; r++)
    for (let c = 1; c < w - 1; c++) {
      const i = r * w + c
      const [n, s] = [i + w, i - w]
      const dx = (z[n + 1] + 2 * z[i + 1] + z[s + 1] - z[n - 1] - 2 * z[i - 1] - z[s - 1]) / (8 * cell)
      const dy = (z[n - 1] + 2 * z[n] + z[n + 1] - z[s - 1] - 2 * z[s] - z[s + 1]) / (8 * cell)
      const g = dx * dx + dy * dy
      if (g < steep) continue
      if (Number.isNaN(g)) {
        code[i] = UNKNOWN
        continue
      }
      if (!wood?.[i]) open[i] = 1
      const slope = (Math.atan(Math.sqrt(g)) * 180) / Math.PI
      const here = of(massifs[Math.floor(r / STRIDE) * coarse + Math.floor(c / STRIDE)])
      const level = z[i] < here.altitude ? here.low : here.high
      if (level === null) {
        code[i] = UNKNOWN
        continue
      }
      const facing = sector((Math.atan2(-dx, -dy) * 180) / Math.PI)
      if (!exceeds(slope, facing, level, here.rose, settings)) continue
      if (wood?.[i]) {
        code[i] = WOODED
        continue
      }
      code[i] = settings.method !== 'mrd' && here.rose.includes(facing) ? NAMED : OUT
      if (level >= DOMINANT) source[i] = level > DOMINANT ? 2 : 1
    }
  dropSmall(source, w)
  const reached = spread(z, source, w, cell)
  // Comptent en entier : les grandes pentes, celles d'un risque 4 ou plus, et les autres à moins de `NEARBY` mètres.
  const big = large(open, z, w, Math.ceil((WIDE * 10_000) / (cell * cell)))
  const strong = spread(z, source.map((on, i) => (on === 2 || (on && big[i]) ? 1 : 0)), w, cell)
  const close = around(source, w, Math.round(NEARBY / cell))
  const size = w - 2 * margin
  const out = new Uint8Array(size * size)
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const i = (r + margin) * w + c + margin
      out[r * size + c] = code[i] === CLEAR && reached[i] ? (strong[i] || close[i] ? UNDER : FAR) : code[i]
    }
  return out
}

/** Retire les groupes de moins de `SMALL` mailles. */
function dropSmall(on: Uint8Array, w: number) {
  const seen = new Uint8Array(on.length)
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || seen[i]) continue
    const group = [i]
    seen[i] = 1
    for (let k = 0; k < group.length; k++) {
      const c = group[k] % w
      for (const n of [c > 0 ? group[k] - 1 : -1, c < w - 1 ? group[k] + 1 : -1, group[k] - w, group[k] + w])
        if (n >= 0 && n < on.length && on[n] && !seen[n]) (seen[n] = 1, group.push(n))
    }
    if (group.length < SMALL) for (const k of group) on[k] = 0
  }
}

/** Mailles d'une pente d'au moins `cap` mailles, ou qui touche le bord du relief connu : dans le doute, elle est grande. */
function large(on: Uint8Array, z: Float32Array, w: number, cap: number): Uint8Array {
  const out = new Uint8Array(on.length)
  const seen = new Uint8Array(on.length)
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || seen[i]) continue
    const group = [i]
    let cut = false
    seen[i] = 1
    for (let k = 0; k < group.length; k++) {
      const [c, r] = [group[k] % w, Math.floor(group[k] / w)]
      // Les mailles du bord n'ont pas de pente calculée.
      if (c <= 1 || r <= 1 || c >= w - 2 || r >= w - 2) cut = true
      for (const n of [group[k] - 1, group[k] + 1, group[k] - w, group[k] + w]) {
        if (Number.isNaN(z[n])) cut = true
        if (on[n] && !seen[n]) (seen[n] = 1, group.push(n))
      }
    }
    if (cut || group.length >= cap) for (const k of group) out[k] = 1
  }
  return out
}

/** Mailles à moins de `reach` mailles d'un départ. */
function around(source: Uint8Array, w: number, reach: number): Uint8Array {
  const out = new Uint8Array(source.length)
  const disc: [number, number][] = []
  for (let dc = -reach; dc <= reach; dc++) for (let dr = -reach; dr <= reach; dr++) if (dc * dc + dr * dr <= reach * reach) disc.push([dc, dr])
  source.forEach((on, i) => {
    // Le tour d'une pente suffit : ses mailles intérieures n'atteignent rien de plus.
    if (!on || (source[i - 1] && source[i + 1] && source[i - w] && source[i + w])) return
    const [c, r] = [i % w, Math.floor(i / w)]
    for (const [dc, dr] of disc) if (c + dc >= 0 && c + dc < w && r + dr >= 0 && r + dr < w) out[(r + dr) * w + c + dc] = 1
  })
  return out
}

/** 16 directions : avec 8 seulement, la zone atteinte dessinerait un octogone. */
const STEPS = [[1, 0], [0, 1], [1, 1], [-1, 1], [2, 1], [1, 2], [-1, 2], [-2, 1]]
  .flatMap(([dc, dr]) => [[dc, dr], [-dc, -dr]])
  .map(([dc, dr]) => ({ dc, dr, d: Math.hypot(dc, dr) }))

/**
 * Mailles atteintes : de chaque départ part une ligne qui descend de 25° ; l'avalanche avance tant que le terrain reste dessous,
 * à 700 m au plus. Mêmes règles que `exposureAt`, calculées de proche en proche.
 */
function spread(z: Float32Array, source: Uint8Array, w: number, cell: number): Uint8Array {
  const energy = new Float32Array(z.length).fill(-Infinity)
  const run = new Float32Array(z.length)
  source.forEach((on, i) => on && (energy[i] = z[i]))
  // Les mailles sont traitées par énergie décroissante, par tranches de 25 cm : chacune ne l'est donc qu'une fois ou presque.
  let [low, high] = [Infinity, -Infinity]
  for (const v of z) (v < low && (low = v), v > high && (high = v))
  if (low === Infinity) return new Uint8Array(z.length)
  const slot = (e: number) => Math.max(0, Math.floor((e - low + 3) * 4))
  const slots: number[][] = Array.from({ length: slot(high) + 1 }, () => [])
  source.forEach((on, i) => on && slots[slot(z[i])].push(i))
  const done = new Uint8Array(z.length)
  for (let k = slots.length - 1; k >= 0; k--)
    for (const i of slots[k]) {
      if (done[i] || slot(energy[i]) !== k) continue
      done[i] = 1
      const c = i % w
      for (const { dc, dr, d } of STEPS) {
        const to = i + dr * w + dc
        if (c + dc < 0 || c + dc >= w || to < 0 || to >= z.length || done[to]) continue
        const line = energy[i] - d * cell * RUNOUT
        const far = run[i] + d * cell
        // La comparaison écarte aussi les altitudes inconnues.
        if (line <= energy[to] || !(line >= z[to] - 2) || far > REACH) continue
        energy[to] = line
        run[to] = far
        slots[slot(line)].push(to)
      }
    }
  return Uint8Array.from(energy, (e) => (e === -Infinity ? 0 : 1))
}
