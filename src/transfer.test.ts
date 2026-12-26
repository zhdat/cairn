import { afterEach, expect, test, vi } from 'vitest'
import { transfers } from '../server/transfer'
import { clean, codeIn, receiveTrace, sendTrace, type Trace } from './transfer'

const code = `abcdefghjk23.${'k'.repeat(43)}`
test('ne lit que les codes de Cairn', () => {
  expect(codeIn(`https://exemple.fr/#sortie=${code}`)).toBe(code)
  expect(codeIn('https://exemple.fr/')).toBeNull()
  expect(codeIn('#sortie=abcdefghjk23')).toBeNull()
  expect(codeIn('#sortie=../../x')).toBeNull()
})
test('refuse ce qui n\'est pas une trace', () => {
  for (const bad of [null, [], { name: 'a', points: [[6, 45]] }, { name: 'a', points: [[6, 45], [6, '<b>']] }, { name: 1, points: [[6, 45], [6, 46]] }]) expect(clean(bad)).toBeNull()
})
test('ignore un sport ou une heure de retour invalides', () => {
  const trace = { name: 'a', points: [[6, 45], [6, 46]] }
  for (const sport of ['toString', 3, null]) expect(clean({ ...trace, sport })).toEqual(trace)
  for (const pace of [{ factor: 9, hours: 5 }, { factor: 1 }, 1, null]) expect(clean({ ...trace, pace })).toEqual(trace)
  for (const back of ['25:00', '9:00', 9, null]) expect(clean({ ...trace, back })).toEqual(trace)
})

afterEach(() => vi.unstubAllGlobals())
test('la trace envoyée se retrouve, sans que le serveur puisse la lire', async () => {
  const server = transfers()
  let seen = ''
  vi.stubGlobal('location', { origin: 'https://exemple.fr' })
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const r = init?.method === 'POST' ? server.put((seen = String(init.body))) : server.get(url.split('/').at(-1)!)
    return new Response(r.body, { status: r.status })
  })
  const trace = { sport: 'ski', back: '13:00', pace: { factor: 1.2, hours: 5 }, name: 'Col secret', points: [[6, 45], [6.1, 45.1]] as [number, number][] }
  const url = await sendTrace(trace as Trace, new AbortController().signal)
  expect(Buffer.from(seen, 'base64url').toString('latin1')).not.toContain('Col secret')
  expect(await receiveTrace(codeIn(url)!)).toEqual(trace)
  await expect(receiveTrace(codeIn(url)!.slice(0, 13) + 'k'.repeat(43))).rejects.toThrow('reçue')
})
