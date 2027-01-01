import type * as maplibregl from 'maplibre-gl'

/** Ce que reçoivent les morceaux de la carte : la carte elle-même, et ce qu'elle doit montrer maintenant. */
export type MapRef = { readonly current: maplibregl.Map | null }

/** Applique une mise à jour dès que le style est prêt. Rend de quoi y renoncer. */
export function whenReady({ current }: MapRef, fn: (map: maplibregl.Map) => void): (() => void) | undefined {
  const map = current!
  if (map.getLayer('vertices')) {
    fn(map)
    return
  }
  const run = () => fn(map)
  map.once('style.load', run)
  return () => void map.off('style.load', run)
}

export const setData = (map: maplibregl.Map, source: string, data: GeoJSON.FeatureCollection) => (map.getSource(source) as maplibregl.GeoJSONSource).setData(data)
export const setFeatures = (map: maplibregl.Map, source: string, features: GeoJSON.Feature[]) => setData(map, source, { type: 'FeatureCollection', features })
