import { expect, test } from 'vitest'
import { clean, transfers } from './transfer'

const trace = { name: 'Col', points: [[6, 45], [6.1, 45.1]] }
const send = (t: ReturnType<typeof transfers>) => JSON.parse(t.put(JSON.stringify(trace)).body).id as string

test('la trace déposée se retrouve avec son code', () => {
  const t = transfers()
  expect(JSON.parse(t.get(send(t)).body)).toEqual(trace)
  expect(t.get('inconnu').status).toBe(404)
})
test('le code expire après un jour', () => {
  let now = 0
  const t = transfers(() => now)
  const id = send(t)
  now = 25 * 3600_000
  expect(t.get(id).status).toBe(404)
})
test('les plus anciennes traces laissent la place', () => {
  const t = transfers()
  const first = send(t)
  for (let i = 0; i < 100; i++) send(t)
  expect(t.get(first).status).toBe(404)
})
test('refuse ce qui n\'est pas une trace', () => {
  for (const bad of ['', '[]', '{"name":"a","points":[[6,45]]}', '{"name":"a","points":[[6,45],[6,"<b>"]]}', '{"name":1,"points":[[6,45],[6,46]]}'])
    expect(clean(bad)).toBeNull()
})
