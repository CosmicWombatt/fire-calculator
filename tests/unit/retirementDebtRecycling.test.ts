import { describe, expect, it } from 'vitest'

import {
  disposeLinkedDebtRecycledInvestment,
  type FireNonSuperState,
} from '../../src/model/fireInfrastructureState'
import { settleRetirementInvestmentTaxShadowMonth } from '../../src/model/retirementInvestmentTaxShadow'
import { australianRuleRepository } from '../../src/rules/repository'

const state = (market: number, principal: number): FireNonSuperState => ({
  ordinary: {
    balanceByPersonNominal: { you: 0 },
    openingGainLinkedMarketValueByPersonNominal: { you: 0 },
    openingEmbeddedGainRemainingByPersonNominal: { you: 0 },
  },
  debtRecycled: {
    balanceByPersonNominal: { you: market },
    openingGainLinkedMarketValueByPersonNominal: { you: market },
    openingEmbeddedGainRemainingByPersonNominal: { you: 0 },
  },
  linkedDebtRecycledMarketValueNominal: market,
  linkedDeductiblePrincipalNominal: principal,
  linkedDeductiblePrincipalByPersonNominal: { you: principal },
})

describe('retirement DR linked-unit disposal', () => {
  it('releases principal by current linked-unit fraction after a market gain', () => {
    const result = disposeLinkedDebtRecycledInvestment(
      state(200_000, 80_000),
      'you',
      50_000,
    )
    expect(result.fractionLinkedUnitsSold).toBe(0.25)
    expect(result.principalReleasedNominal).toBe(20_000)
    expect(result.state.linkedDebtRecycledMarketValueNominal).toBe(150_000)
    expect(result.state.linkedDeductiblePrincipalNominal).toBe(60_000)
  })

  it('releases a different principal amount for the same sale after a market loss', () => {
    const result = disposeLinkedDebtRecycledInvestment(
      state(50_000, 80_000),
      'you',
      25_000,
    )
    expect(result.fractionLinkedUnitsSold).toBe(0.5)
    expect(result.principalReleasedNominal).toBe(40_000)
    expect(result.state.linkedDeductiblePrincipalNominal).toBe(40_000)
  })

  it('clears all linkage on a full gross disposal', () => {
    const result = disposeLinkedDebtRecycledInvestment(
      state(50_000, 80_000),
      'you',
      100_000,
    )
    expect(result.grossSaleNominal).toBe(50_000)
    expect(result.state.linkedDebtRecycledMarketValueNominal).toBe(0)
    expect(result.state.linkedDeductiblePrincipalNominal).toBe(0)
  })
})

describe('retirement DR progressive FY deduction', () => {
  it('accrues by owner and resets with the July financial year boundary', () => {
    const tax = australianRuleRepository.resolveTax('2027-06-30')
    const medicare = australianRuleRepository.resolveMedicare('2027-06-30')
    if (tax.status === 'missing' || medicare.status === 'missing') throw new Error('rules missing')
    const settle = (month: `${number}-${number}-${number}`, previousState?: ReturnType<typeof settleRetirementInvestmentTaxShadowMonth>['state']) =>
      settleRetirementInvestmentTaxShadowMonth({
        month,
        personIds: ['you'],
        relationshipStatus: 'single',
        openingNonSuperBalanceByPersonNominal: { you: 1_000_000 },
        deductibleInterestByPersonNominal: { you: 500 },
        annualNominalReturnAfterFeesBeforeTax: 0.06,
        incomeReturnShare: 1,
        frankingCreditRate: 0.2,
        previousState,
        taxRules: tax.value,
        medicareRules: medicare.value,
      })
    const june = settle('2027-06-01')
    expect(june.byPerson.you!.deductibleInterestYtd).toBe(500)
    const july = settle('2027-07-01', june.state)
    expect(july.byPerson.you!.deductibleInterestYtd).toBe(500)
    expect(july.byPerson.you!.grossedUpInvestmentIncomeYtd).toBe(
      july.byPerson.you!.grossedUpInvestmentIncomeNominal,
    )
  })
})
