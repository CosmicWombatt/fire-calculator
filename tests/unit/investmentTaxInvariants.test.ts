import { expect, it } from 'vitest'

import { buildWorkingAccumulationPath } from '../../src/model/accumulate'
import { calculateFirePlan } from '../../src/model/calculateFirePlan'
import {
  calculateFutureCgtTaxRate,
  calculateMarginalInvestmentTaxRate,
  calculatePersonInvestmentIncomeReturn,
  calculatePersonNonSuperEffectiveReturn,
  decomposeInvestmentReturn,
} from '../../src/model/investmentTax'
import { resolveRetiredNonSuperMonthlyReturn } from '../../src/model/nonSuperReturnSchedule'
import { simulateRetirement } from '../../src/model/retirementSimulation'
import { validateFireDate } from '../../src/model/validateFireDate'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'
import { calculateEmploymentCashflow } from '../../src/tax/calculateEmploymentCashflow'
import { calculateIndividualMedicareLevy } from '../../src/tax/calculateMedicareLevy'
import type { FireInputs, ISODate } from '../../src/types/inputs'
import { firePlanInputs } from '../helpers/firePlanInputs'

const owner = 'person-a'
const annualReturn = 0.08
const incomeShare = 0.35
const frankingRate = 0.3
const inflation = 0.03
const retirementCgtDrag = 0.0066

const workingTaxCases = [
  { salary: 160_000, taxable: 159_000, incomeRate: 0.37, incomeDrag: 0.005796, afterTaxIncome: 0.022204, cgtRate: 0.39, cgtDrag: 0.00858 },
  { salary: 40_000, taxable: 39_000, incomeRate: 0.15, incomeDrag: -0.002212, afterTaxIncome: 0.030212, cgtRate: 0.32, cgtDrag: 0.00704 },
]

function investmentInputs(salary = 0): FireInputs {
  const inputs = firePlanInputs()
  inputs.people[0]!.annualSalaryExcludingSuper = salary
  inputs.nonSuper.balance = 100_000
  Object.assign(inputs.assumptions, {
    inflation,
    nonSuperNominalReturnAfterFeesBeforeTax: annualReturn,
    incomeReturnShare: incomeShare,
    frankingCreditRate: frankingRate,
  })
  return inputs
}

function monthlyRate(annual: number): number {
  return (1 + annual) ** (1 / 12) - 1
}

// Convert the net total first, then attribute monthly drag in the same
// proportion as the annual drag bears to the net annual return (§7.9.10).
function monthlyDrag(annualDrag: number, netAnnualReturn: number): number {
  return annualDrag * monthlyRate(netAnnualReturn) / netAnnualReturn
}

function workingPath(inputs: FireInputs, end: ISODate) {
  return buildWorkingAccumulationPath({
    inputs,
    projectionStartDate: inputs.asOfDate,
    projectionEndDate: end,
  })
}

function retire(inputs: FireInputs, end: ISODate, start = inputs.asOfDate) {
  const accumulationPath = workingPath(inputs, start)
  return validateFireDate({
    inputs,
    fireDate: start,
    projectionEndDate: end,
    accumulationPath,
    calculateCapitalRequirement: false,
  }).retirementSimulation!
}

function marginalRate(taxable: number) {
  return calculateMarginalInvestmentTaxRate(
    taxable, taxable, 'single', residentIncomeTaxRules2026_27, medicareRules2026_27,
  )
}

const retirementScenarios = ['early_downturn', 'market_crash', 'extended_downturn'] as const

it.each(workingTaxCases)('applies analytical franking at a $salary working salary', ({
  salary, taxable, incomeRate, incomeDrag, afterTaxIncome,
}) => {
  const inputs = investmentInputs(salary)
  expect(inputs.asOfDate).toBe('2026-08-01')
  const employment = calculateEmploymentCashflow(
    inputs.people[0]!,
    residentIncomeTaxRules2026_27,
    (income) => calculateIndividualMedicareLevy(income, medicareRules2026_27),
  )
  expect(employment.annual.taxableEmploymentIncome).toBe(taxable)
  const marginal = marginalRate(employment.annual.taxableEmploymentIncome)
  expect(marginal.incomeTaxRate).toBe(incomeRate)
  expect(marginal.medicareRate).toBeCloseTo(0.02, 12)
  expect(marginal.incomeTaxRate + marginal.medicareRate).toBeCloseTo(incomeRate + 0.02, 12)

  // §7.9.1 and §7.9.3: 0.028 ordinary income plus 0.0084 franking is
  // 0.0364 grossed up. Drag is 0.0364 × (income rate + 0.02) − 0.0084.
  const decomposition = decomposeInvestmentReturn(annualReturn, incomeShare, frankingRate)
  const income = calculatePersonInvestmentIncomeReturn(decomposition, marginal)
  expect(income.incomeTaxDragRate).toBeCloseTo(incomeDrag, 12)
  expect(income.afterTaxIncomeRate).toBeCloseTo(afterTaxIncome, 12)
})

