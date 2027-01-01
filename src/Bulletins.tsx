import { covers, LEVELS, PERSISTENT, PROBLEMS, remotePossible, type Bulletin, type Reason } from './bra'
import type { Async, Avalanche } from './Conditions'
import { metres } from './Profile'
import { Retry } from './Retry'
import { sectorNames, SECTORS } from './terrain'

const REASONS: Record<Reason, string> = {
  'key-missing': 'clé Météo-France absente du fichier .env',
  'key-expired': 'la clé Météo-France a expiré, génère-en une nouvelle avec une durée plus longue',
  'key-refused': 'clé Météo-France refusée',
  none: 'aucun bulletin publié pour ce massif',
  upstream: 'Météo-France ne répond pas correctement',
}
const when = (t: string) =>
  new Date(`${t.slice(0, 10)}T12:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) +
  (t.length > 10 ? ` à ${Number(t.slice(11, 13))} h` : '')

/** Rose des orientations : les secteurs signalés par le bulletin sont pleins. */
function Rose({ sectors }: { sectors: number[] }) {
  const at = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180
    return `${(32 + r * Math.cos(a)).toFixed(1)},${(32 + r * Math.sin(a)).toFixed(1)}`
  }
  const label = sectors.length === 8 ? 'Toutes les orientations signalées' : sectors.length ? `Orientations signalées : ${sectorNames(sectors)}` : 'Aucune orientation signalée'
  return (
    <svg className="rose" viewBox="0 0 64 64" role="img" aria-label={label}>
      <title>{label}</title>
      {SECTORS.map((s, i) => (
        <path key={s} d={`M32,32L${at(i * 45 - 21, 22)}A22,22 0 0 1 ${at(i * 45 + 21, 22)}Z`} className={sectors.includes(i) ? 'on' : ''} />
      ))}
      <text x="32" y="8">N</text>
    </svg>
  )
}

const Level = ({ level, later }: { level: number; later: number | null }) => (
  <span className="levels">
    <b className={`level l${level}`}>{level}</b>
    {later !== null && (
      <>
        <span aria-label="évoluant vers">→</span>
        <b className={`level l${later}`}>{later}</b>
      </>
    )}
  </span>
)

function BulletinCard({ id, name, bulletin: b, start }: { id: number; name: string; bulletin: Bulletin; start: string }) {
  const cover = covers(b, start)
  const max = b.risks && Math.max(...b.risks.flatMap((r) => [r.level, r.later ?? 0]))
  const bands = b.risks && b.altitude !== null ? [b.risks[1], b.risks[0]] : b.risks
  return (
    <section className={`card bulletin${cover === 'yes' ? '' : ' out'}`}>
      <header>
        <div>
          <h3>{name}</h3>
          <p>{max ? `Risque ${LEVELS[max]}` : 'Risque non chiffré'}</p>
        </div>
        {bands && (
          <ul>
            {bands.map((r, i) => (
              <li key={i}>
                <Level {...r} />
                {b.altitude !== null && (i === 0 ? `au-dessus de ${metres(b.altitude)} m` : 'en dessous')}
              </li>
            ))}
          </ul>
        )}
        <Rose sectors={b.rose} />
      </header>
      {b.altitude === null && b.risks?.length === 2 && <p>{b.comment}</p>}
      {b.problems && b.problems.length > 0 && (
        <p className="tags" aria-label="Situations avalancheuses">
          {b.problems.map((n) => <em key={n} className={n === PERSISTENT ? 'weak' : ''}>{PROBLEMS[n]}</em>)}
          {remotePossible(b) && <em className="weak">Déclenchement à distance</em>}
        </p>
      )}
      {b.problems?.includes(PERSISTENT) && (
        <p>Une couche fragile persistante peut rester instable des semaines, sans signe visible en surface.</p>
      )}
      {b.remote && b.remote.length > 0 && (
        <div>
          <p>
            <b>Le bulletin parle de déclenchement à distance</b>
            {remotePossible(b) && " : une plaque peut partir au-dessus de toi alors que tu es sur du plat. Reste à l'écart sous les pentes raides."}
          </p>
          {b.remote.map((s) => <blockquote key={s}>« {s} »</blockquote>)}
        </div>
      )}
      {b.warning && <p className="problem">{b.warning}</p>}
      {cover !== 'yes' && (
        <p className="problem">
          <b>Ne couvre pas ton départ</b>
          {cover === 'too-late'
            ? ` : valable jusqu'à ${when(b.until)}. Le suivant paraît en général la veille vers 16 h.`
            : ' : publié après.'}
          {cover === 'too-late' && b.next.day === start.slice(0, 10) && b.next.level && ` Tendance : risque maximal ${b.next.level}/5.`}
        </p>
      )}
      <a className="pdf" href={`/api/bra/${id}.pdf`} target="_blank" rel="noreferrer">
        Bulletin complet (PDF)
      </a>
      <details>
        <summary>Lire le bulletin</summary>
        <p className="text">{b.summary}</p>
        <p className="text">{b.stability}</p>
        <p className="text">{b.quality}</p>
        {b.next.day && (
          <p className="text">
            <b>Tendance pour {when(b.next.day)}</b>
            {b.next.level && ` : risque maximal ${b.next.level}/5`}
            {'\n'}
            {b.next.text}
          </p>
        )}
        <p className="caveat">
          Météo-France, publié {when(b.issued)}, valable jusqu'à {when(b.until)}
          {b.amended && ' (bulletin modifié)'}.
        </p>
      </details>
    </section>
  )
}

export function Bulletins({ avalanche: a, start, retry }: { avalanche: Async<Avalanche>; start: string; retry(): void }) {
  if (a.state === 'error')
    return (
      <p className="problem">
        Bulletin avalanche indisponible. <Retry onClick={retry} />
      </p>
    )
  if (a.state !== 'ok') return <p className="wait">Chargement du bulletin avalanche…</p>
  const { answers, each } = a.value
  return (
    <>
      {each.includes(null) && (
        <p className="problem">
          {answers.length ? 'Une partie de la trace' : 'Cette trace'} est hors des massifs couverts par le bulletin avalanche.
        </p>
      )}
      {answers.map((x) =>
        'bulletin' in x ? (
          <BulletinCard key={x.id} id={x.id} name={x.name} bulletin={x.bulletin} start={start} />
        ) : (
          <p key={x.id} className="problem">
            <b>{x.name} : pas de bulletin avalanche</b> ({REASONS[x.reason]}).{' '}
            <a href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noreferrer">
              Lis-le sur Météo-France
            </a>
            . <Retry onClick={retry} />
          </p>
        ),
      )}
    </>
  )
}
