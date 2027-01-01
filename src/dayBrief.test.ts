import { expect, it } from 'vitest'
import { brief, describe } from './dayBrief'
import type { Weather } from './weather'

const hours = (temperature: number[], code: number[], gusts = [10, 42, 20], precipitation = [0, 0, 0], snowfall = [0, 0, 0]) => ({ temperature, code, gusts, precipitation, snowfall })
const weather = (high: ReturnType<typeof hours>) => ({ time: ['a', 'b', 'c'], low: hours([1, 2, 3], [0, 0, 0]), high, wind: { altitude: 0, speed: [], direction: [] }, freezing: [] }) as Weather

it('garde le pire ciel et les plus fortes rafales de la sortie', () => {
  const b = brief(weather(hours([-6, -4, -5], [0, 75, 3], undefined, undefined, [0, 2, 1])), 0, 2)!
  expect(b).toMatchObject({ sky: 'Neige', low: -6, high: 3, gusts: 42, snow: 3, missing: false })
  expect(describe(b)).toBe('-6 à 3 °C · rafales 40 km/h · neige 3 cm')
})
it('dit ce qui manque au lieu de le taire', () => {
  const b = brief(weather(hours([-6, -4, -5], [0, 1, 1], [])), 0, 2)!
  expect(b.missing).toBe(true)
  expect(describe(b)).toContain('rafales inconnues')
  expect(describe(brief(weather(hours([-6, -4, -5], [0, 1, 1])), 1, 4)!)).toContain('prévision incomplète')
})
it('sans prévision à cette heure, ne dit rien', () => {
  expect(brief(weather(hours([], [])), 0, 2)).toBeNull()
  expect(brief(weather(hours([1], [1])), -1, 2)).toBeNull()
})
