import type { LineLayerSpecification } from 'maplibre-gl'

/** Dessin du risque sur la trace, commun à l'ordinateur et au téléphone. */
export const OVER: LineLayerSpecification = {
  id: 'over',
  type: 'line',
  source: 'over',
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  // Opaque : un halo transparent scintille sur les pentes colorées quand la carte bouge.
  paint: { 'line-color': '#e0436a', 'line-width': 16 },
}
export const RISK_CASING: LineLayerSpecification = {
  id: 'risk-casing',
  type: 'line',
  source: 'risk',
  minzoom: 11.5,
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': '#191919', 'line-width': 9 },
}
export const RISK: LineLayerSpecification = {
  id: 'risk',
  type: 'line',
  source: 'risk',
  // De loin, les portions ne feraient que quelques pixels : le halo suffit.
  minzoom: 11.5,
  layout: { 'line-join': 'round' },
  paint: {
    'line-color': ['match', ['get', 'level'], 1, '#f6e500', 2, '#f77a1b', 3, '#f01010', 4, '#c987b9', '#ffffff'],
    'line-width': 5,
  },
}
