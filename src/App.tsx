import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  OutingPicker, startIndex, startTime, useAvalanche, useExposures, useWeather, Vigilance, WeatherTable, type Outing,
} from './Conditions'
import { covers, rate } from './bra'
import { climb, densify, simplify, type LonLat, type Sample } from './geo'
import { parseGpx, toGpx } from './gpx'
import { passages, slopeClass } from './hazard'
import { elevations, searchPlaces, type Place } from './ign'
import { MapView, type Base, type Risk } from './MapView'
import { km, metres, Profile } from './Profile'
import { SECTORS, sector } from './terrain'
import { windLoading } from './weather'

const STORE = 'cairn.track'
const SLOPES = [
  ['30–35°', '#f6e500'],
  ['35–40°', '#f77a1b'],
  ['40–45°', '#f01010'],
  ['> 45°', '#c987b9'],
]

const TABS = [
  ['profile', 'Profil'],
  ['hazard', 'Vigilance neige'],
  ['weather', 'Météo'],
] as const

/** Aujourd'hui avant midi, sinon demain. */
function nextOuting(): Outing {
  const hour = Number(new Date().toLocaleString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Europe/Paris' }))
  return { day: hour < 12 ? 0 : 1, hour: 8 }
}

function saved(): { name: string; points: LonLat[] } {
  try {
    const t = JSON.parse(localStorage.getItem(STORE) ?? '')
    if (typeof t.name === 'string' && Array.isArray(t.points)) return t
  } catch {
    // Aucune trace enregistrée.
  }
  return { name: '', points: [] }
}

export function App() {
  const [initial] = useState(saved)
  const [name, setName] = useState(initial.name)
  const [history, setHistory] = useState({ past: [] as LonLat[][], points: initial.points, future: [] as LonLat[][] })
  const { points } = history
  const [editing, setEditing] = useState(!initial.points.length)
  const [selected, setSelected] = useState<number | null>(null)
  const [base, setBase] = useState<Base>('plan')
  const [slopes, setSlopes] = useState(0.5)
  const [slopeLoading, setSlopeLoading] = useState(true)
  const [slopeError, setSlopeError] = useState(false)
  const [hover, setHover] = useState<number | null>(null)
  const [target, setTarget] = useState<{ points: LonLat[] } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('profile')
  const [outing, setOuting] = useState(nextOuting)

  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify({ name, points }))
    } catch {
      setNotice("La trace n'a pas pu être enregistrée dans ce navigateur. Exporte-la en GPX pour la garder.")
    }
  }, [name, points])

  const commit = useCallback((change: (p: LonLat[]) => LonLat[]) => {
    setHistory((h) => ({ past: [...h.past.slice(-99), h.points], points: change(h.points), future: [] }))
    setSelected(null)
    setHover(null)
  }, [])
  const undo = useCallback(() => {
    setHistory((h) =>
      h.past.length ? { past: h.past.slice(0, -1), points: h.past.at(-1)!, future: [h.points, ...h.future] } : h,
    )
    setSelected(null)
    setHover(null)
  }, [])
  const redo = useCallback(() => {
    setHistory((h) =>
      h.future.length ? { past: [...h.past, h.points], points: h.future[0], future: h.future.slice(1) } : h,
    )
    setSelected(null)
    setHover(null)
  }, [])
  const remove = useCallback(() => {
    if (selected !== null) commit((p) => p.toSpliced(selected, 1))
  }, [selected, commit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (e.key === 'Delete' || e.key === 'Backspace') remove()
      else if (e.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo, remove])

  // Altitudes : chaque résultat reste lié aux points qui l'ont demandé.
  const line = useMemo(() => densify(points), [points])
  const [relief, setRelief] = useState<{ line: typeof line | null; ele: (number | null)[] | null }>({
    line: null,
    ele: null,
  })
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (line.length < 2) return
    const abort = new AbortController()
    const t = setTimeout(async () => {
      try {
        setRelief({ line, ele: await elevations(line, abort.signal) })
      } catch (e) {
        if (abort.signal.aborted) return
        console.error(e)
        setRelief({ line, ele: null })
      }
    }, 350)
    return () => {
      clearTimeout(t)
      abort.abort()
    }
  }, [line, retry])
  const settled = relief.line === line
  const failed = settled && relief.ele === null && line.length > 1
  const samples = useMemo<Sample[]>(
    () => line.map((s, i) => ({ ...s, ele: settled ? (relief.ele?.[i] ?? null) : null })),
    [line, settled, relief],
  )
  const stats = useMemo(() => {
    const known = samples.flatMap((s) => (s.ele === null ? [] : [s.ele]))
    return {
      distance: samples.at(-1)?.d ?? 0,
      ...climb(known),
      max: known.length ? known.reduce((a, b) => Math.max(a, b)) : null,
      gaps: known.length > 0 && known.length < samples.length,
      ready: known.length > 1,
    }
  }, [samples])

  // Météo au point bas et au point haut
  const ends = useMemo(() => {
    const known = samples.flatMap((s) => (s.ele === null ? [] : [{ lon: s.lon, lat: s.lat, ele: s.ele }]))
    if (known.length < 2) return { low: null, high: null }
    return { low: known.reduce((a, b) => (b.ele < a.ele ? b : a)), high: known.reduce((a, b) => (b.ele > a.ele ? b : a)) }
  }, [samples])
  const [forecast, retryForecast] = useWeather(ends.low, ends.high, tab !== 'profile')
  const loading = useMemo(() => {
    if (forecast.state !== 'ok') return null
    const start = startIndex(forecast.value, outing)
    return start < 0 ? null : windLoading(forecast.value, start)
  }, [forecast, outing])
  const [exposures, retryExposures] = useExposures(line, tab === 'hazard')
  const found = useMemo(
    () => (exposures.state === 'ok' ? passages(samples, exposures.value, loading?.sectors ?? []) : []),
    [samples, exposures, loading],
  )
  const [avalanche, retryAvalanche] = useAvalanche(line, tab === 'hazard')
  const start = startTime(outing)
  const ratings = useMemo(() => {
    if (avalanche.state !== 'ok' || exposures.state !== 'ok') return null
    const { each, answers } = avalanche.value
    // Un bulletin qui ne couvre pas la sortie n'est appliqué à aucun passage.
    const valid = new Map(
      answers.flatMap((a) => ('bulletin' in a && covers(a.bulletin, start) === 'yes' ? [[a.id, a.bulletin]] : [])),
    )
    return found.map((p) => rate(p, samples, exposures.value, each, valid))
  }, [avalanche, exposures, found, samples, start])
  const risk = useMemo<Risk[]>(() => {
    if (exposures.state !== 'ok') return []
    const out: Risk[] = []
    for (const p of found) {
      let run: Risk | null = null
      for (let i = p.from; i <= p.to; i++) {
        const level = slopeClass(exposures.value[i].slope)
        const at: LonLat = [line[i].lon, line[i].lat]
        if (run && run.level === level) run.line.push(at)
        else {
          run?.line.push(at)
          run = { level, line: run ? [at] : [...(i > 0 ? [[line[i - 1].lon, line[i - 1].lat] as LonLat] : []), at] }
          out.push(run)
        }
      }
    }
    return out.filter((r) => r.line.length > 1)
  }, [exposures, found, line])

  const importFile = async (f: File) => {
    try {
      const gpx = parseGpx(await f.text())
      const light = simplify(gpx.points)
      commit(() => light)
      setName(gpx.name ?? f.name.replace(/\.gpx$/i, ''))
      setEditing(false)
      setTarget({ points: light })
      setNotice(
        gpx.segments > 1
          ? `Ce GPX contenait ${gpx.segments} segments : ils ont été reliés par des lignes droites.`
          : null,
      )
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Import impossible.')
    }
  }
  const exportFile = () => {
    const title = name.trim() || 'Trace'
    const url = URL.createObjectURL(new Blob([toGpx(title, samples)], { type: 'application/gpx+xml' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${title.replace(/[\\/:*?"<>|]+/g, '-')}.gpx`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const value = (v: number | null) => (stats.ready && v !== null ? `${metres(v)} m` : '–')
  const at = hover === null ? undefined : samples[hover]
  const enough = points.length > 1
  const message = failed
    ? 'Profil indisponible.'
    : enough
      ? settled
        ? 'Aucune altitude connue sur cette trace.'
        : 'Calcul du profil…'
      : editing
        ? 'Clique sur la carte pour poser des points. Glisse un point pour le déplacer, clique sur la ligne pour en ajouter un.'
        : 'Appuie sur Modifier pour tracer, ou importe un GPX.'

  return (
    <div className="app">
      <MapView
        points={points}
        editing={editing}
        selected={selected}
        base={base}
        slopes={slopes}
        cursor={useMemo(() => (at ? ([at.lon, at.lat] as LonLat) : null), [at])}
        target={target}
        risk={risk}
        onAdd={(p) => commit((all) => [...all, p])}
        onInsert={(i, p) => commit((all) => all.toSpliced(i, 0, p))}
        onMove={(i, p) => commit((all) => all.with(i, p))}
        onSelect={setSelected}
        onSlopeError={() => setSlopeError(true)}
        onSlopeLoading={setSlopeLoading}
      />

      <Search onPick={(p) => setTarget({ points: [p.at] })} />

      <section className="layers" aria-label="Fond de carte">
        <div className="switch">
          <button aria-pressed={base === 'plan'} onClick={() => setBase('plan')}>
            Plan
          </button>
          <button aria-pressed={base === 'photo'} onClick={() => setBase('photo')}>
            Photo
          </button>
        </div>
        <label>
          Pentes
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={slopes}
            onChange={(e) => setSlopes(Number(e.target.value))}
            aria-label="Opacité de la carte des pentes"
          />
        </label>
        {slopes > 0 && (
          <>
            <ul>
              {SLOPES.map(([label, color]) => (
                <li key={label}>
                  <i style={{ background: color }} />
                  {label}
                </li>
              ))}
            </ul>
            <p role="status">
              {slopeLoading ? '⏳ Pentes en cours de chargement…' : 'Sans couleur : moins de 30° ou pas de donnée.'}
            </p>
            {slopeError && (
              <p className="warn">
                ⚠ Des tuiles de pentes n'ont pas pu être chargées.{' '}
                <button className="link" onClick={() => location.reload()}>
                  Recharger
                </button>
              </p>
            )}
          </>
        )}
      </section>

      <section className="panel">
        <div className="bar">
          <input
            className="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom de la trace"
            aria-label="Nom de la trace"
          />
          <button className="primary" aria-pressed={editing} onClick={() => (setEditing(!editing), setSelected(null))}>
            {editing ? 'Terminer' : 'Modifier'}
          </button>
          {editing && (
            <>
              <button onClick={undo} disabled={!history.past.length}>
                Annuler
              </button>
              <button onClick={redo} disabled={!history.future.length}>
                Rétablir
              </button>
              {selected !== null ? (
                <button onClick={remove}>Supprimer le point</button>
              ) : (
                <>
                  <button onClick={() => commit((p) => [...p, ...p.slice(0, -1).reverse()])} disabled={!enough}>
                    Aller-retour
                  </button>
                  <button onClick={() => commit((p) => p.toReversed())} disabled={!enough}>
                    Inverser
                  </button>
                  <button onClick={() => commit(() => [])} disabled={!points.length}>
                    Effacer
                  </button>
                </>
              )}
            </>
          )}
          <span className="gap" />
          <button onClick={() => file.current!.click()}>Importer</button>
          <button onClick={exportFile} disabled={!enough || !settled}>
            Exporter GPX
          </button>
          <input
            ref={file}
            type="file"
            accept=".gpx,application/gpx+xml,application/xml,text/xml"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void importFile(f)
              e.target.value = ''
            }}
          />
        </div>

        <div className="notices">
          {notice && (
            <p className="notice" role="status">
              {notice}{' '}
              <button className="link" onClick={() => setNotice(null)}>
                Fermer
              </button>
            </p>
          )}
          {failed && (
            <p className="notice" role="status">
              Les altitudes IGN n'ont pas pu être chargées : dénivelé et profil indisponibles, et le GPX serait sans
              altitude.{' '}
              <button className="link" onClick={() => setRetry(retry + 1)}>
                Réessayer
              </button>
            </p>
          )}
          {stats.gaps && (
            <p className="notice" role="status">
              Altitude inconnue sur une partie de la trace : le dénivelé est incomplet.
            </p>
          )}
        </div>

        <dl>
          <div>
            <dt>Distance</dt>
            <dd>{enough ? `${km(stats.distance)} km` : '–'}</dd>
          </div>
          <div>
            <dt>Montée</dt>
            <dd>{value(stats.up)}</dd>
          </div>
          <div>
            <dt>Descente</dt>
            <dd>{value(stats.down)}</dd>
          </div>
          <div>
            <dt>Point haut</dt>
            <dd>{value(stats.max)}</dd>
          </div>
        </dl>
        <div className="tabs">
          <div role="tablist" aria-label="Analyse de la trace">
            {TABS.map(([id, label]) => (
              <button key={id} role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="analysis" onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {tab !== 'profile' && <OutingPicker outing={outing} onChange={setOuting} />}
        </div>
        <div className="analysis" id="analysis" role="tabpanel" aria-labelledby={`tab-${tab}`}>
          {tab === 'profile' && (
            <Profile
              samples={samples}
              hover={hover}
              onHover={setHover}
              message={message}
              note={(i) => {
                const e = exposures.state === 'ok' ? exposures.value[i] : undefined
                return e?.slope == null ? '' : ` · terrain ${Math.round(e.slope)}° ${SECTORS[sector(e.aspect)]}`
              }}
            />
          )}
          {tab === 'hazard' && (
            <Vigilance
              samples={samples}
              exposures={exposures}
              passages={found}
              weather={forecast}
              loading={loading}
              avalanche={avalanche}
              ratings={ratings}
              start={start}
              onRetryAvalanche={retryAvalanche}
              onRetry={retryExposures}
              onRetryWeather={retryForecast}
              onPick={(p) => setTarget({ points: line.slice(p.from, p.to + 1).map((q): LonLat => [q.lon, q.lat]) })}
            />
          )}
          {tab === 'weather' && (
            <WeatherTable weather={forecast} outing={outing} low={ends.low} high={ends.high} onRetry={retryForecast} />
          )}
        </div>
      </section>
    </div>
  )
}

function Search({ onPick }: { onPick(p: Place): void }) {
  const [q, setQ] = useState('')
  const [found, setFound] = useState<Place[] | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => {
    if (q.trim().length < 3) return setFound(null)
    let stale = false
    const t = setTimeout(async () => {
      try {
        const r = await searchPlaces(q.trim())
        if (!stale) (setFound(r), setError(false))
      } catch {
        if (!stale) (setFound([]), setError(true))
      }
    }, 300)
    return () => {
      stale = true
      clearTimeout(t)
    }
  }, [q])
  const pick = (p: Place) => (onPick(p), setQ(''))
  return (
    <form
      className="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (found?.[0]) pick(found[0])
      }}
    >
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Sommet, col, village…"
        aria-label="Rechercher un lieu"
      />
      {found && (
        <ul>
          {found.map((p, i) => (
            <li key={i}>
              <button type="button" onClick={() => pick(p)}>
                {p.label}
              </button>
            </li>
          ))}
          {!found.length && <li className="none">{error ? 'Recherche indisponible' : 'Aucun lieu trouvé'}</li>}
        </ul>
      )}
    </form>
  )
}
