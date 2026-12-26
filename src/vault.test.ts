import { expect, test } from 'vitest'
import { fromCode, newCode, newKey, open, readCode, seal } from './vault'

test('rend ce qui a été chiffré, avec la bonne clé et à la bonne place seulement', async () => {
  const key = newKey()
  const sealed = await seal(key, { name: 'Col é' }, 'trace a')
  expect(await open(key, sealed, 'trace a')).toEqual({ name: 'Col é' })
  await expect(open(newKey(), sealed, 'trace a')).rejects.toThrow()
  await expect(open(key, sealed, 'trace b')).rejects.toThrow()
  await expect(open(key, (sealed[0] === 'A' ? 'B' : 'A') + sealed.slice(1), 'trace a')).rejects.toThrow()
  expect(await seal(key, { name: 'Col é' }, 'trace a')).not.toBe(sealed)
})
test('le code de secours se relit malgré la casse et les lettres confondues', async () => {
  const code = newCode()
  expect(code).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/)
  expect(await fromCode(` ${code.toLowerCase().replaceAll('0', 'o').replaceAll('1', 'l').replaceAll('-', ' ')}`)).toEqual(await fromCode(code))
  expect(readCode(code.slice(1))).toBeNull()
  const { recovery, key } = await fromCode(code)
  expect(recovery).not.toBe(key)
})
