import type { Analysis } from './analysis'
import type { Rating } from './bra'
import { slopeClass, type Passage } from './hazard'
import { worst } from './method'
import { km, metres } from './Profile'
import { sectorNames, STEEP } from './terrain'

const VERBS = { steep: 'Pente traversée', above: 'Pente raide au-dessus' }

const GRADES = ['', 'Terrain avalancheux', 'Terrain avalancheux typique', 'Terrain avalancheux très typique']

export function PassageItem({ passage: p, analysis: a, rating: r, method, uncovered, current, onPick }: {
  passage: Passage
  analysis: Analysis
  rating: Rating | undefined
  method: string
  uncovered: boolean
  current: boolean
  onPick(): void
}) {
  const verdict = a.verdicts && worst(a.verdicts.slice(p.from, p.to + 1))
  const span = a.exposures.slice(p.from, p.to + 1)
  const near = Math.min(...span.map((e) => e.near ?? Infinity))
  const rise = Math.max(...span.map((e, i) => (e.top === null ? 0 : e.top - (a.samples[p.from + i].ele ?? e.top))))
  const steep = p.kind === 'steep' ? span.filter((e) => (e.slope ?? 0) >= STEEP) : []
  const wooded = steep.length > 0 && steep.filter((e) => e.wood).length >= steep.length * 0.8
  const grade = Math.max(0, ...a.rings.filter((r) => r.i >= p.from && r.i <= p.to).map((r) => r.grade))
  return (
    <li>
      <button onClick={onPick} aria-current={current || undefined} title="Voir sur la carte et ajuster la trace">
        <span className={`degree c${p.kind === 'steep' ? slopeClass(p.slope) : 'above'}`}>
          {p.kind === 'steep' ? `${Math.round(p.slope)}°` : '▲'}
        </span>
        <span>
          <b>{VERBS[p.kind]}</b>
          {p.aspects.length > 0 && `, versant ${sectorNames(p.aspects)}`}
          <small>
            km {km(a.samples[p.from].d)}
            {p.to > p.from && ` à ${km(a.samples[p.to].d)}`}
            {p.low !== null && ` · ${metres(p.low)}–${metres(p.high!)} m`}
            {p.kind === 'above' && near < Infinity && rise >= 10 && ` · 30° ou plus dès ${Math.round(near / 10) * 10} m, jusqu'à ${Math.round(rise / 10) * 10} m plus haut`}
          </small>
          <span className="tags">
            {verdict === 'stop' && <em className="over">{method} : renoncer</em>}
            {verdict === 'slope' && <em className="over">Hors {method} : pente trop raide</em>}
            {verdict === 'above' && <em className="over">Hors {method} : pente dominante</em>}
            {verdict === 'reported' && <em>Danger signalé</em>}
            {verdict === 'far' && <em>Petite pente, à distance</em>}
            {wooded && <em>Forêt dense, neige mieux ancrée</em>}
            {grade > 0 && <em>{GRADES[grade]}</em>}
            {a.walks.some((w) => w.from <= p.to && w.to >= p.from) && <em>À pied probable</em>}
            {p.kind === 'steep' && p.above && <em>Dominé par une pente raide</em>}
            {(p.wind || p.windAbove) && <em>Sous le vent</em>}
            {r && r.level !== null && (
              <em>
                Risque {r.level}/5{r.missing && ' (incomplet)'}
              </em>
            )}
            {r?.named && <em>Orientation signalée</em>}
            {r?.weak && <em className="weak">Couche fragile persistante</em>}
            {r?.remote && (p.above || p.kind === 'above') && <em className="weak">Départ à distance possible</em>}
            {r && r.level === null && <em className="unknown">{uncovered ? 'Risque inconnu à cette date' : 'Risque inconnu'}</em>}
          </span>
        </span>
      </button>
    </li>
  )
}
