// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bulletin as serve } from '../server/bra'
import { covers, locate, parseBulletin, rate, remoteIn, remotePossible, riskBetween, type Bulletin } from './bra'
import type { Passage } from './hazard'

const real = readFileSync('src/fixtures/belledonne.xml', 'utf8')
const withRisk = (risk: string) => parseBulletin(real.replace(/<RISQUE RISQUE1[^>]*>/, `<RISQUE ${risk}/>`))

describe('bulletin', () => {
  it('lit un bulletin réel', () => {
    const b = parseBulletin(real)
    expect(b).toMatchObject({ massif: 'Belledonne', issued: '2026-04-08T17:00:00', until: '2026-04-09T18:00:00' })
    expect(b.risks).not.toBeNull()
    expect(b.summary && b.stability && b.quality && b.comment).toBeTruthy()
  })
  it('lit les situations avalancheuses', () => {
    const sat = (tag: string) => parseBulletin(real.replace(/<SitAvalTyp[^>]*>/, tag)).problems
    expect(parseBulletin(real).problems).toEqual([4, 5])
    expect(sat('<SitAvalTyp SAT1="2" SAT2="3"/>')).toEqual([2, 3])
    expect([sat('<SitAvalTyp SAT1="6" SAT2=""/>'), sat('')]).toEqual([[], []])
  })
  it('cite les phrases sur le déclenchement à distance, sans confondre avec les distances entre skieurs', () => {
    // Formulations relevées dans les bulletins du 25 décembre 2026.
    const text = '* Déclenchement à distance et/ou en cascade localement faciles.\nGarder des distances. Rester à distance des corniches.\n' +
      'Cela permet des cassures plus larges, parfois à distance.'
    expect(remoteIn(text)).toEqual(['Déclenchement à distance et/ou en cascade localement faciles.', 'Cela permet des cassures plus larges, parfois à distance.'])
    const says = (s: string) => remotePossible({ remote: remoteIn(s) } as Bulletin)
    expect([says(text), says('Déclenchement à distance peu probable.'), says('Pas de départ à distance attendu.'), says('')]).toEqual([true, false, false, false])
    expect(remoteIn('Déclenchement à distance peu probable.')).toHaveLength(1)
  })
  it('refuse autre chose qu’un bulletin', () => {
    expect(() => parseBulletin('<html/>')).toThrow()
    expect(() => parseBulletin('non')).toThrow()
  })
  it('applique la tranche d’altitude et l’évolution', () => {
    const b = withRisk('RISQUE1="2" EVOLURISQUE1="3" LOC1="&lt;1800" ALTITUDE="1800" RISQUE2="3" EVOLURISQUE2="4" LOC2="&gt;1800"')
    expect(riskBetween(b, 1500, 1700)).toBe(3)
    expect(riskBetween(b, 1500, 1900)).toBe(4)
    expect(riskBetween(b, 1800, 1800)).toBe(4)
    expect(riskBetween(b, null, null)).toBe(4)
  })
  it('garde le niveau du bas s’il est plus élevé', () => {
    const b = withRisk('RISQUE1="3" LOC1="&lt;2200" ALTITUDE="2200" RISQUE2="1" LOC2="&gt;2200"')
    expect([riskBetween(b, 2000, 2400), riskBetween(b, 2300, 2400)]).toEqual([3, 1])
  })
  it('prend le maximum si la séparation est géographique, rien si non chiffré', () => {
    expect(riskBetween(withRisk('RISQUE1="2" LOC1="E" ALTITUDE="" RISQUE2="4" LOC2="O"'), 1000, 1000)).toBe(4)
    expect(riskBetween(withRisk('RISQUE1="-1"'), 1000, 1000)).toBeNull()
  })
  it('sait quels départs il couvre', () => {
    const b = parseBulletin(real)
    expect(covers(b, '2026-04-09T08:00')).toBe('yes')
    expect(covers(b, '2026-04-08T19:00')).toBe('yes')
    expect(covers(b, '2026-04-08T08:00')).toBe('too-early')
    expect(covers(b, '2026-04-09T19:00')).toBe('too-late')
    expect(covers(b, '2026-04-10T08:00')).toBe('too-late')
  })
})

