import { describe, expect, it } from 'vitest'

import { assessRuleCurrency, type RuleCurrencyReason } from '../../src/engine'
import {
  debtRecyclingInputFromDraft,
  defaultDebtRecyclingDraft,
} from '../../src/features/debt-recycling/debtRecyclingDraft'
import { calculateDebtRecyclingScenarioMatrix } from '../../src/model/debtRecyclingScenarioMatrix'

describe('MODEL §23.2 rule currency', () => {
  const knownChangeDates = ['2027-03-20', '2027-07-01', '2027-09-20']

  it.each<[string, boolean, RuleCurrencyReason[]]>([
    ['2026-11-01', false, []],
    ['2026-11-25', false, []],
    ['2027-03-19', false, []],
    ['2027-03-20', true, ['known_change_date_passed']],
    ['2027-05-25', true, ['known_change_date_passed']],
    ['2027-05-26', true, ['refresh_older_than_six_months', 'known_change_date_passed']],
  ])('assesses %s after the November refresh', (asOfDate, overdue, overdueReasons) => {
    const lastConfirmedRefresh = '2026-11-25'
    expect(assessRuleCurrency(asOfDate, { lastConfirmedRefresh, datedKnownChanges: [] })).toEqual({
      lastConfirmedRefresh,
      staleAfter: '2027-05-25',
      knownChangeDates,
      overdue,
      overdueReasons,
    })
  })

  it.each<[string, boolean, RuleCurrencyReason[]]>([
    ['2027-03-19', false, []],
    ['2027-03-20', true, ['known_change_date_passed']],
    ['2027-03-21', true, ['refresh_older_than_six_months', 'known_change_date_passed']],
  ])('assesses %s when the six-month and first change dates coincide', (asOfDate, overdue, overdueReasons) => {
    const lastConfirmedRefresh = '2026-09-20'
    expect(assessRuleCurrency(asOfDate, { lastConfirmedRefresh, datedKnownChanges: [] })).toEqual({
      lastConfirmedRefresh,
      staleAfter: '2027-03-20',
      knownChangeDates,
      overdue,
      overdueReasons,
    })
  })

  it.each([
    ['2026-08-31', '2027-02-28'],
    ['2027-08-31', '2028-02-29'],
    ['2026-12-31', '2027-06-30'],
    ['2027-01-31', '2027-07-31'],
  ])('sets the six-month date for a %s refresh to %s', (lastConfirmedRefresh, staleAfter) => {
    expect(assessRuleCurrency(lastConfirmedRefresh, { lastConfirmedRefresh, datedKnownChanges: [] }).staleAfter)
      .toBe(staleAfter)
  })

  it.each<[string, string[], string[]]>([
    ['2027-03-20', [], ['2027-07-01', '2027-09-20', '2028-03-20']],
    ['2027-07-01', [], ['2027-09-20', '2028-03-20', '2028-07-01']],
    ['2027-09-19', [], ['2027-09-20', '2028-03-20', '2028-07-01']],
    ['2026-11-25', ['2027-01-01'], ['2027-01-01', '2027-03-20', '2027-07-01', '2027-09-20']],
    ['2026-11-25', ['2027-07-01'], ['2027-03-20', '2027-07-01', '2027-09-20']],
    ['2026-11-25', ['2026-11-25', '2026-10-01'], ['2027-03-20', '2027-07-01', '2027-09-20']],
  ])('collects change dates for a %s refresh with dated changes %j', (lastConfirmedRefresh, datedKnownChanges, expected) => {
    expect(assessRuleCurrency(lastConfirmedRefresh, { lastConfirmedRefresh, datedKnownChanges }).knownChangeDates)
      .toEqual(expected)
  })

  it.each<[string, boolean, RuleCurrencyReason[]]>([
    ['2026-12-31', false, []],
    ['2027-01-01', true, ['known_change_date_passed']],
  ])('assesses %s with a dated change on 2027-01-01', (asOfDate, overdue, overdueReasons) => {
    expect(assessRuleCurrency(asOfDate, {
      lastConfirmedRefresh: '2026-11-25',
      datedKnownChanges: ['2027-01-01'],
    })).toMatchObject({ overdue, overdueReasons })
  })

  it.each([
    ['2027-03-19', false],
    ['2027-03-20', true],
  ] as const)('reports rule currency for the Debt Recycling example on %s', (asOfDate, overdue) => {
    const submission = debtRecyclingInputFromDraft(defaultDebtRecyclingDraft, asOfDate)
    expect.assert(submission.valid)
    const result = calculateDebtRecyclingScenarioMatrix(submission.input)

    expect(result.ruleCurrency).toEqual(assessRuleCurrency(asOfDate))
    expect(result.ruleCurrency.overdue).toBe(overdue)
  })
})
