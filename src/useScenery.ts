import { useEffect, useMemo, useState } from 'react'
import type { Base } from './mapProps'
import { TURN_KEY } from './shortcuts'
import { SPORTS, type Sport } from './sport'
import { daylight, parisTime } from './sun'
import { useStable } from './useStable'
import type { View } from './useLayers'

const TILTED = 'cairn.3d'
const SHADOWS = 'cairn.shadows'

/** Vue 3D et vue photo : relief, soleil et ombres. `onPhoto` : la vue photo s'ouvre ; `day` : jour de la sortie. */
export function useScenery({ base, setBase, sport, view, day: sunDay, onPhoto, onNotice }: {
  base: Base
  setBase(b: Base): void
  sport: Sport
  view: View | null
  day: string
  onPhoto(): void
  onNotice(text: string): void
}) {
  const [tilted, setTilted] = useState(false)
  /** Vue photo : ce qui était affiché avant, pour y revenir ; null = vue ordinaire. */
  const [before, setBefore] = useState<{ base: Base; tilted: boolean } | null>(null)
  const scenic = before !== null
  const [winter, setWinter] = useState(true)
  const [shadows, setShadows] = useState(() => localStorage.getItem(SHADOWS) !== 'off')
  useEffect(() => localStorage.setItem(SHADOWS, shadows ? 'on' : 'off'), [shadows])
  const [sunMinute, setSunMinute] = useState(10 * 60)
  const [reliefLoading, setReliefLoading] = useState(false)
  const leaveScenic = useStable(() => {
    if (!before) return
    setBase(before.base)
    setTilted(before.tilted)
    setBefore(null)
  })
  const photo = useStable(() => {
    if (before) return leaveScenic()
    setBefore({ base, tilted })
    if (base === 'plan') setBase(SPORTS[sport].snow ? 'snow' : 'photo')
    setTilted(true)
    onPhoto()
  })
  // Le soleil change à peine d'un bout à l'autre d'un massif : ses heures suivent la carte au degré près.
  const [sunLon, sunLat] = view ? view.center.map(Math.round) : [6, 45]
  const sunHours = useMemo(() => daylight(sunDay, sunLon, sunLat), [sunDay, sunLon, sunLat])
  const sunAtMinute = Math.min(sunHours[1], Math.max(sunHours[0], sunMinute))
  // Pendant le glissement du curseur, seule l'heure affichée suit.
  const [sunTime, setSunTime] = useState<number | null>(null)
  useEffect(() => {
    if (!scenic) return setSunTime(null)
    const time = parisTime(sunDay, sunAtMinute)
    const t = setTimeout(() => setSunTime(time), sunTime === null ? 0 : 250)
    return () => clearTimeout(t)
  }, [scenic, sunDay, sunAtMinute])

  const tilt = useStable(() => {
    if (before) return (setBase(before.base), setBefore(null), setTilted(false))
    setTilted(!tilted)
    if (tilted || localStorage.getItem(TILTED)) return
    localStorage.setItem(TILTED, '1')
    onNotice(
      matchMedia('(pointer: coarse)').matches
        ? 'Vue 3D : tourne avec deux doigts, incline en les glissant ensemble vers le haut ou le bas.'
        : `Vue 3D : glisse en tenant ${TURN_KEY}, ou avec le bouton droit, pour tourner et incliner.`,
    )
  })
  return {
    tilted, tilt, scenic, photo, leaveScenic, winter, setWinter, shadows, setShadows, reliefLoading, setReliefLoading,
    /** Instant (ms) montré sur la carte. */
    time: sunTime, hours: sunHours, minute: sunAtMinute, setMinute: setSunMinute,
  }
}
