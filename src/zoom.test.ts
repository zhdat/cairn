import { describe, expect, it } from 'vitest'
import type { Sample } from './geo'
import { within, zoomRange } from './zoom'

const line = (n: number, ele: (i: number) => number | null): Sample[] => Array.from({ length: n }, (_, i) => ({ lon: 6, lat: 45, d: i * 20, ele: ele(i) }))

describe('partie agrandie du profil', () => {
  it('accepte les deux points dans n’importe quel ordre', () => {
    const all = line(100, (i) => i)
    expect(zoomRange(all, 60, 20)).toEqual({ from: 20, to: 60 })
    expect(zoomRange(all, 20, 60)).toEqual({ from: 20, to: 60 })
  })
  it('refuse une partie trop courte ou sans altitude', () => {
    expect(zoomRange(line(100, (i) => i), 20, 23)).toBeNull()
    expect(zoomRange(line(100, (i) => (i < 50 ? null : i)), 10, 40)).toBeNull()
  })
  it('coupe les repères aux bords et écarte ceux du dehors', () => {
    const view = { from: 20, to: 60 }
    expect(within({ from: 10, to: 30 }, view)).toEqual({ from: 20, to: 30 })
    expect(within({ from: 0, to: 99 }, view)).toEqual(view)
    expect(within({ from: 61, to: 70 }, view)).toBeNull()
  })
})
