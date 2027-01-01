import { expect, test } from 'vitest'
import { sumUp } from './layerGroup'

test('un groupe dit ce qu\'il affiche, sinon ce qu\'il contient', () => {
  expect(sumUp([{ label: 'Grottes', on: false }, { label: 'Webcams', on: true }])).toEqual({ text: 'Affiché : Webcams', state: 'on' })
  expect(sumUp([{ label: 'Grottes', on: false }, { label: 'Webcams', on: false }])).toEqual({ text: 'Grottes, Webcams', state: 'off' })
})

test('des données manquantes se voient groupe replié, pas celles d\'un calque masqué', () => {
  expect(sumUp([{ label: 'Grottes', on: true }, { label: 'Webcams', on: true, failed: true }])).toEqual({ text: 'Données manquantes : Webcams', state: 'failed' })
  expect(sumUp([{ label: 'Webcams', on: false, failed: true }]).state).toBe('off')
})
