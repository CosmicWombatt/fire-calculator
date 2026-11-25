import { describe, expect, it } from 'vitest'

import {
  applyAuthoritativeReturnToFireNonSuperState,
  calculateWorkingDebtRecycling,
  cloneFireNonSuperState,
  createFireMortgageDebtCharacterState,
  createFireNonSuperState,
  createZeroFireNonSuperState,
  fireNonSuperBalanceByPerson,
  reconcileFireMortgageDebtCharacterState,
  reconcileFireNonSuperStateToLedger,
  recycleEligibleWorkingCash,
  sumFireNonSuperState,
} from '../../src/model/fireInfrastructureState'
import { validateInputs } from '../../src/model/validateInputs'
import { cloneRetirementStartingState } from '../../src/model/retirementSimulation'
import type { FireInputs, MortgageInput } from '../../src/types/inputs'

function fixture(): FireInputs {
  const mortgage: MortgageInput = {
    id: 'home',
    name: 'Home loan',
    type: 'mortgage',
    currentPrincipalBalance: 600_000,
    scheduledMonthlyRepaymentExcludingFees: 4_000,
    annualInterestRate: 0.05,
    annualFees: 0,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: false,
    mortgageAtRetirement: 'continue_repayments',
    debtRecycling: {
      enabled: true,
      currentDeductibleDebt: 250_000,
      currentDebtRecycledInvestmentsBalance: 300_000,
      ownershipShareByPerson: { you: 1, partner: 0 },
    },
  }
  return {
    asOfDate: '2026-09-01',
    household: {
      relationshipStatus: 'couple',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.07,
      superNominalReturnAfterFeesBeforeTax: 0.07,
      incomeReturnShare: 0.4,
      frankingCreditRate: 0.3,
      targetAge: 90,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [
      { id: 'you', dateOfBirth: '1985-01-01', superBalance: 0, annualSalaryExcludingSuper: 0, annualBonus: 0, annualSalarySacrifice: 0, annualTaxDeductions: 0, bonusQualifiesForSuper: false },
      { id: 'partner', dateOfBirth: '1985-01-01', superBalance: 0, annualSalaryExcludingSuper: 0, annualBonus: 0, annualSalarySacrifice: 0, annualTaxDeductions: 0, bonusQualifiesForSuper: false },
    ],
    nonSuper: {
      balance: 1_000_000,
      currentUnrealisedCapitalGain: 400_000,
      ownershipShareByPerson: { you: 0, partner: 1 },
      futureAdditionsOwnershipShareByPerson: { you: 0, partner: 1 },
    },
    expenses: [],
    debts: [mortgage],
  }
}

describe('FIRE debt-recycling and opening-gain infrastructure state', () => {
  it('leaves floating-point private debt residue unchanged when recycling working cash', () => {
    const debtState = { privateDebtNominal: 5e-8, deductibleDebtNominal: 100 }
    expect(calculateWorkingDebtRecycling(debtState, 1_000)).toEqual({
      ...debtState,
      recycledAmountNominal: 0,
    })
  })

  it('recycles working cash up to the private debt balance', () => {
    expect(calculateWorkingDebtRecycling({
      privateDebtNominal: 300,
      deductibleDebtNominal: 100,
    }, 1_000)).toEqual({
      recycledAmountNominal: 300,
      privateDebtNominal: 0,
      deductibleDebtNominal: 400,
    })
  })

  it('creates the controlled $1m / $300k DR / $400k gain opening split', () => {
    const inputs = fixture()
    expect(validateInputs(inputs).valid).toBe(true)

    const state = createFireNonSuperState(inputs)
    expect(state.ordinary.balanceByPersonNominal).toEqual({ you: 0, partner: 700_000 })
    expect(state.debtRecycled.balanceByPersonNominal).toEqual({ you: 300_000, partner: 0 })
    expect(state.ordinary.openingEmbeddedGainRemainingByPersonNominal).toEqual({ you: 0, partner: 280_000 })
    expect(state.debtRecycled.openingEmbeddedGainRemainingByPersonNominal).toEqual({ you: 120_000, partner: 0 })
    expect(state.linkedDebtRecycledMarketValueNominal).toBe(300_000)
    expect(state.linkedDeductiblePrincipalNominal).toBe(250_000)
    expect(sumFireNonSuperState(state)).toBe(1_000_000)
    expect(fireNonSuperBalanceByPerson(state)).toEqual({ you: 300_000, partner: 700_000 })

    const debt = createFireMortgageDebtCharacterState(inputs.debts[0]!)
    expect(debt.privateDebtNominal).toBe(350_000)
    expect(debt.deductibleDebtNominal).toBe(250_000)
    expect(debt.privateDebtNominal + debt.deductibleDebtNominal).toBe(600_000)
    expect(debt.linkedDeductiblePrincipalNominal).toBeLessThanOrEqual(debt.deductibleDebtNominal)
  })

  it('allocates joint ordinary and DR pools independently and exactly', () => {
    const inputs = fixture()
    inputs.nonSuper.ownershipShareByPerson = { you: 0.5, partner: 0.5 }
    inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { you: 0.5, partner: 0.5 }
    inputs.debts[0]!.debtRecycling!.ownershipShareByPerson = { you: 0.5, partner: 0.5 }
    const state = createFireNonSuperState(inputs)

    expect(state.ordinary.balanceByPersonNominal).toEqual({ you: 350_000, partner: 350_000 })
    expect(state.debtRecycled.balanceByPersonNominal).toEqual({ you: 150_000, partner: 150_000 })
    expect(state.ordinary.openingEmbeddedGainRemainingByPersonNominal).toEqual({ you: 140_000, partner: 140_000 })
    expect(state.debtRecycled.openingEmbeddedGainRemainingByPersonNominal).toEqual({ you: 60_000, partner: 60_000 })
  })

  it('maps disabled DR and omitted gain to the legacy zero state', () => {
    const inputs = fixture()
    delete inputs.nonSuper.currentUnrealisedCapitalGain
    inputs.debts[0]!.debtRecycling = {
      enabled: false,
      currentDeductibleDebt: 0,
      currentDebtRecycledInvestmentsBalance: 0,
      ownershipShareByPerson: { you: 1, partner: 0 },
    }
    const state = createFireNonSuperState(inputs)
    const debt = createFireMortgageDebtCharacterState(inputs.debts[0]!)

    expect(state.ordinary.balanceByPersonNominal).toEqual({ you: 0, partner: 1_000_000 })
    expect(state.debtRecycled.balanceByPersonNominal).toEqual({ you: 0, partner: 0 })
    expect(state.linkedDebtRecycledMarketValueNominal).toBe(0)
    expect(state.linkedDeductiblePrincipalNominal).toBe(0)
    expect(Object.values(state.ordinary.openingEmbeddedGainRemainingByPersonNominal)).toEqual([0, 0])
    expect(debt).toMatchObject({ privateDebtNominal: 600_000, deductibleDebtNominal: 0, linkedDeductiblePrincipalNominal: 0 })
  })

  it('carries opening units with returns, keeps new money unlinked, and deep-clones', () => {
    const opening = createFireNonSuperState(fixture())
    const afterReturn = applyAuthoritativeReturnToFireNonSuperState(
      opening,
      { you: 300_000, partner: 700_000 },
      { you: 330_000, partner: 770_000 },
    )
    expect(afterReturn.debtRecycled.openingGainLinkedMarketValueByPersonNominal.you).toBe(330_000)
    expect(afterReturn.ordinary.openingGainLinkedMarketValueByPersonNominal.partner).toBe(770_000)
    expect(afterReturn.debtRecycled.openingEmbeddedGainRemainingByPersonNominal.you).toBe(120_000)

    const afterAddition = reconcileFireNonSuperStateToLedger(afterReturn, { you: 330_000, partner: 870_000 })
    expect(afterAddition.ordinary.balanceByPersonNominal.partner).toBe(870_000)
    expect(afterAddition.ordinary.openingGainLinkedMarketValueByPersonNominal.partner).toBe(770_000)

    const cloned = cloneFireNonSuperState(afterAddition)
    cloned.ordinary.balanceByPersonNominal.partner = 1
    expect(afterAddition.ordinary.balanceByPersonNominal.partner).toBe(870_000)
  })

  it('preserves linked principal when reducing a ledger with a zero debt-recycled pool', () => {
    const opening = createZeroFireNonSuperState(['A'])
    opening.ordinary.balanceByPersonNominal.A = 100_000
    opening.debtRecycled.balanceByPersonNominal.A = 0
    opening.linkedDeductiblePrincipalByPersonNominal.A = 50_000
    opening.linkedDeductiblePrincipalNominal = 50_000

    const closing = reconcileFireNonSuperStateToLedger(opening, { A: 90_000 })

    expect(closing.ordinary.balanceByPersonNominal.A).toBe(90_000)
    expect(closing.debtRecycled.balanceByPersonNominal.A).toBe(0)
    expect(closing.linkedDeductiblePrincipalByPersonNominal.A).toBe(50_000)
    expect(closing.linkedDeductiblePrincipalNominal).toBe(50_000)
  })

  it('releases linked principal pro rata only for the owner with a positive debt-recycled pool', () => {
    const opening = createZeroFireNonSuperState(['A', 'B'])
    opening.ordinary.balanceByPersonNominal = { A: 60_000, B: 30_000 }
    opening.debtRecycled.balanceByPersonNominal = { A: 0, B: 20_000 }
    opening.linkedDebtRecycledMarketValueNominal = 20_000
    opening.linkedDeductiblePrincipalByPersonNominal = { A: 40_000, B: 30_000 }
    opening.linkedDeductiblePrincipalNominal = 70_000

    const closing = reconcileFireNonSuperStateToLedger(opening, { A: 30_000, B: 25_000 })

    expect(closing.ordinary.balanceByPersonNominal).toEqual({ A: 30_000, B: 15_000 })
    expect(closing.debtRecycled.balanceByPersonNominal).toEqual({ A: 0, B: 10_000 })
    expect(closing.linkedDeductiblePrincipalByPersonNominal).toEqual({ A: 40_000, B: 15_000 })
    expect(closing.linkedDeductiblePrincipalNominal).toBe(55_000)
    expect(closing.linkedDebtRecycledMarketValueNominal).toBe(10_000)
  })

  it('releases all linked principal when a positive debt-recycled pool is fully withdrawn', () => {
    const opening = createZeroFireNonSuperState(['A'])
    opening.ordinary.balanceByPersonNominal.A = 80_000
    opening.debtRecycled.balanceByPersonNominal.A = 20_000
    opening.linkedDebtRecycledMarketValueNominal = 20_000
    opening.linkedDeductiblePrincipalByPersonNominal.A = 50_000
    opening.linkedDeductiblePrincipalNominal = 50_000

    const closing = reconcileFireNonSuperStateToLedger(opening, { A: 0 })

    expect(closing.linkedDeductiblePrincipalByPersonNominal.A).toBe(0)
    expect(closing.linkedDeductiblePrincipalNominal).toBe(0)
  })

  it('reconciles debt character mechanically as gross principal amortises', () => {
    const opening = createFireMortgageDebtCharacterState(fixture().debts[0]!)
    const closing = reconcileFireMortgageDebtCharacterState(opening, 540_000)
    expect(closing.privateDebtNominal + closing.deductibleDebtNominal).toBe(540_000)
    expect(closing.deductibleDebtNominal).toBe(225_000)
    expect(closing.linkedDeductiblePrincipalNominal).toBe(225_000)
    expect(closing.linkedDeductiblePrincipalByPersonNominal).toEqual({
      you: 225_000,
      partner: 0,
    })
  })

  it('attributes recycled cash and direct remainder to asymmetric owners', () => {
    const inputs = fixture()
    const openingInvestments = createFireNonSuperState(inputs)
    const transition = recycleEligibleWorkingCash(
      {
        privateDebtNominal: 3_000,
        deductibleDebtNominal: 250_000,
        linkedDeductiblePrincipalNominal: 250_000,
        linkedDeductiblePrincipalByPersonNominal: {
          you: 250_000,
          partner: 0,
        },
      },
      openingInvestments,
      5_000,
      { you: 1, partner: 0 },
      { you: 0, partner: 1 },
    )

    expect(transition.recycledAmountNominal).toBe(3_000)
    expect(transition.directRemainderNominal).toBe(2_000)
    expect(transition.debtState).toMatchObject({
      privateDebtNominal: 0,
      deductibleDebtNominal: 253_000,
      linkedDeductiblePrincipalNominal: 253_000,
    })
    expect(transition.nonSuperState.debtRecycled.balanceByPersonNominal.you).toBe(303_000)
    expect(transition.nonSuperState.ordinary.balanceByPersonNominal.partner).toBe(702_000)
    expect(sumFireNonSuperState(transition.nonSuperState) - sumFireNonSuperState(openingInvestments)).toBe(5_000)
  })

  it('deep-copies candidate, solver and SOR starting-state infrastructure', () => {
    const inputs = fixture()
    const fireState = createFireNonSuperState(inputs)
    const debtState = createFireMortgageDebtCharacterState(inputs.debts[0]!)
    const opening = {
      nonSuperInvestmentsBalanceNominal: 1_000_000,
      nonSuperBalanceByPersonNominal: { you: 300_000, partner: 700_000 },
      fireNonSuperState: fireState,
      people: inputs.people.map(({ id }) => ({
        personId: id,
        accumulationSuperBalanceNominal: 0,
        retirementPhaseSuperBalanceNominal: 0,
        retirementPhaseCommenced: false,
      })),
      debts: [{
        debtId: 'home',
        principalBalanceNominal: 600_000,
        debtCharacterState: debtState,
      }],
    }
    const cloned = cloneRetirementStartingState(opening)
    cloned.fireNonSuperState!.debtRecycled.balanceByPersonNominal.you = 1
    cloned.debts[0]!.debtCharacterState!.deductibleDebtNominal = 1
    const clonedOwnerBalances =
      cloned.nonSuperBalanceByPersonNominal as Record<string, number>
    clonedOwnerBalances.you = 1

    expect(opening.fireNonSuperState.debtRecycled.balanceByPersonNominal.you).toBe(300_000)
    expect(opening.debts[0]!.debtCharacterState.deductibleDebtNominal).toBe(250_000)
    expect(opening.nonSuperBalanceByPersonNominal.you).toBe(300_000)
  })

  it('rejects invalid gain, debt, investment, ownership, disabled state and strategy combinations', () => {
    const cases: Array<[string, (inputs: FireInputs) => void]> = [
      ['INVALID_OPENING_UNREALISED_CAPITAL_GAIN', (inputs) => { inputs.nonSuper.currentUnrealisedCapitalGain = 1_000_001 }],
      ['INVALID_DEBT_RECYCLING_DEBT', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDeductibleDebt = 600_001 }],
      ['INVALID_DEBT_RECYCLING_INVESTMENTS', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = 1_000_001 }],
      ['DEBT_RECYCLING_INVESTMENTS_REQUIRED', (inputs) => { inputs.debts[0]!.debtRecycling!.currentDebtRecycledInvestmentsBalance = 0 }],
      ['INVALID_DEBT_RECYCLING_OWNERSHIP', (inputs) => { inputs.debts[0]!.debtRecycling!.ownershipShareByPerson = { you: 0.6, partner: 0.4 } }],
      ['DISABLED_DEBT_RECYCLING_HAS_OPENING_STATE', (inputs) => { inputs.debts[0]!.debtRecycling!.enabled = false }],
      ['INCOMPATIBLE_WORKING_MORTGAGE_STRATEGIES', (inputs) => { inputs.debts[0]!.prioritiseOffsetDuringAccumulation = true }],
    ]
    for (const [code, mutate] of cases) {
      const inputs = fixture()
      mutate(inputs)
      expect(validateInputs(inputs).errors.map((error) => error.code)).toContain(code)
    }
  })

  it('validates amortisation against retained Prioritise Offset cash', () => {
    const prioritised = fixture()
    const debt = prioritised.debts[0]!
    delete debt.debtRecycling
    debt.currentPrincipalBalance = 100_000
    debt.annualInterestRate = 0.12
    debt.scheduledMonthlyRepaymentExcludingFees = 500
    debt.currentOffsetBalance = 60_000
    debt.minimumRingfencedOffsetBalance = 0
    debt.prioritiseOffsetDuringAccumulation = true
    expect(validateInputs(prioritised).valid).toBe(true)

    debt.prioritiseOffsetDuringAccumulation = false
    expect(validateInputs(prioritised).errors.map(({ code }) => code)).toContain(
      'MORTGAGE_NEGATIVE_AMORTISATION',
    )
  })
})
