import { CalendarX2, ChevronRight, CircleQuestionMark, Clock, CloudSun, Info, NotebookText, Tent, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { advise, type Snow } from './advice'
import type { Answer } from './bra'
import { startIndex, type Async, type Outing } from './Conditions'
import { brief, describe } from './dayBrief'
import type { Sample } from './geo'
import { clock, type Plan } from './schedule'
import { LAST_FORECAST } from './season'
import type { Sport } from './sport'
import type { Tab } from './tabs'
import { useDays } from './useDays'
import type { Weather } from './weather'

const Row = ({ icon: Icon, sign, title, text, alert, onOpen }: { icon: LucideIcon; sign?: string; title: string; text: string; alert?: boolean; onOpen(): void }) => (
  <button className={alert ? 'alert' : undefined} onClick={onOpen}>
    {sign ? <i aria-hidden="true">{sign}</i> : <Icon size={20} />}
    <span>
      <b>{title}</b>
      <small>{text}</small>
    </span>
    <ChevronRight size={18} />
  </button>
)

const briefOf = (w: Async<Weather>, outing: Outing, plan: Plan | null) =>
  w.state === 'ok' ? brief(w.value, startIndex(w.value, outing), plan ? (plan.end - plan.begin) / 3600_000 : 6) : null

function forecast(w: Async<Weather>, outing: Outing, plan: Plan | null): { sign?: string; title: string; text: string } {
  if (outing.day > LAST_FORECAST) return { title: 'Météo pas encore connue', text: `Prévision ${LAST_FORECAST} jours avant le départ` }
  if (w.state === 'error') return { title: 'Météo indisponible', text: 'Ouvre pour réessayer' }
  if (w.state !== 'ok') return { title: 'Météo', text: 'Chargement…' }
  const b = briefOf(w, outing, plan)
  return b ? { sign: b.icon, title: b.sky, text: describe(b) } : { title: 'Météo inconnue', text: 'Pas de prévision pour cette heure' }
}

function timing(p: Plan): { title: string; text: string; alert: boolean } {
  const title = `Retour vers ${clock(p.end)}`
  if (p.limit === null || p.turn === null || p.latest === null) return { title, text: 'Départ après le coucher du soleil', alert: true }
  if (p.end > p.limit) return { title, text: `Trop tard : pars avant ${clock(p.latest, true)}`, alert: true }
  return { title, text: `Demi-tour au plus tard à ${clock(p.turn, true)}`, alert: false }
}

const TONES = { against: CalendarX2, mixed: Info, neutral: Info, unknown: CircleQuestionMark }
/** Partir ce jour-là, ou plutôt un autre : une ou deux phrases. Rien tant que tout n'est pas chargé. */
export function DayAdvice({ line, sport, back, outing, weather, plan, each, answers, snow, stop, onPick }: {
  line: Sample[]
  sport: Sport
  back: string | null
  outing: Outing
  weather: Async<Weather>
  plan: Plan | null
  each: (number | null)[]
  answers: Answer[]
  snow: Snow
  /** Niveau de risque où la méthode demande de renoncer. */
  stop: number
  onPick(o: Outing): void
}) {
  const { days } = useDays({ line, sport, back, hour: outing.hour, each, answers })
  if (weather.state === 'loading') return null
  const now = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Paris' }).replace(' ', 'T').slice(0, 16)
  const a = advise(days, outing.day, snow, briefOf(weather, outing, plan), stop, now)
  if (!a) return null
  const Icon = TONES[a.tone]
  const { other } = a
  return (
    <div className={`advice ${a.tone}`} role="status">
      <Icon size={20} />
      <div>
        <p><b>{a.text}</b></p>
        {a.why && <p>{a.why}</p>}
        {a.note && <p>{a.note}</p>}
        {other && <p>{other.text}</p>}
        {other && <button className="link" onClick={() => onPick({ ...outing, day: other.day })}>Voir pour {other.name}</button>}
      </div>
    </div>
  )
}

/** La sortie en un coup d'œil, sous les chiffres de la trace : chaque ligne ouvre l'outil qui la détaille. */
export function Overview({ picker, advice, outing, weather, plan, waiting, nights, guide, onOpen }: {
  /** Choix du jour et de l'heure. */
  picker: ReactNode
  /** Conseil sur ce jour. */
  advice: ReactNode
  outing: Outing
  weather: Async<Weather>
  /** Horaire de la journée ; null s'il n'y en a pas. */
  plan: Plan | null
  /** La trace ou ses altitudes se calculent encore. */
  waiting: boolean
  /** Nuits dehors ; 0 : sortie à la journée. */
  nights: number
  /** Repères du carnet de route ; 0 : pas de carnet. */
  guide: number
  onOpen(id: Tab): void
}) {
  return (
    <section className="overview" aria-label="Ta sortie">
      <h3>Ta sortie</h3>
      {picker}
      {advice}
      <Row icon={CloudSun} {...forecast(weather, outing, plan)} onOpen={() => onOpen('weather')} />
      {nights > 0 ? <Row icon={Tent} title={`${nights + 1} jours`} text={`${nights} nuit${nights > 1 ? 's' : ''} dehors`} onOpen={() => onOpen('stages')} />
        : plan ? <Row icon={Clock} {...timing(plan)} onOpen={() => onOpen('schedule')} />
        : <Row icon={Clock} title="Horaire" text={waiting ? 'Calcul en cours…' : 'Pas d\'horaire pour cette trace'} onOpen={() => onOpen('schedule')} />}
      {guide > 0 && <Row icon={NotebookText} title="Carnet de route" text={`${guide} repère${guide > 1 ? 's' : ''} le long du parcours`} onOpen={() => onOpen('guide')} />}
    </section>
  )
}
