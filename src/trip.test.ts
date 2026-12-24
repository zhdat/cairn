// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { parseBulletin } from './bra'
import { outdated } from './trip'

const bulletin = parseBulletin(readFileSync('src/fixtures/belledonne.xml', 'utf8'))
const answers = [{ id: 8, name: 'Belledonne', bulletin }]
const day = bulletin.until.slice(0, 10)

test('un bulletin en cours ne déclenche rien', () => expect(outdated({ answers, start: `${day}T08:00` }, `${day}T09:00`)).toBeNull())
test('un bulletin dépassé est signalé, même pendant la sortie', () =>
  expect(outdated({ answers, start: `${day}T08:00` }, `${day}T23:59`)).toMatch(/^Bulletin périmé/))
test('un départ trop tardif pour le bulletin est signalé', () =>
  expect(outdated({ answers, start: '2099-01-01T08:00' }, `${day}T09:00`)).toMatch(/ne couvre pas/))
test('sans bulletin, une analyse de la veille est signalée', () =>
  expect(outdated({ answers: [], start: '2026-01-10T08:00' }, '2026-01-11T08:00')).toMatch(/^Analyse faite pour/))
