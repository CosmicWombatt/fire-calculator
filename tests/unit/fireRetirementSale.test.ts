import { describe, expect, it } from 'vitest'
import {
  commitFireRetirementNonSuperSale,
  planFireRetirementNonSuperSale,
  type FireRetirementSaleState,
} from '../../src/model/fireRetirementSale'

const opening = (): FireRetirementSaleState => ({
  nonSuper: {
    ordinary: {
      balanceByPersonNominal: { you: 120_000, partner: 60_000 },
      openingGainLinkedMarketValueByPersonNominal: { you: 60_000, partner: 30_000 },
      openingEmbeddedGainRemainingByPersonNominal: { you: 24_000, partner: 12_000 },
    },
    debtRecycled: {
      balanceByPersonNominal: { you: 80_000, partner: 40_000 },
      openingGainLinkedMarketValueByPersonNominal: { you: 40_000, partner: 20_000 },
      openingEmbeddedGainRemainingByPersonNominal: { you: 16_000, partner: 8_000 },
    },
    linkedDebtRecycledMarketValueNominal: 120_000,
    linkedDeductiblePrincipalNominal: 80_000,
    linkedDeductiblePrincipalByPersonNominal: { you: 50_000, partner: 30_000 },
  },
  debtById: {
    mortgage: {
      privateDebtNominal: 100_000,
      deductibleDebtNominal: 80_000,
      linkedDeductiblePrincipalNominal: 80_000,
      linkedDeductiblePrincipalByPersonNominal: {
        you: 50_000,
        partner: 30_000,
      },
    },
  },
})

