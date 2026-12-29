import { afterEach, expect, it, vi } from 'vitest'
import { closedAlong } from './closed'

afterEach(() => vi.unstubAllGlobals())

it('garde les sentiers interdits proches de la trace, une seule fois, des deux carrés', async () => {
  const asked: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url.split('/').at(-1)!)
    return Response.json([{ id: 1, p: [6_249_000, 45_105_000, 2000, 0] }, { id: 2, p: [6_100_000, 45_105_000, 1000, 0] }])
  })
  const found = await closedAlong([{ lon: 6.245, lat: 45.105 }])
  expect(asked.sort()).toEqual(['24,180', '25,180'])
  expect(found).toEqual([{ id: 1, path: [[6.249, 45.105], [6.251, 45.105]] }])
})

it('échoue si un carré manque, plutôt que de laisser croire que tout est ouvert', async () => {
  vi.stubGlobal('fetch', async () => Response.json({}, { status: 503 }))
  await expect(closedAlong([{ lon: 6.1, lat: 45.1 }])).rejects.toThrow('503')
})
