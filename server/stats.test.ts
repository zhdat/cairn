import { expect, it, vi } from 'vitest'
import { umamiTag } from './stats.ts'

const UMAMI_WEBSITE_ID = '94db1cb1-74f4-4a40-ad6c-962362670409'
it('écrit la balise, ou rien si le réglage manque ou est incorrect', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(umamiTag({ UMAMI_SCRIPT: 'https://stats.test/script.js', UMAMI_WEBSITE_ID })).toBe(`<meta name="umami" data-script="https://stats.test/script.js" data-website="${UMAMI_WEBSITE_ID}" />`)
  expect(umamiTag({})).toBe('')
  expect(umamiTag({ UMAMI_SCRIPT: 'https://stats.test/script.js' })).toBe('')
  expect(umamiTag({ UMAMI_SCRIPT: 'https://x/"><script>', UMAMI_WEBSITE_ID })).toBe('')
})
