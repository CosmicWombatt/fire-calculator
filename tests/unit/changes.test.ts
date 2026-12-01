import { expect, test } from 'vitest'
import { MODEL_VERSION } from '../../src/engine'
import { changes, listChanges } from '../../src/features/changes'

test('lists releases newest first and compares each version with the next older release', () => {
  const first = { date: '2026-12-01', tag: 'release-2026-12-01', version: '2026.12.0', sentences: ['First public release.'] }
  const second = { date: '2027-01-01', tag: 'release-2027-01-01', version: '2026.12.0', sentences: ['Updated wording.'] }
  const third = { date: '2027-03-01', tag: 'release-2027-03-01', version: '2027.03.0', sentences: ['Updated calculations.'] }

  expect(listChanges([second, first, third])).toEqual([
    { ...third, resultsChanged: true },
    { ...second, resultsChanged: false },
    { ...first, resultsChanged: false },
  ])
})

test('orders same-day releases by their tag sequence', () => {
  const first = { date: '2026-12-01', tag: 'release-2026-12-01', version: '2026.12.0', sentences: ['First public release.'] }
  const second = { date: '2026-12-01', tag: 'release-2026-12-01-2', version: '2026.12.0', sentences: ['Updated wording.'] }
  const tenth = { date: '2026-12-01', tag: 'release-2026-12-01-10', version: '2026.12.1', sentences: ['Updated calculations.'] }

  expect(listChanges([first, tenth, second]).map(({ tag }) => tag)).toEqual([
    'release-2026-12-01-10', 'release-2026-12-01-2', 'release-2026-12-01',
  ])
})

test('the latest shipped release records the current calculator version', () => {
  expect(changes[0]?.version).toBe(MODEL_VERSION)
})
