import type { Map } from 'maplibre-gl'

type Terrain = NonNullable<Map['terrain']>

/** Mailles par côté de tuile pendant un mouvement ; à l'arrêt, celles de MapLibre (128). */
const LIGHT = 64
/** Attente avant de rendre tout le détail : entre deux gestes rapprochés, le relief changerait sans cesse. */
const REST = 150

/** Le plus fin possible : au-delà de 250 environ, les numéros de sommets dépassent les 16 bits de MapLibre. */
const FINE = 240

/** Presque deux fois plus de mailles par côté. À appeler juste après la création du relief, avant tout dessin. */
export function refine(terrain: Terrain) {
  if (terrain.meshSize < FINE) terrain.meshSize = FINE
}

/**
 * Allège le relief 3D pendant les mouvements. `meshSize` et `_meshCache` sont internes à MapLibre (vérifié en 6.23) :
 * s'ils disparaissent, le relief garde simplement tout son détail. À arrêter avant de retirer le relief.
 */
export function lightenMoves(map: Map, terrain: Terrain): () => void {
  const full = terrain.meshSize
  if (!(full > LIGHT) || !terrain._meshCache) return () => {}
  // Les deux maillages restent prêts : en recréer un à chaque geste ferait une saccade.
  const caches = { full: terrain._meshCache, light: {} as Terrain['_meshCache'] }
  let timer: ReturnType<typeof setTimeout> | undefined
  const show = (kind: 'full' | 'light') => {
    terrain.meshSize = kind === 'full' ? full : LIGHT
    terrain._meshCache = caches[kind]
  }
  const start = () => {
    clearTimeout(timer)
    show('light')
  }
  const end = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (map.isMoving()) return end()
      show('full')
      map.triggerRepaint()
    }, REST)
  }
  map.on('movestart', start)
  map.on('moveend', end)
  return () => {
    clearTimeout(timer)
    map.off('movestart', start)
    map.off('moveend', end)
    show('full')
    for (const mesh of Object.values(caches.light)) mesh.destroy()
  }
}
