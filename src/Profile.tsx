import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ascent } from './ascent'
import { AscentDialog } from './AscentDialog'
import { useCursor, type Cursor } from './cursor'
import { gradients, type Sample } from './geo'

const CLASSES = ['< 10 %', '10–20 %', '20–30 %', '> 30 %']
const classOf = (g: number) => Math.min(3, Math.floor(Math.abs(g) / 10))
const M = { left: 44, right: 12, top: 12, bottom: 28 }

export const km = (m: number) => (m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: m < 10000 ? 2 : 1 })
export const metres = (m: number) => Math.round(m).toLocaleString('fr-FR')

function ticks(min: number, max: number, count: number): number[] {
  const raw = (max - min) / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((k) => k * mag).find((s) => s >= raw)!
  const out = []
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) out.push(v)
  return out
}

type Chart = {
  total: number
  x(d: number): number
  y(e: number): number
  runs: { c: number | null; pts: string[] }[]
  areas: string[]
  xt: number[]
  yt: number[]
}
type Band = { from: number; to: number; color: string }

/** Partie fixe du profil. */
const Drawing = memo(function Drawing({ chart, samples, bands, w, h }: { chart: Chart; samples: Sample[]; bands: Band[]; w: number; h: number }) {
  return (
    <>
      {chart.yt.map((v) => (
        <g key={v}>
          <line className="grid" x1={M.left} x2={w - M.right} y1={chart.y(v)} y2={chart.y(v)} />
          <text x={M.left - 6} y={chart.y(v) + 4} textAnchor="end">
            {metres(v)}
          </text>
        </g>
      ))}
      {chart.xt.map((v) => (
        <text key={v} x={chart.x(v)} y={h - 6} textAnchor="middle">
          {v === 0 ? 'km' : km(v)}
        </text>
      ))}
      {chart.areas.map((d, i) => (
        <path key={i} className="area" d={d} />
      ))}
      {chart.runs.map((r, i) => (
        <polyline
          key={i}
          points={r.pts.join(' ')}
          style={{ stroke: r.c === null ? 'var(--muted)' : `var(--grade-${r.c})` }}
        />
      ))}
      {bands.map((b) => (
        <rect
          key={b.from}
          className="band"
          x={chart.x(samples[b.from].d)}
          y={h - M.bottom + 2}
          width={Math.max(3, chart.x(samples[b.to].d) - chart.x(samples[b.from].d))}
          height={6}
          rx={2}
          fill={b.color}
        />
      ))}
    </>
  )
})

type Mark = { chart: Pick<Chart, 'x' | 'y'>; samples: Sample[]; grads: (number | null)[]; cursor: Cursor; rest: number | null; note?(i: number): string; w: number; bottom?: number }

/** Point parcouru. Seule cette partie suit le pointeur, par des déplacements qui ne redessinent pas la courbe. */
export function Follow({ chart, samples, grads, cursor, rest, note, w, bottom = M.bottom }: Mark) {
  const i = useCursor(cursor) ?? rest
  const s = i === null ? undefined : samples[i]
  if (i === null || !s) return null
  const g = grads[i]
  const x = chart.x(s.d)
  return (
    <>
      <i className="cross" style={{ top: M.top, bottom, transform: `translateX(${x - 0.5}px)` }} />
      {s.ele !== null && <i className="dot" style={{ transform: `translate(${x}px, ${chart.y(s.ele)}px)` }} />}
      <div className="tip" style={{ transform: `translateX(${Math.min(Math.max(x, 130), w - 130)}px) translateX(-50%)` }}>
        <b>{s.ele === null ? 'Altitude inconnue' : `${metres(s.ele)} m`}</b>
        <span>
          {km(s.d)} km{g !== null && ` · ${g > 0 ? '+' : ''}${Math.round(g)} %`}
          {note?.(i)}
        </span>
      </div>
    </>
  )
}

/** Portion en cours de choix : du premier point au pointeur. */
function Span({ chart, samples, cursor, from }: { chart: Chart; samples: Sample[]; cursor: Cursor; from: number }) {
  const to = useCursor(cursor) ?? from
  if (!samples[from] || !samples[to]) return null
  const [a, b] = [chart.x(samples[from].d), chart.x(samples[to].d)]
  return <i className="span" style={{ top: M.top, bottom: M.bottom, left: Math.min(a, b), width: Math.max(2, Math.abs(b - a)) }} />
}

