import { expect, it } from 'vitest'
import { cause } from './avalanches'

it.each([
  ['Départ provoqué par skieur. Avalanche de plaque.', 'skier'],
  ['Probablement déclenchée par un skieur tôt dans la journée (avant 10h).', 'skier'],
  ['Déclenchement skieur ( sans gravité ).\nPetite plaque friable.', 'skier'],
  ['Deux départs accidentels Col Granier', 'skier'],
  // Les tirs cités à côté ne concernent pas l'avalanche décrite.
  ['Un départ accidentel ce matin vers 2200m. Pas mal de taille 2 et taille 1 en pida ce matin.', 'skier'],
  ['Départ naturel 30m de large. Pas d’autres avalanches observées autour.', 'natural'],
  ["Départ spontané d'une plaque assez vaste", 'natural'],
  ['Valanga di slittamento spontanea staccatasi alle ore 13:55.', 'natural'],
  ['Avalanche déclenchée par tir PIDA.', 'preventive'],
  ['Plaque partie lors du déclenchement préventif, au Gazex', 'preventive'],
  ['Déclenchement par un skieur malgré la purge à l’explosif de la veille.', 'unknown'],
  ['Plaque déclenchée par un skieur. Une autre coulée, départ naturel, à côté.', 'unknown'],
  ['Pas de départ naturel observé.', 'unknown'],
  ['La coulée est déclenchée en amont de leur trace. Les 2 skieurs sont arrêtés', 'unknown'],
  ['Déclenchement à distance d’une plaque', 'unknown'],
  ['Full depth grade 3.', 'unknown'],
  ['', 'unknown'],
])('%s → %s', (text, expected) => expect(cause(text)).toBe(expected))
