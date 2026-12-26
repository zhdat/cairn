import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-sans-condensed/latin-600.css'
// Avant le nôtre, qui le corrige : chargé avec la carte, il passerait après.
import 'maplibre-gl/dist/maplibre-gl.css'
import './style.css'
import './glass.css'
import { noBounce, noZoom } from './noBounce'
import { startStats } from './stats'
import { applyTheme } from './theme'

applyTheme()
noBounce()
noZoom()

// Sur téléphone, une autre application : suivre une sortie, pas la tracer. `?complet` ouvre quand même le site entier.
const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600 && !new URLSearchParams(location.search).has('complet')
startStats(phone ? 'telephone' : 'ordinateur')
const root = createRoot(document.getElementById('root')!)
if (phone) {
  const { Phone } = await import('./Phone')
  root.render(<Phone />)
} else {
  const { App } = await import('./App')
  root.render(<App />)
}
