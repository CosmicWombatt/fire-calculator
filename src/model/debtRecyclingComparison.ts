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
  InvestmentOwnership,
  StandaloneDebtRecyclingResult,
} from '../types/debtRecycling'
import type { ISODate, MortgageInput } from '../types/inputs'
import {
  applyInvestmentMonth,
  calculateEmbeddedCgtTax,
  contributeToInvestment,
  emptyAttributedInvestmentState,
  sellAndRebuyInvestment,
  totalInvestmentState,
  ownershipShares,
  type AttributedInvestmentState,
} from './aggregateInvestmentCostBase'
import { calculateDebtMortgageMonth, calculateMortgageMonth } from './debt'
import { recycleDebtFromPool } from './debtRecycling'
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
import { calculateMedicareLevy } from '../tax/calculateMedicareLevy'
import { calculateResidentIncomeTax } from '../tax/calculateIncomeTax'
import { currentRecyclingTarget } from './recyclingTrancheStrategy'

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
  const ownerIds = (ownership: InvestmentOwnership): string[] =>
    ownership.type === 'person'
      ? [ownership.personId]
      : [ownership.personAId, ownership.personBId]
  const owners = [
    ...ownerIds(input.ownership),
    ...ownerIds(input.debtRecyclingOwnership),
  ]
  if (owners.some((personId) => !ids.has(personId))) {
    throw new RangeError('investment owner must identify an input person')
  }
  if (
    input.relationshipStatus === 'single' &&
    (input.people.length !== 1 ||
      input.ownership.type !== 'person' ||
      input.debtRecyclingOwnership.type !== 'person')
  ) {
    throw new RangeError('single-person ownership must be 100% that person')
  }
  if (
    input.recyclingTrancheStrategy.type === 'fixed' &&
    ![25_000, 50_000, 100_000, 200_000].includes(
      input.recyclingTrancheStrategy.trancheNominal,
    )
  ) {
    throw new RangeError('unsupported fixed recycling tranche')
  }
}

function resolveTaxByPerson(
  input: DebtRecyclingComparisonInput,
  month: ISODate,
  rules: DebtRecyclingComparisonRuleResolver,
): Readonly<Record<string, MarginalInvestmentTaxRate>> {
  const resolved = resolveInvestmentTaxRules(month, rules)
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
        resolved.taxRules,
        resolved.medicareRules,
      ),
    ]),
  )
}

function resolveInvestmentTaxRules(
  month: ISODate,
  rules: DebtRecyclingComparisonRuleResolver,
): { taxRules: ResidentIncomeTaxRuleSet; medicareRules: MedicareRuleSet } {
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
  return {
    taxRules: taxResolution.value,
    medicareRules: medicareResolution.value,
  }
}

export function calculateMonthlyDeductibleInterestTaxBenefit(
  people: readonly { personId: string; taxableNonInvestmentIncome: number }[],
  relationshipStatus: 'single' | 'couple',
  ownership: InvestmentOwnership,
  monthlyDeductibleInterest: number,
  taxRules: ResidentIncomeTaxRuleSet,
  medicareRules: MedicareRuleSet,
): number {
  requireNonNegativeFinite(
    monthlyDeductibleInterest,
    'monthlyDeductibleInterest',
  )
  if (monthlyDeductibleInterest === 0) return 0
  const shares = ownershipShares(ownership)
  const householdIncome = people.reduce(
    (sum, person) => sum + person.taxableNonInvestmentIncome,
    0,
  )

  return people.reduce((totalBenefit, person) => {
    const annualDeduction =
      monthlyDeductibleInterest * 12 * (shares[person.personId] ?? 0)
    if (annualDeduction === 0) return totalBenefit
    const incomeAfterDeduction = Math.max(
      0,
      person.taxableNonInvestmentIncome - annualDeduction,
    )
    const householdIncomeAfterDeduction = Math.max(
      0,
      householdIncome - annualDeduction,
    )
    const baseMedicare = calculateMedicareLevy(
      person.taxableNonInvestmentIncome,
      { relationshipStatus, householdTaxableIncome: householdIncome },
      medicareRules,
    )
    const deductedMedicare = calculateMedicareLevy(
      incomeAfterDeduction,
      {
        relationshipStatus,
        householdTaxableIncome: householdIncomeAfterDeduction,
      },
      medicareRules,
    )
    const taxWithoutDeduction = calculateResidentIncomeTax(
      person.taxableNonInvestmentIncome,
      taxRules,
      // Standalone inputs expose only baseline taxable income, not its labour
      // component. Preserve the shared helper's default full-income labour
      // context until the specification supplies a separate split.
      { medicareLevy: baseMedicare },
    ).totalTax
    const taxWithDeduction = calculateResidentIncomeTax(
      incomeAfterDeduction,
      taxRules,
      { medicareLevy: deductedMedicare },
    ).totalTax
    return (
      totalBenefit +
      Math.max(0, taxWithoutDeduction - taxWithDeduction) / 12
    )
  }, 0)
}

