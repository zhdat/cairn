import * as maplibregl from 'maplibre-gl'
import { closedCard } from './closed'
import type { LonLat } from './geo'
import { camCard, caveCard, describe, quietCard } from './mapCards'
import { trackData } from './mapData'
import type { Choice, MapProps } from './mapProps'
import { PATHS, type Kind } from './parcours'
import type { Leg } from './route'

const LINES = ['line', 'line-unsure']
/** Itinéraires d'hiver, en lignes. */
const TRACES = ['traces', 'traces-tricky']
/** Repères qui ouvrent une fiche. */
const MARKS = ['seen', 'webcams', 'caves', 'reports']

/** Clics et glissements sur la carte. `latest` : ce qui est affiché au moment du geste. Rend de quoi tout arrêter. */
export function watchPointer(map: maplibregl.Map, latest: { readonly current: MapProps }): () => void {
  const card = (at: maplibregl.LngLatLike, content: HTMLElement) =>
    void new maplibregl.Popup({ closeButton: false, maxWidth: '300px', focusAfterOpen: false }).setLngLat(at).setDOMContent(content).addTo(map)
  const source = () => map.getSource('track') as maplibregl.GeoJSONSource
  /** Élément de la trace sous le pointeur, avec une marge adaptée au doigt. */
  const hit = (pt: { x: number; y: number }, layers: string[], margin: number) =>
    layers.every((l) => map.getLayer(l)) &&
    map
      .queryRenderedFeatures(
        [
          [pt.x - margin, pt.y - margin],
          [pt.x + margin, pt.y + margin],
        ],
        { layers },
      )
      .at(0)?.properties
  const pathsAt = ({ x, y }: { x: number; y: number }): Choice['routes'] => {
    if (!map.getLayer('parcours')) return []
    const m = margin + 2
    const all = map.queryRenderedFeatures([[x - m, y - m], [x + m, y + m]], { layers: ['parcours'] })
    const routes = all.map(({ properties: q }) => ({
      id: q.id as string,
      name: q.name as string,
      // Même nom et même longueur : le même parcours, publié par deux sources.
      same: q.km ? `${q.name}|${Math.round(q.km)}` : q.id,
      note: [PATHS[q.kind as Kind].label, q.km && `${String(q.km).replace('.', ',')} km`, q.by].filter(Boolean).join(' · '),
    }))
    return [...new Map(routes.map((r) => [r.same, r])).values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')).slice(0, 30)
  }
  /** Tronçon sous le pointeur. Points masqués, tirer sur la ligne en créerait un qu'on ne verrait pas. */
  const hitLine = (pt: { x: number; y: number }, margin: number) => (latest.current.bare ? undefined : hit(pt, LINES, margin))
  /** En 3D, on peut toucher le ciel : la position rendue par la carte ne correspond alors à rien. */
  const sky = (pt: { x: number; y: number }, at: maplibregl.LngLat) => {
    if (!map.getTerrain()) return false
    // Au ras de l'horizon, quelques pixels valent des kilomètres : au-delà de six largeurs de carte, on ignore.
    const metresPerPixel = (40075016 / (512 * 2 ** map.getZoom())) * Math.cos((at.lat * Math.PI) / 180)
    if (at.distanceTo(map.getCenter()) > 6 * map.getContainer().clientWidth * metresPerPixel) return true
    const back = map.project(at)
    return !(Math.hypot(back.x - pt.x, back.y - pt.y) < 25)
  }
  let margin = 5
  /** Point modifiable : pendant un retraçage, seulement ceux de la portion, sans ses bouts. */
  const inside = (i: number) => {
    const { retrace: r } = latest.current
    return !r || (i > r.from && i < r.to)
  }
  /** `pull` : on tire sur la ligne, ce qui y crée un point. */
  let drag: { i: number; at: LonLat; from: { x: number; y: number }; pull: boolean; moved: boolean } | null = null
  let swallowClick = false
  type Pointer = maplibregl.MapMouseEvent | maplibregl.MapTouchEvent

  // MapLibre tourne déjà avec Ctrl : Cmd fait pareil, pour les pavés tactiles sans bouton droit.
  const turning = (e: MouseEvent) => e.button === 0 && (e.ctrlKey || e.metaKey)
  map.getCanvasContainer().addEventListener('mousedown', (e) => turning(e) && !e.ctrlKey && Object.defineProperty(e, 'ctrlKey', { value: true }), { capture: true })

  const down = (e: Pointer) => {
    const touch = 'touches' in e.originalEvent
    margin = touch ? 16 : 6
    swallowClick = false
    drag = null
    if (touch && (e.originalEvent as TouchEvent).touches.length > 1) return
    if (!touch && (e.originalEvent as MouseEvent).button !== 0) return
    // On tourne la vue, même en partant de la trace ; un geste trop court ne pose pas de point.
    if (!touch && turning(e.originalEvent as MouseEvent)) return void (swallowClick = true)
    const { drawing, selected, placing, parting, retrace } = latest.current
    if (placing || parting) return
    const start = { at: e.lngLat.toArray() as LonLat, from: e.point, moved: false }
    const v = hit(e.point, ['vertices'], margin)
    // Au doigt, hors tracé, il faut d'abord toucher le point : sinon on le déplacerait en bougeant la carte.
    if (v && inside(v.i) && (!touch || drawing || v.i === selected)) drag = { i: v.i, pull: false, ...start }
    const l = !v && !touch && (drawing || !hit(e.point, MARKS, margin)) && hitLine(e.point, margin)
    if (l && (!retrace || (l.leg >= retrace.from && l.leg < retrace.to))) drag = { i: l.leg + 1, pull: true, ...start }
    if (drag) e.preventDefault()
  }
  const preview = ({ i, at, pull }: NonNullable<typeof drag>) => {
    const { points, legs } = latest.current
    if (pull) {
      const bent: Leg[] = [
        { path: [points[i - 1], at], state: 'pending' },
        { path: [at, points[i]], state: 'pending' },
      ]
      return trackData(points.toSpliced(i, 0, at), legs.toSpliced(i - 1, 1, ...bent), i)
    }
    // Les points superposés (boucle, aller-retour) bougent ensemble.
    const together = points.map((q) => q[0] === points[i][0] && q[1] === points[i][1])
    const next = points.map((q, k) => (together[k] ? at : q))
    const near = legs.map((l, k): Leg =>
      together[k] || together[k + 1] ? { path: [next[k], next[k + 1]], state: 'pending' } : l,
    )
    return trackData(next, near, i)
  }
  const follow = (e: Pointer) => {
    if (drag) {
      if (sky(e.point, e.lngLat)) return
      drag.at = e.lngLat.toArray() as LonLat
      if (Math.hypot(e.point.x - drag.from.x, e.point.y - drag.from.y) > 3) drag.moved = true
      if (drag.moved) source().setData(preview(drag))
    } else if (!('touches' in e.originalEvent) && !map.isMoving()) {
      const { drawing, previews, placing, parting } = latest.current
      if (placing) return void (map.getCanvas().style.cursor = 'crosshair')
      if (parting) return void (map.getCanvas().style.cursor = hit(e.point, LINES, 12) ? 'pointer' : '')
      if (previews) return void (map.getCanvas().style.cursor = hit(e.point, ['previews-others'], 6) ? 'pointer' : '')
      const v = hit(e.point, ['vertices'], 6)
      const over = v ? (drawing ? 'pointer' : 'grab') : !drawing && hit(e.point, [...MARKS, 'parcours', ...TRACES], 6) ? 'pointer' : hitLine(e.point, 6) ? 'grab' : drawing ? 'crosshair' : ''
      map.getCanvas().style.cursor = over
    }
  }
  /** Dernier mouvement reçu, traité une seule fois par image : une souris en envoie bien plus. */
  let queued: Pointer | null = null
  let frame = 0
  const flush = () => {
    cancelAnimationFrame(frame)
    frame = 0
    const e = queued
    queued = null
    if (e) follow(e)
  }
  const move = (e: Pointer) => {
    queued = e
    frame ||= requestAnimationFrame(flush)
  }
  const up = () => {
    // Le point se pose là où on l'a lâché, pas à l'image précédente.
    if (drag) flush()
    if (drag?.moved) {
      if (drag.pull) latest.current.onInsert(drag.i, drag.at)
      else latest.current.onMove(drag.i, drag.at)
      swallowClick = true
    }
    drag = null
  }
  map.on('mousedown', down)
  map.on('touchstart', down)
  map.on('mousemove', move)
  map.on('touchmove', move)
  window.addEventListener('mouseup', up)
  window.addEventListener('touchend', up)
  map.on('contextmenu', (e) => {
    const v = hit(e.point, ['vertices'], 10)
    if (v && inside(v.i) && !latest.current.parting) latest.current.onSelect(v.i)
  })
  map.on('click', (e) => {
    if (swallowClick) {
      swallowClick = false
      return
    }
    if (sky(e.point, e.lngLat)) return
    const p = latest.current
    if (p.placing) return p.onPlace(e.lngLat.toArray() as LonLat)
    if (p.previews) {
      const other = hit(e.point, ['previews-others'], margin)
      if (other) p.onPreview(other.i)
      return
    }
    const at = e.lngLat.toArray() as LonLat
    if (p.parting) {
      // Marge mesurée au sol, à cet endroit : en 3D, un pixel ne vaut pas la même distance partout.
      const reach = margin * 2
      const aside = map.unproject([e.point.x + reach, e.point.y])
      return p.onPart(at, Math.min(5000, e.lngLat.distanceTo(aside)))
    }
    const v = hit(e.point, ['vertices'], margin)
    if (p.drawing) {
      if (!v) return p.onAdd(at)
      if (p.retrace) return p.onLink(v.i)
      const last = p.points.at(-1)!
      const here = p.points[v.i]
      // Le dernier point ne peut pas être relié à lui-même.
      return here[0] === last[0] && here[1] === last[1] ? p.onSelect(p.points.length - 1) : p.onLink(v.i)
    }
    if (v) return p.onSelect(v.i === p.selected ? null : v.i)
    const told = hit(e.point, ['reports'], margin)
    if (told) return (p.onSelect(null), p.onReport(told.id))
    const s = hit(e.point, ['seen'], margin)
    const avalanche = s && p.seen.find((a) => a.id === s.id)
    if (avalanche) {
      p.onSelect(null)
      return card([avalanche.lon, avalanche.lat], describe(avalanche))
    }
    const c = hit(e.point, ['webcams'], margin)
    const cam = c && p.webcams.find((w) => w.id === c.id)
    if (cam) {
      p.onSelect(null)
      return card([cam.lon, cam.lat], camCard(cam))
    }
    const hole = hit(e.point, ['caves'], margin)
    const cave = hole && p.caves.find((g) => g.id === hole.id)
    if (cave) {
      p.onSelect(null)
      return card(cave.at, caveCard(cave))
    }
    const l = hitLine(e.point, margin)
    if (l) return p.onInsert(l.leg + 1, at)
    p.onSelect(null)
    // Plusieurs parcours suivent souvent le même chemin : on les propose tous.
    const near = p.parcours.length ? pathsAt(e.point) : []
    if (near.length) return p.onChoice({ at, routes: near })
    if (p.closed.length && hit(e.point, ['closed'], margin)) {
      return card(at, closedCard())
    }
    const calm = p.known || !p.quiet.length ? [] : map.queryRenderedFeatures(e.point, { layers: ['quiet', 'quiet-edge'] }).map((f) => f.properties.id)
    const zones = p.quiet.filter((z) => calm.includes(z.id))
    if (zones.length) {
      return card(at, quietCard(zones))
    }
    if (!p.known) return
    // Lignes chargées : à côté, il n'y a rien à demander. Sinon, seule l'image est là, et l'IGN dit ce qui passe tout près.
    const drawn = p.traces.ready
    if (drawn && !hit(e.point, TRACES, margin + 2)) return
    p.onLook(at, (((drawn ? 2 : 1) * margin * 360) / (512 * 2 ** map.getZoom())) * Math.cos((at[1] * Math.PI) / 180))
  })
  map.doubleClickZoom.disable()
  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('mouseup', up)
    window.removeEventListener('touchend', up)
  }
}
