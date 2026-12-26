import type { LonLat, Sample } from './geo'
import { worst, type Verdict } from './method'
import { sector, STEEP, type Exposure } from './terrain'

export type Kind = 'steep' | 'above' | 'none'
export type Passage = {
  kind: 'steep' | 'above'
  /** Indices du premier et du dernier point. */
  from: number
  to: number
  slope: number
  /** Orientation de la pente en cause (secteurs, du plus au moins représenté). */
  aspects: number[]
  /** Dominé par une pente raide (toujours vrai pour `above`). */
  above: boolean
  /** Les versants listés sont sous le vent. */
  wind: boolean
  /** Idem pour les pentes raides situées au-dessus d'un passage raide. */
  windAbove: boolean
  low: number | null
  high: number | null
}

/** Classe de pente de la carte IGN : 0 = moins de 30°, puis 30, 35, 40, 45 et plus. */
export const slopeClass = (s: number | null) => (s === null || s < STEEP ? 0 : s < 35 ? 1 : s < 40 ? 2 : s < 45 ? 3 : 4)

const kindOf = (e: Exposure): Kind => ((e.slope ?? 0) >= STEEP ? 'steep' : e.above ? 'above' : 'none')
const RANK = { none: 0, above: 1, steep: 2 }

/** Regroupe les points en passages ; un répit de moins de 60 m ne coupe pas un passage. */
export function passages(samples: Sample[], exposures: Exposure[], loaded: number[]): Passage[] {
  const kinds = exposures.map(kindOf)
  for (const level of ['steep', 'above'] as const) {
    let last = -1
    kinds.forEach((k, i) => {
      if (RANK[k] < RANK[level]) return
      if (last >= 0 && i - last > 1 && samples[i].d - samples[last].d <= 60) kinds.fill(level, last + 1, i)
      last = i
    })
  }
  const out: Passage[] = []
  for (let i = 0; i < kinds.length; ) {
    let j = i
    while (j + 1 < kinds.length && kinds[j + 1] === kinds[i]) j++
    const kind = kinds[i]
    if (kind !== 'none') out.push(describe(kind, i, j, samples, exposures, loaded))
    i = j + 1
  }
  return out
}

function describe(
  kind: 'steep' | 'above', from: number, to: number, samples: Sample[], exposures: Exposure[], loaded: number[],
): Passage {
  const own = new Array(8).fill(0)
  const over = new Array(8).fill(0)
  let slope = 0
  let above = false
  let low: number | null = null
  let high: number | null = null
  for (let i = from; i <= to; i++) {
    const e = exposures[i]
    slope = Math.max(slope, e.slope ?? 0)
    if (e.above) above = true
    for (let s = 0; s < 8; s++) {
      if ((e.above >> s) & 1) over[s]++
      if ((e.slope ?? 0) >= STEEP && sector(e.aspect) === s) own[s]++
    }
    const z = samples[i].ele
    if (z !== null) {
      low = low === null ? z : Math.min(low, z)
      high = high === null ? z : Math.max(high, z)
    }
  }
  const aspects = main(kind === 'steep' ? own : over)
  const wind = aspects.some((s) => loaded.includes(s))
  const windAbove = kind === 'steep' && main(over).some((s) => loaded.includes(s))
  return { kind, from, to, slope, aspects, above, wind, windAbove, low, high }
}

/** Secteurs principaux : au moins 20 % du total. */
function main(count: number[]): number[] {
  const total = count.reduce((a, b) => a + b, 0)
  return count
    .map((n, s) => ({ n, s }))
    .filter((a) => a.n > 0 && a.n >= total * 0.2)
    .sort((a, b) => b.n - a.n)
    .map((a) => a.s)
}

/** Longueur cumulée (m) des points qui vérifient `test`. */
export function lengthWhere(samples: Sample[], exposures: Exposure[], test: (e: Exposure, i: number) => boolean): number {
  let total = 0
  exposures.forEach((e, i) => {
    if (!test(e, i)) return
    const prev = samples[Math.max(0, i - 1)].d
    const next = samples[Math.min(samples.length - 1, i + 1)].d
    total += (next - prev) / 2
  })
  return total
}

/** Portion de trace selon la méthode de réduction : dans ses limites, sous une pente à distance, danger signalé, hors de ses limites, ou impossible à juger. */
export type Judged = { state: 'ok' | 'far' | 'reported' | 'unknown' | 'out'; line: LonLat[] }

/** Toute la trace, découpée par verdict. Entre deux points, le moins favorable l'emporte : rien ne paraît meilleur qu'il n'est. */
export function judgedLines(line: { lon: number; lat: number }[], verdicts: Verdict[]): Judged[] {
  const out: Judged[] = []
  for (let i = 1; i < line.length; i++) {
    const v = worst([verdicts[i - 1], verdicts[i]])
    const state = v === 'ok' || v === 'far' || v === 'reported' || v === 'unknown' ? v : 'out'
    const at: LonLat = [line[i].lon, line[i].lat]
    const last = out.at(-1)
    if (last?.state === state) last.line.push(at)
    else out.push({ state, line: [[line[i - 1].lon, line[i - 1].lat], at] })
  }
  return out
}
