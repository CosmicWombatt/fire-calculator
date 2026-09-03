import { describe, expect, it } from 'vitest'
import { australianRuleRepository } from '../../src/rules/repository'
import {
  evaluateRetirementOpeningGainTax,
  settleRetirementInvestmentTaxShadowMonth,
  type RetirementInvestmentTaxState,
} from '../../src/model/retirementInvestmentTaxShadow'

const rules = () => {
  const tax = australianRuleRepository.resolveTax('2028-08-31')
  const medicare = australianRuleRepository.resolveMedicare('2028-08-31')
  if (tax.status === 'missing' || medicare.status === 'missing') throw new Error('missing fixture rules')
  return { taxRules: tax.value, medicareRules: medicare.value }
}

const person = (taxableNonInvestmentIncomeYtd = 0) => ({
  grossedUpInvestmentIncomeYtd: 0,
  frankingCreditsYtd: 0,
  taxableNonInvestmentIncomeYtd,
  deductibleInterestYtd: 0,
  realisedOpeningCapitalGainYtd: 0,
  cumulativeOpeningCapitalGainsTaxNominal: 0,
  cumulativeNetInvestmentTaxNominal: 0,
})

describe('retirement opening embedded-CGT FY integration', () => {
  it('applies the 30% income-tax floor and supported Medicare separately', () => {
    const result = evaluateRetirementOpeningGainTax({
      month: '2028-08-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 50_000 },
      previousState: { financialYearEnding: 2029, byPerson: { owner: person() } },
      ...rules(),
    })
    expect(result.incrementalTaxByPersonNominal.owner).toBe(16_000)
    expect(result.incrementalTaxNominal).toBe(16_000)
  })

  it('uses the higher progressive result when it exceeds the floor', () => {
    const opening: RetirementInvestmentTaxState = {
      financialYearEnding: 2029,
      byPerson: { owner: person(150_000) },
    }
    const result = evaluateRetirementOpeningGainTax({
      month: '2028-08-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 10_000 },
      previousState: opening,
      ...rules(),
    })
    expect(result.incrementalTaxByPersonNominal.owner).toBe(3_900)
  })

  it('calculates a joint 50/50 gain person-by-person and aggregates exactly', () => {
    const result = evaluateRetirementOpeningGainTax({
      month: '2028-08-01',
      personIds: ['you', 'partner'],
      relationshipStatus: 'couple',
      realisedGainByPersonNominal: { you: 10_000, partner: 10_000 },
      previousState: {
        financialYearEnding: 2029,
        byPerson: { you: person(), partner: person() },
      },
      ...rules(),
    })
    expect(result.incrementalTaxByPersonNominal).toEqual({ you: 3_000, partner: 3_000 })
    expect(result.incrementalTaxNominal).toBe(
      result.incrementalTaxByPersonNominal.you! +
        result.incrementalTaxByPersonNominal.partner!,
    )
  })

  it('accumulates within an FY and resets realised-gain state in July', () => {
    const august = evaluateRetirementOpeningGainTax({
      month: '2028-08-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 10_000 },
      ...rules(),
    })
    const june = evaluateRetirementOpeningGainTax({
      month: '2029-06-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 5_000 },
      previousState: august.closingState,
      ...rules(),
    })
    const july = evaluateRetirementOpeningGainTax({
      month: '2029-07-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 5_000 },
      previousState: june.closingState,
      ...rules(),
    })
    expect(june.closingState.byPerson.owner!.realisedOpeningCapitalGainYtd).toBe(15_000)
    expect(july.closingState.byPerson.owner!.realisedOpeningCapitalGainYtd).toBe(5_000)
  })

  it('does not revalue sale-paid CGT during a later ordinary monthly settlement', () => {
    const sale = evaluateRetirementOpeningGainTax({
      month: '2028-08-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 50_000 },
      ...rules(),
    })
    const settle = (previousState?: RetirementInvestmentTaxState) =>
      settleRetirementInvestmentTaxShadowMonth({
        month: '2028-09-01',
        personIds: ['owner'],
        relationshipStatus: 'single',
        openingNonSuperBalanceByPersonNominal: { owner: 100_000 },
        annualNominalReturnAfterFeesBeforeTax: 1e24,
        incomeReturnShare: 1,
        frankingCreditRate: 0,
        previousState,
        ...rules(),
      })
    const withoutOpeningGain = settle()
    const afterSale = settle(sale.closingState)

    expect(afterSale.byPerson.owner!.monthlyProgressiveTaxSettlementNominal).toBe(
      withoutOpeningGain.byPerson.owner!.monthlyProgressiveTaxSettlementNominal,
    )
    expect(afterSale.state.byPerson.owner!.cumulativeOpeningCapitalGainsTaxNominal)
      .toBe(16_000)
    expect(afterSale.state.byPerson.owner!.cumulativeNetInvestmentTaxNominal).toBe(
      withoutOpeningGain.state.byPerson.owner!.cumulativeNetInvestmentTaxNominal +
        16_000,
    )

    const nextSale = evaluateRetirementOpeningGainTax({
      month: '2028-09-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: { owner: 1_000 },
      previousState: afterSale.state,
      ...rules(),
    })
    expect(nextSale.incrementalTaxNominal).toBeGreaterThan(0)
    expect(nextSale.closingState.byPerson.owner!.cumulativeOpeningCapitalGainsTaxNominal)
      .toBeGreaterThan(16_000)
  })
})
