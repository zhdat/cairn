import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { parseWebcam, webcams } from './webcams'

const doc = {
  document_id: 7, elevation: 1340, url: 'https://exemple.fr/cam',
  geometry: { geom: '{"type":"Point","coordinates":[739636.25,5605777.01]}' }, locales: [{ lang: 'en', title: 'Cam' }, { lang: 'fr', title: 'Webcam' }],
}
afterEach(() => vi.unstubAllGlobals())

it('lit une fiche, et écarte celles sans adresse web', () => {
  const cam = parseWebcam(doc)!
  expect(cam).toMatchObject({ id: 7, name: 'Webcam', ele: 1340 })
  expect(cam.lon).toBeCloseTo(6.644, 2)
  expect(cam.lat).toBeCloseTo(44.9, 1)
  expect(parseWebcam({ ...doc, url: 'javascript:alert(1)' })).toBeNull()
  expect(parseWebcam({ ...doc, url: null })).toBeNull()
  expect(parseWebcam({ ...doc, geometry: null })).toBeNull()
})
it('garde la liste, et sert l’ancienne pendant une panne', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'cams-')), 'webcams.json')
  const ask = vi.fn(async (url: string) => Response.json(url.includes('?') ? { total: 1, documents: [doc] } : doc))
  vi.stubGlobal('fetch', ask)
  const get = webcams(file)
  expect(JSON.parse((await get()).body)).toHaveLength(1)
  await get()
  expect(ask).toHaveBeenCalledTimes(2)
  vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  writeFileSync(file, JSON.stringify({ checked: '2020-01-01', webcams: [parseWebcam(doc)] }))
  expect((await webcams(file)()).status).toBe(200)
  expect((await webcams(`${file}.absent`)()).status).toBe(502)
})
