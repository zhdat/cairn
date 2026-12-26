import { useEffect, useState } from 'react'
import type { LonLat } from './geo'

export type Fix = { at: LonLat; accuracy: number; time: number; /** Altitude du GPS, souvent à 20 ou 30 m près. */ ele: number | null }
export type Trouble = 'refused' | 'unsupported' | 'searching'

/** Position, suivie seulement quand l'écran est allumé : le navigateur ne la donne pas autrement. */
export function usePosition(active: boolean): { fix: Fix | null; trouble: Trouble | null } {
  const [fix, setFix] = useState<Fix | null>(null)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  useEffect(() => {
    if (!active) return
    if (!navigator.geolocation || !isSecureContext) return setTrouble('unsupported')
    let watch: number | null = null
    const stop = () => {
      if (watch !== null) navigator.geolocation.clearWatch(watch)
      watch = null
    }
    const start = () => {
      stop()
      if (document.hidden) return
      setTrouble((t) => t ?? 'searching')
      watch = navigator.geolocation.watchPosition(
        ({ coords, timestamp }) => {
          setTrouble(null)
          setFix({ at: [coords.longitude, coords.latitude], accuracy: coords.accuracy, time: timestamp, ele: coords.altitude ?? null })
        },
        (e) => setTrouble(e.code === e.PERMISSION_DENIED ? 'refused' : 'searching'),
        { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 },
      )
    }
    start()
    // Téléphone ressorti de la poche : on redemande tout de suite une position fraîche.
    document.addEventListener('visibilitychange', start)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', start)
    }
  }, [active])
  return { fix, trouble }
}
