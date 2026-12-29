import { useEffect, useMemo, useRef, useState } from 'react'
import { ascent, gradeClass, STEPS } from './ascent'
import { createCursor } from './cursor'
import { gradients, type Sample } from './geo'
import { Follow, km, metres } from './Profile'
import { duration, hours } from './sport'

const M = { left: 14, right: 14, top: 34, bottom: 42 }
const HEIGHT = 300
/** Largeur (px) sous laquelle la pente ne tient plus dans sa tranche. */
const NARROWEST = 28
const LABELS = [`< ${STEPS[0]} %`, `${STEPS[0]}–${STEPS[1]} %`, `${STEPS[1]}–${STEPS[2]} %`, `> ${STEPS[2]} %`]
const percent = (g: number) => g.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const color = (g: number | null) => (g === null ? 'var(--muted)' : `var(--grade-${gradeClass(g)})`)

/** Montée choisie sur le profil, tranche par tranche, comme sur les panneaux des cols. */
export function AscentDialog({ samples, from, to, onClose }: { samples: Sample[]; from: number; to: number; onClose(): void }) {
  const box = useRef<HTMLDialogElement>(null)
  const plot = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const [cursor] = useState(createCursor)
  useEffect(() => {
    box.current!.showModal()
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width))
    o.observe(plot.current!)
    return () => o.disconnect()
  }, [])
  const room = Math.max(200, w - M.left - M.right)
  const a = useMemo(() => ascent(samples, from, to, Math.floor(room / NARROWEST)), [samples, from, to, room])
  const grads = useMemo(() => (a ? gradients(a.samples) : []), [a])
  if (!a) return null

  const eles = a.samples.flatMap((s) => (s.ele === null ? [] : [s.ele]))
  const lo = eles.reduce((x, y) => Math.min(x, y))
  const hi = eles.reduce((x, y) => Math.max(x, y))
  const base = HEIGHT - M.bottom
  // La pente s'écrit au pied des tranches : même la plus basse lui laisse 34 px. Au moins 50 m d'amplitude, sinon un plat paraîtrait raide.
  const x = (d: number) => M.left + (d / a.length) * room
  const y = (e: number) => base - 34 - ((e - lo) / Math.max(50, hi - lo)) * (base - 34 - M.top)
  const outline = (s: { from: number; to: number; low: number | null; high: number | null }) =>
    [
      ...(s.low === null ? [] : [[s.from, s.low]]),
      ...a.samples.flatMap((p) => (p.ele !== null && p.d > s.from && p.d < s.to ? [[p.d, p.ele]] : [])),
      ...(s.high === null ? [] : [[s.to, s.high]]),
    ].map(([d, e]) => `${x(d).toFixed(1)},${y(e).toFixed(1)}`)

  const marks = [...a.slices.map((s) => ({ d: s.from, ele: s.low })), { d: a.length, ele: a.end }]
  // Une étiquette sur deux, trois… quand elles se toucheraient ; les deux bouts restent.
  const shown = marks.reduce<typeof marks>((kept, m, i) => {
    const end = i === marks.length - 1
    if (!kept.length || end || (x(m.d) - x(kept.at(-1)!.d) >= 44 && x(a.length) - x(m.d) >= 44)) kept.push(m)
    return kept
  }, [])

  const point = (clientX: number) => {
    const d = ((clientX - plot.current!.getBoundingClientRect().left - M.left) / room) * a.length
    const i = a.samples.findIndex((s) => s.d >= d)
    cursor.set(i < 0 ? a.samples.length - 1 : i)
  }
  const falls = a.end < a.start
  const facts = [
    ['Longueur', `${km(a.length)} km`],
    [falls ? 'Descente' : 'Montée', `${metres(falls ? a.down : a.up)} m`],
    ['Pente moyenne', `${percent(a.mean)} %`],
    ['Maximum sur 100 m', a.steepest === null ? '—' : `${percent(a.steepest)} %`],
    ['Altitude', `${metres(a.start)} → ${metres(a.end)} m`],
    ['Durée estimée', hours(duration('bike', a.length, a.up, a.down))],
  ]
  return (
    <dialog ref={box} className="send ascent" aria-labelledby="ascent-title" onClose={onClose} onClick={(e) => e.target === box.current && box.current.close()}>
      <div>
        <h2 id="ascent-title">{falls ? 'Profil de la descente' : 'Profil de la montée'}</h2>
        <dl>
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <figure className="profile">
          <figcaption>
            <span>Pente moyenne par tranche</span>
            {LABELS.map((label, i) => (
              <span key={label} className="key">
                <i style={{ background: `var(--grade-${i})` }} />
                {label}
              </span>
            ))}
          </figcaption>
          <div
            ref={plot}
            className="plot"
            style={{ height: HEIGHT }}
            tabIndex={0}
            role="img"
            aria-label="Profil détaillé. Flèches gauche et droite pour le parcourir ; les chiffres sont dans le tableau."
            onPointerDown={(e) => point(e.clientX)}
            onPointerMove={(e) => point(e.clientX)}
            onPointerLeave={() => cursor.set(null)}
            onBlur={() => cursor.set(null)}
            onKeyDown={(e) => {
              const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
              if (!step) return
              e.preventDefault()
              const jump = step * Math.max(1, Math.round(a.samples.length / 100))
              cursor.set(Math.min(a.samples.length - 1, Math.max(0, (cursor.get() ?? 0) + jump)))
            }}
          >
            {w > 0 && (
              <>
                <svg width={w} height={HEIGHT}>
                  {a.slices.map((s) => {
                    const top = outline(s)
                    if (top.length < 2) return null
                    const [left, right] = [top[0], top.at(-1)!].map((p) => p.split(',')[0])
                    return <path key={s.from} className="slice" d={`M${left},${base}L${top.join('L')}L${right},${base}Z`} style={{ fill: color(s.grade) }} />
                  })}
                  {a.slices.map((s) => s.grade !== null && x(s.to) - x(s.from) >= 18 && (
                    <text key={s.from} className="grade" x={(x(s.from) + x(s.to)) / 2} y={base - 12} textAnchor="middle" style={{ fill: `var(--grade-ink-${gradeClass(s.grade)})` }}>
                      {x(s.to) - x(s.from) < NARROWEST ? Math.round(s.grade) : percent(s.grade)}
                    </text>
                  ))}
                  {shown.map((m) => (
                    <g key={m.d} transform={`translate(${x(m.d)}, ${base})`} textAnchor="middle">
                      <text y={16}>{m.d === 0 ? 'km' : km(m.d)}</text>
                      <text y={33}>{m.ele === null ? '—' : metres(m.ele)}</text>
                    </g>
                  ))}
                </svg>
                <Follow chart={{ x, y }} samples={a.samples} grads={grads} cursor={cursor} rest={null} w={w} bottom={M.bottom} />
              </>
            )}
          </div>
        </figure>
        <details>
          <summary>Voir le tableau</summary>
          <table>
            <thead><tr><th scope="col">Tranche (km)</th><th scope="col">Altitude (m)</th><th scope="col">Pente (%)</th></tr></thead>
            <tbody>
              {a.slices.map((s) => (
                <tr key={s.from}>
                  <th scope="row">{km(s.from)} à {km(s.to)}</th>
                  <td>{s.low === null ? '—' : metres(s.low)} → {s.high === null ? '—' : metres(s.high)}</td>
                  <td>{s.grade === null ? '—' : percent(s.grade)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
        <button className="primary" onClick={() => box.current!.close()}>Fermer</button>
      </div>
    </dialog>
  )
}
