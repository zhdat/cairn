import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import type { LonLat, Sample } from './geo'
import { autoName, zone, type KeyPoint, type Located, type Places, type Spot, type Zone } from './keyPoints'
import { LIMITS } from './method'
import { km } from './Profile'
import type { Exposure } from './terrain'
import { JUDGED_COLORS } from './trackLayers'

const [W, H, LEFT, TOP, BOTTOM] = [400, 262, 30, 8, 34]
const [LOW, HIGH] = [15, 50]
const NAMES = ['', 'Faible', 'Limité', 'Marqué', 'Fort', 'Très fort']
const COLORS: Record<Zone, string> = { ok: JUDGED_COLORS.ok, care: JUDGED_COLORS.far, out: JUDGED_COLORS.out }
const WORDS: Record<Zone, string> = { ok: 'limites débutant respectées', care: 'au-delà des limites débutant', out: 'au-delà des limites élémentaires' }
/** Autant de points que le graphique peut en montrer lisiblement. */
const ROOM = 9

const y = (slope: number) => TOP + ((HIGH - Math.min(HIGH, Math.max(LOW, slope))) / (HIGH - LOW)) * (H - TOP - BOTTOM)
const moves = (p: NonNullable<Places>) => p.later.level > p.now.level
const say = (s: Spot) => `${Math.floor(s.slope)}° au risque ${s.level}`

function Chart({ marks }: { marks: { n: number; name: string; place: NonNullable<Places> }[] }) {
  const columns = marks.some((m) => m.place.later.level === 5) ? 5 : 4
  const wide = (W - LEFT) / columns
  // Dans une colonne, la place de gauche à droite suit la trace : elle ne dit rien du danger.
  const slots = Array.from({ length: 6 }, (_, level) =>
    marks.flatMap((m) => [...(m.place.now.level === level ? [`${m.n}`] : []), ...(moves(m.place) && m.place.later.level === level ? [`${m.n}+`] : [])]),
  )
  const x = (level: number, id: string) => LEFT + (level - 1) * wide + ((slots[level].indexOf(id) + 1) / (slots[level].length + 1)) * wide
  const label = marks.map((m) => `${m.n}, ${m.name} : ${say(m.place.now)}${moves(m.place) ? `, puis ${say(m.place.later)}` : ''}`).join(' ; ')
  return (
    <svg className="key-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Pente et niveau de danger des points clés. ${label}.`}>
      <defs>
        <marker id="key-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 8 4 0 8Z" />
        </marker>
      </defs>
      {Array.from({ length: columns }, (_, k) => {
        const level = k + 1
        const left = LEFT + k * wide
        // Du bas vers le haut, un aplat par zone.
        const cuts = [...new Set([LOW, ...[LIMITS.mrd[level], LIMITS.mre[level]].filter((v) => v < HIGH && level < 5), HIGH])]
        return (
          <g key={level}>
            {cuts.slice(1).map((to, i) => (
              <rect key={to} x={left} width={wide} y={y(to)} height={y(cuts[i]) - y(to)} fill={COLORS[zone({ level, slope: cuts[i] })]} opacity={0.42} />
            ))}
            <text x={left + wide / 2} y={H - 18} textAnchor="middle">{level}</text>
            <text x={left + wide / 2} y={H - 4} textAnchor="middle">{NAMES[level]}</text>
          </g>
        )
      })}
      {[20, 25, 30, 35, 40, 45].map((v) => (
        <g key={v}>
          <path className="grid" d={`M${LEFT} ${y(v)}H${W}`} />
          <text x={LEFT - 5} y={y(v) + 4} textAnchor="end">{v}°</text>
        </g>
      ))}
      {marks.map(({ n, place: { now, later } }) => {
        const [ax, ay] = [x(now.level, `${n}`), y(now.slope)]
        if (later.level <= now.level) return null
        return <path key={n} className="move" d={`M${ax} ${ay}L${x(later.level, `${n}+`)} ${y(later.slope)}`} markerEnd="url(#key-arrow)" />
      })}
      {marks.map(({ n, name, place }) => (
        <g key={n} className="dot" transform={`translate(${x(place.now.level, `${n}`)} ${y(place.now.slope)})`}>
          <title>{`${name} : ${say(place.now)}`}</title>
          <circle r="9" />
          <text y="4" textAnchor="middle">{n}</text>
        </g>
      ))}
    </svg>
  )
}

