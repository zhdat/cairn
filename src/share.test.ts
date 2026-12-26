// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fileName, toWatch } from './share'

const trip = { name: 'Col / nord', line: [{ lon: 6, lat: 45, d: 0, ele: 1000 }, { lon: 6.1, lat: 45, d: 1, ele: null }] }
const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
const phone = (canShare: boolean, share = vi.fn<(data: ShareData) => Promise<void>>(async () => {})) => (Object.assign(navigator, { canShare: () => canShare, share }), share)
const refuse = (name: string) => vi.fn(async () => Promise.reject(new DOMException('', name)))

beforeEach(() => {
  click.mockClear()
  URL.createObjectURL = () => 'blob:x'
  URL.revokeObjectURL = () => {}
})
afterEach(() => void Object.assign(navigator, { canShare: undefined, share: undefined }))

it('partage un fichier GPX', async () => {
  const share = phone(true)
  expect(await toWatch(trip)).toBe('shared')
  expect(share.mock.calls[0][0].files![0].name).toBe('Col - nord.gpx')
  expect(click).not.toHaveBeenCalled()
})
it('ne télécharge rien si le partage est annulé', async () => {
  phone(true, refuse('AbortError'))
  expect(await toWatch(trip)).toBe('cancelled')
  expect(click).not.toHaveBeenCalled()
})
it('télécharge si le partage est refusé ou absent', async () => {
  phone(true, refuse('NotAllowedError'))
  expect(await toWatch(trip)).toBe('saved')
  phone(false)
  expect(await toWatch(trip)).toBe('saved')
  Object.assign(navigator, { canShare: undefined })
  expect(await toWatch(trip)).toBe('saved')
  expect(click).toHaveBeenCalledTimes(3)
})
it('nettoie le nom du fichier', () => expect(fileName('a:b?c')).toBe('a-b-c.gpx'))
