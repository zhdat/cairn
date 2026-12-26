import { describe, expect, it } from 'vitest'
import type { Sample } from './geo'
import type { Verdict } from './method'
import { summarize } from './summary'
import type { Exposure } from './terrain'

// Cinq points espacés de 1 km.
const samples = [0, 1, 2, 3, 4].map((k) => ({ lon: 6, lat: 45, d: k * 1000, ele: 2000 })) as Sample[]
const exposures = samples.map(() => ({})) as Exposure[]
const of = (...verdicts: Verdict[]) => summarize(samples, { exposures, verdicts }, 'mrd')

describe('résumé du risque', () => {
  it('additionne pentes traversées et pentes dominantes', () => {
    expect(of('ok', 'slope', 'above', 'ok', 'ok')).toEqual({ tone: 'over', text: expect.stringMatching(/^2(,0+)? km hors MRD$/) })
  })
  it('fait passer le renoncement avant tout', () => {
    expect(of('slope', 'stop', 'ok', 'ok', 'ok')).toEqual({ tone: 'over', text: 'MRD : renoncer' })
  })
  it('signale une analyse incomplète même en cas de dépassement', () => {
    expect(of('slope', 'slope', 'unknown', 'ok', 'ok').text).toMatch(/hors MRD, analyse incomplète$/)
  })
  it("ne conclut jamais à l'absence de dépassement si une partie est inconnue", () => {
    expect(of('ok', 'ok', 'unknown', 'ok', 'ok')).toEqual({ tone: 'unknown', text: expect.stringMatching(/^Risque non évalué sur 1/) })
    expect(of('unknown', 'unknown', 'unknown', 'unknown', 'unknown')).toEqual({ tone: 'unknown', text: 'Risque non évalué' })
  })
  it('reste prudent quand rien ne dépasse', () => {
    expect(of('ok', 'ok', 'ok', 'ok', 'ok')).toEqual({ tone: 'neutral', text: 'Aucun point hors MRD, sans garantie' })
  })
  it('rappelle le terrain typique quand rien ne dépasse', () => {
    const verdicts = samples.map((): Verdict => 'ok')
    expect(summarize(samples, { exposures, verdicts }, 'mrd', 2).text).toBe('Aucun point hors MRD, mais 2 passages en terrain avalancheux typique')
  })
  it('distingue attente et échec', () => {
    expect(summarize(samples, 'loading', 'mrd').tone).toBe('neutral')
    expect(summarize(samples, { exposures, verdicts: null }, 'mrd').text).toBe('En attente du bulletin…')
    expect(summarize(samples, 'error', 'mrd').tone).toBe('unknown')
    expect(summarize(samples, 'too-long', 'mrd').tone).toBe('unknown')
  })
  it('annonce les dangers signalés, sans masquer un dépassement', () => {
    const verdicts: Verdict[] = ['ok', 'reported', 'ok', 'ok', 'ok']
    expect(summarize(samples, { exposures, verdicts }, 'mrd', 0, 1)).toEqual({ tone: 'unknown', text: '1 danger signalé. Aucun point hors MRD, sans garantie' })
    expect(summarize(samples, { exposures, verdicts: ['stop', 'ok', 'ok', 'ok', 'ok'] }, 'mrd', 0, 2)).toEqual({ tone: 'over', text: 'MRD : renoncer, 2 dangers signalés' })
  })
})