it.each(workingTaxCases)('applies inflation-indexed future CGT before and after July 2027 at a $salary working salary', ({
  salary, taxable, incomeDrag, cgtRate, cgtDrag,
}) => {
  const inputs = investmentInputs(salary)
  const decomposition = decomposeInvestmentReturn(annualReturn, incomeShare, frankingRate)
  const marginal = marginalRate(taxable)
  // §7.9.4: (0.052 − 0.03) × (max(income rate, 0.30) + 0.02).
  expect(calculateFutureCgtTaxRate(marginal)).toBeCloseTo(cgtRate, 12)
  expect(calculatePersonNonSuperEffectiveReturn(decomposition, marginal, inflation).estimatedCgtDragRate)
    .toBeCloseTo(cgtDrag, 12)

  inputs.asOfDate = '2027-06-01'
  inputs.assumptions.additionalWorkAfterFireMonths = 2
  const result = calculateFirePlan(inputs)
  expect(result.fireDate).toBe('2027-08-01')
  const working = result.projection.filter(({ hasRetired }) => !hasRetired)
  expect(working.map(({ date }) => date)).toEqual(['2027-06-01', '2027-07-01'])
  const { months } = workingPath(inputs, '2027-07-01')
  expect(months.map(({ month }) => month)).toEqual(['2027-06-01', '2027-07-01'])
  for (const [index, month] of months.entries()) {
    // The lower bracket drops from 15% to 14% in July. This changes the
    // net return used for monthly attribution, while the 30% CGT floor
    // keeps the annual CGT drag at 0.00704.
    const datedIncomeDrag = salary === 40_000 && month.month === '2027-07-01'
      ? 0.0364 * (0.14 + 0.02) - 0.0084
      : incomeDrag
    const expectedRate = monthlyDrag(cgtDrag, annualReturn - datedIncomeDrag - cgtDrag)
    const expectedDrag = month.openingNonSuperBalanceNominal * expectedRate
    expect(month.estimatedFutureCgtDragNominal, month.month).toBeCloseTo(expectedDrag, 9)
    expect(working[index]!.estimatedFutureCgtDragReal, month.month)
      .toBeCloseTo(expectedDrag / (1.03 ** (index / 12)), 9)
  }
})

it('uses the zero-income future CGT rate in analytical and progressive retirement', () => {
  const inputs = investmentInputs()
  const marginal = marginalRate(0)
  expect(calculateFutureCgtTaxRate(marginal)).toBe(0.30)
  const decomposition = decomposeInvestmentReturn(annualReturn, incomeShare, frankingRate)
  expect(calculatePersonNonSuperEffectiveReturn(decomposition, marginal, inflation).estimatedCgtDragRate)
    .toBeCloseTo(retirementCgtDrag, 12)

  const month = '2026-08-01'
  const detail = resolveRetiredNonSuperMonthlyReturn(inputs, month)
  // §7.9.3–4: zero marginal tax refunds all 0.0084 in franking.
  const effectiveAnnual = annualReturn + 0.0084 - retirementCgtDrag
  expect(detail.monthlyEstimatedCgtDragRateByPerson[owner])
    .toBeCloseTo(monthlyDrag(retirementCgtDrag, effectiveAnnual), 12)

  const first = retire(inputs, month).months[0]!
  expect(first.returnBearingOpeningNonSuperBalanceByPersonNominal[owner]).toBe(100_000)
  expect(first.estimatedFutureCgtDragNominal).toBeCloseTo(
    100_000 * monthlyDrag(retirementCgtDrag, annualReturn - retirementCgtDrag), 9,
  )
})

