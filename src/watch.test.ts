// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest'
import { BRANDS, guideFor, savedBrand, saveBrand, type Brand } from './watch'

beforeEach(() => localStorage.clear())

it('retient la marque, et ignore une valeur inconnue', () => {
  expect(savedBrand()).toBeNull()
  saveBrand('coros')
  expect(savedBrand()).toBe('coros')
  localStorage.setItem('cairn.watch', 'toString')
  expect(savedBrand()).toBeNull()
})
it('va jusqu\'à la montre pour chaque marque', () => {
  for (const brand of Object.keys(BRANDS) as Brand[])
    for (const way of ['share', 'file'] as const) expect(guideFor(brand, way, true).steps.at(-1)).toMatch(/^Sur la montre/)
})
it('parle des téléchargements seulement quand le fichier est téléchargé', () => {
  for (const brand of Object.keys(BRANDS) as Brand[]) {
    expect(guideFor(brand, 'file', false).steps[0]).toContain('téléchargements')
    expect(guideFor(brand, 'share', true).steps[0]).toContain('liste qui s\'ouvre')
  }
})
it('renvoie vers l\'aide du bon téléphone', () => {
  expect(guideFor('suunto', 'share', true).help!.url).toMatch(/ios$/)
  expect(guideFor('suunto', 'file', false).help!.url).toMatch(/android$/)
})
