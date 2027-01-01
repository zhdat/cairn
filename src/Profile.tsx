import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ascent } from './ascent'
import { AscentDialog } from './AscentDialog'
import { useCursor, type Cursor } from './cursor'
import { climb, gradients, type Sample } from './geo'
import type { Passage } from './hazard'
import { within, zoomRange, type Range } from './zoom'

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
  view: Range
  x(d: number): number
  y(e: number): number
  runs: { c: number | null; pts: string[] }[]
  areas: { c: number | null; d: string }[]
  xt: { d: number; label: string }[]
  yt: number[]
}
/** Passage à surveiller, marqué sous la courbe. */
type Band = Pick<Passage, 'from' | 'to' | 'kind'>
/** Sans couleur : du jaune au rouge, la bande se confondrait avec la pente de la trace juste au-dessus. */
const BANDS = [['steep', 'Pente raide traversée'], ['above', 'Pente raide au-dessus']] as const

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
      {chart.xt.map((t) => (
        <text key={t.d} x={chart.x(t.d)} y={h - 6} textAnchor="middle">
          {t.label}
        </text>
      ))}
      {chart.areas.map(({ c, d }, i) => (
        <path key={i} className="area" d={d} style={{ fill: c === null ? 'var(--muted)' : `var(--grade-${c})` }} />
      ))}
      {chart.runs.map((r, i) => (
        <polyline key={i} points={r.pts.join(' ')} />
      ))}
      {bands.map((b) => {
        const seen = within(b, chart.view)
        return seen && (
          <rect
            key={b.from}
            className={`band ${b.kind}`}
            x={chart.x(samples[seen.from].d)}
            y={h - M.bottom + 4}
            width={Math.max(3, chart.x(samples[seen.to].d) - chart.x(samples[seen.from].d))}
            height={6}
            rx={2}
          />
        )
      })}
    </>
  )
})

type Mark = { chart: Pick<Chart, 'x' | 'y'> & { view?: Range }; samples: Sample[]; grads: (number | null)[]; cursor: Cursor; rest: number | null; note?(i: number): string; w: number; bottom?: number }

