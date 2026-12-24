import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { age } from '../src/avalanches'
import { history, parseFeed } from './avalanches'

const entry = (id: number, extra = '') => `<entry>
  <title>Avalanche le 21/12/2026 : Aravis, secteur l&apos;aiguille</title>
  <link rel="alternate" href="http://www.data-avalanche.org/avalanche/${id}" />
  <summary type="html">Plaque &lt;b&gt; 30cm.&#xD;
Taille 1${extra}</summary>
  <geo:lat>45.79</geo:lat><geo:long>6.4</geo:long>
  <avalanche:orientation>NW</avalanche:orientation>
  <avalanche:date_event>2026-12-20T23:00:00Z</avalanche:date_event>
  <avalanche:altitude_start>1700</avalanche:altitude_start>
</entry>`
const feed = (...entries: string[]) => `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${entries.join('')}</feed>`

it('lit une avalanche, au jour de Paris', () => {
  expect(parseFeed(feed(entry(12)))).toEqual([{
    id: '12', date: '2026-12-21', place: "Aravis, secteur l'aiguille", lat: 45.79, lon: 6.4, aspect: 'NW', start: 1700, stop: null,
    text: 'Plaque <b> 30cm.\nTaille 1',
  }])
})
it('ignore une entrée sans position, refuse une page d’erreur', () => {
  expect(parseFeed(feed(entry(1).replace('45.79', '')))).toEqual([])
  expect(() => parseFeed('<html/>')).toThrow()
})
it('classe par ancienneté', () => {
  expect(['2026-12-21', '2026-11-01', '2025-02-01'].map((d) => age(d, '2026-12-24'))).toEqual([0, 1, 2])
})

describe('historique', () => {
  let dir: string
  let file: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'cairn-'))
    file = join(dir, 'data/avalanches.json')
    vi.spyOn(console, 'warn').mockImplementation(() => {})
  })
  afterEach(() => {
    rmSync(dir, { recursive: true })
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  const ids = (r: { body: string | Buffer }) => JSON.parse(String(r.body)).avalanches.map((a: { id: string }) => a.id)

  it('garde les avalanches sorties du flux et met à jour les autres', async () => {
    const f = vi.fn().mockResolvedValueOnce(new Response(feed(entry(1), entry(2)))).mockResolvedValueOnce(new Response(feed(entry(3), entry(2, ' bis'))))
    vi.stubGlobal('fetch', f)
    const ask = history(file)
    expect(ids(await ask())).toEqual(['2', '1'])
    await ask()
    expect(f).toHaveBeenCalledTimes(1)
    // Redémarrage du serveur : l'historique est relu.
    const after = await history(file)()
    expect(ids(after)).toEqual(['3', '2', '1'])
    expect(String(after.body)).toContain('Taille 1 bis')
  })
  it('sert l’historique pendant une panne', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(feed(entry(1)))).mockRejectedValue(new Error('réseau')))
    await history(file)()
    expect(ids(await history(file)())).toEqual(['1'])
    expect((await history(join(dir, 'vide.json'))()).status).toBe(502)
  })
  it('n’écrase jamais un fichier abîmé', async () => {
    vi.stubGlobal('fetch', async () => new Response(feed(entry(1))))
    const bad = join(dir, 'abime.json')
    writeFileSync(bad, '{"avalan')
    expect((await history(bad)()).status).toBe(502)
    expect(readFileSync(bad, 'utf8')).toBe('{"avalan')
  })
})
