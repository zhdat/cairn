import { describe, expect, it } from 'vitest'
import type { Bulletin } from './bra'
import { CLEAR, dangerMap, NAMED, OUT, STRIDE, UNDER, UNKNOWN, WOODED } from './danger'
import { DEFAULTS, type Settings } from './method'

const cell = 7
const margin = 102
const width = 100 + 2 * margin
const tan = (deg: number) => Math.tan((deg * Math.PI) / 180)
/** `z(est, nord)` en mètres depuis le coin sud-ouest du résultat ; rend le code au point demandé (m). */
function map(z: (e: number, n: number) => number, settings: Settings, bulletin?: Partial<Bulletin>, wood?: Uint8Array) {
  const data = new Float32Array(width * width).map((_, i) => z(((i % width) - margin) * cell, (Math.floor(i / width) - margin) * cell))
  const massifs = new Int32Array(Math.ceil(width / STRIDE) ** 2).fill(bulletin ? 1 : -1)
  const b = { risks: [{ level: 3, later: null }], altitude: null, rose: [], ...bulletin } as unknown as Bulletin
  const out = dangerMap({ z: data, width, margin, cell, massifs, bulletins: bulletin ? [[1, b]] : [], settings, wood })
  return (e: number, n: number) => out[Math.round(n / cell) * 100 + Math.round(e / cell)]
}
/** Replat, puis face de `h` m de haut à 38° tournée vers le sud, à partir de 400 m au nord. */
const face = (h: number) => (_: number, n: number) => 2000 + Math.min(h, Math.max(0, n - 400) * tan(38))
const at = (level: number): Settings => ({ ...DEFAULTS, level })

describe('carte du risque', () => {
  it('colore les pentes au-delà de la limite de la méthode', () => {
    expect(map(face(100), at(2))(350, 450)).toBe(OUT)
    expect(map(face(100), at(1))(350, 450)).toBe(CLEAR)
    expect(map(face(100), { ...at(2), method: 'mre' })(350, 450)).toBe(CLEAR)
  })
  it("tient compte de l'orientation en MRE, celle du bulletin ou celle choisie à la main", () => {
    const mre: Settings = { ...DEFAULTS, method: 'mre' }
    expect(map(face(100), mre, { rose: [4] })(350, 450)).toBe(NAMED)
    expect(map(face(100), mre, { rose: [0] })(350, 450)).toBe(CLEAR)
    expect(map(face(100), { ...mre, rose: [4] }, { rose: [0] })(350, 450)).toBe(NAMED)
  })
  it("s'étend d'autant plus loin sous une pente qu'elle est haute, à partir du risque 3", () => {
    const reach = (h: number, level = 3) => {
      const code = map(face(h), at(level))
      let n = 395
      while (n > 0 && code(350, n) === UNDER) n -= cell
      return 400 - n
    }
    // Départ en haut de la face, ligne à 25° : h / tan 25° - h / tan 38°, à quelques mailles près.
    for (const h of [50, 100, 200]) expect(Math.abs(reach(h) - (h / tan(25) - h / tan(38)))).toBeLessThan(25)
    expect(reach(200, 2)).toBeLessThan(20)
  })
  it('ne fait partir aucune avalanche de la forêt dense', () => {
    const code = map(face(200), at(3), undefined, new Uint8Array(width * width).fill(1))
    expect([code(350, 500), code(350, 300)]).toEqual([WOODED, CLEAR])
    expect(map(face(200), at(3))(350, 300)).toBe(UNDER)
  })
  it("ne passe pas de l'autre côté d'une crête", () => {
    const ridge = (_: number, n: number) => 2000 + (n < 350 ? Math.max(0, n - 250) * tan(20) : Math.max(0, 100 * tan(20) - (n - 350) * tan(38)))
    expect(map(ridge, at(3))(350, 300)).toBe(CLEAR)
  })
  it('suit la tranche d’altitude du bulletin et signale ce qui n’est pas évalué', () => {
    const risks = [{ level: 1, later: null }, { level: 3, later: null }]
    const code = map(face(200), DEFAULTS, { risks, altitude: 2100 })
    expect([code(350, 440), code(350, 600)]).toEqual([UNDER, OUT])
    expect(map(face(100), DEFAULTS)(350, 450)).toBe(UNKNOWN)
    expect(map((_, n) => (n > 300 ? NaN : 2000), at(3))(350, 500)).toBe(UNKNOWN)
  })
})
