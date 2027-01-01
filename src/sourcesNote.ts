import type { Map } from 'maplibre-gl'

/** Les sources tiennent en une ligne, toujours visible ; la toucher donne la liste complète, avec ses liens. */
export function foldSources(map: Map) {
  const fold = () => {
    const box = map.getContainer().querySelector('.maplibregl-ctrl-attrib')
    // MapLibre déplie la liste une seule fois, quand arrive la première source.
    if (!box?.classList.contains('maplibregl-compact')) return
    map.off('styledata', fold)
    map.off('sourcedata', fold)
    box.classList.remove('maplibregl-compact-show')
    const button = box.querySelector<HTMLElement>('.maplibregl-ctrl-attrib-button')!
    button.textContent = '© IGN, OpenStreetMap et autres'
    button.title = 'Toutes les sources de la carte'
    button.removeAttribute('aria-label')
  }
  map.on('styledata', fold)
  map.on('sourcedata', fold)
}
