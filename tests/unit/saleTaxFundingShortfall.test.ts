import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import {
  applyAuthoritativeReturnToFireNonSuperState,
  createFireMortgageDebtCharacterState,
  createFireNonSuperState,
  type FireNonSuperState,
} from '../../src/model/fireInfrastructureState'
import { planFireRetirementNonSuperSale } from '../../src/model/fireRetirementSale'
import { evaluateRetirementOpeningGainTax } from '../../src/model/retirementInvestmentTaxShadow'
import { simulateRetirement, type RetirementStartingState } from '../../src/model/retirementSimulation'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import type { FireInputs, MortgageInput } from '../../src/types/inputs'

const LOST_MARKET_VALUE = 31_622.77660175957
const OPENING_GAIN = 100_000
const SALE_TAX = 32_000
const TAX_SHORTFALL = SALE_TAX - LOST_MARKET_VALUE
const HOUSEHOLD_CASH_NEED = 1_001

function mortgage(): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 100_000,
    scheduledMonthlyRepaymentExcludingFees: 1,
    annualInterestRate: 0,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 100_000,
      currentDebtRecycledInvestmentsBalance: 100_000,
      ownershipShareByPerson: { owner: 1 },
    },
  }
}

function inputs(): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: -0.999999,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 100,
      targetEndingBalanceReal: 98_800,
      additionalWorkAfterFireMonths: 0,
      retirementCashReserveMonths: 0,
    },
    people: [{
      id: 'owner',
      dateOfBirth: '1950-01-01',
      superBalance: 100_000,
      annualSalaryExcludingSuper: 0,
      annualBonus: 0,
      annualSalarySacrifice: 0,
      annualTaxDeductions: 0,
      bonusQualifiesForSuper: false,
    }],
    nonSuper: {
      balance: 100_000,
      currentUnrealisedCapitalGain: OPENING_GAIN,
      ownershipShareByPerson: { owner: 1 },
      futureAdditionsOwnershipShareByPerson: { owner: 1 },
    },
    expenses: [{ id: 'living', name: 'Living', annualAmount: 12_000 }],
    debts: [mortgage()],
  }
}

function evolvedFireState(
  modelInputs: FireInputs,
  marketValue = LOST_MARKET_VALUE,
): FireNonSuperState {
  return applyAuthoritativeReturnToFireNonSuperState(
    createFireNonSuperState(modelInputs),
    { owner: 100_000 },
    { owner: marketValue },
  )
}

function startingState(
  modelInputs: FireInputs,
  marketValue = 100_000,
  fireState = createFireNonSuperState(modelInputs),
): RetirementStartingState {
  return {
    nonSuperInvestmentsBalanceNominal: marketValue,
    nonSuperBalanceByPersonNominal: { owner: marketValue },
    fireNonSuperState: fireState,
    people: [{
      personId: 'owner',
      accumulationSuperBalanceNominal: 100_000,
      retirementPhaseSuperBalanceNominal: 0,
      retirementPhaseCommenced: false,
    }],
    debts: [{
      debtId: 'mortgage',
      principalBalanceNominal: 100_000,
      debtCharacterState: createFireMortgageDebtCharacterState(
        modelInputs.debts[0]!,
      ),
    }],
  }
}

function productionTaxEvaluator() {
  const rules = createProjectedAustralianRuleRepository(0)
  const tax = rules.resolveTax('2026-08-31')
  const medicare = rules.resolveMedicare('2026-08-31')
  if (tax.status === 'missing' || medicare.status === 'missing') {
    throw new Error('missing fixture rules')
  }
  return (gain: Readonly<Record<string, number>>) => {
    const result = evaluateRetirementOpeningGainTax({
      month: '2026-08-01',
      personIds: ['owner'],
      relationshipStatus: 'single',
      realisedGainByPersonNominal: gain,
      taxRules: tax.value,
      medicareRules: medicare.value,
    })
    return {
      incrementalTaxNominal: result.incrementalTaxNominal,
      incrementalTaxByPersonNominal: result.incrementalTaxByPersonNominal,
      closingTaxState: result.closingState,
    }
  }
}

function saleState(modelInputs: FireInputs, nonSuper: FireNonSuperState) {
  return {
    nonSuper,
    debtById: {
      mortgage: createFireMortgageDebtCharacterState(modelInputs.debts[0]!),
    },
  }
}

