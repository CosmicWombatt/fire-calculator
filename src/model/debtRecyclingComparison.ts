import {
  australianRuleRepository,
  type MedicareRuleSet,
  type ResidentIncomeTaxRuleSet,
  type RuleResolution,
} from '../rules/repository'
import type {
  DebtRecyclingBaselineStrategy,
  DebtRecyclingComparisonInput,
  DebtRecyclingComparisonResult,
  DebtRecyclingScenarioResult,
} from '../types/debtRecycling'
import type { ISODate, MortgageInput } from '../types/inputs'
import {
  applyInvestmentMonth,
  calculateEmbeddedCgtTax,
  contributeToInvestment,
  emptyAttributedInvestmentState,
  sellAndRebuyInvestment,
  totalInvestmentState,
  type AttributedInvestmentState,
} from './aggregateInvestmentCostBase'
import { calculateMortgageMonth } from './debt'
import {
  addCalendarMonths,
  calendarMonthsBetween,
  firstDayOfMonth,
  getProjectionStartMonth,
  lastDayOfMonth,
} from './dates'
import {
  calculateMarginalInvestmentTaxRate,
  decomposeInvestmentReturn,
  type MarginalInvestmentTaxRate,
} from './investmentTax'
import { toAsOfReal } from './money'

export interface DebtRecyclingComparisonRuleResolver {
  resolveTax?(date: ISODate): RuleResolution<ResidentIncomeTaxRuleSet>
  resolveMedicare?(date: ISODate): RuleResolution<MedicareRuleSet>
}

function requireNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and not negative`)
  }
}

function mortgageWithoutConfiguredOffset(mortgage: MortgageInput): MortgageInput {
  return { ...mortgage, minimumRingfencedOffsetBalance: 0 }
}

export function calculateBaselineMortgagePayoff(
  mortgage: MortgageInput,
  asOfDate: ISODate,
): { comparisonDate: ISODate; monthsUntilPayoff: number } {
  if (
    !Number.isFinite(mortgage.annualInterestRate) ||
    mortgage.annualInterestRate < 0
  ) {
    throw new RangeError('annualInterestRate must be finite and not negative')
  }
  const baselineMortgage = mortgageWithoutConfiguredOffset(mortgage)
  let principal = mortgage.currentPrincipalBalance
  let monthsUntilPayoff = 0

  if (principal <= 0) {
    throw new RangeError('current mortgage balance must be greater than zero')
  }

  while (principal > 0) {
    const month = calculateMortgageMonth(baselineMortgage, principal, 0)
    if (month.principalPaid <= 0) {
      throw new RangeError(
        'scheduled monthly repayment does not amortise the mortgage',
      )
    }
    principal = month.closingPrincipalBalance
    monthsUntilPayoff += 1
  }

  return {
    comparisonDate: addCalendarMonths(
      getProjectionStartMonth(asOfDate),
      monthsUntilPayoff - 1,
    ),
    monthsUntilPayoff,
  }
}

function validateInput(input: DebtRecyclingComparisonInput): void {
  requireNonNegativeFinite(input.monthlyExcessCash, 'monthlyExcessCash')
  requireNonNegativeFinite(
    input.mortgage.currentOffsetBalance,
    'currentOffsetBalance',
  )
  if (
    !Number.isFinite(input.assumptions.inflation) ||
    input.assumptions.inflation <= -1
  ) {
    throw new RangeError('inflation must be finite and greater than -1')
  }
  if (input.people.length === 0) {
    throw new RangeError('at least one person is required')
  }
  const ids = new Set<string>()
  for (const person of input.people) {
    if (person.personId.length === 0 || ids.has(person.personId)) {
      throw new RangeError('person ids must be non-empty and unique')
    }
    requireNonNegativeFinite(
      person.taxableNonInvestmentIncome,
      `${person.personId}.taxableNonInvestmentIncome`,
    )
    ids.add(person.personId)
  }
  const owners =
    input.ownership.type === 'person'
      ? [input.ownership.personId]
      : [input.ownership.personAId, input.ownership.personBId]
  if (owners.some((personId) => !ids.has(personId))) {
    throw new RangeError('investment owner must identify an input person')
  }
  if (
    input.relationshipStatus === 'single' &&
    (input.people.length !== 1 || input.ownership.type !== 'person')
  ) {
    throw new RangeError('single-person ownership must be 100% that person')
  }
}

function resolveTaxByPerson(
  input: DebtRecyclingComparisonInput,
  month: ISODate,
  rules: DebtRecyclingComparisonRuleResolver,
): Readonly<Record<string, MarginalInvestmentTaxRate>> {
  const transactionDate = lastDayOfMonth(month)
  const taxResolution = (
    rules.resolveTax ?? australianRuleRepository.resolveTax
  )(transactionDate)
  const medicareResolution = (
    rules.resolveMedicare ?? australianRuleRepository.resolveMedicare
  )(transactionDate)
  if (
    taxResolution.status === 'missing' ||
    medicareResolution.status === 'missing'
  ) {
    throw new RangeError(`Missing investment-tax rules for ${transactionDate}`)
  }
  const householdIncome = input.people.reduce(
    (sum, person) => sum + person.taxableNonInvestmentIncome,
    0,
  )
  return Object.fromEntries(
    input.people.map((person) => [
      person.personId,
      calculateMarginalInvestmentTaxRate(
        person.taxableNonInvestmentIncome,
        householdIncome,
        input.relationshipStatus,
        taxResolution.value,
        medicareResolution.value,
      ),
    ]),
  )
}

function isAnnualTaxPoint(month: ISODate): boolean {
  return month.slice(5, 7) === '06'
}

function simulateScenario(
  input: DebtRecyclingComparisonInput,
  strategy: DebtRecyclingBaselineStrategy,
  comparisonDate: ISODate,
  monthsToSimulate: number,
  rules: DebtRecyclingComparisonRuleResolver,
): DebtRecyclingScenarioResult {
  const mortgage = mortgageWithoutConfiguredOffset(input.mortgage)
  const decomposition = decomposeInvestmentReturn(
    input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    input.assumptions.incomeReturnShare,
    input.assumptions.frankingCreditRate,
  )
  let mortgageDebt = input.mortgage.currentPrincipalBalance
  let cashOffset = input.mortgage.currentOffsetBalance
  let investmentState: AttributedInvestmentState =
    emptyAttributedInvestmentState(input.ownership)
  let mortgagePayoffDate: ISODate | undefined
  let cumulativeRealisedGainNominal = 0
  let cumulativeRealisedCgtTaxNominal = 0
  let totalInvestmentContributionsNominal = 0
  const projectionStart = getProjectionStartMonth(input.asOfDate)

  for (let index = 0; index < monthsToSimulate; index += 1) {
    const month = addCalendarMonths(projectionStart, index)
    let investmentContribution = 0

    if (mortgageDebt > 0) {
      if (strategy === 'offset') {
        cashOffset += input.monthlyExcessCash
      } else {
        investmentContribution = input.monthlyExcessCash
      }
    } else {
      investmentContribution =
        input.monthlyExcessCash +
        input.mortgage.scheduledMonthlyRepaymentExcludingFees
    }

    if (investmentContribution > 0) {
      investmentState = contributeToInvestment(
        investmentState,
        investmentContribution,
        input.ownership,
      )
      totalInvestmentContributionsNominal += investmentContribution
    }

    if (mortgageDebt > 0) {
      const mortgageMonth = calculateMortgageMonth(
        mortgage,
        mortgageDebt,
        cashOffset,
      )
      mortgageDebt = mortgageMonth.closingPrincipalBalance
      if (mortgageDebt === 0) mortgagePayoffDate = month
    }

    const taxByPerson = resolveTaxByPerson(input, month, rules)
    investmentState = applyInvestmentMonth(
      investmentState,
      decomposition,
      input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
      input.assumptions.inflation,
      taxByPerson,
    ).state

    if (
      input.realisationStrategy === 'annual_sell_rebuy' &&
      isAnnualTaxPoint(month)
    ) {
      const realisation = sellAndRebuyInvestment(
        investmentState,
        taxByPerson,
      )
      investmentState = realisation.state
      cumulativeRealisedGainNominal += realisation.realisedGainNominal
      cumulativeRealisedCgtTaxNominal += realisation.cgtTaxNominal
    }
  }

  if (mortgagePayoffDate === undefined) {
    throw new RangeError('scenario mortgage did not repay by comparison date')
  }
  const finalTaxByPerson = resolveTaxByPerson(input, comparisonDate, rules)
  const investment = totalInvestmentState(investmentState)
  const terminalEmbeddedCgtTaxNominal = calculateEmbeddedCgtTax(
    investmentState,
    finalTaxByPerson,
  ).cgtTaxNominal
  const afterTaxStrategyWealthNominal =
    cashOffset +
    investment.marketValueNominal -
    mortgageDebt -
    terminalEmbeddedCgtTaxNominal
  const yearsFromAsOf =
    calendarMonthsBetween(
      firstDayOfMonth(input.asOfDate),
      firstDayOfMonth(comparisonDate),
    ) / 12

  return {
    strategy,
    comparisonDate,
    mortgagePayoffDate,
    monthsSimulated: monthsToSimulate,
    cashOffsetNominal: cashOffset,
    investmentMarketValueNominal: investment.marketValueNominal,
    aggregateInvestmentCostBaseNominal:
      investment.aggregateCostBaseNominal,
    terminalEmbeddedCgtTaxNominal,
    cumulativeRealisedGainNominal,
    cumulativeRealisedCgtTaxNominal,
    mortgageDebtNominal: mortgageDebt,
    afterTaxStrategyWealthNominal,
    afterTaxStrategyWealthReal: toAsOfReal(
      afterTaxStrategyWealthNominal,
      yearsFromAsOf,
      input.assumptions.inflation,
    ),
    totalExternalExcessCashNominal:
      input.monthlyExcessCash * monthsToSimulate,
    totalInvestmentContributionsNominal,
  }
}

export function calculateDebtRecyclingBaselineComparison(
  input: DebtRecyclingComparisonInput,
  rules: DebtRecyclingComparisonRuleResolver = australianRuleRepository,
): DebtRecyclingComparisonResult {
  validateInput(input)
  const baseline = calculateBaselineMortgagePayoff(
    input.mortgage,
    input.asOfDate,
  )

  return {
    comparisonDate: baseline.comparisonDate,
    baselineMortgagePayoffDate: baseline.comparisonDate,
    offset: simulateScenario(
      input,
      'offset',
      baseline.comparisonDate,
      baseline.monthsUntilPayoff,
      rules,
    ),
    directInvest: simulateScenario(
      input,
      'direct_invest',
      baseline.comparisonDate,
      baseline.monthsUntilPayoff,
      rules,
    ),
  }
}
