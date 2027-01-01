import { age, type Avalanche } from './avalanches'
import type { LonLat } from './geo'
import { flatten, type Leg } from './route'

/** Ce que la carte affiche, en GeoJSON. */

export const trackData = (points: LonLat[], legs: Leg[], selected: number | null): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: [
    ...legs.map((l, i) => ({
      type: 'Feature' as const,
      properties: { leg: i, sure: l.state === 'ok' },
      geometry: { type: 'LineString' as const, coordinates: l.path },
    })),
    // Par-dessus le tronçon : ce qui rejoint le chemin en ligne droite.
    ...legs.flatMap((l, i) =>
      (l.loose ?? []).map((path) => ({ type: 'Feature' as const, properties: { leg: i, sure: false }, geometry: { type: 'LineString' as const, coordinates: path } })),
    ),
    ...legs.flatMap((l) =>
      (l.against ?? []).map((path) => ({ type: 'Feature' as const, properties: { against: true }, geometry: { type: 'LineString' as const, coordinates: path } })),
    ),
    // La trace d'un seul tenant, pour ses flèches.
    ...(legs.length ? [{ type: 'Feature' as const, properties: { whole: true }, geometry: { type: 'LineString' as const, coordinates: flatten(points, legs) } }] : []),
    ...points.map((p, i) => ({
      type: 'Feature' as const,
      properties: {
        i,
        role: i === selected ? 'selected' : i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'mid',
      },
      geometry: { type: 'Point' as const, coordinates: p },
    })),
  ],
})

export const NOTHING: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }

export const seenData = (seen: Avalanche[]): GeoJSON.FeatureCollection => {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' })
  return {
    type: 'FeatureCollection',
    features: seen.map((a) => ({
      type: 'Feature',
      properties: { id: a.id, age: age(a.date, today) },
      geometry: { type: 'Point', coordinates: [a.lon, a.lat] },
    })),
  }
}

export const point = (at: LonLat, properties: object = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: at } })
export const line = (path: LonLat[], properties: object = {}): GeoJSON.Feature => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: path } })
