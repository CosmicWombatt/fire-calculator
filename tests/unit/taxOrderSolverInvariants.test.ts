import { describe, expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { solveAuthoritativeCapitalRequirement } from '../../src/model/authoritativeCapitalRequirement'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import { toRetirementOpeningState } from '../../src/model/candidateFireSearch'
import { getProjectionStartMonth } from '../../src/model/dates'
import { calculateDebtRecyclingBaselineComparison } from '../../src/model/debtRecyclingComparison'
import { calculateFireCapitalRequirement } from '../../src/model/fireCapitalRequirement'
import { calculateNonSuperMonthlyReturn } from '../../src/model/nonSuperReturnSchedule'
import { evaluatePostSuperFundingGapCandidate } from '../../src/model/postSuperFundingGap'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { SOLVER_MONETARY_TOLERANCE } from '../../src/model/solver'
import { calculateAgePension } from '../../src/pension/calculateAgePension'
import { createProjectedAustralianRuleRepository } from '../../src/rules/continuation'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { calculateResidentIncomeTax } from '../../src/tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../../src/tax/calculateMedicareLevy'
import type { FireInputs, ISODate, MortgageInput } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'

const personA = 'person-a'
const personB = 'person-b'
const jointShares = { [personA]: 0.5, [personB]: 0.5 }

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 100_000,
    scheduledMonthlyRepaymentExcludingFees: 1_100,
    annualInterestRate: 0.06,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    mortgageAtRetirement: 'continue_repayments',
    prioritiseOffsetDuringAccumulation: false,
    ...overrides,
  }
}

function coupleInputs(): FireInputs {
  const inputs = firePlanInputs()
  inputs.household.relationshipStatus = 'couple'
  inputs.people.push({ ...inputs.people[0]!, id: personB })
  inputs.nonSuper.ownershipShareByPerson = jointShares
  inputs.nonSuper.futureAdditionsOwnershipShareByPerson = jointShares
  return inputs
}

function workingPath(inputs: FireInputs, projectionEndDate: ISODate) {
  return buildWorkingAccumulationPath({
    inputs,
    projectionStartDate: getProjectionStartMonth(inputs.asOfDate),
    projectionEndDate,
    rules: createProjectedAustralianRuleRepository(inputs.assumptions.inflation),
  })
}

function coupleAnnualTax2026(taxableIncome: number, householdTaxableIncome: number) {
  const medicareLevy = calculateMedicareLevy(taxableIncome, {
    relationshipStatus: 'couple',
    householdTaxableIncome,
  }, medicareRules2026_27)
  return calculateResidentIncomeTax(taxableIncome, residentIncomeTaxRules2026_27, {
    medicareLevy,
  }).totalTax
}

