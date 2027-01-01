import type * as maplibregl from 'maplibre-gl'
import type { MapProps } from './mapProps'

/** Dit ce qui charge ou manque, et redemande les tuiles en échec. Rend de quoi tout arrêter. */
export function watchLoading(map: maplibregl.Map, latest: { readonly current: MapProps }): () => void {
  let again: ReturnType<typeof setTimeout> | undefined
  let redo: ReturnType<typeof setTimeout> | undefined
  // Une tuile de pentes en attente ressemble à un terrain peu raide : on le signale.
  const pending = () => {
    if (!map.getSource('slopes')) return
    latest.current.onSlopeLoading(!map.isSourceLoaded('slopes') || (!!map.getSource('danger') && !map.isSourceLoaded('danger')))
    // De même, une montagne dont le relief manque encore paraît plate.
    latest.current.onReliefLoading(!!map.getTerrain() && !map.isSourceLoaded(map.getTerrain()!.source))
  }
  map.on('move', pending)
  map.on('sourcedata', pending)
  map.on('sourcedataloading', pending)
  map.on('idle', pending)
  map.on('sourcedataloading', (e) => {
    if (e.sourceId === 'past' && latest.current.past && !again) latest.current.onPastState('loading')
  })
  map.on('idle', () => latest.current.danger && !redo && latest.current.onDangerState('ok'))
  map.on('idle', () => latest.current.past && !again && latest.current.onPastState('ok'))
  map.on('error', (e) => {
    const { sourceId } = e as unknown as { sourceId?: string }
    if (sourceId === 'slopes') latest.current.onSlopeError()
    else if (sourceId && /^(relief|shade)(-hd)?$/.test(sourceId)) latest.current.onReliefError()
    else if (sourceId === 'danger') {
      latest.current.onDangerState('error')
      redo ??= setTimeout(() => {
        redo = undefined
        if (!map.getSource('danger')) return
        latest.current.onDangerState('loading')
        map.refreshTiles('danger')
      }, 8000)
    }
    else if (sourceId?.startsWith('sun-')) latest.current.onSunError()
    else if (sourceId === 'snow') latest.current.onSnowError()
    else if (sourceId === 'known') latest.current.onLayerError()
    else if (sourceId === 'past') {
      // MapLibre ne redemande jamais une tuile en échec : on s'en charge, sans attendre un mouvement de la carte.
      latest.current.onPastState('error')
      clearTimeout(again)
      again = setTimeout(() => {
        again = undefined
        if (!latest.current.past) return
        latest.current.onPastState('loading')
        map.refreshTiles('past')
      }, 5000)
    }
    else console.error(e.error)
  })
  return () => {
    clearTimeout(again)
    clearTimeout(redo)
  }
}