function isAnnualTaxPoint(month: ISODate): boolean {
  return month.slice(5, 7) === '06'
}

export function simulateBaselineScenario(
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

export function simulateDebtRecycleScenario(
  input: DebtRecyclingComparisonInput,
  comparisonDate: ISODate,
  monthsToSimulate: number,
  rules: DebtRecyclingComparisonRuleResolver,
): StandaloneDebtRecyclingResult {
  const mortgage = mortgageWithoutConfiguredOffset(input.mortgage)
  const ownership = input.debtRecyclingOwnership
  const trancheStrategy = input.recyclingTrancheStrategy
  const decomposition = decomposeInvestmentReturn(
    input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    input.assumptions.incomeReturnShare,
    input.assumptions.frankingCreditRate,
  )
  const commonStartingOffset = input.mortgage.currentOffsetBalance
  let recyclingPool = 0
  let debtState = {
    privateDebt: input.mortgage.currentPrincipalBalance,
    deductibleDebt: 0,
    offset: commonStartingOffset,
  }
  let investmentState: AttributedInvestmentState =
    emptyAttributedInvestmentState(ownership)
  let mortgagePayoffDate: ISODate | undefined
  let cumulativeGrossMortgageInterestNominal = 0
  let cumulativeDeductibleInterestNominal = 0
  let cumulativeDeductibleInterestTaxBenefitNominal = 0
  let cumulativeRealisedGainNominal = 0
  let cumulativeRealisedCgtTaxNominal = 0
  let totalRecycledNominal = 0
  let totalInvestmentContributionsNominal = 0
  const recyclingEvents: StandaloneDebtRecyclingResult['recyclingEvents'] = []
  const projectionStart = getProjectionStartMonth(input.asOfDate)

  const contribute = (amount: number): void => {
    if (amount <= 0) return
    investmentState = contributeToInvestment(
      investmentState,
      amount,
      ownership,
    )
    totalInvestmentContributionsNominal += amount
  }

  for (let index = 0; index < monthsToSimulate; index += 1) {
    const month = addCalendarMonths(projectionStart, index)
    const openingGrossDebt = debtState.privateDebt + debtState.deductibleDebt

    if (openingGrossDebt === 0) {
      contribute(
        input.monthlyExcessCash +
          input.mortgage.scheduledMonthlyRepaymentExcludingFees,
      )
    } else if (debtState.privateDebt === 0) {
      contribute(input.monthlyExcessCash)
    } else {
      recyclingPool += input.monthlyExcessCash
    }

    let sameMonthEventCount = 0
    while (debtState.privateDebt > 0) {
      const target = currentRecyclingTarget(
        trancheStrategy,
        recyclingEvents.length,
        debtState.privateDebt,
      )
      if (target === null || recyclingPool < target) break
      const before = { ...debtState }
      const poolBefore = recyclingPool
      debtState = {
        ...debtState,
        offset: commonStartingOffset + recyclingPool,
      }
      const transition = recycleDebtFromPool(
        debtState,
        recyclingPool,
        target,
      )
      debtState = transition.debtState
      recyclingPool -= target
      contribute(transition.investmentAmount)
      totalRecycledNominal += target
      recyclingEvents.push({
        date: month,
        targetTrancheNominal: target,
        recycledAmountNominal: target,
        privateDebtBeforeNominal: before.privateDebt,
        privateDebtAfterNominal: debtState.privateDebt,
        deductibleDebtBeforeNominal: before.deductibleDebt,
        deductibleDebtAfterNominal: debtState.deductibleDebt,
        recyclingPoolBeforeNominal: poolBefore,
        recyclingPoolAfterNominal: recyclingPool,
      })
      sameMonthEventCount += 1
      if (sameMonthEventCount > 100_000) {
        throw new RangeError('too many recycling events in one month')
      }
    }

    if (debtState.privateDebt === 0 && recyclingPool > 0) {
      contribute(recyclingPool)
      recyclingPool = 0
    }

    const grossDebtBeforePayment =
      debtState.privateDebt + debtState.deductibleDebt
    let deductibleInterestThisMonth = 0
    if (grossDebtBeforePayment > 0) {
      debtState = {
        ...debtState,
        offset: commonStartingOffset + recyclingPool,
      }
      const mortgageMonth = calculateDebtMortgageMonth(mortgage, debtState)
      cumulativeGrossMortgageInterestNominal += mortgageMonth.interest
      cumulativeDeductibleInterestNominal +=
        mortgageMonth.deductibleInterest
      deductibleInterestThisMonth = mortgageMonth.deductibleInterest
      debtState = mortgageMonth.closingDebtState
      if (mortgageMonth.isRepaid) mortgagePayoffDate = month
    }

    if (debtState.privateDebt === 0 && recyclingPool > 0) {
      contribute(recyclingPool)
      recyclingPool = 0
      debtState = { ...debtState, offset: commonStartingOffset }
    }

    const taxByPerson = resolveTaxByPerson(input, month, rules)
    // A negative decomposed "income" component is an investment loss rather
    // than distributable strategy cash. Keep it in the portfolio so a
    // negative-return breakeven trial cannot create a negative cash pool.
    const routeInvestmentIncomeToPool =
      debtState.privateDebt > 0 && decomposition.incomeReturnRate >= 0
    const investmentMonth = applyInvestmentMonth(
      investmentState,
      decomposition,
      input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
      input.assumptions.inflation,
      taxByPerson,
      !routeInvestmentIncomeToPool,
    )
    investmentState = investmentMonth.state
    if (routeInvestmentIncomeToPool) {
      recyclingPool += investmentMonth.afterTaxIncomeReinvestedNominal
      debtState = {
        ...debtState,
        offset: commonStartingOffset + recyclingPool,
      }
    }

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

    if (deductibleInterestThisMonth > 0) {
      const taxRules = resolveInvestmentTaxRules(month, rules)
      const taxBenefit = calculateMonthlyDeductibleInterestTaxBenefit(
        input.people,
        input.relationshipStatus,
        ownership,
        deductibleInterestThisMonth,
        taxRules.taxRules,
        taxRules.medicareRules,
      )
      cumulativeDeductibleInterestTaxBenefitNominal += taxBenefit
      if (debtState.privateDebt > 0) {
        recyclingPool += taxBenefit
        debtState = {
          ...debtState,
          offset: commonStartingOffset + recyclingPool,
        }
      } else {
        contribute(taxBenefit)
      }
    }

    const closingGrossDebt =
      debtState.privateDebt + debtState.deductibleDebt
    if (!Number.isFinite(closingGrossDebt) || closingGrossDebt < 0) {
      throw new RangeError('invalid closing gross debt')
    }
  }

  if (mortgagePayoffDate === undefined) {
    throw new RangeError('debt-recycling mortgage did not repay by comparison date')
  }
  const finalTaxByPerson = resolveTaxByPerson(input, comparisonDate, rules)
  const investment = totalInvestmentState(investmentState)
  const terminalEmbeddedCgtTaxNominal = calculateEmbeddedCgtTax(
    investmentState,
    finalTaxByPerson,
  ).cgtTaxNominal
  const grossMortgageDebtNominal =
    debtState.privateDebt + debtState.deductibleDebt
  const cashOffsetNominal = commonStartingOffset + recyclingPool
  const afterTaxStrategyWealthNominal =
    cashOffsetNominal +
    investment.marketValueNominal -
    grossMortgageDebtNominal -
    terminalEmbeddedCgtTaxNominal
  const yearsFromAsOf =
    calendarMonthsBetween(
      firstDayOfMonth(input.asOfDate),
      firstDayOfMonth(comparisonDate),
    ) / 12
  const eventGaps = recyclingEvents.slice(1).map((event, index) =>
    calendarMonthsBetween(recyclingEvents[index]!.date, event.date),
  )

  return {
    strategy: 'debt_recycle',
    comparisonDate,
    mortgagePayoffDate,
    monthsSimulated: monthsToSimulate,
    cashOffsetNominal,
    commonStartingOffsetNominal: commonStartingOffset,
    remainingRecyclingPoolNominal: recyclingPool,
    investmentMarketValueNominal: investment.marketValueNominal,
    aggregateInvestmentCostBaseNominal:
      investment.aggregateCostBaseNominal,
    terminalEmbeddedCgtTaxNominal,
    cumulativeRealisedGainNominal,
    cumulativeRealisedCgtTaxNominal,
    grossMortgageDebtNominal,
    privateDebtNominal: debtState.privateDebt,
    deductibleDebtNominal: debtState.deductibleDebt,
    cumulativeGrossMortgageInterestNominal,
    cumulativeDeductibleInterestNominal,
    cumulativeDeductibleInterestTaxBenefitNominal,
    totalRecycledNominal,
    recyclingEventCount: recyclingEvents.length,
    firstRecyclingDate: recyclingEvents[0]?.date,
    lastRecyclingDate: recyclingEvents.at(-1)?.date,
    averageMonthsBetweenRecyclingEvents:
      eventGaps.length === 0
        ? null
        : eventGaps.reduce((sum, gap) => sum + gap, 0) / eventGaps.length,
    recyclingEvents,
    ownership,
    realisationStrategy: input.realisationStrategy,
    trancheStrategy,
    mortgageDebtNominal: grossMortgageDebtNominal,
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
    offset: simulateBaselineScenario(
      input,
      'offset',
      baseline.comparisonDate,
      baseline.monthsUntilPayoff,
      rules,
    ),
    directInvest: simulateBaselineScenario(
      input,
      'direct_invest',
      baseline.comparisonDate,
      baseline.monthsUntilPayoff,
      rules,
    ),
    debtRecycle: simulateDebtRecycleScenario(
      input,
      baseline.comparisonDate,
      baseline.monthsUntilPayoff,
      rules,
    ),
  }
}
