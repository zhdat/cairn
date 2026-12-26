import { mkdtempSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { parseZone, quiet } from './quiet'

const winter = [true, true, true, true, false, false, false, false, false, false, false, true]
const ring = [[6, 45], [6.1, 45], [6.1, 45.1234567], [6, 45]]
const doc = { id: 1, name: 'Tétras lyre - hiver', period: winter, info_url: 'https://exemple.fr', rules: [], geometry: { type: 'Polygon', coordinates: [ring] } }
afterEach(() => vi.unstubAllGlobals())

it('lit une zone, ses mois et ses règles', () => {
  expect(parseZone(doc)).toMatchObject({ months: [1, 2, 3, 4, 12], closed: false, areas: [[[[6, 45], [6.1, 45], [6.1, 45.12346], [6, 45]]]], lines: [] })
  expect(parseZone({ ...doc, rules: [{ code: 'PEDESTRIAN-FORBIDDEN', name: 'Accès piéton interdit' }] })).toMatchObject({ closed: true, rules: ['Accès piéton interdit'] })
  expect(parseZone({ ...doc, period: null })!.months).toHaveLength(12)
  expect(parseZone({ ...doc, info_url: 'javascript:alert(1)' })!.url).toBeNull()
  expect(parseZone({ ...doc, geometry: null })).toBeNull()
  const mixed = { type: 'GeometryCollection', geometries: [doc.geometry, { type: 'LineString', coordinates: ring }] }
  expect(parseZone({ ...doc, geometry: mixed })).toMatchObject({ areas: [[expect.anything()]], lines: [expect.anything()] })
})
it('suit les pages, garde la liste, et sert l\'ancienne pendant une panne', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'quiet-')), 'quiet.json.gz')
  const ask = vi.fn(async (url: string) => Response.json({ results: [doc], next: url.includes('page=2') ? null : 'https://biodiv-sports.fr/api/v2/sensitivearea/?page=2' }))
  vi.stubGlobal('fetch', ask)
  const get = quiet(file)
  expect(JSON.parse(gunzipSync((await get()).body as Buffer).toString())).toHaveLength(2)
  await get()
  expect(ask).toHaveBeenCalledTimes(2)
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  utimesSync(file, 0, 0)
  expect((await quiet(file)()).status).toBe(200)
  expect((await quiet(`${file}.absent`)()).status).toBe(502)
})