it.each([0.03, 0.02])('has zero future CGT drag when capital return is %p at 3%% inflation', (capitalReturn) => {
  const inputs = investmentInputs(160_000)
  inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = capitalReturn
  inputs.assumptions.incomeReturnShare = 0
  const decomposition = decomposeInvestmentReturn(capitalReturn, 0, frankingRate)
  expect(calculatePersonNonSuperEffectiveReturn(decomposition, marginalRate(159_000), inflation).estimatedCgtDragRate)
    .toBe(0)
  expect(workingPath(inputs, inputs.asOfDate).months[0]!.estimatedFutureCgtDragNominal).toBe(0)
  expect(resolveRetiredNonSuperMonthlyReturn(inputs, inputs.asOfDate).monthlyEstimatedCgtDragRateByPerson[owner])
    .toBe(0)
  expect(retire(inputs, inputs.asOfDate).months[0]!.estimatedFutureCgtDragNominal).toBe(0)
})

it('excludes opening embedded gains from every working month’s future CGT drag and unsold balance', () => {
  const inputs = investmentInputs(160_000)
  const run = (gain: number) => workingPath({
    ...inputs,
    nonSuper: { ...inputs.nonSuper, currentUnrealisedCapitalGain: gain },
  }, '2027-08-01').months
  const without = run(0)
  const withGain = run(50_000)
  expect(withGain).toHaveLength(13)
  for (const [index, month] of withGain.entries()) {
    const reference = without[index]!
    expect(month.workingNonSuperGrossSaleNominal, month.month).toBe(0)
    expect(reference.workingNonSuperGrossSaleNominal, month.month).toBe(0)
    expect(reference.estimatedFutureCgtDragNominal, month.month).toBeGreaterThan(0)
    expect(month.estimatedFutureCgtDragNominal, month.month).toBe(reference.estimatedFutureCgtDragNominal)
    expect(month.openingNonSuperBalanceNominal, month.month).toBe(reference.openingNonSuperBalanceNominal)
    expect(month.closingNonSuperBalanceNominal, month.month).toBe(reference.closingNonSuperBalanceNominal)
  }
})

it('grosses up retirement spending sales only for embedded opening gains after positive projected growth', () => {
  const inputs = investmentInputs()
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 12_000 }]
  const run = (gain: number) => retire({
    ...inputs,
    nonSuper: { ...inputs.nonSuper, currentUnrealisedCapitalGain: gain },
  }, '2026-10-01').months
  const withoutGain = run(0)
  expect(withoutGain).toHaveLength(3)
  for (const [index, month] of withoutGain.entries()) {
    expect(month.estimatedFutureCgtDragNominal, month.month).toBeGreaterThan(0)
    const expectedSpending = 1_000 * (1.03 ** (index / 12))
    expect(month.amountFundedByWithdrawalsNominal, month.month).toBeCloseTo(expectedSpending, 9)
    expect(month.withdrawals, month.month).toEqual([
      { accountType: 'non_super', amount: month.amountFundedByWithdrawalsNominal },
    ])
    expect(month.grossPortfolioWithdrawalsNominal, month.month).toBe(month.amountFundedByWithdrawalsNominal)
  }

  const first = run(50_000)[0]!
  // §7.9.4A: opening holdings earn market return after future CGT. The
  // first month's refundable franking is unlinked and is also sold pro rata.
  const linkedMarket = 100_000 * (1 + monthlyRate(annualReturn - retirementCgtDrag))
  const frankingRefund = 100_000 * monthlyRate(annualReturn) * incomeShare * frankingRate
  const preSaleMarket = linkedMarket + frankingRefund
  const expectedGross = 1_000 / (1 - 0.30 * 50_000 / preSaleMarket)
  const expectedRealisedOpeningGain = 50_000 * expectedGross / preSaleMarket
  expect(first.amountFundedByWithdrawalsNominal).toBeCloseTo(1_000, 7)
  expect(first.grossPortfolioWithdrawalsNominal).toBeCloseTo(expectedGross, 7)
  expect(first.closingFireNonSuperState.ordinary.openingEmbeddedGainRemainingByPersonNominal[owner])
    .toBeCloseTo(50_000 - expectedRealisedOpeningGain, 7)
})

