import { useEffect, useState } from 'react'
import { covers, LEVELS, riskBetween, type Answer } from './bra'
import { startTime, type Outing } from './Conditions'
import { bulletinAt } from './dangerTile'
import { More, Overlay } from './Layers'
import { levelsOf, type Settings } from './method'
import { MethodControls } from './MethodControls'
import { OutingPicker } from './OutingPicker'
import { SafeDistance } from './SafeDistance'
import type { View } from './useLayers'

/** « Belledonne : risque 3 (marqué) au-dessus de 2200 m, 2 en dessous. » */
function centreLevel(name: string, b: Extract<Answer, { bulletin: unknown }>['bulletin']): string {
  const at = (z: number | null) => riskBetween(b, z, z)
  if (b.altitude === null) return `${name} : risque ${at(null) ?? 'non chiffré'}${at(null) ? ` (${LEVELS[at(null)!]})` : ''}.`
  return `${name} : risque ${at(b.altitude)} au-dessus de ${b.altitude} m, ${at(b.altitude - 1)} en dessous.`
}

/** Calque « Risque selon le bulletin », et les réglages de la méthode. */
export function DangerLayer({ on: danger, view, outing, settings, onToggle, onOuting, onSettings }: {
  on: boolean
  view: View | null
  outing: Outing
  settings: Settings
  onToggle(on: boolean): void
  onOuting(o: Outing): void
  onSettings(s: Settings): void
}) {
  /** Bulletin au centre de la carte ; `undefined` tant qu'il charge, null hors des massifs suivis. */
  const [centre, setCentre] = useState<Answer | null | undefined>()
  useEffect(() => {
    if (!danger || !view) return
    let stale = false
    bulletinAt(view.center).then(
      (a) => stale || setCentre(a),
      (e) => (console.error(e), stale || setCentre(null)),
    )
    return () => {
      stale = true
    }
  }, [danger, view])
  const start = startTime(outing)
  const valid = centre && 'bulletin' in centre && covers(centre.bulletin, start) === 'yes' ? centre.bulletin : null
  return (
    <Overlay label="Risque selon le bulletin" on={danger} onChange={onToggle}>
      <div className="method">
        <p role="status">
          {settings.level !== null ? `Risque ${settings.level} forcé sur toute la carte.`
            : centre === undefined ? 'Chargement du bulletin…'
            : centre === null ? 'Pas de bulletin au centre de la carte. Tu peux forcer un niveau.'
            : !('bulletin' in centre) ? `${centre.name} : bulletin indisponible. Tu peux forcer un niveau.`
            : covers(centre.bulletin, start) !== 'yes' ? `${centre.name} : le bulletin ne couvre pas ton départ (${start.slice(8, 10)}/${start.slice(5, 7)} à ${outing.hour} h).`
            : centreLevel(centre.name, centre.bulletin)}
        </p>
        <OutingPicker outing={outing} onChange={onOuting} />
        <MethodControls
          settings={settings}
          onChange={onSettings}
          rose={valid?.rose ?? []}
          levels={settings.level !== null ? [settings.level] : valid ? levelsOf(valid) : []}
        />
        <p>
          Chaque pente est comparée à la limite de la méthode, au niveau du bulletin pour son massif et son altitude. Sans couleur ne veut
          pas dire sûr.
        </p>
        <More>
          <p>
            « Signalé » : pente hors limites tournée vers une orientation signalée. « Dessous » : zone qu'une avalanche partie d'une pente
            hors limites pourrait atteindre, montrée à partir du risque 3 ; « à distance » : sous une petite pente, à plus de
            70 m. « Forêt dense » : pente hors limites, mais où les arbres
            retiennent la neige ; aucune avalanche n'est supposée en partir. « Inconnu » : pente raide sans bulletin valable, ou relief manquant.
          </p>
        </More>
        <SafeDistance />
      </div>
    </Overlay>
  )
}
