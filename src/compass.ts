import type { IControl, Map } from 'maplibre-gl'

const NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']

/** Aiguille vers le nord, seulement quand la carte est tournée : sinon le nord est en haut. La toucher l'y remet. */
export class Compass implements IControl {
  private box = document.createElement('div')
  private map: Map | undefined
  private turn = () => {
    const bearing = this.map!.getBearing()
    this.box.style.setProperty('--turn', `${-bearing}deg`)
    const facing = NAMES[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]
    const label = `Boussole : le haut de la carte est au ${facing}. Remettre le nord en haut`
    const button = this.box.firstElementChild as HTMLElement
    const straight = Math.abs(bearing) < 0.5
    // Le bouton disparaît sous le doigt ou le clavier : la carte prend le relais.
    if (straight && this.box.contains(document.activeElement)) this.map!.getCanvas().focus({ preventScroll: true })
    this.box.hidden = straight
    if (button.title !== label) button.title = button.ariaLabel = label
  }

  onAdd(map: Map) {
    this.map = map
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group compass'
    const button = document.createElement('button')
    button.type = 'button'
    button.onclick = () => map.easeTo({ bearing: 0, duration: 400 })
    const rose = document.createElement('span')
    rose.className = 'north'
    const north = document.createElement('b')
    north.textContent = 'N'
    rose.append(north, document.createElement('u'))
    button.append(rose)
    this.box.replaceChildren(button)
    map.on('rotate', this.turn)
    this.turn()
    return this.box
  }

  onRemove() {
    this.map?.off('rotate', this.turn)
    this.box.remove()
    this.map = undefined
  }
}
