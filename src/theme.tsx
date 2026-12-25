import { useState } from 'react'

const KEY = 'cairn.glass'
/** Thème de verre, sauf si on a choisi l'ancien sur cet appareil. */
export const glassy = () => localStorage.getItem(KEY) !== '0'
export const applyTheme = (on = glassy()) => document.documentElement.classList.toggle('glass', on)

export function GlassSwitch() {
  const [on, setOn] = useState(glassy)
  return (
    <label className="glass-switch">
      Effet verre
      <input
        type="checkbox"
        role="switch"
        checked={on}
        onChange={(e) => {
          localStorage.setItem(KEY, e.target.checked ? '1' : '0')
          setOn(applyTheme(e.target.checked))
        }}
      />
    </label>
  )
}
