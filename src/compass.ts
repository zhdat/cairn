import type { IControl, Map } from 'maplibre-gl'

const NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO']

/** Rose des vents toujours visible, qui tourne avec la carte. Les lettres restent droites. La toucher remet le nord en haut. */
export class Compass implements IControl {
  private box = document.createElement('div')
  private map: Map | undefined
  private turn = () => {
    const bearing = this.map!.getBearing()
    this.box.style.setProperty('--turn', `${-bearing}deg`)
    const facing = NAMES[Math.round((((bearing % 360) + 360) % 360) / 45) % 8]
    const label = `Boussole : le haut de la carte est au ${facing}. Remettre le nord en haut`
    const button = this.box.firstElementChild as HTMLElement
    if (button.title !== label) button.title = button.ariaLabel = label
  }

  onAdd(map: Map) {
    this.map = map
    this.box.className = 'maplibregl-ctrl maplibregl-ctrl-group compass'
    const button = document.createElement('button')
    button.type = 'button'
    button.onclick = () => map.easeTo({ bearing: 0, duration: 400 })
    const rose = document.createElement('span')
    rose.className = 'rose'
    NAMES.forEach((name, i) => {
      const mark = document.createElement(i % 2 ? 'i' : 'b')
      mark.style.setProperty('--at', `${i * 45}deg`)
      if (i % 2 === 0) mark.textContent = name
      rose.append(mark)
    })
    const needle = document.createElement('u')
    rose.append(needle)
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