/** Point parcouru. Seule cette partie suit le pointeur, par des déplacements qui ne redessinent pas la courbe. */
export function Follow({ chart, samples, grads, cursor, rest, note, w, bottom = M.bottom }: Mark) {
  const i = useCursor(cursor) ?? rest
  const s = i === null ? undefined : samples[i]
  // Position du téléphone hors de la partie agrandie.
  if (i === null || !s || (chart.view && (i < chart.view.from || i > chart.view.to))) return null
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
  /** Partie agrandie ; null : toute la trace. */
  const [wanted, setZoom] = useState<Range | null>(null)
  // La trace vient peut-être de raccourcir : l'ancien choix ne vaut plus.
  const zoom = wanted && samples[wanted.to] ? wanted : null
  useEffect(() => setZoom(null), [samples])
  // Une étape choisie ailleurs doit se voir en entier.
  const [first, last] = [focus?.from, focus?.to]
  useEffect(() => {
    if (first !== undefined && last !== undefined) setZoom((z) => (z && (first < z.from || last > z.to) ? null : z))
  }, [first, last])
  const chart = useMemo<Chart | null>(() => {
    const view = zoom ?? { from: 0, to: samples.length - 1 }
    const eles = samples.slice(view.from, view.to + 1).flatMap((s) => (s.ele === null ? [] : [s.ele]))
    const start = samples[view.from]?.d ?? 0
    const end = samples[view.to]?.d ?? 0
    if (!w || !h || eles.length < 2 || end <= start) return null
    const lo = eles.reduce((a, b) => Math.min(a, b))
    const hi = eles.reduce((a, b) => Math.max(a, b))
    // Au moins 50 m d'amplitude, sinon un terrain plat paraîtrait montagneux.
    const pad = Math.max((hi - lo) * 0.08, (50 - (hi - lo)) / 2)
    const [y0, y1] = [lo - pad, hi + pad]
    const x = (d: number) => M.left + ((d - start) / (end - start)) * (w - M.left - M.right)
    const y = (e: number) => h - M.bottom - ((e - y0) / (y1 - y0)) * (h - M.top - M.bottom)
    const runs: { c: number | null; pts: string[] }[] = []
    let before: string | null = null
    for (let i = view.from; i <= view.to; i++) {
      const s = samples[i]
      if (s.ele === null) {
        before = null
        continue
      }
      const pt = `${x(s.d).toFixed(1)},${y(s.ele).toFixed(1)}`
      const last = before
      before = pt
      if (!last) continue
      const g = grads[i]
      const c = g === null ? null : classOf(g)
      const run = runs.at(-1)
      if (run && run.c === c && run.pts.at(-1) === last) run.pts.push(pt)
      else runs.push({ c, pts: [last, pt] })
    }
    // La couleur remplit la surface : en simple trait, les changements de pente se voyaient mal.
    const base = h - M.bottom
    const areas = runs.map(({ c, pts }) => ({ c, d: `M${pts[0].split(',')[0]},${base}L${pts.join('L')}L${pts.at(-1)!.split(',')[0]},${base}Z` }))
    const marks = ticks(start, end, w < 500 ? 4 : 8)
    // Assez de décimales pour que deux graduations voisines ne portent pas le même nombre.
    const digits = marks.length > 1 ? Math.min(3, Math.max(0, Math.ceil(3 - Math.log10(marks[1] - marks[0]) - 1e-9))) : 2
    const xt = marks.map((d, i) => {
      const n = (d / 1000).toLocaleString('fr-FR', { maximumFractionDigits: digits })
      return { d, label: d === 0 ? 'km' : i === 0 ? `${n} km` : n }
    })
    return { view, x, y, runs, areas, xt, yt: ticks(y0, y1, 4) }
  }, [samples, grads, zoom, w, h])
  const climbed = useMemo(() => zoom && climb(samples.slice(zoom.from, zoom.to + 1).flatMap((s) => (s.ele === null ? [] : [s.ele]))), [samples, zoom])

  const point = (clientX: number) => {
    if (!chart) return
    const left = box.current!.getBoundingClientRect().left
    let [a, b] = [chart.view.from, chart.view.to]
    const d = samples[a].d + ((clientX - left - M.left) / (w - M.left - M.right)) * (samples[b].d - samples[a].d)
    while (b - a > 1) {
      const m = (a + b) >> 1
      if (samples[m].d < d) a = m
      else b = m
    }
    cursor.set(d - samples[a].d < samples[b].d - d ? a : b)
  }

  /** Montée à détailler ou partie à agrandir ; null hors de ce choix. `to` : les deux points sont posés, la fenêtre de la montée est ouverte. */
  const [pick, setPick] = useState<{ zoom: boolean; from: number | null; to: number | null; short?: boolean } | null>(null)
  useEffect(() => setPick(null), [samples, climbs])
  const choosing = chart !== null && pick !== null && pick.to === null
  /** Partie en cours de sélection à la souris, sans passer par le bouton : son premier point. */
  const [drag, setDrag] = useState<number | null>(null)
  /** Appui en cours : on peut toucher deux points, ou glisser de l'un à l'autre. `from` : point de départ d'une sélection à la souris. */
  const press = useRef<{ x: number; first: boolean; from: number | null; dragged?: boolean } | null>(null)
  const put = (i: number) => {
    if (!pick || pick.from === null) return setPick({ zoom: !!pick?.zoom, from: i, to: null })
    if (pick.zoom) {
      const range = zoomRange(samples, pick.from, i)
      if (range) setZoom(range)
      return setPick(range ? null : { zoom: true, from: null, to: null, short: true })
    }
    if (ascent(samples, pick.from, i, 1)) setPick({ zoom: false, from: pick.from, to: i })
    else setPick({ zoom: false, from: null, to: null, short: true })
  }
  const begin = (zoom: boolean) => {
    setPick({ zoom, from: null, to: null })
    box.current!.focus({ preventScroll: true })
  }
  const unzoom = () => {
    setZoom(null)
    // Le bouton disparaît : sans cela, le clavier repartirait du début de la page.
    box.current!.focus({ preventScroll: true })
  }
  /** Point d'où part le clavier. */
  const here = () => {
    const { from, to } = chart?.view ?? { from: 0, to: samples.length - 1 }
    return Math.min(to, Math.max(from, cursor.get() ?? rest ?? from))
  }
  const spanFrom = choosing ? pick.from : drag
  const lit = focus && chart && within(focus, chart.view)
  const hint = !pick || pick.from !== null
    ? 'Touche maintenant la fin.'
    : pick.zoom
      ? pick.short ? 'Partie trop courte ou sans altitude. Touche le début.' : 'Touche le début de la partie à agrandir, puis la fin.'
      : pick.short ? 'Portion trop courte ou sans altitude (300 m au moins). Touche le début.' : 'Touche le début de la montée, puis la fin.'

  return (
    <figure
      className="profile"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || (!choosing && !zoom) || pick?.to != null) return
        // Échap ne quitte que ce choix ou l'agrandissement, pas le tracé en cours.
        e.stopPropagation()
        if (choosing) setPick(null)
        else unzoom()
      }}
    >
      {choosing ? (
        <figcaption>
          <span role="status">{hint}</span>
          <button className="link" onClick={() => setPick(null)}>Annuler</button>
        </figcaption>
      ) : (
      <figcaption>
        {zoom && climbed && (
          <>
            <button className="link" onClick={unzoom}>Tout afficher</button>
            <span className="zoomed" role="status">
              {km(samples[zoom.from].d)} → {km(samples[zoom.to].d)} km · +{metres(climbed.up)} m · −{metres(climbed.down)} m
            </span>
          </>
        )}
        {chart && !zoom && <button className="link" title="Ou glisse la souris sur le profil" onClick={() => begin(true)}>Agrandir une partie</button>}
        {climbs && chart && <button className="link" onClick={() => begin(false)}>Détailler une montée</button>}
        <span>Pente de la trace</span>
        {CLASSES.map((label, i) => (
          <span key={label} className="key">
            <i style={{ background: `var(--grade-${i})` }} />
            {label}
          </span>
        ))}
        {chart && BANDS.filter(([kind]) => bands.some((b) => b.kind === kind)).map(([kind, label]) => (
          <span key={kind} className={`key band-key ${kind}`}>
            <i />
            {label}
          </span>
        ))}
      </figcaption>
      )}
      <div
        ref={box}
        className={choosing || drag !== null || onPick ? 'plot choosing' : 'plot'}
        tabIndex={chart ? 0 : -1}
        role="img"
        aria-label="Profil altimétrique. Flèches gauche et droite pour parcourir la trace, Entrée pour poser un point quand on choisit une partie, Échap pour revenir à toute la trace."
        onPointerDown={(e) => {
          point(e.clientX)
          if (!chart || !e.isPrimary || e.button !== 0) return
          press.current = { x: e.clientX, first: choosing && pick.from === null, from: !choosing && e.pointerType === 'mouse' ? cursor.get() : null }
          if (!choosing) return
          e.currentTarget.setPointerCapture(e.pointerId)
          if (pick.from === null) put(cursor.get()!)
        }}
        onPointerUp={(e) => {
          const p = press.current
          press.current = null
          setDrag(null)
          if (!p) return
          const moved = Math.abs(e.clientX - p.x) > 10
          if (p.dragged) {
            const range = moved && zoomRange(samples, p.from!, cursor.get()!)
            if (range) setZoom(range)
          } else if (choosing) {
            if (!p.first || moved) put(cursor.get()!)
          } else if (onPick && cursor.get() !== null && !moved) onPick(cursor.get()!)
        }}
        onPointerCancel={() => {
          // Le doigt faisait défiler la page : le point posé par ce geste ne compte pas.
          if (choosing && press.current?.first) setPick({ zoom: pick.zoom, from: null, to: null })
          press.current = null
          setDrag(null)
        }}
        onPointerMove={(e) => {
          point(e.clientX)
          const p = press.current
          if (!p || p.from === null || p.dragged) return
          // Bouton relâché hors du profil : la sélection n'a pas commencé.
          if (!(e.buttons & 1)) press.current = null
          else if (Math.abs(e.clientX - p.x) > 10) {
            p.dragged = true
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag(p.from)
          }
        }}
        onPointerLeave={() => cursor.set(null)}
        onBlur={() => cursor.set(null)}
        onKeyDown={(e) => {
          if (choosing && e.key === 'Enter') return put(here())
          if (onPick && e.key === 'Enter') return onPick(here())
          const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
          if (!step) return
          e.preventDefault()
          if (!chart) return
          const { from, to } = chart.view
          const jump = step * Math.max(1, Math.round((to - from + 1) / 100))
          cursor.set(Math.min(to, Math.max(from, here() + jump)))
        }}
      >
        {chart ? (
          <svg width={w} height={h}>
            <Drawing chart={chart} samples={samples} bands={bands} w={w} h={h} />
            {lit && samples[lit.to] && (
              <rect className="focus" x={chart.x(samples[lit.from].d)} y={M.top} width={Math.max(3, chart.x(samples[lit.to].d) - chart.x(samples[lit.from].d))} height={h - M.top - M.bottom} />
            )}
            {stops?.map((i, k) => samples[i] && chart && i >= chart.view.from && i <= chart.view.to && (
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
        {chart && spanFrom !== null && <Span chart={chart} samples={samples} cursor={cursor} from={spanFrom} />}
        {chart && <Follow chart={chart} samples={samples} grads={grads} cursor={cursor} rest={rest} note={note} w={w} />}
      </div>
      {pick?.from != null && pick.to !== null && samples[pick.from] && samples[pick.to] && (
        <AscentDialog samples={samples} from={pick.from} to={pick.to} onClose={() => setPick(null)} />
      )}
    </figure>
  )
}
