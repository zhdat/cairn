import type * as maplibregl from 'maplibre-gl'
import { useEffect, useRef } from 'react'
import { DANGER_ZOOMS } from './dangerTile'
import { lightenMoves, refine } from './lightMesh'
import type { MapProps } from './mapProps'
import { whenReady, type MapRef } from './mapReady'
import { STEADY } from './mapStyle'
import { readRelief } from './relief'
import { SNOW, SNOW_ZOOMS, WINTER } from './snowTile'
import { sunAt } from './sun'
import { SUN, SUN_ZOOMS } from './sunTile'

/** Le décor : fond, pentes, risque, relief, ciel et soleil. L'ordre compte : le relief se pose avant l'inclinaison. */
export function useMapScene(mapRef: MapRef, props: MapProps, latest: { readonly current: MapProps }) {
  const { base, slopes, hd, snowDay, winter, shadows, danger, relief, sun } = props
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        for (const id of ['plan', 'photo']) {
          m.setLayoutProperty(id, 'visibility', base === id && !(hd && id === 'photo') ? 'visible' : 'none')
          m.setLayoutProperty(`${id}-far`, 'visibility', base === id ? 'visible' : 'none')
        }
        m.setLayoutProperty('photo-hd', 'visibility', hd && base === 'photo' ? 'visible' : 'none')
        m.setLayoutProperty('slopes', 'visibility', slopes ? 'visible' : 'none')
        m.setPaintProperty('slopes', 'raster-opacity', slopes)
      }),
    [base, slopes, hd],
  )
  useEffect(() => {
    return whenReady(mapRef, (m) => {
      // Tout est recréé à chaque date : en changeant seulement l'adresse, des tuiles d'un autre jour pouvaient rester.
      if (m.getLayer('snow')) m.removeLayer('snow')
      if (m.getSource('snow')) m.removeSource('snow')
      const shown = base === 'snow' && snowDay !== null
      if (!shown) return
      m.addSource('snow', {
        type: 'raster',
        tiles: [(hd && winter ? WINTER : SNOW)(snowDay)],
        tileSize: hd ? 256 : 512,
        ...SNOW_ZOOMS,
        attribution:
          'Contient des données <a href="https://www.copernicus.eu">Copernicus</a> Sentinel-2, via <a href="https://planetarycomputer.microsoft.com">Planetary Computer</a>',
      })
      m.addLayer({ id: 'snow', type: 'raster', source: 'snow', paint: STEADY }, 'shade')
    })
  }, [base, snowDay, hd, winter])
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        const shown = base === 'snow' && snowDay !== null && (shadows || !hd)
        for (const id of ['shade', 'shade-hd']) {
          ;(m.getSource(id) as maplibregl.RasterDEMTileSource).readImageNow = readRelief
          m.setLayoutProperty(id, 'visibility', shown && hd === (id === 'shade-hd') ? 'visible' : 'none')
        }
      }),
    [base, snowDay, hd, shadows],
  )
  useEffect(() => {
    return whenReady(mapRef, (m) => {
      // Recréé à chaque réglage, comme le fond « Neige » : jamais deux calculs différents côte à côte.
      if (m.getLayer('danger')) m.removeLayer('danger')
      if (m.getSource('danger')) m.removeSource('danger')
      if (!danger) return
      m.addSource('danger', { type: 'raster', tiles: [danger], tileSize: 512, ...DANGER_ZOOMS, attribution: 'Bulletin avalanche © Météo-France' })
      m.addLayer({ id: 'danger', type: 'raster', source: 'danger', paint: STEADY }, 'past')
    })
  }, [danger])
  const tilted = useRef(false)
  const stopLight = useRef<(() => void) | undefined>(undefined)
  // Avant l'inclinaison : la caméra se place d'après l'altitude du sol.
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        if (!relief) return
        const source = hd ? 'relief-hd' : 'relief'
        if (m.getTerrain()?.source === source) return
        stopLight.current?.()
        ;(m.getSource(source) as maplibregl.RasterDEMTileSource).readImageNow = readRelief
        m.setTerrain({ source, exaggeration: 1 })
        if (!m.terrain) return
        if (hd) refine(m.terrain)
        stopLight.current = lightenMoves(m, m.terrain)
      }),
    [relief, hd],
  )
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        if (relief === tilted.current) return
        tilted.current = relief
        if (relief) {
          // Sans exagération : les pentes se voient telles qu'elles sont.
          m.touchZoomRotate.enableRotation()
          m.touchPitch.enable()
          m.keyboard.enableRotation()
          // MapLibre n'affiche la brume des lointains qu'au-delà de 60°.
          m.setMaxPitch(75)
          m.easeTo({ pitch: 68, duration: 800 })
        } else {
          m.touchZoomRotate.disableRotation()
          m.touchPitch.disable()
          m.keyboard.disableRotation()
          stopLight.current?.()
          stopLight.current = undefined
          m.setTerrain(null)
          m.easeTo({ pitch: 0, bearing: 0, duration: 500 })
          // Une fois à plat seulement : plus tôt, la carte se redresserait d'un coup.
          const flat = () => latest.current.relief || m.setMaxPitch(0)
          if (m.isMoving()) m.once('moveend', flat)
          else flat()
        }
      }),
    [relief],
  )
  // Vue photo : presque à hauteur d'homme, face à la montagne, avec l'horizon et le ciel.
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        if (!relief) return
        m.setMaxPitch(hd ? 85 : 75)
        if (hd) m.easeTo({ pitch: 80, duration: 1000 })
      }),
    [relief, hd],
  )
  const sunLayer = useRef<string | undefined>(undefined)
  const sunCount = useRef(0)
  // La photo d'été contient déjà ses propres ombres : on y appuie moins les nôtres.
  const veil = useRef(1)
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        const c = m.getCenter()
        const light = sun === null ? null : sunAt(sun, c.lng, c.lat)
        // Soleil bas : l'horizon se réchauffe et le ciel s'assombrit.
        const low = light !== null && light.altitude < 12
        const haze = low ? '#f0d9c2' : light ? '#dbe7f2' : '#e6eff7'
        m.setSky({
          'sky-color': low ? '#4b82bf' : light ? '#2f7cc9' : '#8fbce6',
          'horizon-color': haze,
          'fog-color': low ? '#cfc8cf' : light ? '#bdd0e3' : '#e6eff7',
          'fog-ground-blend': light ? 0.6 : 0.8,
          'horizon-fog-blend': 0.6,
          'sky-horizon-blend': light ? 0.6 : 0.85,
        })
        // Les détails du fond « Neige » s'éclairent du même côté que les ombres.
        for (const id of ['shade', 'shade-hd']) m.setPaintProperty(id, 'hillshade-illumination-direction', light ? Math.round(light.azimuth) % 360 : 165)
      }),
    [sun],
  )
  useEffect(
    () =>
      whenReady(mapRef, (m) => {
        const old = sunLayer.current
        const drop = (id: string) => {
          if (m.getLayer(id)) m.removeLayer(id)
          if (m.getSource(id)) m.removeSource(id)
        }
        // Un numéro par calque : revenir vite à la même heure ne doit pas retomber sur un calque qui s'en va.
        const id = `sun-${++sunCount.current}`
        sunLayer.current = sun === null ? undefined : id
        if (sun === null) return void (old && drop(old))
        m.addSource(id, { type: 'raster', tiles: [SUN(sun)], tileSize: 256, ...SUN_ZOOMS })
        m.addLayer({ id, type: 'raster', source: id, paint: { ...STEADY, 'raster-opacity': old ? 0 : veil.current } }, 'slopes')
        if (!old) return
        // Les ombres d'avant restent jusqu'à ce que les nouvelles soient prêtes : rien ne clignote.
        m.once('idle', () => {
          drop(old)
          if (m.getLayer(id)) m.setPaintProperty(id, 'raster-opacity', veil.current)
        })
      }),
    [sun],
  )
  useEffect(() => {
    veil.current = base === 'photo' ? 0.65 : 1
    return whenReady(mapRef, (m) => {
      const id = sunLayer.current
      if (id && m.getLayer(id)) m.setPaintProperty(id, 'raster-opacity', veil.current)
    })
  }, [base])
}
