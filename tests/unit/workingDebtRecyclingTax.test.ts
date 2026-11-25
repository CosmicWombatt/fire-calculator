import { describe, expect, it } from 'vitest'

import {
  buildWorkingAccumulationPath,
  calculateWorkingDeductionTaxBenefit,
} from '../../src/model/accumulate'
import { australianRuleRepository } from '../../src/rules/repository'
import { calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'
import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'

const person = (
  id: string,
  salary: number,
  annualTaxDeductions = 0,
): PersonInputs => ({
  id,
  dateOfBirth: '1990-01-01',
  superBalance: 0,
  annualSalaryExcludingSuper: salary,
  annualBonus: 0,
  annualSalarySacrifice: 0,
  annualTaxDeductions,
  bonusQualifiesForSuper: false,
})

const mortgage = (
  overrides: Partial<MortgageInput> = {},
): MortgageInput => ({
  id: 'mortgage',
  name: 'Mortgage',
  type: 'mortgage',
  currentPrincipalBalance: 600_000,
  scheduledMonthlyRepaymentExcludingFees: 5_000,
  annualInterestRate: 0.06,
  annualFees: 0,
  repaymentType: 'principalAndInterest',
  currentOffsetBalance: 0,
  minimumRingfencedOffsetBalance: 0,
  mortgageAtRetirement: 'continue_repayments',
  prioritiseOffsetDuringAccumulation: false,
  debtRecycling: {
    enabled: true,
    currentDeductibleDebt: 200_000,
    currentDebtRecycledInvestmentsBalance: 200_000,
    ownershipShareByPerson: { you: 1 },
  },
  ...overrides,
})

const inputs = (
  people: PersonInputs[] = [person('you', 120_000)],
  debt: MortgageInput = mortgage(),
): FireInputs => ({
  asOfDate: '2026-08-01',
  household: {
    relationshipStatus: people.length === 1 ? 'single' : 'couple',
    homeownership: 'homeowner',
    assumeAgePensionResidenceEligible: true,
  },
  assumptions: {
    inflation: 0,
    nonSuperNominalReturnAfterFeesBeforeTax: 0,
    superNominalReturnAfterFeesBeforeTax: 0,
    incomeReturnShare: 0,
    frankingCreditRate: 0,
    targetAge: 100,
    targetEndingBalanceReal: 0,
    retirementCashReserveMonths: 0,
    additionalWorkAfterFireMonths: 0,
  },
  people,
  nonSuper: {
    balance: debt.debtRecycling?.currentDebtRecycledInvestmentsBalance ?? 0,
    currentUnrealisedCapitalGain: 40_000,
    ownershipShareByPerson: Object.fromEntries(
      people.map(({ id }) => [id, 1 / people.length]),
    ),
    futureAdditionsOwnershipShareByPerson: Object.fromEntries(
      people.map(({ id }) => [id, 1 / people.length]),
    ),
  },
  expenses: [],
  debts: [debt],
})

const build = (modelInputs: FireInputs, end = '2026-08-01') =>
  buildWorkingAccumulationPath({
    inputs: modelInputs,
    projectionStartDate: '2026-08-01',
    projectionEndDate: end,
    calculateMedicareLevy: () => 0,
  })

describe('FIRE working deductible-interest tax benefit', () => {
  it('annualises actual post-offset DD interest and feeds the benefit into recycling once', () => {
    const month = build(inputs()).months[0]!

    expect(month.deductibleInterestNominal).toBe(1_000)
    expect(month.people[0]!.annualisedModelledDrDeductionNominal).toBe(12_000)
    expect(month.people[0]!.annualTaxWithoutModelledDrDeductionNominal).toBe(26_220)
    expect(month.people[0]!.annualTaxWithModelledDrDeductionNominal).toBe(22_620)
    expect(month.deductibleInterestTaxBenefitNominal).toBe(300)
    expect(month.workingCashSurplusBeforeDrTaxBenefitNominal).toBe(2_815)
    expect(month.workingCashSurplusNominal).toBe(3_115)
    expect(month.workingRecycledNominal).toBe(3_115)
    expect(month.workingDirectAdditionNominal).toBe(0)
    expect(month.debts[0]!.closingDebtCharacterState!.privateDebtNominal).toBeCloseTo(
      400_000 - (2_000 * 400_000 / 600_000) - 3_115,
      10,
    )
    expect(month.debts[0]!.closingDebtCharacterState!.deductibleDebtNominal).toBeCloseTo(
      200_000 - (2_000 * 200_000 / 600_000) + 3_115,
      10,
    )
    expect(
      month.debts[0]!.closingDebtCharacterState!.privateDebtNominal +
        month.debts[0]!.closingDebtCharacterState!.deductibleDebtNominal,
    ).toBe(month.debts[0]!.closingPrincipalBalanceNominal)
  })

  it('uses opening excess recycling before first-month interest and leaves opening gain unchanged', () => {
    const modelInputs = inputs([person('you', 150_000)], mortgage({
      currentOffsetBalance: 200_000,
      minimumRingfencedOffsetBalance: 50_000,
    }))
    const month = build(modelInputs).months[0]!

    expect(month.openingRecycledNominal).toBe(150_000)
    expect(month.debts[0]!.openingDebtCharacterState).toMatchObject({
      privateDebtNominal: 250_000,
      deductibleDebtNominal: 350_000,
    })
    expect(month.debts[0]!.privateInterestNominal).toBe(1_000)
    expect(month.deductibleInterestNominal).toBe(1_750)
    expect(
      month.closingFireNonSuperState!.ordinary
        .openingEmbeddedGainRemainingByPersonNominal.you,
    ).toBe(0)
    expect(
      month.closingFireNonSuperState!.debtRecycled
        .openingEmbeddedGainRemainingByPersonNominal.you,
    ).toBe(40_000)
  })

  it('reduces the deduction and benefit when offset reaches DD', () => {
    const withOffset = inputs([person('you', 120_000)], mortgage({
      currentPrincipalBalance: 100_000,
      currentOffsetBalance: 20_000,
      minimumRingfencedOffsetBalance: 20_000,
      scheduledMonthlyRepaymentExcludingFees: 1_000,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 100_000,
        currentDebtRecycledInvestmentsBalance: 100_000,
        ownershipShareByPerson: { you: 1 },
      },
    }))
    const withoutOffset = structuredClone(withOffset)
    withoutOffset.debts[0]!.currentOffsetBalance = 0
    withoutOffset.debts[0]!.minimumRingfencedOffsetBalance = 0

    const offsetMonth = build(withOffset).months[0]!
    const noOffsetMonth = build(withoutOffset).months[0]!
    expect(offsetMonth.deductibleInterestNominal).toBe(400)
    expect(noOffsetMonth.deductibleInterestNominal).toBe(500)
    expect(offsetMonth.deductibleInterestTaxBenefitNominal).toBe(120)
    expect(noOffsetMonth.deductibleInterestTaxBenefitNominal).toBe(150)
  })

  it('uses progressive income-tax and Medicare differences across thresholds', () => {
    const tax = australianRuleRepository.resolveTax('2026-08-31')
    const medicare = australianRuleRepository.resolveMedicare('2026-08-31')
    if (tax.status === 'missing' || medicare.status === 'missing') throw new Error('rules missing')
    const value = (salary: number, annualDeduction: number) =>
      calculateWorkingDeductionTaxBenefit({
        person: person('you', salary),
        annualisedModelledDrDeductionNominal: annualDeduction,
        taxRules: tax.value,
        calculateMedicareWithoutDeduction: (income) =>
          calculateMedicareLevy(income, {
            relationshipStatus: 'single',
            householdTaxableIncome: income,
          }, medicare.value),
        calculateMedicareWithDeduction: (income) =>
          calculateMedicareLevy(income, {
            relationshipStatus: 'single',
            householdTaxableIncome: income,
          }, medicare.value),
      })

    const bracketCrossing = value(140_000, 12_000)
    expect(bracketCrossing.annualTaxWithoutDeductionNominal).toBe(35_280)
    expect(bracketCrossing.annualTaxWithDeductionNominal).toBe(31_160)
    expect(bracketCrossing.monthlyTaxBenefitNominal).toBeCloseTo(343.3333333333333, 10)
    expect(bracketCrossing.monthlyTaxBenefitNominal).not.toBe(12_000 * 0.39 / 12)

    const topBracket = value(220_000, 24_000)
    expect(topBracket.monthlyTaxBenefitNominal).toBe(940)

    const lowIncome = value(18_000, 12_000)
    expect(lowIncome.monthlyTaxBenefitNominal).toBe(0)

    const medicareCrossing = value(31_000, 6_000)
    expect(medicareCrossing.annualMedicareBenefitNominal).toBeGreaterThan(0)
    expect(medicareCrossing.annualIncomeTaxBenefitNominal).toBeGreaterThanOrEqual(0)
  })

  it('adds modelled interest after existing effective deductions without mutating input', () => {
    const modelInputs = inputs([person('you', 120_000, 10_000)])
    const month = build(modelInputs).months[0]!

    expect(modelInputs.people[0]!.annualTaxDeductions).toBe(10_000)
    expect(month.people[0]!.annualisedModelledDrDeductionNominal).toBe(12_000)
    expect(month.people[0]!.annualTaxWithoutModelledDrDeductionNominal).toBe(23_520)
    expect(month.people[0]!.annualTaxWithModelledDrDeductionNominal).toBe(19_920)
  })

  it('attributes You, Partner, and Joint deductions person-by-person', () => {
    const people = [person('you', 180_000), person('partner', 40_000)]
    const run = (ownershipShareByPerson: Record<string, number>) => {
      const debt = mortgage({
        debtRecycling: {
          enabled: true,
          currentDeductibleDebt: 200_000,
          currentDebtRecycledInvestmentsBalance: 200_000,
          ownershipShareByPerson,
        },
      })
      return build(inputs(people, debt)).months[0]!
    }
    const you = run({ you: 1, partner: 0 })
    const partner = run({ you: 0, partner: 1 })
    const joint = run({ you: 0.5, partner: 0.5 })

    expect(you.people.map((p) => p.annualisedModelledDrDeductionNominal)).toEqual([12_000, 0])
    expect(partner.people.map((p) => p.annualisedModelledDrDeductionNominal)).toEqual([0, 12_000])
    expect(joint.people.map((p) => p.annualisedModelledDrDeductionNominal)).toEqual([6_000, 6_000])
    expect(you.deductibleInterestTaxBenefitNominal!).toBeGreaterThan(joint.deductibleInterestTaxBenefitNominal!)
    expect(joint.deductibleInterestTaxBenefitNominal!).toBeGreaterThan(partner.deductibleInterestTaxBenefitNominal!)
  })

  it('uses prior-month recycling only for future interest and continues benefit after NDD exhaustion', () => {
    const debt = mortgage({
      currentPrincipalBalance: 205_000,
      scheduledMonthlyRepaymentExcludingFees: 1_500,
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 200_000,
        currentDebtRecycledInvestmentsBalance: 200_000,
        ownershipShareByPerson: { you: 1 },
      },
    })
    const path = build(inputs([person('you', 120_000)], debt), '2026-09-01')
    const [first, second] = path.months

    expect(first!.deductibleInterestNominal).toBe(1_000)
    expect(first!.workingRecycledNominal).toBeLessThanOrEqual(5_000)
    expect(first!.debts[0]!.closingDebtCharacterState!.privateDebtNominal).toBe(0)
    expect(first!.workingDirectAdditionNominal).toBeGreaterThan(0)
    expect(second!.debts[0]!.openingDebtCharacterState!.privateDebtNominal).toBe(0)
    expect(second!.deductibleInterestNominal).toBeGreaterThan(0)
    expect(second!.deductibleInterestTaxBenefitNominal).toBeGreaterThan(0)
    expect(second!.workingRecycledNominal).toBe(0)
    expect(second!.workingDirectAdditionNominal).toBeGreaterThan(0)
    expect(second!.cumulativeDeductibleInterestNominal).toBe(
      first!.deductibleInterestNominal! + second!.deductibleInterestNominal!,
    )
  })

  it('settles a working deficit as net cash and reclassifies gross DR units sold', () => {
    const modelInputs = inputs([person('you', 0)])
    modelInputs.expenses = [{
      id: 'living',
      name: 'Living',
      annualAmount: 84_000,
    }]

    const month = build(modelInputs).months[0]!
    const grossSale = month.workingNonSuperGrossSaleNominal!
    const realisedGain = month.workingOpeningEmbeddedGainRealisedNominal!
    const saleTax = month.workingOpeningCgtPaidNominal!
    const closingDebt = month.debts[0]!.closingDebtCharacterState!
    const closingFire = month.closingFireNonSuperState!

    expect(month.workingCashSurplusNominal).toBe(-12_000)
    expect(grossSale).toBeGreaterThan(12_000)
    expect(realisedGain).toBeCloseTo(grossSale * 0.2, 8)
    expect(saleTax).toBeCloseTo(realisedGain * 0.3, 8)
    expect(grossSale).toBeCloseTo(12_000 + saleTax, 8)
    expect(month.workingNetCashProducedNominal).toBeCloseTo(12_000, 8)
    expect(month.unfundedWorkingCashFlowNominal).toBe(0)
    expect(
      closingDebt.privateDebtNominal + closingDebt.deductibleDebtNominal,
    ).toBeCloseTo(month.debts[0]!.closingPrincipalBalanceNominal, 8)
    expect(closingDebt.linkedDeductiblePrincipalNominal).toBeCloseTo(
      closingFire.linkedDeductiblePrincipalNominal,
      8,
    )
    expect(closingFire.debtRecycled.balanceByPersonNominal.you).toBeCloseTo(
      200_000 - grossSale,
      8,
    )
    expect(
      closingFire.debtRecycled.openingEmbeddedGainRemainingByPersonNominal.you,
    ).toBeCloseTo(40_000 - realisedGain, 8)
  })

  it.each([0.12, -0.12])(
    'releases linked principal by gross DR units sold with a %s market return',
    (annualReturn) => {
      const modelInputs = inputs([person('you', 0)])
      modelInputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax =
        annualReturn
      modelInputs.expenses = [{
        id: 'living',
        name: 'Living',
        annualAmount: 84_000,
      }]
      const month = build(modelInputs).months[0]!
      const closingFire = month.closingFireNonSuperState!
      const grossDrSale = month.workingDebtRecycledGrossSaleNominal!
      const principalReleased = month.workingLinkedPrincipalReleasedNominal!
      const preSaleDrMarket =
        closingFire.debtRecycled.balanceByPersonNominal.you + grossDrSale
      const preSaleLinkedPrincipal =
        closingFire.linkedDeductiblePrincipalNominal + principalReleased

      expect(principalReleased / preSaleLinkedPrincipal).toBeCloseTo(
        grossDrSale / preSaleDrMarket,
        10,
      )
    },
  )

  it('sells all working non-super, pays CGT, and returns the exact shortfall', () => {
    const modelInputs = inputs([person('you', 0)])
    modelInputs.expenses = [{
      id: 'living',
      name: 'Living',
      annualAmount: 3_000_000,
    }]
    const month = build(modelInputs).months[0]!

    expect(month.workingCashSurplusNominal).toBe(-255_000)
    expect(month.workingNonSuperGrossSaleNominal).toBe(200_000)
    expect(month.workingOpeningEmbeddedGainRealisedNominal).toBe(40_000)
    expect(month.workingOpeningCgtPaidNominal).toBe(12_800)
    expect(month.workingNetCashProducedNominal).toBe(187_200)
    expect(month.unfundedWorkingCashFlowNominal).toBe(67_800)
    expect(month.closingNonSuperBalanceNominal).toBe(0)
    expect(month.closingFireNonSuperState!.linkedDeductiblePrincipalNominal)
      .toBe(0)
  })

  it('preserves gross working-deficit cash when no opening gain exists', () => {
    const modelInputs = inputs([person('you', 0)])
    modelInputs.nonSuper.currentUnrealisedCapitalGain = 0
    modelInputs.expenses = [{
      id: 'living',
      name: 'Living',
      annualAmount: 84_000,
    }]
    const month = build(modelInputs).months[0]!

    expect(month.workingNonSuperGrossSaleNominal).toBe(12_000)
    expect(month.workingNetCashProducedNominal).toBe(12_000)
    expect(month.workingOpeningCgtPaidNominal).toBe(0)
    expect(month.closingNonSuperBalanceNominal).toBe(188_000)
  })

  it('carries a deterministic six-month feedback path prospectively', () => {
    const months = build(inputs(), '2027-01-01').months

    expect(months).toHaveLength(6)
    for (const [index, month] of months.entries()) {
      const openingDd = month.debts[0]!.openingDebtCharacterState!
        .deductibleDebtNominal
      expect(month.deductibleInterestNominal).toBeCloseTo(openingDd * 0.06 / 12, 10)
      expect(month.workingCashSurplusNominal).toBeCloseTo(
        month.workingCashSurplusBeforeDrTaxBenefitNominal! +
          month.deductibleInterestTaxBenefitNominal!,
        10,
      )
      expect(month.workingRecycledNominal).toBe(month.workingCashSurplusNominal)
      if (index > 0) {
        const previous = months[index - 1]!
        expect(openingDd).toBeCloseTo(
          previous.debts[0]!.closingDebtCharacterState!.deductibleDebtNominal,
          10,
        )
        expect(month.deductibleInterestNominal!).toBeGreaterThan(
          previous.deductibleInterestNominal!,
        )
      }
    }
  })

  it('leaves DR-disabled tax and allocation diagnostics at zero', () => {
    const debt = mortgage({ debtRecycling: undefined })
    const month = build(inputs([person('you', 120_000)], debt)).months[0]!

    expect(month.deductibleInterestNominal).toBe(0)
    expect(month.deductibleInterestTaxBenefitNominal).toBe(0)
    expect(month.cumulativeEstimatedDeductibleInterestTaxBenefitNominal).toBe(0)
    expect(month.workingCashSurplusNominal).toBe(
      month.workingCashSurplusBeforeDrTaxBenefitNominal,
    )
  })
})
