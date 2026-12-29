import { climb, gradients, type Sample } from './geo'

/** Tranche du profil détaillé, entre deux distances depuis le pied. `grade` (%) vaut null si une altitude manque. */
export type Slice = { from: number; to: number; low: number | null; high: number | null; grade: number | null }
export type Ascent = {
  /** Portion choisie, distances comptées depuis son début. */
  samples: Sample[]
  slices: Slice[]
  length: number
  start: number
  end: number
  up: number
  down: number
  /** Pente moyenne (%), d'un bout à l'autre. */
  mean: number
  /** Pente la plus forte (%) sur une centaine de mètres, dans le sens général de la portion. */
  steepest: number | null
}

/** En dessous (m), le relief est trop grossier pour détailler. */
export const SHORTEST = 300
/** Pentes (%) où la couleur change, à vélo. */
export const STEPS = [4, 7, 10]
export const gradeClass = (g: number) => STEPS.filter((s) => Math.abs(g) >= s).length

/** Longueur des tranches (m) : le kilomètre des panneaux de cols, moins pour une côte courte, plus si `most` tranches ne suffisent pas. */
export function sliceLength(length: number, most: number): number {
  const usual = length < 1000 ? 100 : length < 2000 ? 200 : length < 5000 ? 500 : 1000
  return [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 50_000].find((s) => s >= usual && length / s <= most) ?? length / most
}

function heightAt(samples: Sample[], d: number): number | null {
  const i = samples.findIndex((s) => s.d >= d)
  if (i < 0) return samples.at(-1)!.ele
  const b = samples[i]
  if (i === 0 || b.d === d) return b.ele
  const a = samples[i - 1]
  return a.ele === null || b.ele === null ? null : a.ele + ((b.ele - a.ele) * (d - a.d)) / (b.d - a.d)
}

/** Détail de la trace entre deux points, dans n'importe quel ordre ; null si elle est trop courte ou sans altitude. */
export function ascent(all: Sample[], a: number, b: number, most: number): Ascent | null {
  const part = all.slice(Math.min(a, b), Math.max(a, b) + 1)
  const first = part.findIndex((s) => s.ele !== null)
  const last = part.findLastIndex((s) => s.ele !== null)
  if (first < 0) return null
  const zero = part[first].d
  const samples = part.slice(first, last + 1).map((s) => ({ ...s, d: s.d - zero }))
  const length = samples.at(-1)!.d
  if (length < SHORTEST) return null
  const [start, end] = [samples[0].ele!, samples.at(-1)!.ele!]

  const step = sliceLength(length, most)
  const cuts = [0]
  // Un reste trop court rejoint la tranche d'avant : sa pente ne voudrait rien dire.
  for (let d = step; d < length - step * 0.3; d += step) cuts.push(d)
  cuts.push(length)
  const slices = cuts.slice(1).map((to, i): Slice => {
    const from = cuts[i]
    const [low, high] = [heightAt(samples, from), heightAt(samples, to)]
    return { from, to, low, high, grade: low === null || high === null ? null : ((high - low) / (to - from)) * 100 }
  })

  const way = end < start ? -1 : 1
  // Aux deux bouts, la pente porte sur moins de 100 m : écartée, elle exagère.
  const grades = gradients(samples).filter((g, i): g is number => g !== null && samples[i].d >= 50 && samples[i].d <= length - 50)
  const steepest = grades.length ? way * grades.reduce((m, g) => Math.max(m, g * way), -Infinity) : null
  return { samples, slices, length, start, end, ...climb(samples.flatMap((s) => (s.ele === null ? [] : [s.ele]))), mean: ((end - start) / length) * 100, steepest }
}