type Props = { samples: Sample[]; cursor: Cursor; /** Point montré quand rien n'est parcouru. */ rest?: number | null; message: string; note(i: number): string; bands: Band[]; /** Portion choisie dans le carnet. */ focus?: { from: number; to: number } | null; /** Points de décision, numérotés dans l'ordre. */ stops?: number[]; /** À vélo : détailler une montée entre deux points. */ climbs?: boolean; /** Toucher le profil choisit un endroit de la trace. */ onPick?(i: number): void }

export function Profile({ samples, cursor, rest = null, message, note, bands, focus, stops, climbs = false, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [{ w, h }, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    o.observe(box.current!)
    return () => o.disconnect()
  }, [])

  const grads = useMemo(() => gradients(samples), [samples])
  const chart = useMemo<Chart | null>(() => {
    const eles = samples.flatMap((s) => (s.ele === null ? [] : [s.ele]))
    const total = samples.at(-1)?.d ?? 0
    if (!w || !h || eles.length < 2 || total <= 0) return null
    const lo = eles.reduce((a, b) => Math.min(a, b))
    const hi = eles.reduce((a, b) => Math.max(a, b))
    // Au moins 50 m d'amplitude, sinon un terrain plat paraîtrait montagneux.
    const pad = Math.max((hi - lo) * 0.08, (50 - (hi - lo)) / 2)
    const [y0, y1] = [lo - pad, hi + pad]
    const x = (d: number) => M.left + (d / total) * (w - M.left - M.right)
    const y = (e: number) => h - M.bottom - ((e - y0) / (y1 - y0)) * (h - M.top - M.bottom)
    const runs: { c: number | null; pts: string[] }[] = []
    const areas: string[] = []
    let area: string[] = []
    const closeArea = () => {
      if (area.length > 1) {
        const base = h - M.bottom
        areas.push(`M${area[0].split(',')[0]},${base}L${area.join('L')}L${area.at(-1)!.split(',')[0]},${base}Z`)
      }
      area = []
    }
    samples.forEach((s, i) => {
      if (s.ele === null) return closeArea()
      const pt = `${x(s.d).toFixed(1)},${y(s.ele).toFixed(1)}`
      const before = area.at(-1)
      area.push(pt)
      if (!before) return
      const g = grads[i]
      const c = g === null ? null : classOf(g)
      const run = runs.at(-1)
      if (run && run.c === c && run.pts.at(-1) === before) run.pts.push(pt)
      else runs.push({ c, pts: [before, pt] })
    })
    closeArea()
    return { total, x, y, runs, areas, xt: ticks(0, total, w < 500 ? 4 : 8), yt: ticks(y0, y1, 4) }
  }, [samples, grads, w, h])

  const point = (clientX: number) => {
    if (!chart) return
    const left = box.current!.getBoundingClientRect().left
    const d = ((clientX - left - M.left) / (w - M.left - M.right)) * chart.total
    let [a, b] = [0, samples.length - 1]
    while (b - a > 1) {
      const m = (a + b) >> 1
      if (samples[m].d < d) a = m
      else b = m
    }
    cursor.set(d - samples[a].d < samples[b].d - d ? a : b)
  }

  /** Montée à détailler ; null hors de ce choix. `to` : les deux points sont posés, la fenêtre est ouverte. */
  const [pick, setPick] = useState<{ from: number | null; to: number | null; short?: boolean } | null>(null)
  useEffect(() => setPick(null), [samples, climbs])
  const choosing = chart !== null && pick !== null && pick.to === null
  /** Appui en cours : on peut toucher deux points, ou glisser de l'un à l'autre. */
  const press = useRef<{ x: number; first: boolean } | null>(null)
  const put = (i: number) => {
    if (!pick || pick.from === null) setPick({ from: i, to: null })
    else if (ascent(samples, pick.from, i, 1)) setPick({ from: pick.from, to: i })
    else setPick({ from: null, to: null, short: true })
  }

  return (
    <figure
      className="profile"
      onKeyDown={(e) => {
        if (!choosing || e.key !== 'Escape') return
        // Échap ne quitte que ce choix, pas le tracé en cours.
        e.stopPropagation()
        setPick(null)
      }}
    >
      {choosing ? (
        <figcaption>
          <span role="status">
            {pick.from !== null ? 'Touche maintenant la fin.' : pick.short ? 'Portion trop courte ou sans altitude (300 m au moins). Touche le début.' : 'Touche le début de la montée, puis la fin.'}
          </span>
          <button className="link" onClick={() => setPick(null)}>Annuler</button>
        </figcaption>
      ) : (
      <figcaption>
        {climbs && chart ? (
          <button className="link" onClick={() => (setPick({ from: null, to: null }), box.current!.focus({ preventScroll: true }))}>Détailler une montée</button>
        ) : <span>Pente de la trace</span>}
        {CLASSES.map((label, i) => (
          <span key={label} className="key">
            <i style={{ background: `var(--grade-${i})` }} />
            {label}
          </span>
        ))}
      </figcaption>
      )}
      <div
        ref={box}
        className={choosing || onPick ? 'plot choosing' : 'plot'}
        tabIndex={chart ? 0 : -1}
        role="img"
        aria-label="Profil altimétrique. Flèches gauche et droite pour parcourir la trace, Entrée pour poser un point quand on choisit une montée."
        onPointerDown={(e) => {
          point(e.clientX)
          if (!e.isPrimary || e.button !== 0 || (!choosing && !onPick)) return
          press.current = { x: e.clientX, first: choosing && pick.from === null }
          if (!choosing) return
          e.currentTarget.setPointerCapture(e.pointerId)
          if (pick.from === null) put(cursor.get()!)
        }}
        onPointerUp={(e) => {
          const p = press.current
          press.current = null
          if (p && !choosing && onPick && cursor.get() !== null && Math.abs(e.clientX - p.x) <= 10) onPick(cursor.get()!)
          if (p && choosing && (!p.first || Math.abs(e.clientX - p.x) > 10)) put(cursor.get()!)
        }}
        onPointerCancel={() => {
          // Le doigt faisait défiler la page : le point posé par ce geste ne compte pas.
          if (choosing && press.current?.first) setPick({ from: null, to: null })
          press.current = null
        }}
        onPointerMove={(e) => point(e.clientX)}
        onPointerLeave={() => cursor.set(null)}
        onBlur={() => cursor.set(null)}
        onKeyDown={(e) => {
          if (choosing && e.key === 'Enter') return put(cursor.get() ?? rest ?? 0)
          if (onPick && e.key === 'Enter') return onPick(cursor.get() ?? rest ?? 0)
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
          if (!step) return
          e.preventDefault()
          const jump = step * Math.max(1, Math.round(samples.length / 100))
          cursor.set(Math.min(samples.length - 1, Math.max(0, (cursor.get() ?? rest ?? 0) + jump)))
        }}
      >
        {chart ? (
          <svg width={w} height={h}>
            {focus && samples[focus.to] && (
              <rect className="focus" x={chart.x(samples[focus.from].d)} y={M.top} width={Math.max(3, chart.x(samples[focus.to].d) - chart.x(samples[focus.from].d))} height={h - M.top - M.bottom} />
            )}
            <Drawing chart={chart} samples={samples} bands={bands} w={w} h={h} />
            {stops?.map((i, k) => samples[i] && (
              <g key={i} className="stop" transform={`translate(${chart.x(samples[i].d)}, 0)`}>
                <line y1={M.top} y2={h - M.bottom} />
                <circle cy={M.top} r={8} />
                <text y={M.top + 4} textAnchor="middle">{k + 1}</text>
              </g>
            ))}
          </svg>
        ) : (
          <p className="empty">{message}</p>
        )}
        {choosing && pick.from !== null && <Span chart={chart} samples={samples} cursor={cursor} from={pick.from} />}
        {chart && <Follow chart={chart} samples={samples} grads={grads} cursor={cursor} rest={rest} note={note} w={w} />}
      </div>
      {pick?.from != null && pick.to !== null && samples[pick.from] && samples[pick.to] && (
        <AscentDialog samples={samples} from={pick.from} to={pick.to} onClose={() => setPick(null)} />
      )}
    </figure>
  )
}
