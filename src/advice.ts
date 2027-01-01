import type { Brief } from './dayBrief'
import { HARSH, type Facts } from './days'

/** Un des prochains jours, pour la même trace et la même heure de départ. */
export type Day = { day: number; start: string; f: Facts | null; /** Une avalanche est possible : sport, saison et altitude. */ snowy: boolean; risk: { level: number; trend: boolean } | null }
/** Ce que dit l'analyse de la trace pour le jour choisi. `none` : sport ou saison sans avalanche. */
export type Snow = { state: 'none' | 'waiting' | 'unknown' } | { state: 'over' | 'within'; text: string }
export type Advice = { tone: 'against' | 'mixed' | 'neutral' | 'unknown'; text: string; /** Pourquoi, en une phrase. */ why: string | null; /** Autre jour à regarder. */ other: { day: number; name: string; text: string } | null; /** Quoi faire, sans autre jour à montrer. */ note: string | null }

export const dayName = ({ day, start }: { day: number; start: string }) =>
  day === 0 ? "aujourd'hui" : day === 1 ? 'demain' : new Date(`${start.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', timeZone: 'UTC' })
const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
const list = (v: string[]) => (v.length > 1 ? `${v.slice(0, -1).join(', ')} et ${v.at(-1)}` : v[0])
const most = (a: number | null | undefined, b: number | null | undefined) => (a == null ? (b ?? null) : b == null ? a : Math.max(a, b))
const near = (v: number) => Math.round(v / 5) * 5

/** Ce qui gêne ce jour-là, avec les seuils de la comparaison des jours. `bad` : de quoi déconseiller ; `meh` : seulement désagréable. */
function weigh({ f, snowy }: Day, brief: Brief | null = null): { bad: string[]; meh: string[]; missing: string[] } {
  // Deux modèles météo pour le jour choisi : le pire des deux compte, sinon le conseil contredirait la ligne météo.
  const [code, gusts, rain] = [most(f?.code, brief?.code), most(f?.gusts, brief?.gusts), most(f?.rain, brief?.rain)]
  const bad: string[] = []
  const meh: string[] = []
  if (code !== null && code >= 95) bad.push('orages')
  if (gusts !== null && gusts >= HARSH.gusts) bad.push(`rafales à ${near(gusts)} km/h${f?.gusts != null && brief?.gusts != null && Math.abs(f.gusts - brief.gusts) >= 20 ? ' selon un des deux modèles météo' : ''}`)
  else if (f?.wind != null && f.wind >= HARSH.wind) bad.push(`vent à ${near(f.wind)} km/h en altitude`)
  if (snowy && f?.fresh != null && f.fresh >= HARSH.fresh) bad.push(`${Math.round(f.fresh)} cm de neige en 3 jours`)
  if (rain !== null && rain >= HARSH.rain) meh.push(`${Math.round(rain)} mm de précipitations`)
  const missing = [code === null && 'ciel', (gusts === null || f?.wind == null) && 'vent', rain === null && 'pluie', snowy && f?.fresh == null && 'neige récente'].filter((m) => m !== false)
  return { bad, meh, missing }
}

/**
 * Conseil sur le jour de départ. Il peut déconseiller, jamais garantir : un autre jour n'est montré que pour ce qu'on en sait.
 * `stop` : niveau auquel la méthode demande de renoncer ; `now` : heure française, AAAA-MM-JJTHH:MM.
 */
export function advise(days: Day[], chosen: number, snow: Snow, brief: Brief | null, stop: number, now: string): Advice | null {
  const here = days.find((d) => d.day === chosen)
  // Le risque d'avalanche décide souvent de tout : rien n'est dit tant qu'il se calcule.
  if (!here || snow.state === 'waiting') return null
  const { bad, meh, missing } = weigh(here, brief)
  const name = dayName(here)
  // Sans analyse possible, la tendance du bulletin peut déjà annoncer un niveau où la méthode demande de renoncer.
  const announced = snow.state === 'unknown' && here.snowy && here.risk && here.risk.level >= stop ? here.risk.level : null
  const over = snow.state === 'over' || announced !== null
  const against = [...(snow.state === 'over' ? [`avalanches (${snow.text})`] : announced ? [`risque d'avalanche ${announced} annoncé`] : []), ...bad]

  if (!against.length && !meh.length) {
    const unsure = [...missing.map((m) => `${m} sans prévision`), ...(snow.state === 'unknown' ? ["risque d'avalanche pas évalué"] : [])]
    if (unsure.length) return { tone: 'unknown', text: `Je ne peux pas me prononcer pour ${name} : ${list(unsure)}.`, why: null, other: null, note: null }
    return { tone: 'neutral', text: `Rien de marquant côté météo ${name}.`, why: null, other: null, note: snow.state === 'within' ? `Avalanches : ${snow.text}.` : null }
  }

  const clear = days.filter((d) => {
    const w = weigh(d)
    return d.day !== chosen && d.start > now && !w.bad.length && !w.meh.length && !w.missing.length
  })
  // Un niveau plus bas que celui du jour choisi, quand c'est lui qui pose problème ; et jamais un niveau où l'on renonce.
  const known = clear.find((d) => !d.snowy || (d.risk && d.risk.level < stop && (!over || (here.risk && d.risk.level < here.risk.level))))
  const blind = over ? undefined : clear.find((d) => d.snowy && !d.risk)
  const pick = known ?? blind
  const other = pick ? {
    day: pick.day, name: dayName(pick),
    text: `${pick.snowy && !pick.risk ? `Côté météo, ${dayName(pick)}` : capital(dayName(pick))} paraît plus favorable${pick.day > 3 ? ', selon la tendance' : ''}${
      !pick.snowy ? '.' : pick.risk ? ` : risque d'avalanche ${pick.risk.level} annoncé, à vérifier sur ta trace.` : ", mais le risque d'avalanche n'est pas encore connu : lis le bulletin la veille."}`,
  } : null
  const unsaid = snow.state === 'unknown' && !announced ? `Le risque d'avalanche n'est pas évalué pour ${name}.` : null
  return {
    tone: against.length ? 'against' : 'mixed',
    text: against.length ? `Je te déconseille de partir ${name}.` : `${capital(name)} n'est pas idéal.`,
    // La pluie n'ajoute rien quand il y a plus grave.
    why: `${capital(list(against.length ? against : meh))}.`,
    other,
    note: unsaid ?? (other ? null : over ? 'Choisis un autre itinéraire, ou attends un prochain bulletin.' : "Aucun des prochains jours ne ressort nettement."),
  }
}