describe('atomic FIRE retirement non-super sale', () => {
  it('plans without mutation and commits the exact owner/pool allocation once', () => {
    const state = opening()
    const snapshot = structuredClone(state)
    const plan = planFireRetirementNonSuperSale(state, 75_000)
    expect(state).toEqual(snapshot)
    expect(plan.saleByPersonNominal).toEqual({ you: 50_000, partner: 25_000 })
    expect(plan.ordinarySaleByPersonNominal).toEqual({ you: 30_000, partner: 15_000 })
    expect(plan.debtRecycledSaleByPersonNominal).toEqual({ you: 20_000, partner: 10_000 })
    expect(plan.netCashProducedNominal).toBe(75_000)
    expect(plan.realisedOpeningEmbeddedGainByPersonNominal).toEqual({ you: 10_000, partner: 5_000 })
    const committed = commitFireRetirementNonSuperSale(state, plan)
    expect(committed.nonSuper.linkedDeductiblePrincipalNominal).toBe(60_000)
    expect(committed.debtById.mortgage).toMatchObject({
      privateDebtNominal: 120_000,
      deductibleDebtNominal: 60_000,
    })
    expect(() => commitFireRetirementNonSuperSale(committed, plan)).toThrow()
  })

  it('supports discarded trials, successive commits, and source depletion', () => {
    const state = opening()
    planFireRetirementNonSuperSale(state, 50_000)
    const chosen = planFireRetirementNonSuperSale(state, 75_000)
    planFireRetirementNonSuperSale(state, 100_000)
    const afterA = commitFireRetirementNonSuperSale(state, chosen)
    const planB = planFireRetirementNonSuperSale(afterA, 500_000)
    expect(planB.grossSaleNominal).toBe(225_000)
    expect(planB.unfundedNetCashNominal).toBe(275_000)
    expect(planB.sourceExhausted).toBe(true)
  })

  it('preserves mortgage debt character when the owner has a zero debt-recycled pool', () => {
    const state: FireRetirementSaleState = {
      nonSuper: {
        ordinary: {
          balanceByPersonNominal: { A: 100_000 },
          openingGainLinkedMarketValueByPersonNominal: { A: 0 },
          openingEmbeddedGainRemainingByPersonNominal: { A: 0 },
        },
        debtRecycled: {
          balanceByPersonNominal: { A: 0 },
          openingGainLinkedMarketValueByPersonNominal: { A: 0 },
          openingEmbeddedGainRemainingByPersonNominal: { A: 0 },
        },
        linkedDebtRecycledMarketValueNominal: 0,
        linkedDeductiblePrincipalNominal: 50_000,
        linkedDeductiblePrincipalByPersonNominal: { A: 50_000 },
      },
      debtById: {
        mortgage: {
          privateDebtNominal: 100_000,
          deductibleDebtNominal: 50_000,
          linkedDeductiblePrincipalNominal: 50_000,
          linkedDeductiblePrincipalByPersonNominal: { A: 50_000 },
        },
      },
    }
    const openingDebt = structuredClone(state.debtById)

    const plan = planFireRetirementNonSuperSale(state, 10_000, 'A')

    expect(plan.ordinarySaleByPersonNominal).toEqual({ A: 10_000 })
    expect(plan.debtRecycledSaleByPersonNominal).toEqual({ A: 0 })
    expect(plan.closingState.debtById).toStrictEqual(openingDebt)
    expect(plan.linkedPrincipalReleasedByPersonNominal).toEqual({ A: 0 })
    expect(plan.closingState.nonSuper.linkedDeductiblePrincipalNominal).toBe(50_000)
  })

  it('grosses up deterministically for embedded-CGT while preserving trial isolation', () => {
    const state = opening()
    const snapshot = structuredClone(state)
    const evaluateTax = (gainByPerson: Readonly<Record<string, number>>) => ({
      incrementalTaxNominal: Object.values(gainByPerson).reduce((sum, gain) => sum + gain * 0.32, 0),
      incrementalTaxByPersonNominal: Object.fromEntries(
        Object.entries(gainByPerson).map(([id, gain]) => [id, gain * 0.32]),
      ),
      closingTaxState: { financialYearEnding: 2029, byPerson: {} },
    })
    const plan = planFireRetirementNonSuperSale(state, 100_000, undefined, evaluateTax)
    expect(state).toEqual(snapshot)
    expect(plan.grossSaleNominal).toBeGreaterThan(100_000)
    expect(plan.grossSaleNominal).toBeCloseTo(
      plan.netCashProducedNominal + plan.incrementalSaleTaxNominal,
      8,
    )
    expect(plan.netCashProducedNominal).toBeCloseTo(100_000, 8)
    const committed = commitFireRetirementNonSuperSale(state, plan)
    expect(committed.nonSuper).toEqual(plan.closingState.nonSuper)
    expect(committed.taxState).toBe(plan.closingState.taxState)
  })

  it('sells all available assets and reports exact after-CGT depletion', () => {
    const state = opening()
    const plan = planFireRetirementNonSuperSale(
      state,
      500_000,
      undefined,
      (gainByPerson) => ({
        incrementalTaxNominal: Object.values(gainByPerson).reduce((sum, gain) => sum + gain * 0.32, 0),
        incrementalTaxByPersonNominal: Object.fromEntries(
          Object.entries(gainByPerson).map(([id, gain]) => [id, gain * 0.32]),
        ),
        closingTaxState: { financialYearEnding: 2029, byPerson: {} },
      }),
    )
    expect(plan.grossSaleNominal).toBe(300_000)
    expect(plan.incrementalSaleTaxNominal).toBe(19_200)
    expect(plan.netCashProducedNominal).toBe(280_800)
    expect(plan.unfundedNetCashNominal).toBe(219_200)
    expect(plan.sourceExhausted).toBe(true)
  })

  it('uses gross DR units for principal release when CGT increases the sale', () => {
    const state = opening()
    const plan = planFireRetirementNonSuperSale(
      state,
      70_000,
      'you',
      (gainByPerson) => ({
        incrementalTaxNominal: Object.values(gainByPerson).reduce((sum, gain) => sum + gain * 0.3, 0),
        incrementalTaxByPersonNominal: { you: (gainByPerson.you ?? 0) * 0.3, partner: 0 },
        closingTaxState: { financialYearEnding: 2029, byPerson: {} },
      }),
    )
    const expectedReleased =
      50_000 * (plan.debtRecycledSaleByPersonNominal.you! / 80_000)
    expect(plan.linkedPrincipalReleasedByPersonNominal.you).toBeCloseTo(expectedReleased, 10)
    expect(plan.grossSaleNominal).toBeCloseTo(
      plan.netCashProducedNominal + plan.incrementalSaleTaxNominal,
      8,
    )
  })

  it('uses committed portfolio and cumulative FY tax state for a second same-month sale', () => {
    const initial = opening()
    const evaluate = (state: FireRetirementSaleState) => (
      gainByPerson: Readonly<Record<string, number>>,
    ) => {
      const priorGain = state.taxState?.byPerson.you?.realisedOpeningCapitalGainYtd ?? 0
      const newGain = Object.values(gainByPerson).reduce((sum, gain) => sum + gain, 0)
      const cumulativeGain = priorGain + newGain
      return {
        incrementalTaxNominal: newGain * 0.3,
        incrementalTaxByPersonNominal: { you: newGain * 0.3, partner: 0 },
        closingTaxState: {
          financialYearEnding: 2029,
          byPerson: {
            you: {
              grossedUpInvestmentIncomeYtd: 0,
              frankingCreditsYtd: 0,
              taxableNonInvestmentIncomeYtd: 0,
              deductibleInterestYtd: 0,
              realisedOpeningCapitalGainYtd: cumulativeGain,
              cumulativeOpeningCapitalGainsTaxNominal: cumulativeGain * 0.3,
              cumulativeNetInvestmentTaxNominal: cumulativeGain * 0.3,
            },
          },
        },
      }
    }
    const taxPlan = planFireRetirementNonSuperSale(initial, 20_000, undefined, evaluate(initial))
    const afterTaxSale = commitFireRetirementNonSuperSale(initial, taxPlan)
    const livingPlan = planFireRetirementNonSuperSale(
      afterTaxSale,
      30_000,
      undefined,
      evaluate(afterTaxSale),
    )
    const afterLivingSale = commitFireRetirementNonSuperSale(afterTaxSale, livingPlan)
    expect(afterLivingSale.taxState!.byPerson.you!.realisedOpeningCapitalGainYtd).toBeCloseTo(
      Object.values(taxPlan.realisedOpeningEmbeddedGainByPersonNominal).reduce((sum, gain) => sum + gain, 0) +
        Object.values(livingPlan.realisedOpeningEmbeddedGainByPersonNominal).reduce((sum, gain) => sum + gain, 0),
      10,
    )
    expect(sumBalances(afterLivingSale)).toBeCloseTo(
      300_000 - taxPlan.grossSaleNominal - livingPlan.grossSaleNominal,
      8,
    )
  })
})

function sumBalances(state: FireRetirementSaleState): number {
  return Object.values(state.nonSuper.ordinary.balanceByPersonNominal)
    .concat(Object.values(state.nonSuper.debtRecycled.balanceByPersonNominal))
    .reduce((sum, value) => sum + value, 0)
}
