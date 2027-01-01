import type * as maplibregl from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { closedData } from './closed'
import { line, point, seenData, trackData } from './mapData'
import { nameIcon } from './mapIcons'
import type { MapProps } from './mapProps'
import { setData, setFeatures, whenReady, type MapRef } from './mapReady'
import { MASSIF_COLOR, massifData, massifImage } from './massifs'
import { PATHS } from './parcours'
import { quietData } from './quiet'
import { reportFeatures } from './reports'
import { judgedData, previewData } from './trackLayers'
import { TRACES_ZOOM } from './useTraces'

/** Durée (ms) du fondu entre deux passages. */
const FADE = 280

/** La trace et les données posées sur la carte. Chaque source n'est remplie que si ce qu'elle montre change. */
export function useMapData(mapRef: MapRef, props: MapProps) {
  const { points, legs, selected, previews, bare, portion, rings, walks, webcams, caves, quiet, massifs, closed, parcours, judged, known, past, traces, spots, spot, seen, reports, day } = props
  useEffect(
    () => whenReady(mapRef, (m) => setData(m, 'track', trackData(points, legs, selected))),
    [points, legs, selected],
  )
  useEffect(() => whenReady(mapRef, (m) => setData(m, 'previews', previewData(previews))), [previews])
  // Trace dense (GPX importé) : les points intermédiaires n'apparaissent qu'en zoomant.
  const dense = points.length > 60
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        const shown: maplibregl.ExpressionSpecification | number = dense ? ['step', ['zoom'], ['match', ['get', 'role'], 'mid', 0, 1], 13.5, 1] : 1
        m.setPaintProperty('vertices', 'circle-opacity', shown)
        m.setPaintProperty('vertices', 'circle-stroke-opacity', shown)
      }),
    [dense],
  )
  useEffect(() => whenReady(mapRef, (m) => m.setLayoutProperty('vertices', 'visibility', bare ? 'none' : 'visible')), [bare])
  useEffect(
    () =>
      whenReady(mapRef, (m) =>
        setFeatures(m, 'portion', !portion ? [] : [...(portion.path.length > 1 ? [line(portion.path)] : []), ...portion.ends.map((at) => point(at))]),
      ),
    [portion],
  )
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        setFeatures(m, 'rings', rings.map((r) => point(r.at, { grade: r.grade })))
        setFeatures(m, 'walks', walks.map((path) => line(path)))
        setFeatures(m, 'webcams', webcams.map((w) => point([w.lon, w.lat], { id: w.id })))
      }),
    [rings, walks, webcams],
  )
  useEffect(() => whenReady(mapRef, (m) => setFeatures(m, 'caves', caves.map((c) => point(c.at, { id: c.id })))), [caves])
  useEffect(
    () => whenReady(mapRef, (m) => setFeatures(m, 'quiet', quietData(quiet))),
    [quiet],
  )
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        for (const { id, name } of massifs) if (!m.hasImage(massifImage(id))) m.addImage(massifImage(id), nameIcon(name, MASSIF_COLOR), { pixelRatio: 2 })
        setFeatures(m, 'massifs', massifData(massifs))
      }),
    [massifs],
  )
  useEffect(
    () => whenReady(mapRef, (m) => setFeatures(m, 'closed', closedData(closed))),
    [closed],
  )
  useEffect(
    () =>
      whenReady(mapRef, (m) =>
        setFeatures(m, 'parcours', parcours.map(({ id, name, kind, km, by, lines }) => ({
          type: 'Feature',
          properties: { id, name, kind, km, by, color: PATHS[kind].color },
          geometry: { type: 'MultiLineString', coordinates: lines },
        }))),
      ),
    [parcours],
  )
  useEffect(
    () => whenReady(mapRef, (m) => setData(m, 'judged', judgedData(judged))),
    [judged],
  )
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        for (const id of ['known', 'traces', 'traces-tricky']) m.setLayoutProperty(id, 'visibility', known ? 'visible' : 'none')
        m.setLayoutProperty('past', 'visibility', past ? 'visible' : 'none')
      }),
    [known, past],
  )
  useEffect(() => whenReady(mapRef, (m) => setFeatures(m, 'traces', traces.lines.map(({ path, tricky }) => line(path, { tricky })))), [traces.lines])
  // Tant qu'il manque des lignes, l'image reste dessous : un itinéraire ne disparaît jamais.
  useEffect(() => {
    const map = mapRef.current!
    const swap = () => map.setLayerZoomRange('known', 0, traces.ready ? TRACES_ZOOM : 24)
    if (!traces.ready) return whenReady(mapRef, swap)
    // Au repos, donc une fois les lignes dessinées : sinon, tout s'effacerait un instant.
    map.once('idle', swap)
    map.triggerRepaint()
    return () => void map.off('idle', swap)
  }, [traces.ready])
  /** Opacité actuelle de chaque passage encore visible. */
  const glow = useRef(new Map<number, number>())
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        m.removeFeatureState({ source: 'spots' })
        glow.current.clear()
        setFeatures(m, 'spots', spots.map((path, id) => ({ ...line(path), id })))
      }),
    [spots],
  )
  // Fondu croisé de l'ancien passage au nouveau, depuis là où en était le précédent fondu.
  useEffect(() => {
    let frame = 0
    const off = whenReady(mapRef, (m) => {
      const from = new Map(glow.current)
      if (spot >= 0 && !from.has(spot)) from.set(spot, 0)
      const length = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADE
      const began = performance.now()
      const step = () => {
        const t = length ? Math.min(1, (performance.now() - began) / length) : 1
        for (const [id, start] of from) {
          const shown = start + ((id === spot ? 1 : 0) - start) * t
          m.setFeatureState({ source: 'spots', id }, { shown })
          if (shown) glow.current.set(id, shown)
          else glow.current.delete(id)
        }
        if (t < 1) frame = requestAnimationFrame(step)
      }
      step()
    })
    return () => {
      off?.()
      cancelAnimationFrame(frame)
    }
  }, [spot, spots])
  useEffect(() => whenReady(mapRef, (m) => setData(m, 'seen', seenData(seen))), [seen])
  useEffect(
    () => whenReady(mapRef, (m) => setFeatures(m, 'reports', reportFeatures(reports, day))),
    [reports, day],
  )
}
