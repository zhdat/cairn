import { expect, test } from 'vitest'
import { tabsOf } from './tabs'

const ids = (o: Partial<Parameters<typeof tabsOf>[0]>) => tabsOf({ wide: true, stages: false, guide: false, risky: false, overnight: false, ...o }).map(([id]) => id)

test('sans risque possible, aucune mention de la neige', () => {
  expect(ids({})).toEqual(['profile', 'weather', 'schedule'])
  expect(ids({ risky: true })).toContain('hazard')
})

test('sur ordinateur, la trace vient avant le carnet et les étapes', () => {
  expect(ids({ stages: true, guide: true })).toEqual(['profile', 'stages', 'guide', 'weather'])
  expect(ids({ stages: true, guide: true, wide: false })[0]).toBe('stages')
})

test('une nuit dehors retire l\'horaire', () => {
  expect(ids({ overnight: true })).not.toContain('schedule')
})