/** Points clés de l'itinéraire : proposés, puis renommés, déplacés, ajoutés ou retirés à la main. */
export function KeyChart({ samples, exposures, places, list, located, own, forced, wet, onChange, onHover, onShow }: {
  samples: Sample[]
  exposures: Exposure[]
  places: Places[]
  list: KeyPoint[]
  located: Located[]
  /** Liste corrigée à la main. */
  own: boolean
  /** Niveau choisi à la main : aucune évolution connue. */
  forced: boolean
  /** Le bulletin signale de la neige humide ou des avalanches de fond. */
  wet: boolean
  /** null : revenir aux points proposés. */
  onChange(keys: KeyPoint[] | null): void
  onHover(i: number | null): void
  onShow(i: number): void
}) {
  /** Rang, dans `list`, du point en cours de modification. */
  const [editing, setEditing] = useState<number | null>(null)
  const at = (i: number): LonLat => [samples[i].lon, samples[i].lat]
  const edit = (key: number, change: Partial<KeyPoint>) => onChange(list.map((k, j) => (j === key ? { ...k, ...change } : k)))
  const rows = located.map((k, r) => ({ ...k, n: r + 1, place: places[k.i], title: k.name || autoName(samples[k.i], exposures[k.i], places[k.i]) }))
  const marks = rows.flatMap((r) => (r.place ? [{ n: r.n, name: r.title, place: r.place }] : []))
  const close = () => (setEditing(null), onHover(null))
  const add = () => {
    // Au milieu du plus grand vide, à déplacer ensuite.
    const ends = [0, ...located.map((k) => k.i), samples.length - 1]
    const k = ends.slice(1).reduce((best, _, j) => (samples[ends[j + 1]].d - samples[ends[j]].d > samples[ends[best + 1]].d - samples[ends[best]].d ? j : best), 0)
    const i = Math.round((ends[k] + ends[k + 1]) / 2)
    onChange([...list, { at: at(i), name: '' }])
    setEditing(list.length)
    onShow(i)
  }
  return (
    <section className="card key-points">
      <h3>Points clés</h3>
      {marks.length > 0 && <Chart marks={marks} />}
      {rows.length === 0 && <p className="wait">{own ? 'Aucun point sur cette trace.' : "Aucune pente assez raide pour proposer un point, ce qui ne veut pas dire que l'itinéraire est sûr."}</p>}
      {rows.length > 0 && marks.length < rows.length && <p className="problem">Niveau de risque ou relief inconnu : certains points ne sont pas sur le graphique.</p>}
      <ul>
        {rows.map((r) => {
          const worst = r.place && zone(r.place.later)
          return (
            <li key={r.key}>
              <div>
                <button className="show" onClick={() => onShow(r.i)} title="Voir sur la carte">
                  <i style={{ background: worst ? COLORS[worst] : JUDGED_COLORS.unknown }}>{r.n}</i>
                  <span>
                    <b>{r.title}</b>
                    <small>
                      km {km(samples[r.i].d)} · {r.place ? say(r.place.now) : 'risque inconnu'}
                      {r.place && moves(r.place) && ` → ${say(r.place.later)}`}
                      {worst && ` · ${WORDS[worst]}`}
                    </small>
                  </span>
                </button>
                <button className="icon" aria-label={`Modifier le point ${r.n}`} title="Modifier" aria-expanded={editing === r.key} onClick={() => (editing === r.key ? close() : (setEditing(r.key), onShow(r.i)))}>
                  <Pencil size={16} />
                </button>
              </div>
              {editing === r.key && (
                <div className="edit">
                  <label>
                    Nom
                    <input type="text" maxLength={40} value={r.name} placeholder={r.title} onChange={(e) => edit(r.key, { name: e.target.value })} />
                  </label>
                  <label>
                    Place
                    <input
                      type="range" min={0} max={samples.length - 1} value={r.i} aria-valuetext={`km ${km(samples[r.i].d)}`}
                      onChange={(e) => (edit(r.key, { at: at(Number(e.target.value)) }), onHover(Number(e.target.value)))}
                    />
                  </label>
                  <p>
                    <button className="link" onClick={() => (onChange(list.filter((_, j) => j !== r.key)), close())}><Trash2 size={14} /> Retirer</button>
                    <button className="link" onClick={close}>Terminé</button>
                  </p>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="actions">
        {rows.length < ROOM && <button className="link" onClick={add}><Plus size={14} /> Ajouter un point</button>}
        {own && <button className="link" onClick={() => (onChange(null), close())}>Revenir aux points proposés</button>}
      </p>
      {forced ? (
        marks.length > 0 && <p className="caveat">Niveau choisi à la main : l'évolution dans la journée n'est pas montrée.</p>
      ) : (
        wet && !marks.some((m) => moves(m.place)) && (
          <p className="problem">
            <b>Neige humide signalée</b>, sans évolution chiffrée dans le bulletin. L'absence de flèche ne veut pas dire que le danger reste stable :
            il peut monter avec le réchauffement. Lis le texte du bulletin.
          </p>
        )
      )}
      <details>
        <summary>Lire ce graphique</summary>
        <p>
          Vert : dans les limites de la méthode débutant (MRD). Orange : dans celles de la méthode élémentaire (MRE) seulement. Rouge : au-delà.
          Une flèche montre la hausse du risque annoncée par le bulletin, qui n'en donne ici ni l'heure ni la cause.
        </p>
        <p>
          La pente retenue dépend du niveau : celle du point au risque 1, la plus raide à 15 m environ au risque 2, pentes au-dessus comprises à
          partir du risque 3. Une flèche peut donc aussi monter. Une pente raide située plus bas que la trace, à plus de 15 m, n'est pas comptée.
        </p>
        <p>
          L'orientation n'entre pas dans ce graphique : la couleur de la trace, qui suit la méthode choisie plus haut, peut différer. Les points
          proposés sont les plus exposés. Où s'arrêter pour décider reste à choisir par toi.
        </p>
      </details>
    </section>
  )
}
