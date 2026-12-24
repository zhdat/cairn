import { expect, test } from 'vitest'
import { codeIn } from './transfer'

test('ne lit que les codes de Cairn', () => {
  expect(codeIn('https://exemple.fr/#sortie=abcdefghjk23')).toBe('abcdefghjk23')
  expect(codeIn('https://exemple.fr/')).toBeNull()
  expect(codeIn('#sortie=../../x')).toBeNull()
})