describe('sale-created CGT funding shortfall', () => {
  it('retains household and tax shortfalls separately after full depletion', () => {
    const modelInputs = inputs()
    const plan = planFireRetirementNonSuperSale(
      saleState(modelInputs, evolvedFireState(modelInputs)),
      HOUSEHOLD_CASH_NEED,
      undefined,
      productionTaxEvaluator(),
    )

    expect(plan.grossSaleNominal).toBeCloseTo(LOST_MARKET_VALUE, 8)
    expect(plan.realisedOpeningEmbeddedGainByPersonNominal.owner)
      .toBe(OPENING_GAIN)
    expect(plan.incrementalSaleTaxNominal).toBe(SALE_TAX)
    expect(plan.netCashProducedNominal).toBe(0)
    expect(plan.unfundedNetCashNominal).toBe(HOUSEHOLD_CASH_NEED)
    expect(plan.saleTaxFundingShortfallNominal).toBeCloseTo(TAX_SHORTFALL, 8)
    expect(plan.totalExternalFundingNeedNominal).toBeCloseTo(
      HOUSEHOLD_CASH_NEED + TAX_SHORTFALL,
      8,
    )
    expect(
      plan.grossSaleNominal + plan.saleTaxFundingShortfallNominal,
    ).toBeCloseTo(
      plan.netCashProducedNominal + plan.incrementalSaleTaxNominal,
      8,
    )
  })

  it('distinguishes tax equal to and below the gross sale', () => {
    const modelInputs = inputs()
    const equalState = evolvedFireState(modelInputs, SALE_TAX)
    const equal = planFireRetirementNonSuperSale(
      saleState(modelInputs, equalState),
      HOUSEHOLD_CASH_NEED,
      undefined,
      productionTaxEvaluator(),
    )
    expect(equal.grossSaleNominal).toBe(SALE_TAX)
    expect(equal.incrementalSaleTaxNominal).toBe(SALE_TAX)
    expect(equal.netCashProducedNominal).toBe(0)
    expect(equal.saleTaxFundingShortfallNominal).toBe(0)
    expect(equal.totalExternalFundingNeedNominal).toBe(HOUSEHOLD_CASH_NEED)

    const below = planFireRetirementNonSuperSale(
      saleState(modelInputs, createFireNonSuperState(modelInputs)),
      10_000,
      undefined,
      productionTaxEvaluator(),
    )
    expect(below.incrementalSaleTaxNominal).toBeLessThan(
      below.grossSaleNominal,
    )
    expect(below.saleTaxFundingShortfallNominal).toBe(0)
    expect(below.netCashProducedNominal).toBeCloseTo(10_000, 8)
    expect(below.grossSaleNominal).toBeCloseTo(
      below.netCashProducedNominal + below.incrementalSaleTaxNominal,
      8,
    )
  })

  it('funds the tax deficit before household cash and fixes feasibility', () => {
    const modelInputs = inputs()
    const result = simulateRetirement({
      inputs: modelInputs,
      rules: createProjectedAustralianRuleRepository(0),
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
      nonSuperTaxation: 'person_progressive_ytd',
      startingState: startingState(modelInputs),
    })
    const month = result.months[0]!
    const superWithdrawal = month.withdrawals.find(
      ({ accountType }) => accountType === 'retirement_phase_super',
    )!

    expect(superWithdrawal.amount).toBeCloseTo(
      HOUSEHOLD_CASH_NEED + TAX_SHORTFALL,
      8,
    )
    expect(month.amountFundedByWithdrawalsNominal).toBe(HOUSEHOLD_CASH_NEED)
    expect(month.unfundedCashFlowNominal).toBe(0)
    expect(result.endingInvestableAssetsNominal).toBeCloseTo(
      98_621.77660175957,
      8,
    )
    expect(result.feasible).toBe(false)
  })

  it('includes both deficits in working accumulation unfunded cash', () => {
    const modelInputs = inputs()
    const month = buildWorkingAccumulationPath({
      inputs: modelInputs,
      projectionStartDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
      rules: createProjectedAustralianRuleRepository(0),
    }).months[0]!

    expect(month.workingCashSurplusNominal).toBe(-HOUSEHOLD_CASH_NEED)
    expect(month.workingNonSuperGrossSaleNominal).toBeCloseTo(
      LOST_MARKET_VALUE,
      8,
    )
    expect(month.workingOpeningCgtAssessedNominal).toBe(SALE_TAX)
    expect(month.workingOpeningCgtPaidNominal).toBeCloseTo(
      LOST_MARKET_VALUE,
      8,
    )
    expect(month.workingOpeningCgtFundingShortfallNominal).toBeCloseTo(
      TAX_SHORTFALL,
      8,
    )
    expect(month.unfundedWorkingCashFlowNominal).toBeCloseTo(
      HOUSEHOLD_CASH_NEED + TAX_SHORTFALL,
      8,
    )
  })

  it('propagates the same deficit in stressed SOR without progressive ordinary tax', () => {
    const modelInputs = inputs()
    modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0
    modelInputs.assumptions.targetEndingBalanceReal = 0
    const result = simulateRetirement({
      inputs: modelInputs,
      rules: createProjectedAustralianRuleRepository(0),
      retirementStartDate: '2026-08-01',
      projectionEndDate: '2026-08-01',
      sequenceOfReturnsScenario: 'market_crash',
      startingState: startingState(
        modelInputs,
        LOST_MARKET_VALUE,
        evolvedFireState(modelInputs),
      ),
    })
    const month = result.months[0]!
    const grossSale = month.withdrawals.find(
      ({ accountType }) => accountType === 'non_super',
    )!.amount
    const superWithdrawal = month.withdrawals.find(
      ({ accountType }) => accountType === 'retirement_phase_super',
    )!.amount

    expect(month.progressiveInvestmentTax).toBeNull()
    expect(month.closingFireNonSuperState.debtRecycled
      .openingEmbeddedGainRemainingByPersonNominal.owner).toBe(0)
    expect(superWithdrawal).toBeCloseTo(
      HOUSEHOLD_CASH_NEED + SALE_TAX - grossSale,
      8,
    )
    expect(month.amountFundedByWithdrawalsNominal).toBe(HOUSEHOLD_CASH_NEED)
    expect(month.unfundedCashFlowNominal).toBe(0)
  })
})