it('depletes both positive owner balances together through pro-rata retirement sales', () => {
  const inputs = firePlanInputs()
  const otherOwner = 'person-b'
  inputs.household.relationshipStatus = 'couple'
  inputs.people.push({ ...inputs.people[0]!, id: otherOwner })
  inputs.people[0]!.annualSalaryExcludingSuper = 7_200
  inputs.nonSuper.balance = 1_200
  inputs.nonSuper.ownershipShareByPerson = { [owner]: 0.5, [otherOwner]: 0.5 }
  inputs.nonSuper.futureAdditionsOwnershipShareByPerson = { [owner]: 0, [otherOwner]: 1 }
  inputs.expenses = [{ id: 'living', name: 'Living', annualAmount: 3_600 }]

  // $600 monthly tax-free salary less $300 spending adds $300 to B.
  const working = workingPath(inputs, '2026-08-01').months[0]!
  expect(working.openingNonSuperBalanceByPersonNominal).toEqual({ [owner]: 600, [otherOwner]: 600 })
  expect(working.closingNonSuperBalanceByPersonNominal).toEqual({ [owner]: 600, [otherOwner]: 900 })

  // §15.2: 40%/60% of every $300 sale leaves both owners positive
  // until the household's last $300 is sold. Neither can exhaust first.
  const { months } = retire(inputs, '2027-02-01', '2026-09-01')
  expect(months).toHaveLength(6)
  for (const [index, month] of months.entries()) {
    expect(month.openingNonSuperBalanceByPersonNominal, month.month).toEqual({
      [owner]: Math.max(0, 600 - index * 120),
      [otherOwner]: Math.max(0, 900 - index * 180),
    })
    expect(month.closingNonSuperBalanceByPersonNominal, month.month).toEqual({
      [owner]: Math.max(0, 600 - (index + 1) * 120),
      [otherOwner]: Math.max(0, 900 - (index + 1) * 180),
    })
    expect(month.withdrawals.filter(({ accountType }) => accountType === 'non_super'), month.month)
      .toEqual(index < 5 ? [{ accountType: 'non_super', amount: 300 }] : [])
  }
})

it('switches from the working analytical rate to progressive tax on first-month retirement income', () => {
  const inputs = investmentInputs(160_000)
  const startingBalance = 60_000_000
  inputs.nonSuper.balance = startingBalance
  inputs.assumptions.additionalWorkAfterFireMonths = 1
  const result = calculateFirePlan(inputs)
  expect(result.fireDate).toBe('2026-09-01')
  expect(result.projection.slice(0, 2).map(({ hasRetired }) => hasRetired)).toEqual([false, true])
  const lastWorking = workingPath(inputs, '2026-08-01').months[0]!
  // §7.9.2–4: 0.08 − (0.0364 × 0.39 − 0.0084) − (0.052 − 0.03) × 0.39.
  const workingEffectiveAnnual = 0.08 - 0.005796 - 0.00858
  expect(lastWorking.nonSuperInvestmentReturnNominal)
    .toBeCloseTo(startingBalance * monthlyRate(workingEffectiveAnnual), 6)
  expect(lastWorking.nonSuperInvestmentTaxDragNominal)
    .toBeCloseTo(startingBalance * monthlyDrag(0.005796, workingEffectiveAnnual), 6)

  const first = retire(inputs, '2026-09-01', '2026-09-01').months[0]!
  const opening = lastWorking.closingNonSuperBalanceNominal
  expect(first.returnBearingOpeningNonSuperBalanceByPersonNominal[owner]).toBe(opening)
  const grossMonthly = 1.08 ** (1 / 12) - 1
  const grossReturn = opening * grossMonthly
  const grossedUpIncome = grossReturn * 0.35 * 1.30
  const frankingCredit = grossReturn * 0.35 * 0.30
  const tax = first.progressiveInvestmentTax!
  const person = tax.byPerson[owner]!
  expect(tax.monthlyGrossReturnRate).toBeCloseTo(grossMonthly, 12)
  expect(person.cashOrdinaryInvestmentIncomeNominal + opening * tax.monthlyCapitalReturnRate)
    .toBeCloseTo(grossReturn, 7)
  expect(first.nonSuperInvestmentReturnNominal)
    .toBeCloseTo(opening * monthlyRate(0.08 - 0.0066), 6)
  expect(first.nonSuperInvestmentTaxDragNominal).toBe(0)
  expect(tax.financialYearEnding).toBe(2027)
  expect(person.taxableNonInvestmentIncomeYtd).toBe(0)
  expect(person.grossedUpInvestmentIncomeYtd).toBeCloseTo(grossedUpIncome, 7)
  expect(person.frankingCreditsYtd).toBeCloseTo(frankingCredit, 7)

  // Only September's income is in YTD. It falls in the 37% bracket,
  // above LITO and Medicare shade-in, with no taxable employment.
  expect(grossedUpIncome).toBeGreaterThan(135_000)
  expect(grossedUpIncome).toBeLessThan(190_000)
  const expectedTax = 31_020 + (grossedUpIncome - 135_000) * 0.37 + grossedUpIncome * 0.02 - frankingCredit
  expect(expectedTax).toBeGreaterThan(0)
  expect(person.monthlyProgressiveTaxSettlementNominal).toBeCloseTo(expectedTax, 7)
  expect(first.closingNonSuperBalanceNominal)
    .toBeCloseTo(opening * (1 + monthlyRate(0.08 - 0.0066)) - expectedTax, 6)
  expect(result.projection[0]!.nonSuperInvestmentTaxDragReal)
    .toBeCloseTo(startingBalance * monthlyDrag(0.005796, workingEffectiveAnnual), 6)
  expect(result.projection[1]!.nonSuperOrdinaryInvestmentTaxReal)
    .toBeCloseTo(expectedTax / (1.03 ** (1 / 12)), 7)
})

