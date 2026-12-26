import type { Sample } from './geo'
import { km, metres } from './Profile'
import { clock, validBack, type Plan, type Stop } from './schedule'
import { hours } from './sport'

/** Toutes les demi-heures, à partir d'une heure après le départ. */
const HALVES = Array.from({ length: 48 }, (_, k) => `${String(Math.floor(k / 2)).padStart(2, '0')}:${k % 2 ? '30' : '00'}`)
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
/** Heure de retour voulue ; `start` : AAAA-MM-JJTHH:MM. */
export function BackPicker({ back, start, onChange }: { back: string | null; start: string; onChange(back: string | null): void }) {
  const value = validBack(back, start) ? back : ''
  const from = start.slice(11, 16)
  const list = HALVES.filter((t) => t === value || minutes(t) >= minutes(from) + 60)
  return (
    <label className="outing">
      <span>Retour au plus tard</span>
      <select value={value} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">1 h avant la nuit</option>
        {list.map((t) => <option key={t} value={t}>{Number(t.slice(0, 2))} h {t.slice(3)}</option>)}
      </select>
    </label>
  )
}

/** Horaire prévu : l'heure limite d'abord, puis les heures de passage. */
export function ScheduleView({ plan: p, line, stops, paced }: { /** Allure tirée des sorties de la personne. */ paced: boolean; plan: Plan; line: Sample[]; stops: Stop[] }) {
  const place = p.top ? 'point haut' : 'mi-parcours'
  const rows = [
    { i: 0, name: 'Départ' },
    ...stops,
    { i: p.pivot, name: p.top ? 'Point haut' : 'Mi-parcours' },
    { i: line.length - 1, name: 'Arrivée' },
  ].sort((a, b) => a.i - b.i)
  const spare = p.dusk === null ? 0 : p.dusk - p.end
  const sun = p.dusk !== null && ` Soleil couché vers ${clock(p.dusk)}`
  return (
    <div className="schedule">
      {p.limit === null || p.turn === null || p.latest === null ? (
        <p className="problem">Départ après le coucher du soleil : pas d'heure limite calculée.</p>
      ) : p.end > p.limit ? (
        <p className="problem">
          <b>{p.dusk !== null && spare < 0 ? 'Arrivée prévue après le coucher du soleil.' : p.chosen ? `Arrivée prévue après ${clock(p.limit)}, ton heure de retour.` : "Arrivée prévue moins d'une heure avant la nuit."}</b>{' '}
          {sun && `${sun}.`} {p.chosen ? 'Pour rentrer à temps' : 'Pour garder une heure de marge'}, pars avant {clock(p.latest, true)}
          {p.latest < p.begin - 6 * 3600_000 && ', ou raccourcis la sortie'}.
        </p>
      ) : (
        <p className="turn">
          <b>Demi-tour au plus tard à {clock(p.turn, true)}</b>
          <span>
            Si tu n'es pas au {place} à cette heure, rentre{p.chosen && ` : tu veux finir avant ${clock(p.limit)}`}.{sun && `${sun}, soit ${hours(spare / 3600_000)} après l'arrivée prévue.`}
          </span>
          {p.capped && <span>La nuit impose de rentrer avant l'heure que tu as choisie.</span>}
          {p.longBack && <span>Ici, revenir sur tes pas depuis le {place} est plus long que finir : si tu prends du retard, décide plus tôt.</span>}
        </p>
      )}
      <ol>
        {rows.map((r, k) => (
          <li key={k} className={r.i === p.pivot ? 'pivot' : undefined}>
            <time>{clock(p.begin + p.at[r.i])}</time>
            <span>{r.name}</span>
            <small>
              km {km(line[r.i].d)}
              {line[r.i].ele !== null && `, ${metres(line[r.i].ele!)} m`}
            </small>
          </li>
        ))}
      </ol>
      <p className="caveat">
        Estimation {paced ? 'à ton rythme, tiré de tes sorties' : "à l'allure moyenne de ton sport"}, avec un cinquième de pauses. La neige, la météo, la chaleur ou le groupe
        peuvent imposer de rentrer bien plus tôt.
      </p>
    </div>
  )
}