describe('FIRE and standalone debt-recycling invariants', () => {
  it('values ordinary deductions and DR interest independently at each working owner’s income', () => {
    const standardDeduction = residentIncomeTaxRules2026_27.standardWorkExpenseDeduction.value.maximum
    const run = (ordinaryDeduction: number, deductibleDebt: number) => {
      const inputs = coupleInputs()
      inputs.people[0]!.annualSalaryExcludingSuper = 180_000
      inputs.people[0]!.annualTaxDeductions = ordinaryDeduction
      inputs.people[1]!.annualSalaryExcludingSuper = 80_000
      inputs.nonSuper.balance = 100_000
      inputs.debts = [mortgage({
        debtRecycling: {
          enabled: true,
          currentDeductibleDebt: deductibleDebt,
          currentDebtRecycledInvestmentsBalance: 60_000,
          ownershipShareByPerson: jointShares,
        },
      })]
      // Observe the taxable incomes passed to Medicare, including the final
      // calculation with DR interest. These incomes are above Medicare phase-in.
      const taxableIncomeByPerson = new Map<string, number>()
      const { months: [month] } = buildWorkingAccumulationPath({
        inputs,
        projectionStartDate: inputs.asOfDate,
        projectionEndDate: inputs.asOfDate,
        calculateMedicareLevy: (income, _date, id) => {
          taxableIncomeByPerson.set(id, income)
          return calculateMedicareLevy(income, {
            relationshipStatus: 'couple',
            householdTaxableIncome: 200_000,
          }, medicareRules2026_27)
        },
      })
      return { month: month!, taxableIncomeByPerson }
    }

    const baseline = run(4_000, 40_000)
    const moreOrdinary = run(6_000, 40_000)
    const moreDebt = run(4_000, 80_000)
    expect(baseline.month.deductibleInterestNominal).toBe(200)
    expect(moreOrdinary.month.deductibleInterestNominal).toBe(baseline.month.deductibleInterestNominal)
    expect(moreDebt.month.deductibleInterestNominal).toBe(400)
    expect(baseline.taxableIncomeByPerson.get(personA)! -
      moreOrdinary.taxableIncomeByPerson.get(personA)!).toBe(2_000)
    expect(moreOrdinary.taxableIncomeByPerson.get(personB)).toBe(baseline.taxableIncomeByPerson.get(personB))

    const beforeInterest = [176_000, 80_000 - standardDeduction]
    for (const [runResult, ordinaryIncrease, attributedInterest] of [
      [baseline, 0, 1_200],
      [moreOrdinary, 2_000, 1_200],
      [moreDebt, 0, 2_400],
    ] as const) {
      const incomes = beforeInterest.map((income, index) =>
        income - (index === 0 ? ordinaryIncrease : 0) - attributedInterest)
      const householdIncome = incomes.reduce((sum, income) => sum + income, 0)
      runResult.month.people.forEach((person, index) => {
        const income = incomes[index]!
        expect(person.annualisedModelledDrDeductionNominal).toBe(attributedInterest)
        expect(runResult.taxableIncomeByPerson.get(person.id)).toBe(income)
        expect(person.annualTaxWithModelledDrDeductionNominal! / 12)
          .toBeCloseTo(coupleAnnualTax2026(income, householdIncome) / 12, 10)
        expect(person.monthlyEmploymentTaxNominal - person.monthlyDeductibleInterestTaxBenefitNominal!)
          .toBeCloseTo(coupleAnnualTax2026(income, householdIncome) / 12, 10)
      })
    }

    const householdBeforeInterest = beforeInterest[0]! + beforeInterest[1]!
    const monthlyTaxReductions = beforeInterest.map((income, index) => {
      const originalTax = baseline.month.people[index]!.annualTaxWithModelledDrDeductionNominal!
      const reducedTax = moreDebt.month.people[index]!.annualTaxWithModelledDrDeductionNominal!
      const reduction = (originalTax - reducedTax) / 12
      expect(reduction).toBeCloseTo((
        coupleAnnualTax2026(income - 1_200, householdBeforeInterest - 2 * 1_200) -
        coupleAnnualTax2026(income - 2_400, householdBeforeInterest - 2 * 2_400)
      ) / 12, 10)
      return reduction
    })
    expect(monthlyTaxReductions[0]).toBeGreaterThan(monthlyTaxReductions[1]!)
  })

  it('clears retired DR debt while preserving Person B’s sole ownership of surviving investments', () => {
    const inputs = coupleInputs()
    inputs.nonSuper.balance = 500_000
    inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.12
    inputs.assumptions.incomeReturnShare = 1
    inputs.debts = [mortgage({
      mortgageAtRetirement: 'pay_off',
      debtRecycling: {
        enabled: true,
        currentDeductibleDebt: 40_000,
        currentDebtRecycledInvestmentsBalance: 300_000,
        ownershipShareByPerson: { [personA]: 0, [personB]: 1 },
      },
    })]
    const opening = workingPath(inputs, inputs.asOfDate).months[0]!
    const result = simulateRetirement({
      inputs,
      retirementStartDate: opening.month,
      projectionEndDate: '2027-06-01',
      startingState: toRetirementOpeningState(opening),
      nonSuperTaxation: 'person_progressive_ytd',
    })
    const first = result.months[0]!
    expect(first.debts[0]!.openingDebtCharacterState).toMatchObject({
      privateDebtNominal: 60_000,
      deductibleDebtNominal: 40_000,
      linkedDeductiblePrincipalNominal: 40_000,
    })
    expect(first.openingMortgagePayoffFundedNominal).toBe(100_000)
    expect(first.openingFireNonSuperState.debtRecycled.balanceByPersonNominal)
      .toEqual({ [personA]: 0, [personB]: 300_000 })
    expect(first.closingFireNonSuperState.debtRecycled.balanceByPersonNominal[personB]).toBeGreaterThan(0)

    for (const month of result.months) {
      expect(month.debts[0]!.closingPrincipalBalanceNominal).toBe(0)
      expect(month.debts[0]!.interestNominal).toBe(0)
      expect(month.debts[0]!.closingDebtCharacterState).toMatchObject({
        privateDebtNominal: 0,
        deductibleDebtNominal: 0,
        linkedDeductiblePrincipalNominal: 0,
      })
      expect(month.closingFireNonSuperState.linkedDeductiblePrincipalNominal).toBe(0)
      expect(month.closingFireNonSuperState.debtRecycled.balanceByPersonNominal[personA]).toBe(0)
      const tax = month.progressiveInvestmentTax!
      const householdIncome = Object.values(tax.byPerson)
        .reduce((sum, owner) => sum + owner.grossedUpInvestmentIncomeYtd, 0)
      for (const id of [personA, personB]) {
        const owner = tax.byPerson[id]!
        expect(owner.deductibleInterestYtd).toBe(0)
        expect(owner.cumulativeNetInvestmentTaxNominal).toBeCloseTo(
          coupleAnnualTax2026(owner.grossedUpInvestmentIncomeYtd, householdIncome), 9,
        )
      }
    }
    expect(result.months.at(-1)!.progressiveInvestmentTax!.byPerson[personB]!
      .cumulativeNetInvestmentTaxNominal).toBeGreaterThan(0)
  })

  it('reconciles each Joint 50/50 owner’s standalone ordinary strategy tax across the year', () => {
    const result = calculateDebtRecyclingBaselineComparison({
      asOfDate: '2026-07-01',
      relationshipStatus: 'couple',
      mortgage: mortgage({
        currentPrincipalBalance: 400_000,
        scheduledMonthlyRepaymentExcludingFees: 3_000,
      }),
      monthlyExcessCash: 25_000,
      people: [
        { personId: personA, taxableNonInvestmentIncome: 130_000 },
        { personId: personB, taxableNonInvestmentIncome: 40_000 },
      ],
      ownership: { type: 'person', personId: personB },
      debtRecyclingOwnership: { type: 'joint50', personAId: personA, personBId: personB },
      recyclingTrancheStrategy: { type: 'fixed', trancheNominal: 25_000 },
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: 0.08,
        incomeReturnShare: 0.35,
        frankingCreditRate: 0.17,
        inflation: 0,
      },
    }).debtRecycle

    const year = result.strategyTaxCheckpoints[0]!
    expect(year.financialYearEnding).toBe(2027)
    expect(year.throughMonth).toBe('2027-06-01')
    expect(Object.keys(year.byPerson).sort()).toEqual([personA, personB])
    expect(year.byPerson[personA]!.grossedUpInvestmentIncomeNominal)
      .toBeCloseTo(year.byPerson[personB]!.grossedUpInvestmentIncomeNominal, 9)
    expect(year.byPerson[personA]!.deductibleInterestNominal)
      .toBeCloseTo(year.byPerson[personB]!.deductibleInterestNominal, 9)
    for (const owner of Object.values(year.byPerson)) {
      expect(owner.grossedUpInvestmentIncomeNominal).toBeGreaterThan(0)
      expect(owner.deductibleInterestNominal).toBeGreaterThan(0)
      expect(owner.investmentIncomeTaxNominal).toBeGreaterThan(0)
      expect(owner.deductibleInterestTaxBenefitNominal).toBeGreaterThan(0)
      expect(Math.abs(owner.investmentIncomeTaxNominal -
        owner.deductibleInterestTaxBenefitNominal - owner.netOrdinaryStrategyTaxNominal))
        .toBeLessThanOrEqual(1e-9)
    }

    // The household result is cumulative, so add the owner's figures from
    // each checkpoint, including any partial final financial year.
    for (const [component, householdTotal] of [
      ['investmentIncomeTaxNominal', result.cumulativeInvestmentIncomeTaxNominal],
      ['deductibleInterestTaxBenefitNominal', result.cumulativeDeductibleInterestTaxBenefitNominal],
      ['netOrdinaryStrategyTaxNominal', result.cumulativeNetOrdinaryStrategyTaxNominal],
    ] as const) {
      const ownerTotal = result.strategyTaxCheckpoints.reduce((sum, { byPerson }) =>
        sum + byPerson[personA]![component] + byPerson[personB]![component], 0)
      expect(Math.abs(ownerTotal - householdTotal)).toBeLessThanOrEqual(1e-9)
    }
  })

  it('chains the working and retirement month events across July', () => {
    const inputs = firePlanInputs()
    inputs.asOfDate = '2027-05-18'
    inputs.people[0]!.annualSalaryExcludingSuper = 120_000
    inputs.people[0]!.superBalance = 20_000
    inputs.household.assumeAgePensionResidenceEligible = true
    inputs.nonSuper.balance = 420_000
    // A large all-income return makes the first retired month owe tax while
    // assets are still inside the Age Pension means-test taper.
    inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 1
    inputs.assumptions.incomeReturnShare = 1
    inputs.assumptions.superNominalReturnAfterFeesBeforeTax = 0.06
    inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 60_000 }]
    inputs.debts = [
      mortgage({
        currentOffsetBalance: 10_500,
        minimumRingfencedOffsetBalance: 10_000,
        debtRecycling: {
          enabled: true,
          currentDeductibleDebt: 99_000,
          currentDebtRecycledInvestmentsBalance: 200_000,
          ownershipShareByPerson: { [personA]: 1 },
        },
      }),
      mortgage({
        id: 'payoff',
        currentPrincipalBalance: 25_000,
        scheduledMonthlyRepaymentExcludingFees: 300,
        mortgageAtRetirement: 'pay_off',
      }),
    ]
    const rules = createProjectedAustralianRuleRepository(0)
    const [june, july] = workingPath(inputs, '2027-07-01').months
    const working = june!
    const worker = working.people[0]!
    const workingDebt = working.debts[0]!
    const rate = inputs.debts[0]!.annualInterestRate / 12

    // Opening balances/state.
    expect(working.month).toBe('2027-06-01')
    expect(worker.openingSuperBalanceNominal).toBe(20_000)
    expect(workingDebt.openingPrincipalBalanceNominal).toBe(100_000)

    // Start-of-month transition events: recycle opening excess offset.
    expect(working.openingRecycledNominal).toBe(500)
    expect(working.openingNonSuperBalanceNominal).toBe(420_000 + working.openingRecycledNominal!)
    expect(workingDebt.openingDebtCharacterState!.deductibleDebtNominal)
      .toBe(99_000 + working.openingRecycledNominal!)

    // Investment return and debt interest accrue on post-transition, pre-payment balances.
    const workingReturn = calculateNonSuperMonthlyReturn(
      inputs, working.month, residentIncomeTaxRules2026_27, medicareRules2026_27,
      { [personA]: 119_000 }, 119_000,
    ).monthlyEffectiveReturnByPerson[personA]!
    expect(working.nonSuperInvestmentReturnNominal)
      .toBeCloseTo(working.openingNonSuperBalanceNominal * workingReturn, 8)
    expect(workingDebt.deductibleInterestNominal).toBeCloseTo(
      (workingDebt.openingDebtCharacterState!.deductibleDebtNominal -
        workingDebt.offsetAgainstDeductibleNominal!) * rate, 9,
    )
    expect(workingDebt.interestNominal).toBeCloseTo(
      (workingDebt.openingPrincipalBalanceNominal - workingDebt.openingOffsetBalanceNominal!) * rate, 9,
    )

    // End-of-month employment cash flows and super contributions.
    expect(worker.monthlyGrossEmploymentCashNominal).toBe(10_000)
    expect(working.householdNetEmploymentCashNominal)
      .toBeCloseTo(worker.monthlyGrossEmploymentCashNominal - worker.monthlyEmploymentTaxNominal, 9)
    expect(worker.closingSuperBalanceNominal).toBeCloseTo(
      worker.openingSuperBalanceNominal + worker.superInvestmentReturnNominal +
        worker.monthlyNetConcessionalContributionsNominal, 8,
    )

    // End-of-month non-employment income.
    expect(working.nonEmploymentIncomeNominal).toBe(0)

    // End-of-month living expenses and debt payments.
    expect(working.livingExpensesNominal).toBe(5_000)
    expect(workingDebt.closingPrincipalBalanceNominal).toBeCloseTo(
      workingDebt.openingPrincipalBalanceNominal + workingDebt.interestNominal -
        workingDebt.repaymentExcludingFeesNominal, 9,
    )
    expect(working.mortgageCashOutflowNominal).toBe(
      working.debts.reduce((sum, debt) => sum + debt.repaymentExcludingFeesNominal + debt.feesNominal, 0),
    )
    expect(working.workingCashSurplusBeforeDrTaxBenefitNominal).toBeCloseTo(
      working.householdNetEmploymentCashNominal + working.nonEmploymentIncomeNominal -
        working.livingExpensesNominal - working.mortgageCashOutflowNominal, 9,
    )

    // End-of-month surplus investment.
    expect(working.workingCashSurplusNominal).toBeCloseTo(
      working.workingCashSurplusBeforeDrTaxBenefitNominal! + working.deductibleInterestTaxBenefitNominal!, 9,
    )
    expect(working.workingRecycledNominal).toBeGreaterThan(0)
    expect(working.workingRecycledNominal! + working.workingDirectAdditionNominal!)
      .toBeCloseTo(working.workingCashSurplusNominal, 9)

    // Closing balances/state feed the next month’s opening balances.
    expect(working.closingNonSuperBalanceNominal).toBeCloseTo(
      working.openingNonSuperBalanceNominal + working.nonSuperInvestmentReturnNominal +
        working.workingRecycledNominal! + working.workingDirectAdditionNominal!, 8,
    )
    const { months: [retired] } = simulateRetirement({
      inputs,
      retirementStartDate: '2027-07-01',
      projectionEndDate: '2027-07-01',
      startingState: toRetirementOpeningState(july!),
      nonSuperTaxation: 'person_progressive_ytd',
      rules,
    })
    const retirement = retired!
    const [continuingDebt, paidDebt] = retirement.debts
    const retiree = retirement.people[0]!
    const tax = retirement.progressiveInvestmentTax!
    const taxApplication = retirement.progressiveTaxApplicationByPerson[personA]!

    // Opening balances/state.
    expect(retirement.month).toBe('2027-07-01')
    expect(retirement.openingNonSuperBalanceNominal).toBe(working.closingNonSuperBalanceNominal)
    expect(continuingDebt!.openingPrincipalBalanceNominal).toBe(workingDebt.closingPrincipalBalanceNominal)

    // Start-of-month transition events: payoff reduces assets before returns.
    expect(retirement.openingMortgagePayoffFundedNominal).toBe(working.debts[1]!.closingPrincipalBalanceNominal)
    const returnBearingBalance = retirement.returnBearingOpeningNonSuperBalanceByPersonNominal[personA]!
    expect(returnBearingBalance).toBeCloseTo(
      retirement.openingNonSuperBalanceNominal - retirement.openingMortgagePayoffFundedNominal, 8,
    )
    expect(paidDebt!.interestNominal).toBe(0)
    expect(paidDebt!.endOfMonthCashOutflowNominal).toBe(0)

    // Investment return and debt interest accrue on post-transition, pre-payment balances.
    expect(retirement.nonSuperInvestmentReturnNominal).toBeCloseTo(
      returnBearingBalance * (2 ** (1 / 12) - 1), 8,
    )
    const openingDeductible = continuingDebt!.openingDebtCharacterState.deductibleDebtNominal
    const grossPrincipal = continuingDebt!.openingPrincipalBalanceNominal
    const offsetAgainstDeductible = Math.max(
      0, retirement.ringfencedOffsetEmergencyCashNominal - (grossPrincipal - openingDeductible),
    )
    expect(continuingDebt!.interestNominal).toBeCloseTo(
      (grossPrincipal - retirement.ringfencedOffsetEmergencyCashNominal) * rate, 9,
    )
    expect(continuingDebt!.deductibleInterestNominal)
      .toBeCloseTo((openingDeductible - offsetAgainstDeductible) * rate, 9)

    // Settle progressive FY ordinary investment tax on this month’s income and interest.
    expect(tax.financialYearEnding).toBe(2028)
    expect(tax.grossedUpInvestmentIncomeNominal).toBeCloseTo(retirement.nonSuperInvestmentReturnNominal, 8)
    expect(tax.byPerson[personA]!.deductibleInterestYtd).toBe(continuingDebt!.deductibleInterestNominal)
    expect(taxApplication.monthlySettlementNominal).toBeGreaterThan(0)
    expect(taxApplication.fundedByOwnerNonSuperNominal).toBe(tax.monthlyProgressiveTaxSettlementNominal)
    expect(taxApplication.ownerNonSuperBalanceChangeNominal).toBe(-taxApplication.fundedByOwnerNonSuperNominal)
    const balanceAfterReturn = returnBearingBalance + retirement.nonSuperInvestmentReturnNominal
    const balanceAfterTax = balanceAfterReturn + taxApplication.ownerNonSuperBalanceChangeNominal

    // End-of-month employment cash flows and super contributions apply only while working.
    expect(retiree.openingRetirementPhaseSuperBalanceNominal + retiree.openingAccumulationSuperBalanceNominal)
      .toBeCloseTo(worker.closingSuperBalanceNominal, 8)
    expect(retiree.closingRetirementPhaseSuperBalanceNominal + retiree.closingAccumulationSuperBalanceNominal)
      .toBeCloseTo(worker.closingSuperBalanceNominal +
        retiree.accumulationReturnNominal + retiree.retirementPhaseReturnNominal, 8)

    // End-of-month non-employment income: Age Pension assesses the post-tax, pre-withdrawal assets.
    const pensionRules = rules.resolvePension(retirement.transactionDate)
    if (pensionRules.status === 'missing') throw new Error('Pension rules missing')
    const pensionAtBalance = (balance: number) => calculateAgePension({
      ...inputs.household,
      assets: {
        nonSuperInvestmentsNominal: balance,
        ringfencedOffsetEmergencyCashNominal: retirement.ringfencedOffsetEmergencyCashNominal,
        mortgageExcessOffsetNominal: 0,
        retirementCashReserveNominal: 0,
        principalHomeValueNominal: 0,
        people: [{
          personId: personA,
          exactAge: retiree.exactAgeAtMonthEnd,
          accumulationSuperBalanceNominal: retiree.closingAccumulationSuperBalanceNominal,
          retirementPhaseSuperBalanceNominal: retiree.closingRetirementPhaseSuperBalanceNominal,
        }],
      },
    }, pensionRules.value).annualPensionPayableNominal / 12
    expect(retirement.agePensionIncomeNominal).toBeGreaterThan(0)
    expect(retirement.agePensionIncomeNominal).toBeCloseTo(pensionAtBalance(balanceAfterTax), 9)
    expect(retirement.agePensionIncomeNominal).toBeGreaterThan(pensionAtBalance(balanceAfterReturn))

    // End-of-month living expenses and debt payments use the settlement-adjusted split.
    expect(retirement.livingExpensesNominal).toBe(working.livingExpensesNominal)
    expect(retirement.mortgageCashOutflowNominal)
      .toBe(continuingDebt!.repaymentExcludingFeesNominal + continuingDebt!.feesNominal)
    const principalPaid = continuingDebt!.repaymentExcludingFeesNominal - continuingDebt!.interestNominal
    expect(continuingDebt!.closingPrincipalBalanceNominal).toBeCloseTo(grossPrincipal - principalPaid, 8)
    const baselinePrincipal = continuingDebt!.repaymentExcludingFeesNominal - grossPrincipal * rate
    const deductibleAfterTax = openingDeductible * balanceAfterTax / balanceAfterReturn
    const deductibleAfterPayment = deductibleAfterTax -
      baselinePrincipal * deductibleAfterTax / grossPrincipal - offsetAgainstDeductible * rate

    // End-of-month retirement withdrawal funds the shortfall after pension, expenses and payments.
    const shortfall = retirement.livingExpensesNominal + retirement.mortgageCashOutflowNominal -
      retirement.agePensionIncomeNominal
    expect(retirement.endOfMonthCashSurplusBeforeWithdrawalsNominal).toBeCloseTo(-shortfall, 9)
    expect(retirement.grossPortfolioWithdrawalsNominal).toBeCloseTo(shortfall, 9)

    // Closing balances/state: the two sales act on debt before and after scheduled principal, respectively.
    expect(retirement.closingNonSuperBalanceNominal).toBeCloseTo(
      balanceAfterTax - retirement.grossPortfolioWithdrawalsNominal, 8,
    )
    expect(continuingDebt!.closingDebtCharacterState.deductibleDebtNominal).toBeCloseTo(
      deductibleAfterPayment * (1 - retirement.grossPortfolioWithdrawalsNominal / balanceAfterTax), 8,
    )
    const deductibleIfTaxFollowedRepayment = (
      openingDeductible * (1 - baselinePrincipal / grossPrincipal) - offsetAgainstDeductible * rate
    ) * balanceAfterTax / balanceAfterReturn
    expect(deductibleIfTaxFollowedRepayment - deductibleAfterPayment).toBeGreaterThan(0.001)
  })

  it('uses full-year employment assumptions in February and switches tax rules in July', () => {
    const inputs = firePlanInputs()
    inputs.asOfDate = '2027-02-01'
    Object.assign(inputs.people[0]!, {
      annualSalaryExcludingSuper: 72_000,
      annualBonus: 9_000,
      annualTaxDeductions: 3_000,
      annualSalarySacrifice: 3_000,
      bonusQualifiesForSuper: true,
    })
    const { months } = workingPath(inputs, '2027-07-01')
    expect(months.map(({ month }) => month)).toEqual([
      '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01', '2027-06-01', '2027-07-01',
    ])

    // §4.5 and §8: $72,000 salary + $9,000 bonus − $3,000 sacrifice
    // gives $78,000 gross cash ($6,500/month). The $3,000 ordinary deduction
    // exceeds the $1,000 standard deduction (tax/2026-27), leaving $75,000 taxable.
    // super/2026-27: SG is 12% × $81,000 = $9,720 ($810/month).
    // With sacrifice, gross concessional is $12,720 ($1,060/month).
    // Contributions tax is 15% × $12,720 = $1,908 ($159/month), leaving $901/month.
    // Cap headroom is $32,500 − $12,720 = $19,780. $75,000 + $12,720 is below
    // the $250,000 Division 293 threshold. In July, zero inflation plus 1.2%
    // wage growth gives $32,890 before rounding down to $32,500.
    // medicare/2026-27: above phase-in, 2% × $75,000 = $1,500 ($125/month).
    // Isolate the inputs through accumulation's reported cash and contributions.
    // Salary-only SG is 12% × $72,000 / 12 = $720. Qualifying the $9,000
    // bonus adds $90/month in SG. The $3,000 sacrifice adds $250/month in
    // contributions and reduces gross cash by the same $250/month.
    const salaryOnlySg = structuredClone(inputs)
    salaryOnlySg.people[0]!.annualSalarySacrifice = 0
    salaryOnlySg.people[0]!.bonusQualifiesForSuper = false
    const qualifyingBonus = structuredClone(salaryOnlySg)
    qualifyingBonus.people[0]!.bonusQualifiesForSuper = true
    const firstPerson = (scenario: FireInputs) =>
      workingPath(scenario, inputs.asOfDate).months[0]!.people[0]!
    const salaryOnly = firstPerson(salaryOnlySg)
    const salaryAndBonus = firstPerson(qualifyingBonus)
    const february = months[0]!.people[0]!
    expect(salaryOnly.monthlyGrossConcessionalContributionsNominal).toBe(720)
    expect(salaryAndBonus.monthlyGrossConcessionalContributionsNominal -
      salaryOnly.monthlyGrossConcessionalContributionsNominal).toBe(90)
    expect(february.monthlyGrossConcessionalContributionsNominal -
      salaryAndBonus.monthlyGrossConcessionalContributionsNominal).toBe(250)
    expect(salaryAndBonus.monthlyGrossEmploymentCashNominal -
      february.monthlyGrossEmploymentCashNominal).toBe(250)

    for (const month of months) {
      const person = month.people[0]!
      expect(person.monthlyGrossEmploymentCashNominal).toBe(6_500)
      expect(person.monthlyGrossConcessionalContributionsNominal).toBe(1_060)
      expect(person.monthlyStandardContributionsTaxNominal).toBe(159)
      expect(person.monthlyNetConcessionalContributionsNominal).toBe(901)
      expect(person.annualConcessionalContributionHeadroomNominal).toBe(19_780)
      expect(person.monthlyDivision293TaxNominal).toBe(0)
      expect(person.monthlyMedicareLevyNominal).toBe(125)

      // tax/2026-27: $4,020 + 30% × ($75,000 − $45,000) = $13,020.
      // tax/2027-28: $3,752 + 30% × $30,000 − $250 WATO = $12,502.
      // $75,000 exceeds the LITO ceiling in both years.
      const annualIncomeTax = month.month === '2027-07-01' ? 12_502 : 13_020
      expect(person.monthlyEmploymentTaxNominal - person.monthlyMedicareLevyNominal)
        .toBeCloseTo(annualIncomeTax / 12, 10)
      expect(person.monthlyNetEmploymentCashNominal).toBeCloseTo(
        6_500 - annualIncomeTax / 12 - 125, 10,
      )
    }
  })

  it('repeats the analytical decomposition bit for bit and samples a non-increasing signed gap', () => {
    const request = () => {
      const inputs = firePlanInputs()
      inputs.people[0]!.dateOfBirth = '1966-10-15'
      inputs.people[0]!.superBalance = 2_000
      inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.04
      inputs.assumptions.targetEndingBalanceReal = 1_000
      inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
      inputs.debts = [mortgage({
        currentPrincipalBalance: 3_000,
        scheduledMonthlyRepaymentExcludingFees: 150,
      })]
      return {
        inputs,
        candidateRetirementMonth: inputs.asOfDate,
        projectionEndDate: '2027-03-01' as const,
        retirementStartingState: toRetirementOpeningState(workingPath(inputs, inputs.asOfDate).months[0]!),
      }
    }
    const firstRequest = request()
    const first = calculateFireCapitalRequirement(firstRequest)
    const second = calculateFireCapitalRequirement(request())
    const { postSuperFundingGapCalculation: firstGap, firstAccessibleSuperPointAtCandidate: firstAccess, ...firstAmounts } = first
    const { postSuperFundingGapCalculation: secondGap, firstAccessibleSuperPointAtCandidate: secondAccess, ...secondAmounts } = second
    expect(firstAccess).toEqual(secondAccess)
    for (const key of Object.keys(firstAmounts) as (keyof typeof firstAmounts)[]) {
      expect(firstAmounts[key], key).toBe(secondAmounts[key])
    }
    expect(firstAmounts.preSuperLivingCapitalAtFireNominal).toBeGreaterThan(0)
    expect(firstAmounts.preSuperMortgageCapitalAtFireNominal).toBeGreaterThan(0)
    expect(firstAmounts.postSuperFundingGapAtFirstAccessNominal).toBeGreaterThan(0)

    const bracket = firstGap!.solver
    expect(firstGap!.postSuperFundingGapAtFirstAccess).toBe(secondGap!.postSuperFundingGapAtFirstAccess)
    for (const key of Object.keys(bracket) as (keyof typeof bracket)[]) {
      expect(bracket[key], key).toBe(secondGap!.solver[key])
    }

    const { lowerInfeasibleBound: lower, upperFeasibleBound: upper } = bracket
    expect(upper - lower).toBeGreaterThan(0)
    expect(upper - lower).toBeLessThanOrEqual(SOLVER_MONETARY_TOLERANCE)
    const observations = Array.from({ length: 20 }, (_, index) => {
      const trial = lower + (upper - lower) * index / 19
      const evaluation = evaluatePostSuperFundingGapCandidate(firstRequest, trial)
      expect(evaluation.simulation!.allRequiredCashFlowsFunded).toBe(true)
      // With cash flows fully funded throughout this bracket, the signed
      // residual is target capital less ending capital, including any surplus.
      return {
        feasible: evaluation.feasible,
        gap: evaluation.simulation!.targetEndingBalanceNominal - evaluation.simulation!.endingInvestableAssetsNominal,
      }
    })
    expect(observations[0]!.feasible).toBe(false)
    expect(observations.at(-1)!.feasible).toBe(true)
    expect(observations[0]!.gap).toBeGreaterThan(observations.at(-1)!.gap)
    for (const [index, previous] of observations.slice(0, -1).entries()) {
      expect(observations[index + 1]!.gap).toBeLessThanOrEqual(previous.gap)
      expect(Number(observations[index + 1]!.feasible)).toBeGreaterThanOrEqual(Number(previous.feasible))
    }
  })

  it('matches the immediate retirement solve when Age Pension begins later in retirement', () => {
    const inputs = firePlanInputs()
    inputs.people[0]!.annualSalaryExcludingSuper = 120_000
    inputs.nonSuper.balance = 12_000
    inputs.household.assumeAgePensionResidenceEligible = true
    inputs.assumptions.inflation = 0.02
    inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = 0.04
    inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 36_000 }]

    const result = calculateFirePlan(inputs)
    expect(result.projectionStartDate).toBe('2026-08-01')
    expect(result.fireDate).not.toBeNull()
    expect(result.fireDate! > result.projectionStartDate).toBe(true)
    expect(result.fireDate! < '2027-01-01').toBe(true)
    expect(result.projection.find(({ date }) => date === result.fireDate)?.agePensionReal).toBe(0)
    expect(result.projection.find(({ hasRetired, agePensionReal }) => hasRetired && agePensionReal > 0)?.date)
      .toBe('2027-01-01')
    const opening = workingPath(inputs, result.projectionStartDate).months[0]!
    const immediate = solveAuthoritativeCapitalRequirement({
      inputs,
      retirementStartDate: result.projectionStartDate,
      projectionEndDate: result.projectionEndDate,
      retirementStartingState: toRetirementOpeningState(opening),
      rules: createProjectedAustralianRuleRepository(inputs.assumptions.inflation),
    })
    const pensionMonths = immediate.simulationAtRequiredCapital.months
    expect(pensionMonths[0]!.agePensionIncomeNominal).toBe(0)
    expect(pensionMonths.find(({ agePensionIncomeNominal }) => agePensionIncomeNominal > 0)?.month)
      .toBe('2027-01-01')

    // As-of and projection start coincide. The future headline requirement
    // already expresses its FIRE-date nominal capital in as-of real dollars.
    expect(result.fireNumberTodayReal).toBe(immediate.requiredAccessibleCapitalAtRetirementNominal)
    expect(Math.abs(result.fireNumberTodayReal! -
      result.capitalRequirementAtFire!.totalRequiredAccessibleCapitalAtFireReal))
      .toBeGreaterThan(SOLVER_MONETARY_TOLERANCE)
  })
})
