import { limitAt, type Decision } from './decision'
import { climb, type Sample } from './geo'
import { upcoming } from './guide'
import { slopeClass, type Passage } from './hazard'
import { worst } from './method'
import type { Analysis } from './analysis'
import { km, metres } from './Profile'
import { clock, progress as progressOn, type Plan } from './schedule'
import { hours } from './sport'
import { SECTORS } from './terrain'
import { inSeason, type Trip } from './trip'
import type { Fix, Trouble } from './usePosition'
import { around, LOST, type Spot } from './where'

/** Distance arrondie : le GPS ne justifie pas mieux que 10 m. */
export const far = (m: number) => (m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${km(Math.round(m / 100) * 100)} km`)

/** Point de décision tout proche : l'heure limite, et la liste à ouvrir. */
export function Ahead({ list, line, plan, i, onOpen }: { list: Decision[]; line: Sample[]; plan: Plan | null; i: number; onOpen(k: number): void }) {
  const k = list.findIndex((d) => line[d.i].d - line[i].d > -60 && line[d.i].d - line[i].d < 300)
  if (k < 0) return null
  const limit = limitAt(plan, list[k].i)
  const gap = line[list[k].i].d - line[i].d
  const over = limit !== null && Date.now() > limit
  return (
    <button className={`ahead ${over ? 'over' : ''}`} onClick={() => onOpen(k)}>
      <i>{k + 1}</i>
      <span>
        <b>{gap < 60 ? 'Point de décision' : `Décision dans ${far(gap)}`}</b>
        <small>{limit === null ? 'À vérifier avant de continuer' : over ? `Heure limite dépassée (${clock(limit, true)}) : rentre` : `À quitter avant ${clock(limit, true)}`}</small>
      </span>
    </button>
  )
}

/** L'heure sur le terrain : point haut, arrivée, retard et demi-tour. */
export function Clock({ plan, i, seen, planned, away, left }: { plan: Plan; i: number; seen: number; planned: boolean; /** Mètres depuis le départ. */ away: number; /** Mètres jusqu'à l'arrivée. */ left: number }) {
  // Au départ avant l'heure prévue, ou déjà arrivé : rien à annoncer.
  if (left < 100 || (away < 200 && Date.now() < plan.begin)) return null
  const { delay, end, pivot, alert } = progressOn(plan, i, seen, Date.now())
  const place = plan.top ? 'Point haut' : 'Mi-parcours'
  const gap = Math.abs(delay) >= 10 * 60_000 && `${hours(Math.abs(delay) / 3600_000)} ${delay > 0 ? 'de retard' : 'd\'avance'}`
  const limit = plan.turn !== null && clock(plan.turn, true)
  return (
    <div className={`clock ${alert ? 'alert' : ''}`} role="status">
      <p>
        {[pivot !== null && `${place} vers ${clock(pivot)}`, `${pivot === null ? 'Arrivée' : 'arrivée'} vers ${clock(end)}`, planned && gap].filter(Boolean).join(' · ')}
      </p>
      {alert === 'over' ? <b>Heure limite de demi-tour dépassée ({limit}) : rentre.</b>
        : alert === 'late' ? <b>Tu n'y seras pas avant l'heure limite : demi-tour à {limit} au plus tard.</b>
        : alert === 'end' ? <b>{plan.dusk !== null && end > plan.dusk ? `Arrivée après le coucher du soleil (${clock(plan.dusk)}).` : plan.chosen ? `Arrivée après ton heure de retour (${clock(plan.limit!)}).` : `Arrivée moins d'une heure avant le coucher du soleil (${clock(plan.dusk!)}).`}</b>
        : pivot !== null && limit && <p>Demi-tour au plus tard à {limit}</p>}
    </div>
  )
}

/** Le coup d'œil : où j'en suis, ce que je traverse, ce qui vient. */
export function Now({ trip, analysis: a, fix, trouble, spot, method, onShow }: {
  trip: Trip
  analysis: Analysis | null
  fix: Fix | null
  trouble: Trouble | null
  spot: Spot | undefined
  method: string
  onShow(p: Passage): void
}) {
  const { line } = trip
  if (!fix || !spot)
    return (
      <p className="where" role="status">
        {trouble === 'refused' ? "Position refusée : autorise-la pour Cairn dans les réglages du téléphone, puis rouvre l'application."
          : trouble === 'unsupported' ? 'Position indisponible : le site doit être ouvert en HTTPS.'
          : 'Recherche de ta position…'}
      </p>
    )
  const age = Math.floor((Date.now() - fix.time) / 60_000)
  const doubt = [age >= 1 && `position d'il y a ${age} min`, fix.accuracy > 50 && `GPS précis à ${far(fix.accuracy)} près`].filter(Boolean).join(', ')
  const apart = spot.away > Math.max(50, fix.accuracy)
  if (spot.away > LOST)
    return (
      <p className="where" role="status">
        <b>Tu es à {far(spot.away)} de la trace</b>
        {doubt && <small>{doubt}</small>}
      </p>
    )
  const here = line[spot.i]
  const soon = trip.guide && upcoming(trip.guide.marks, here.d)
  const rest = line.slice(spot.i).flatMap((p) => (p.ele === null ? [] : [p.ele]))
  const { here: inside, next, gap } = around(line, a?.passages ?? [], spot.i, Math.min(60, Math.max(20, fix.accuracy)))
  const row = (p: Passage, when: string) => {
    const verdict = a?.verdicts && worst(a.verdicts.slice(p.from, p.to + 1))
    return (
      <button className="passage" onClick={() => onShow(p)}>
        <span className={`degree c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'}`}>{p.kind === 'steep' ? `${Math.round(p.slope)}°` : '▲'}</span>
        <span>
          <b>{when}</b>
          <small>
            {p.kind === 'steep' ? 'Pente raide' : 'Sous une pente raide'}
            {p.aspects.length > 0 && `, versant ${p.aspects.map((s) => SECTORS[s]).join(', ')}`}
            {p.to > p.from && `, sur\u00a0${far(line[p.to].d - line[p.from].d).replace(' ', '\u00a0')}`}
          </small>
        </span>
        {verdict === 'stop' ? <em>Renoncer</em> : (verdict === 'slope' || verdict === 'above') && <em>Hors {method}</em>}
        {verdict === 'reported' && <em>Danger signalé</em>}
        {verdict === 'far' && <em>Pente à distance</em>}
      </button>
    )
  }
  return (
    <>
      <p className="where">
        <b>{here.ele === null ? `km ${km(here.d)}` : `${metres(here.ele)} m`}</b>
        <span>
          reste {km(line.at(-1)!.d - here.d)} km{rest.length > 1 && `, ${metres(climb(rest).up)} m de montée`}
        </span>
        {(apart || doubt) && <small>{[apart && `À ${far(spot.away)} de la trace`, doubt].filter(Boolean).join(', ')}</small>}
      </p>
      {soon && (
        <p className="soon">
          <b>{soon.gap < 30 ? 'Ici' : `Dans ${far(soon.gap)}`}</b> {soon.mark.text}
        </p>
      )}
      {inside && row(inside, 'Ici')}
      {next && row(next, `Dans ${far(gap)}`)}
      {!a ? <p className="none">Relief non analysé : aucun passage ne peut être signalé.</p>
        : inSeason(trip) && !inside && !next && <p className="none">Plus de passage repéré d'ici l'arrivée. Reste attentif : l'analyse ne voit pas tout.</p>}
    </>
  )
}