type ReturnEnvironment = 'non_super' | 'super_accumulation' | 'super_retirement'
const datedNormalRates = {
  non_super: [0.001, 0.002, 0.003],
  super_accumulation: [0.002, 0.003, 0.004],
  super_retirement: [0.003, 0.004, 0.005],
} as const satisfies Record<ReturnEnvironment, readonly number[]>
const stressOpeningBalance = 10_000

function stressPath(scenario: typeof retirementScenarios[number]) {
  const inputs = firePlanInputs()
  inputs.nonSuper.balance = stressOpeningBalance
  return simulateRetirement({
    inputs,
    retirementStartDate: inputs.asOfDate,
    projectionEndDate: '2036-08-01',
    sequenceOfReturnsScenario: scenario,
    // No cash flows or phase transfers. Supply a distinct, dated normal
    // schedule to exercise all three return environments independently.
    startingState: {
      nonSuperInvestmentsBalanceNominal: stressOpeningBalance,
      people: [{
        personId: owner,
        accumulationSuperBalanceNominal: stressOpeningBalance,
        retirementPhaseSuperBalanceNominal: stressOpeningBalance,
        retirementPhaseCommenced: true,
      }],
      debts: [],
    },
    resolveNormalMonthlyReturn: (environment, month) =>
      datedNormalRates[environment][month < '2027-08-01' ? 0 : month < '2036-08-01' ? 1 : 2],
  })
}

it.each(retirementScenarios)('resumes the normal effective rates for all accounts in %s month 121', (scenario) => {
  const month = stressPath(scenario).months[120]!
  expect(month.month).toBe('2036-08-01')
  const person = month.people[0]!
  expect(month.nonSuperInvestmentReturnNominal / month.openingNonSuperBalanceNominal).toBeCloseTo(0.003, 12)
  expect(person.accumulationReturnNominal / person.openingAccumulationSuperBalanceNominal).toBeCloseTo(0.004, 12)
  expect(person.retirementPhaseReturnNominal / person.openingRetirementPhaseSuperBalanceNominal).toBeCloseTo(0.005, 12)
})

it.each(retirementScenarios)('matches the analytical 120-factor balance for all accounts in %s', (scenario) => {
  const month = stressPath(scenario).months[119]!
  expect(month.month).toBe('2036-07-01')
  const person = month.people[0]!
  const closing = {
    non_super: month.closingNonSuperBalanceNominal,
    super_accumulation: person.closingAccumulationSuperBalanceNominal,
    super_retirement: person.closingRetirementPhaseSuperBalanceNominal,
  }
  for (const environment of Object.keys(closing) as ReturnEnvironment[]) {
    const [yearOne, yearsTwoToTen] = datedNormalRates[environment]
    // §6.1.3: twelve initial monthly factors, then 108 factors at the
    // second rate. The recovery rate and normal simulation are not inputs.
    const expected = stressOpeningBalance * (1 + yearOne) ** 12 * (1 + yearsTwoToTen) ** 108
    expect(Math.abs(closing[environment] - expected) / expected, environment).toBeLessThanOrEqual(1e-9)
  }
})
