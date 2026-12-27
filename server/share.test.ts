import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { robots, shareTags, siteOrigin, sitemap } from './share.ts'

const origin = 'https://cairn.example.fr'

it('écrit des adresses absolues, propres à chaque page', () => {
  const tags = shareTags(origin, '/decouvrir')
  expect(tags).toContain('rel="canonical" href="https://cairn.example.fr/decouvrir"')
  expect(tags).toContain('property="og:image" content="https://cairn.example.fr/partage.png"')
  expect(robots(origin)).toContain('Sitemap: https://cairn.example.fr/sitemap.xml')
  expect(sitemap(origin)).toContain('<loc>https://cairn.example.fr/decouvrir</loc>')
})

it('n\'écrit rien sans adresse du site, ou si elle est incorrecte', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(siteOrigin(origin)).toBe(origin)
  expect(siteOrigin(undefined)).toBeUndefined()
  expect(warn).not.toHaveBeenCalled()
  expect(siteOrigin('https://a.fr"><script>')).toBeUndefined()
  expect(warn).toHaveBeenCalledOnce()
  expect(shareTags(undefined, '/')).toBe('')
  warn.mockRestore()
})

it('a une image aux dimensions annoncées', () => {
  const png = readFileSync('public/partage.png')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630])
})