describe('passage', () => {
  const p = { from: 0, to: 1, aspects: [0] } as Passage
  const samples = [1500, 1600].map((ele, i) => ({ lon: 0, lat: 0, d: i * 20, ele }))
  const exposure = { slope: 35, aspect: 0, own: [], above: 0, over: [], top: null as number | null, near: null, here: null, hollow: 0, area: 0, partial: false }
  const b: Bulletin = {
    ...withRisk('RISQUE1="1" LOC1="&lt;1800" ALTITUDE="1800" RISQUE2="3" LOC2="&gt;1800"'),
    rose: [0, 1],
  }
  it('compte l’altitude de la pente qui domine', () => {
    expect(rate(p, samples, [exposure, exposure], [8, 8], new Map([[8, b]]))).toEqual({ level: 1, named: true, missing: false, weak: false, remote: false })
    const above = { ...exposure, above: 1 << 4, top: 2000 }
    expect(rate(p, samples, [exposure, above], [8, 8], new Map([[8, b]])).level).toBe(3)
  })
  it('reprend la couche fragile persistante et le déclenchement à distance', () => {
    const risky = { ...b, problems: [2, 3], remote: ['Déclenchement à distance possible.'] }
    expect(rate(p, samples, [exposure, exposure], [8, 8], new Map([[8, risky]]))).toMatchObject({ weak: true, remote: true })
    // Sortie gardée sur le téléphone par une ancienne version.
    const { problems: _, remote: __, ...old } = b
    expect(rate(p, samples, [exposure, exposure], [8, 8], new Map([[8, old]]))).toMatchObject({ weak: false, remote: false })
  })
  it('signale un bulletin absent', () => {
    expect(rate(p, samples, [exposure, exposure], [8, null], new Map([[8, b]]))).toMatchObject({ level: 1, missing: true })
    expect(rate(p, samples, [exposure, exposure], [8, 8], new Map())).toEqual({ level: null, named: false, missing: true, weak: false, remote: false })
  })
})

it('trouve le massif', async () => {
  const at = async (lon: number, lat: number) => (await locate([{ lon, lat }])).massifs.map((m) => m.name)[0]
  expect(await at(6.0455, 45.2)).toBe('Belledonne')
  expect(await at(6.88, 45.88)).toBe('Mont-Blanc')
  expect(await at(-0.4383, 42.8436)).toBe('Aspe Ossau')
  expect(await at(2.35, 48.85)).toBeUndefined()
})

describe('relais Météo-France', () => {
  afterEach(() => vi.unstubAllGlobals())
  const jwt = (exp: number) => `a.${btoa(JSON.stringify({ exp }))}.b`
  const good = jwt(Date.now() / 1000 + 3600)
  const reason = (r: { body: string | Buffer }) => JSON.parse(String(r.body)).reason
  it('distingue les pannes', async () => {
    const f = vi.fn()
    vi.stubGlobal('fetch', f)
    expect((await serve('8/../x', good)).status).toBe(400)
    expect(reason(await serve('8', undefined))).toBe('key-missing')
    expect(reason(await serve('8', jwt(1000)))).toBe('key-expired')
    expect(f).not.toHaveBeenCalled()
    // Un massif différent à chaque fois : un échec est gardé quelques secondes.
    f.mockResolvedValueOnce(new Response('', { status: 401 }))
    expect(reason(await serve('8', good))).toBe('key-refused')
    f.mockImplementation(async () => new Response('<html/>'))
    expect(reason(await serve('9', good))).toBe('upstream')
    f.mockRejectedValue(new Error('réseau'))
    expect(reason(await serve('10', good))).toBe('upstream')
  })
  it('ne redemande pas un bulletin récent, même demandé deux fois en même temps', async () => {
    const f = vi.fn(async () => new Response(real))
    vi.stubGlobal('fetch', f)
    const both = await Promise.all([serve('11', good), serve('11', good)])
    expect(both.map((r) => r.body)).toEqual([real, real])
    await serve('11', good)
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('relaie le PDF, séparément du XML', async () => {
    const f = vi.fn(async (url: string) => new Response(url.endsWith('format=pdf') ? '%PDF-1.7 …' : real))
    vi.stubGlobal('fetch', f)
    expect(await serve('14.pdf', good)).toMatchObject({ status: 200, type: 'application/pdf' })
    expect((await serve('14', good)).body).toBe(real)
    expect(f.mock.calls.map(([url]) => url.split('?')[1])).toEqual(['id-massif=14&format=pdf', 'id-massif=14&format=xml'])
    expect((await serve('14.exe', good)).status).toBe(400)
  })
  it('ne fait pas passer une page d’erreur pour un PDF', async () => {
    vi.stubGlobal('fetch', async () => new Response('<html/>'))
    expect((await serve('15.pdf', good)).status).toBe(502)
  })
  it('réessaie une fois après une panne passagère', async () => {
    const f = vi.fn(async () => new Response(real)).mockResolvedValueOnce(new Response('', { status: 502 }))
    vi.stubGlobal('fetch', f)
    expect((await serve('13', good)).status).toBe(200)
    expect(f).toHaveBeenCalledTimes(2)
  })
  it('garde un échec 20 s, puis redemande', async () => {
    const now = vi.spyOn(Date, 'now')
    const t = Date.now()
    const f = vi.fn(async () => new Response('', { status: 500 }))
    vi.stubGlobal('fetch', f)
    now.mockReturnValue(t)
    await serve('12', good)
    now.mockReturnValue(t + 19_000)
    await serve('12', good)
    expect(f).toHaveBeenCalledTimes(2)
    f.mockResolvedValueOnce(new Response(real))
    now.mockReturnValue(t + 21_000)
    expect((await serve('12', good)).status).toBe(200)
    now.mockRestore()
  })
})
