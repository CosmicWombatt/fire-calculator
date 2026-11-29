import {
  australianRuleRepository,
  type MedicareRuleSet,
  type ResidentIncomeTaxRuleSet,
  type RuleResolution,
} from '../rules/repository'
import { ProjectionRuleGapError } from '../rules/ruleGapError'
import type {
  DebtRecyclingBaselineStrategy,
  DebtRecyclingComparisonInput,
  DebtRecyclingComparisonResult,
  DebtRecyclingScenarioResult,
  DebtRecyclingWealthSnapshot,
  DebtRecyclingYearFlows,
  InvestmentOwnership,
  PlannedLoanSplit,
  StandaloneDebtRecyclingResult,
} from '../types/debtRecycling'
import type { ISODate, MortgageInput } from '../types/inputs'
import {
  applyGrossInvestmentMonth,
  applyInvestmentCashByPerson,
  calculateEmbeddedCgtTax,
  contributeToInvestment,
  emptyAttributedInvestmentState,
  sellAndRebuyInvestment,
  totalInvestmentState,
  ownershipShares,
  type AttributedInvestmentState,
} from './aggregateInvestmentCostBase'
import { calculateDebtMortgageMonth, calculateMortgageMonth } from './debt'
import {
  DEBT_BALANCE_EPSILON,
  hasMeaningfulDebt,
  isEffectivelyZeroDebt,
  normalizeDebtBalance,
  normalizeMortgageDebtState,
  recycleDebt,
  recycleDebtFromPool,
  reverseDebtRecycling,
} from './debtRecycling'
import { buildPlannedLoanSplits } from './debtRecyclingLoanSplits'
import {
  addCalendarMonths,
  calendarMonthsBetween,
  firstDayOfMonth,
  getProjectionStartMonth,
  lastDayOfMonth,
} from './dates'
import { toAsOfReal } from './money'
import {
  settleStandaloneStrategyTaxMonth,
  type StandaloneStrategyTaxState,
} from './standaloneStrategyTax'

export interface DebtRecyclingComparisonRuleResolver {
  resolveTax?(date: ISODate): RuleResolution<ResidentIncomeTaxRuleSet>
  resolveMedicare?(date: ISODate): RuleResolution<MedicareRuleSet>
}

interface DebtRecyclingSimulationOptions {
  recordYearlyFlows?: boolean
}

function realAtDate(input: DebtRecyclingComparisonInput, amount: number, date: ISODate): number {
  const monthsFromAsOf = calendarMonthsBetween(
    firstDayOfMonth(input.asOfDate),
    firstDayOfMonth(date),
  )
  return toAsOfReal(amount, monthsFromAsOf / 12, input.assumptions.inflation)
}

type DebtRecyclingMonthFlows = Omit<DebtRecyclingYearFlows, 'changeInEmbeddedCgt'>

const zeroMonthFlows: DebtRecyclingMonthFlows = {
  cashPutIn: 0,
  investmentReturnBeforeTax: 0,
  investmentIncomeTax: 0,
  deductibleInterestTaxBenefit: 0,
  interestCharged: 0,
  realisedCgt: 0,
  investmentPurchases: 0,
  deductibleInterest: 0,
  frankingCredits: 0,
}
const monthFlowKeys = Object.keys(zeroMonthFlows) as (keyof DebtRecyclingMonthFlows)[]

function createYearlyWealthLedger(input: DebtRecyclingComparisonInput) {
  let nominal = { ...zeroMonthFlows }
  let real = { ...zeroMonthFlows }
  let openingEmbeddedCgtNominal = 0
  let openingEmbeddedCgtReal = 0

  return {
    recordMonth(month: ISODate, flows: DebtRecyclingMonthFlows) {
      const todayDollarFactor = realAtDate(input, 1, month)
      for (const key of monthFlowKeys) {
        nominal[key] += flows[key]
        real[key] += flows[key] * todayDollarFactor
      }
    },
    closePeriod(snapshot: DebtRecyclingWealthSnapshot) {
      const embeddedCgtNominal = snapshot.embeddedCgtTaxNominal!
      const factor = realAtDate(input, 1, snapshot.date)
      const embeddedCgtReal = embeddedCgtNominal * factor
      snapshot.flowsNominal = {
        ...nominal,
        changeInEmbeddedCgt: openingEmbeddedCgtNominal - embeddedCgtNominal,
      }
      snapshot.flowsReal = {
        ...real,
        changeInEmbeddedCgt: openingEmbeddedCgtReal - embeddedCgtReal,
      }
      snapshot.cashOffsetReal = (snapshot.cashOffsetNominal ?? snapshot.recyclingPoolNominal!) * factor
      snapshot.investmentMarketValueReal = snapshot.investmentMarketValueNominal! * factor
      snapshot.embeddedCgtTaxReal = embeddedCgtReal
      snapshot.privateDebtReal = (snapshot.privateDebtNominal ?? snapshot.mortgageDebtNominal!) * factor
      snapshot.deductibleDebtReal = (snapshot.deductibleDebtNominal ?? 0) * factor
      snapshot.todayDollarFactorAtPeriodEnd = factor
      nominal = { ...zeroMonthFlows }
      real = { ...zeroMonthFlows }
      openingEmbeddedCgtNominal = embeddedCgtNominal
      openingEmbeddedCgtReal = embeddedCgtReal
    },
  }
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
): {
  baselinePayoffDate: ISODate
  comparisonDate: ISODate
  monthsUntilPayoff: number
  comparisonMonths: number
} {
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

  const maxPayoffMonths = 1_200
  const nonAmortisingMessage = 'scheduled monthly repayment does not amortise the mortgage'
  do {
    if (monthsUntilPayoff === maxPayoffMonths) {
      throw new RangeError(nonAmortisingMessage)
    }
    const month = calculateMortgageMonth(baselineMortgage, principal, 0)
    if (month.closingPrincipalBalance >= principal) {
      throw new RangeError(nonAmortisingMessage)
    }
    principal = month.closingPrincipalBalance
    monthsUntilPayoff += 1
  } while (hasMeaningfulDebt(principal))

  const projectionStart = getProjectionStartMonth(asOfDate)
  const comparisonMonths = Math.ceil(monthsUntilPayoff / 12) * 12
  return {
    baselinePayoffDate: addCalendarMonths(
      projectionStart,
      monthsUntilPayoff - 1,
    ),
    comparisonDate: addCalendarMonths(projectionStart, comparisonMonths),
    monthsUntilPayoff,
    comparisonMonths,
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
  const expectedPeople = input.relationshipStatus === 'single' ? 1 : 2
  if (input.people.length !== expectedPeople) {
    throw new RangeError(`${input.relationshipStatus} households require ${expectedPeople === 1 ? 'one person' : 'two people'}`)
  }
  const expectedReturn = input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax
  if (!Number.isFinite(expectedReturn) || expectedReturn <= -1) {
    throw new RangeError('expected return must be finite and greater than -100%')
  }
  for (const [name, value] of [
    ['incomeReturnShare', input.assumptions.incomeReturnShare],
    ['frankingCreditRate', input.assumptions.frankingCreditRate],
  ] as const) {
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new RangeError(`${name} must be finite and between 0% and 100%`)
    }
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
  if (taxResolution.status === 'missing') {
    throw new ProjectionRuleGapError('tax', transactionDate)
  }
  if (medicareResolution.status === 'missing') {
    throw new ProjectionRuleGapError('medicare', transactionDate)
  }
  return {
    taxRules: taxResolution.value,
    medicareRules: medicareResolution.value,
  }
}

type PersonAmounts = Readonly<Record<string, number>>

function addPersonAmounts(...values: readonly PersonAmounts[]): PersonAmounts {
  const result: Record<string, number> = {}
  for (const value of values) {
    for (const [personId, amount] of Object.entries(value)) {
      result[personId] = (result[personId] ?? 0) + amount
    }
  }
  return result
}

function allocateByOwnership(
  amount: number,
  ownership: InvestmentOwnership,
): PersonAmounts {
  return Object.fromEntries(
    Object.entries(ownershipShares(ownership)).map(([personId, share]) => [
      personId,
      amount * share,
    ]),
  )
}

function subtractPersonAmounts(
  first: PersonAmounts,
  second: PersonAmounts,
): PersonAmounts {
  const personIds = new Set([...Object.keys(first), ...Object.keys(second)])
  return Object.fromEntries(
    [...personIds].map((personId) => [
      personId,
      (first[personId] ?? 0) - (second[personId] ?? 0),
    ]),
  )
}

/** Pays a §16 capital withdrawal without changing any loan or sale state. */
export function debitDebtRecycleStrategyCash(
  debitNominal: number,
  recyclingPool: number,
  directInvestments: AttributedInvestmentState,
  recycledHoldings: readonly AttributedInvestmentState[],
): {
  recyclingPool: number
  directInvestments: AttributedInvestmentState
  recycledHoldings: readonly AttributedInvestmentState[]
} {
  requireNonNegativeFinite(debitNominal, 'debitNominal')
  requireNonNegativeFinite(recyclingPool, 'recyclingPool')
  const poolDebit = Math.min(debitNominal, recyclingPool)
  const remainder = debitNominal - poolDebit
  const directValue = totalInvestmentState(directInvestments).marketValueNominal
  const recycledValue = recycledHoldings.reduce(
    (sum, holding) => sum + totalInvestmentState(holding).marketValueNominal,
    0,
  )
  if (remainder > directValue + recycledValue) {
    throw new RangeError('Strategy holdings cannot cover negative strategy cash')
  }
  const directDebit = Math.min(remainder, directValue)
  const recycledDebit = remainder - directDebit
  const withdraw = (
    holding: AttributedInvestmentState,
    debit: number,
    totalValue: number,
  ): AttributedInvestmentState => {
    if (debit === 0) return holding
    return applyInvestmentCashByPerson(holding, Object.fromEntries(
      Object.entries(holding).map(([personId, investment]) => [
        personId,
        -investment.marketValueNominal * (debit / totalValue),
      ]),
    ))
  }
  return {
    recyclingPool: recyclingPool - poolDebit,
    directInvestments: withdraw(directInvestments, directDebit, directValue),
    recycledHoldings: recycledHoldings.map((holding) =>
      withdraw(holding, recycledDebit, recycledValue)),
  }
}

export function simulateBaselineScenario(
  input: DebtRecyclingComparisonInput,
  strategy: DebtRecyclingBaselineStrategy,
  comparisonDate: ISODate,
  monthsToSimulate: number,
  rules: DebtRecyclingComparisonRuleResolver,
  options: DebtRecyclingSimulationOptions = {},
): DebtRecyclingScenarioResult {
  const mortgage = mortgageWithoutConfiguredOffset(input.mortgage)
  let mortgageDebt = input.mortgage.currentPrincipalBalance
  let cashOffset =
    strategy === 'offset' ? input.mortgage.currentOffsetBalance : 0
  let investmentState: AttributedInvestmentState =
    emptyAttributedInvestmentState(input.ownership)
  let mortgagePayoffDate: ISODate | undefined
  let cumulativeRealisedGainNominal = 0
  let cumulativeRealisedCgtTaxNominal = 0
  let cumulativeInvestmentCashIncomeNominal = 0
  let cumulativeInvestmentFrankingCreditsNominal = 0
  let cumulativeInvestmentIncomeTaxNominal = 0
  let cumulativeInvestmentCapitalGrowthNominal = 0
  let totalInvestmentContributionsNominal = 0
  let investmentPurchasesThisMonth = 0
  const projectionStart = getProjectionStartMonth(input.asOfDate)
  const wealthSnapshots: DebtRecyclingWealthSnapshot[] = []
  const wealthLedger = options.recordYearlyFlows === false ? undefined : createYearlyWealthLedger(input)
  let strategyTaxState: StandaloneStrategyTaxState | undefined

  const contributeInvestment = (amount: number) => {
    if (amount <= 0) return
    investmentState = contributeToInvestment(investmentState, amount, input.ownership)
    totalInvestmentContributionsNominal += amount
    investmentPurchasesThisMonth += amount
  }
  const releaseOffsetAboveUsefulCap = () => {
    if (strategy !== 'offset') return
    const excess = Math.max(0, cashOffset - mortgageDebt)
    if (excess <= 0) return
    cashOffset -= excess
    contributeInvestment(excess)
  }

  if (strategy === 'direct_invest' && input.mortgage.currentOffsetBalance > 0) {
    contributeInvestment(input.mortgage.currentOffsetBalance)
  }
  releaseOffsetAboveUsefulCap()

  const captureSnapshot = (date: ISODate, anniversary: boolean) => {
    const investment = totalInvestmentState(investmentState)
    const embeddedCgt = calculateEmbeddedCgtTax(
      investmentState,
      input.people,
      { ...resolveInvestmentTaxRules(date, rules), relationshipStatus: input.relationshipStatus },
    ).cgtTaxNominal
    const afterTaxWealth = cashOffset + investment.marketValueNominal - mortgageDebt - embeddedCgt
    const snapshot: DebtRecyclingWealthSnapshot = {
      date,
      afterTaxWealthNominal: afterTaxWealth,
      afterTaxWealthReal: realAtDate(input, afterTaxWealth, date),
      cashOffsetNominal: cashOffset,
      investmentMarketValueNominal: investment.marketValueNominal,
      aggregateInvestmentCostBaseNominal:
        investment.aggregateCostBaseNominal,
      embeddedCgtTaxNominal: embeddedCgt,
      mortgageDebtNominal: mortgageDebt,
    }
    if (anniversary) wealthLedger?.closePeriod(snapshot)
    wealthSnapshots.push(snapshot)
  }

  captureSnapshot(projectionStart, false)

  for (let index = 0; index < monthsToSimulate; index += 1) {
    const month = addCalendarMonths(projectionStart, index)
    investmentPurchasesThisMonth = 0
    let investmentContribution = 0
    let repaymentCash = 0
    let interestCharged = 0

    if (mortgageDebt > 0) {
      if (strategy === 'offset') {
        cashOffset += input.monthlyExcessCash
        releaseOffsetAboveUsefulCap()
      } else {
        investmentContribution = input.monthlyExcessCash
      }
    } else {
      repaymentCash = input.mortgage.scheduledMonthlyRepaymentExcludingFees
      investmentContribution = input.monthlyExcessCash + repaymentCash
    }

    if (investmentContribution > 0) {
      contributeInvestment(investmentContribution)
    }

    if (mortgageDebt > 0) {
      const mortgageMonth = calculateMortgageMonth(
        mortgage,
        mortgageDebt,
        cashOffset,
      )
      repaymentCash = mortgageMonth.cashRepaymentExcludingFees
      interestCharged = mortgageMonth.interest
      mortgageDebt = normalizeDebtBalance(mortgageMonth.closingPrincipalBalance)
      if (mortgageDebt === 0) {
        mortgagePayoffDate = month
        const unusedScheduledRepayment = Math.max(
          0,
          input.mortgage.scheduledMonthlyRepaymentExcludingFees -
            mortgageMonth.cashRepaymentExcludingFees,
        )
        if (unusedScheduledRepayment > 0) {
          contributeInvestment(unusedScheduledRepayment)
          repaymentCash += unusedScheduledRepayment
        }
      }
      releaseOffsetAboveUsefulCap()
    }

    const investmentMonth = applyGrossInvestmentMonth(
      investmentState,
      input.assumptions,
    )
    investmentState = investmentMonth.state
    const resolved = resolveInvestmentTaxRules(month, rules)
    const settlement = settleStandaloneStrategyTaxMonth({
      month,
      people: input.people,
      relationshipStatus: input.relationshipStatus,
      grossedUpInvestmentIncomeByPersonNominal: addPersonAmounts(
        investmentMonth.cashIncomeByPersonNominal,
        investmentMonth.frankingCreditsByPersonNominal,
      ),
      frankingCreditsByPersonNominal:
        investmentMonth.frankingCreditsByPersonNominal,
      deductibleInterestByPersonNominal: {},
      previousState: strategyTaxState,
      taxRules: resolved.taxRules,
      medicareRules: resolved.medicareRules,
    })
    strategyTaxState = settlement.state
    cumulativeInvestmentCashIncomeNominal += investmentMonth.cashIncomeNominal
    cumulativeInvestmentFrankingCreditsNominal +=
      investmentMonth.frankingCreditsNominal
    cumulativeInvestmentIncomeTaxNominal +=
      settlement.investmentIncomeTaxNominal
    cumulativeInvestmentCapitalGrowthNominal +=
      investmentMonth.capitalGrowthNominal
    const investmentCashByPerson = subtractPersonAmounts(
      investmentMonth.cashIncomeByPersonNominal,
      settlement.investmentIncomeTaxByPersonNominal,
    )
    const cashWithNoHolding = Object.entries(investmentCashByPerson).reduce(
      (sum, [personId, cash]) =>
        investmentState[personId] === undefined ? sum + cash : sum,
      0,
    )
    const investmentValue = totalInvestmentState(investmentState).marketValueNominal
    if (cashWithNoHolding !== 0 && investmentValue === 0) {
      throw new RangeError('No direct holdings to fund household strategy cash')
    }
    investmentState = applyInvestmentCashByPerson(
      investmentState,
      Object.fromEntries(Object.entries(investmentState).map(([personId, holding]) => [
        personId,
        (investmentCashByPerson[personId] ?? 0) +
          (cashWithNoHolding === 0
            ? 0
            : cashWithNoHolding * (holding.marketValueNominal / investmentValue)),
      ])),
    )

    wealthLedger?.recordMonth(month, {
      cashPutIn: input.monthlyExcessCash + repaymentCash,
      investmentReturnBeforeTax: investmentMonth.cashIncomeNominal + investmentMonth.capitalGrowthNominal,
      investmentIncomeTax: -settlement.investmentIncomeTaxNominal,
      deductibleInterestTaxBenefit: 0,
      interestCharged: -interestCharged,
      realisedCgt: 0,
      investmentPurchases: investmentPurchasesThisMonth,
      deductibleInterest: 0,
      frankingCredits: investmentMonth.frankingCreditsNominal,
    })
    if ((index + 1) % 12 === 0) {
      const checkpointDate = addCalendarMonths(projectionStart, index + 1)
      captureSnapshot(checkpointDate, true)
    }

  }

  if (mortgagePayoffDate === undefined) {
    throw new RangeError('scenario mortgage did not repay by comparison date')
  }
  const investment = totalInvestmentState(investmentState)
  const terminalEmbeddedCgtTaxNominal = calculateEmbeddedCgtTax(
    investmentState,
    input.people,
    { ...resolveInvestmentTaxRules(comparisonDate, rules), relationshipStatus: input.relationshipStatus },
  ).cgtTaxNominal
  const afterTaxStrategyWealthNominal =
    cashOffset +
    investment.marketValueNominal -
    mortgageDebt -
    terminalEmbeddedCgtTaxNominal
  const realAtComparison = (amount: number) => realAtDate(input, amount, comparisonDate)

  return {
    strategy,
    comparisonDate,
    mortgagePayoffDate,
    monthsSimulated: monthsToSimulate,
    cashOffsetNominal: cashOffset,
    cashOffsetReal: realAtComparison(cashOffset),
    investmentMarketValueNominal: investment.marketValueNominal,
    investmentMarketValueReal: realAtComparison(investment.marketValueNominal),
    aggregateInvestmentCostBaseNominal:
      investment.aggregateCostBaseNominal,
    aggregateInvestmentCostBaseReal: realAtComparison(
      investment.aggregateCostBaseNominal,
    ),
    terminalEmbeddedCgtTaxNominal,
    terminalEmbeddedCgtTaxReal: realAtComparison(
      terminalEmbeddedCgtTaxNominal,
    ),
    cumulativeRealisedGainNominal,
    cumulativeRealisedCgtTaxNominal,
    cumulativeInvestmentCashIncomeNominal,
    cumulativeInvestmentFrankingCreditsNominal,
    cumulativeInvestmentIncomeTaxNominal,
    cumulativeInvestmentCapitalGrowthNominal,
    mortgageDebtNominal: mortgageDebt,
    mortgageDebtReal: realAtComparison(mortgageDebt),
    afterTaxStrategyWealthNominal,
    afterTaxStrategyWealthReal: realAtComparison(afterTaxStrategyWealthNominal),
    totalExternalExcessCashNominal:
      input.monthlyExcessCash * monthsToSimulate,
    totalInvestmentContributionsNominal,
    wealthSnapshots,
  }
}

interface LadderHoldingState {
  splitId: string
  rungNominal: number
  acquisitionMonth: ISODate
  investmentState: AttributedInvestmentState
  linkedDeductiblePrincipalNominal: number
}

interface PlannedLoanSplitState extends PlannedLoanSplit {
  remainingPrincipalNominal: number
  purpose: 'private' | 'deductible'
}

function mergeInvestmentStates(
  first: AttributedInvestmentState,
  second: AttributedInvestmentState,
): AttributedInvestmentState {
  const merged: Record<string, { marketValueNominal: number; aggregateCostBaseNominal: number }> = {}
  for (const state of [first, second]) {
    for (const [personId, value] of Object.entries(state)) {
      const current = merged[personId] ?? { marketValueNominal: 0, aggregateCostBaseNominal: 0 }
      merged[personId] = {
        marketValueNominal: current.marketValueNominal + value.marketValueNominal,
        aggregateCostBaseNominal: current.aggregateCostBaseNominal + value.aggregateCostBaseNominal,
      }
    }
  }
  return merged
}

export function simulateDebtRecycleScenario(
  input: DebtRecyclingComparisonInput,
  comparisonDate: ISODate,
  monthsToSimulate: number,
  rules: DebtRecyclingComparisonRuleResolver,
  options: DebtRecyclingSimulationOptions = {},
): StandaloneDebtRecyclingResult {
  const mortgage = mortgageWithoutConfiguredOffset(input.mortgage)
  const trancheStrategy = input.recyclingTrancheStrategy
  const projectionStart = getProjectionStartMonth(input.asOfDate)
  let debtState = {
    privateDebt: input.mortgage.currentPrincipalBalance,
    deductibleDebt: 0,
    offset: input.mortgage.currentOffsetBalance,
  }
  let recyclingPool = input.mortgage.currentOffsetBalance
  let directInvestments = emptyAttributedInvestmentState(input.ownership)
  let recycledInvestments = emptyAttributedInvestmentState(input.debtRecyclingOwnership)
  const plannedLoanSplits = buildPlannedLoanSplits(
    input.mortgage.currentPrincipalBalance,
    trancheStrategy,
  )
  let plannedLoanSplitStates: PlannedLoanSplitState[] = plannedLoanSplits.map(
    (split) => ({
      ...split,
      remainingPrincipalNominal: split.openingNominal,
      purpose: 'private',
    }),
  )
  let currentLadderHoldings: LadderHoldingState[] = []
  let activeInvestmentLoanSplits = 0
  let maximumInvestmentLoanSplits = 0
  let mortgagePayoffDate: ISODate | undefined
  let cumulativeGrossMortgageInterestNominal = 0
  let cumulativeDeductibleInterestNominal = 0
  let cumulativeDeductibleInterestReal = 0
  let cumulativeDeductibleInterestTaxBenefitNominal = 0
  let cumulativeDeductibleInterestTaxBenefitReal = 0
  let cumulativeRealisedGainNominal = 0
  let cumulativeRealisedCgtTaxNominal = 0
  let totalRecycledNominal = 0
  let totalRecycledReal = 0
  let totalInvestmentContributionsNominal = 0
  let investmentPurchasesThisMonth = 0
  let realisedCgtThisMonth = 0
  let ladderRolloverCount = 0
  let cumulativeInvestmentCashIncomeNominal = 0
  let cumulativeInvestmentFrankingCreditsNominal = 0
  let cumulativeInvestmentIncomeTaxNominal = 0
  let cumulativeNetOrdinaryStrategyTaxNominal = 0
  let cumulativeInvestmentCapitalGrowthNominal = 0
  const recyclingEvents: StandaloneDebtRecyclingResult['recyclingEvents'] = []
  const wealthSnapshots: DebtRecyclingWealthSnapshot[] = []
  const wealthLedger = options.recordYearlyFlows === false ? undefined : createYearlyWealthLedger(input)
  const strategyTaxCheckpoints: StandaloneDebtRecyclingResult['strategyTaxCheckpoints'] = []
  let strategyTaxState: StandaloneStrategyTaxState | undefined

  const recordPurchase = (amount: number) => {
    totalInvestmentContributionsNominal += amount
    investmentPurchasesThisMonth += amount
  }
  const contributeDirect = (amount: number) => {
    if (amount <= 0) return
    directInvestments = contributeToInvestment(directInvestments, amount, input.ownership)
    recordPurchase(amount)
  }
  const recordRecycle = (
    month: ISODate,
    target: number,
    before: typeof debtState,
    poolBefore: number,
    plannedSplit: PlannedLoanSplitState,
  ) => {
    const activeInvestmentLoanSplitsBefore = activeInvestmentLoanSplits
    activeInvestmentLoanSplits += 1
    maximumInvestmentLoanSplits = Math.max(
      maximumInvestmentLoanSplits,
      activeInvestmentLoanSplits,
    )
    totalRecycledNominal += target
    totalRecycledReal += realAtDate(input, target, month)
    recyclingEvents.push({
      date: month,
      eventType: 'recycle',
      targetTrancheNominal: target,
      recycledAmountNominal: target,
      privateDebtBeforeNominal: before.privateDebt,
      privateDebtAfterNominal: debtState.privateDebt,
      deductibleDebtBeforeNominal: before.deductibleDebt,
      deductibleDebtAfterNominal: debtState.deductibleDebt,
      recyclingPoolBeforeNominal: poolBefore,
      recyclingPoolAfterNominal: recyclingPool,
      grossDebtBeforeNominal: before.privateDebt + before.deductibleDebt,
      grossDebtAfterNominal: debtState.privateDebt + debtState.deductibleDebt,
      nextLadderTargetNominal:
        trancheStrategy.type === 'ladder' && hasMeaningfulDebt(debtState.privateDebt)
          ? nextPrivateSteppedSplit()?.openingNominal
          : undefined,
      activeInvestmentLoanSplitsBefore,
      activeInvestmentLoanSplitsAfter: activeInvestmentLoanSplits,
      plannedSplitId: plannedSplit.splitId,
      activeStandardRungsAfterNominal: activeStandardRungsNominal(),
    })
  }
  const activeStandardRungsNominal = () => plannedLoanSplitStates
    .filter((split) => split.standardRungNominal !== undefined && split.purpose === 'deductible')
    .map((split) => split.standardRungNominal!)
    .sort((left, right) => right - left)
  const nextPrivateSteppedSplit = () => plannedLoanSplitStates.find(
    (split) => split.purpose === 'private' &&
      hasMeaningfulDebt(split.remainingPrincipalNominal) &&
      split.standardRungNominal !== undefined,
  ) ?? plannedLoanSplitStates.find(
    (split) => split.purpose === 'private' &&
      hasMeaningfulDebt(split.remainingPrincipalNominal) &&
      split.isFinalResidual,
  )
  const ladderInvestmentState = () => currentLadderHoldings.reduce(
    (combined, holding) => mergeInvestmentStates(combined, holding.investmentState),
    emptyAttributedInvestmentState(input.debtRecyclingOwnership),
  )
  const releaseLadderHoldings = () => {
    for (const holding of currentLadderHoldings) {
      recycledInvestments = mergeInvestmentStates(recycledInvestments, holding.investmentState)
    }
    currentLadderHoldings = []
  }
  const attemptLadderCarry = (
    month: ISODate,
    targetSplit: PlannedLoanSplitState,
  ): boolean => {
    if (
      trancheStrategy.type !== 'ladder' ||
      targetSplit.standardRungNominal === undefined
    ) return false
    const requiredSplits = plannedLoanSplitStates.filter(
      (split) => split.standardRungNominal !== undefined &&
        split.standardRungNominal < targetSplit.standardRungNominal! &&
        split.purpose === 'deductible',
    )
    const allLowerSplits = plannedLoanSplitStates.filter(
      (split) => split.standardRungNominal !== undefined &&
        split.standardRungNominal < targetSplit.standardRungNominal!,
    )
    if (
      requiredSplits.length === 0 ||
      requiredSplits.length !== allLowerSplits.length
    ) return false
    const requiredHoldings = requiredSplits.map((split) =>
      currentLadderHoldings.find((holding) => holding.splitId === split.splitId),
    )
    if (
      requiredHoldings.some((holding) => holding === undefined) ||
      requiredHoldings.some(
        (holding) => calendarMonthsBetween(holding!.acquisitionMonth, month) <= 12,
      )
    ) return false

    const sales = sellAndRebuyInvestment(
      requiredHoldings.map((holding) => holding!.investmentState),
      input.people,
      { ...resolveInvestmentTaxRules(month, rules), relationshipStatus: input.relationshipStatus },
    )
    const selected = requiredHoldings.map((holding, index) => {
      const requiredHolding = holding!
      const sale = sales[index]!
      const proceeds = totalInvestmentState(sale.state).marketValueNominal
      return {
        holding: requiredHolding,
        sale,
        proceeds,
        holdingMonths: calendarMonthsBetween(requiredHolding.acquisitionMonth, month),
      }
    })
    const selectedProceeds = selected.reduce((sum, item) => sum + item.proceeds, 0)
    const linkedPrincipalSum = selected.reduce(
      (sum, item) => sum + item.holding.linkedDeductiblePrincipalNominal,
      0,
    )
    // Split balances and aggregate debt amortise separately, so their sums can
    // differ by floating-point residue when all deductible splits are sold.
    const selectedLinkedPrincipal = isEffectivelyZeroDebt(
      linkedPrincipalSum - debtState.deductibleDebt,
    ) ? Math.min(linkedPrincipalSum, debtState.deductibleDebt) : linkedPrincipalSum
    const restoredDebt = reverseDebtRecycling(debtState, selectedLinkedPrincipal)
    const target = Math.min(
      targetSplit.remainingPrincipalNominal,
      restoredDebt.privateDebt,
    )
    if (recyclingPool + selectedProceeds < target) return false

    const selectedHoldings = new Set(selected.map((item) => item.holding))
    const before = { ...debtState }
    const poolBefore = recyclingPool
    const marketValueBeforeSale = selected.reduce((sum, item) => sum + totalInvestmentState(item.holding.investmentState).marketValueNominal, 0)
    const costBaseBeforeSale = selected.reduce((sum, item) => sum + totalInvestmentState(item.holding.investmentState).aggregateCostBaseNominal, 0)
    const realisedGain = selected.reduce((sum, item) => sum + item.sale.realisedGainNominal, 0)
    const realisedTax = selected.reduce((sum, item) => sum + item.sale.cgtTaxNominal, 0)
    currentLadderHoldings = currentLadderHoldings.filter((holding) => !selectedHoldings.has(holding))
    plannedLoanSplitStates = plannedLoanSplitStates.map((split) => {
      if (requiredSplits.some((required) => required.splitId === split.splitId)) {
        return { ...split, purpose: 'private' }
      }
      if (split.splitId === targetSplit.splitId) {
        return { ...split, purpose: 'deductible' }
      }
      return split
    })
    debtState = recycleDebt(restoredDebt, target).debtState
    recyclingPool = recyclingPool + selectedProceeds - target
    currentLadderHoldings.push({
      splitId: targetSplit.splitId,
      rungNominal: targetSplit.openingNominal,
      acquisitionMonth: month,
      investmentState: contributeToInvestment(emptyAttributedInvestmentState(input.debtRecyclingOwnership), target, input.debtRecyclingOwnership),
      linkedDeductiblePrincipalNominal: target,
    })
    cumulativeRealisedGainNominal += realisedGain
    cumulativeRealisedCgtTaxNominal += realisedTax
    realisedCgtThisMonth += realisedTax
    ladderRolloverCount += 1
    const activeInvestmentLoanSplitsBefore = activeInvestmentLoanSplits
    activeInvestmentLoanSplits += 1 - selected.length
    maximumInvestmentLoanSplits = Math.max(
      maximumInvestmentLoanSplits,
      activeInvestmentLoanSplits,
    )
    const newlyRecycled = target - selectedLinkedPrincipal
    totalRecycledNominal += newlyRecycled
    totalRecycledReal += realAtDate(input, newlyRecycled, month)
    recordPurchase(target)
    recyclingEvents.push({
      date: month,
      eventType: 'ladder_rollover',
      oldRungNominal: selected.reduce((sum, item) => sum + item.holding.rungNominal, 0),
      soldHoldingCount: selected.length,
      soldRungsNominal: selected.map((item) => item.holding.rungNominal),
      nextTargetNominal: targetSplit.openingNominal,
      holdingMonths: Math.min(...selected.map((item) => item.holdingMonths)),
      marketValueBeforeSaleNominal: marketValueBeforeSale,
      costBaseBeforeSaleNominal: costBaseBeforeSale,
      realisedCgtTaxNominal: realisedTax,
      afterTaxSaleProceedsNominal: selectedProceeds,
      recyclingPoolContributionNominal: Math.max(0, target - selectedProceeds),
      linkedDeductiblePrincipalBeforeNominal: selectedLinkedPrincipal,
      targetTrancheNominal: target,
      recycledAmountNominal: newlyRecycled,
      privateDebtBeforeNominal: before.privateDebt,
      privateDebtAfterNominal: debtState.privateDebt,
      deductibleDebtBeforeNominal: before.deductibleDebt,
      deductibleDebtAfterNominal: debtState.deductibleDebt,
      recyclingPoolBeforeNominal: poolBefore,
      recyclingPoolAfterNominal: recyclingPool,
      grossDebtBeforeNominal: before.privateDebt + before.deductibleDebt,
      grossDebtAfterNominal: debtState.privateDebt + debtState.deductibleDebt,
      nextLadderTargetNominal: hasMeaningfulDebt(debtState.privateDebt)
        ? nextPrivateSteppedSplit()?.openingNominal
        : undefined,
      activeInvestmentLoanSplitsBefore,
      activeInvestmentLoanSplitsAfter: activeInvestmentLoanSplits,
      plannedSplitId: targetSplit.splitId,
      activeStandardRungsAfterNominal: activeStandardRungsNominal(),
    })
    if (!hasMeaningfulDebt(debtState.privateDebt)) releaseLadderHoldings()
    return true
  }
  const activateSteppedSplit = (
    month: ISODate,
    split: PlannedLoanSplitState,
  ): boolean => {
    const target = Math.min(split.remainingPrincipalNominal, debtState.privateDebt)
    if (recyclingPool < target) return false
    const before = { ...debtState }
    const poolBefore = recyclingPool
    const transition = recycleDebtFromPool(
      { ...debtState, offset: recyclingPool },
      recyclingPool,
      target,
    )
    debtState = transition.debtState
    recyclingPool -= target
    recordPurchase(target)
    plannedLoanSplitStates = plannedLoanSplitStates.map((item) =>
      item.splitId === split.splitId
        ? { ...item, purpose: 'deductible' }
        : item,
    )
    currentLadderHoldings.push({
      splitId: split.splitId,
      rungNominal: split.openingNominal,
      acquisitionMonth: month,
      investmentState: contributeToInvestment(
        emptyAttributedInvestmentState(input.debtRecyclingOwnership),
        target,
        input.debtRecyclingOwnership,
      ),
      linkedDeductiblePrincipalNominal: target,
    })
    recordRecycle(month, target, before, poolBefore, split)
    if (!hasMeaningfulDebt(debtState.privateDebt)) releaseLadderHoldings()
    return true
  }
  const runFixedRecycles = (month: ISODate) => {
    let count = 0
    while (hasMeaningfulDebt(debtState.privateDebt)) {
      const nextSplit = plannedLoanSplitStates.find(
        (split) => split.purpose === 'private' &&
          hasMeaningfulDebt(split.remainingPrincipalNominal),
      )
      if (nextSplit === undefined) break
      const target = Math.min(nextSplit.remainingPrincipalNominal, debtState.privateDebt)
      if (recyclingPool < target) break
      const before = { ...debtState }
      const poolBefore = recyclingPool
      const transition = recycleDebtFromPool(
        { ...debtState, offset: recyclingPool },
        recyclingPool,
        target,
      )
      debtState = transition.debtState
      recyclingPool -= target
      nextSplit.purpose = 'deductible'
      recordPurchase(target)
      recycledInvestments = contributeToInvestment(
        recycledInvestments,
        target,
        input.debtRecyclingOwnership,
      )
      recordRecycle(month, target, before, poolBefore, nextSplit)
      count += 1
      if (count > 100_000) throw new RangeError('too many recycling events in one month')
    }
  }
  const runSteppedRecycles = (month: ISODate) => {
    let count = 0
    while (hasMeaningfulDebt(debtState.privateDebt)) {
      const nextSplit = nextPrivateSteppedSplit()
      if (nextSplit === undefined) break
      if (activateSteppedSplit(month, nextSplit)) {
        count += 1
      } else if (
        nextSplit.standardRungNominal !== undefined &&
        attemptLadderCarry(month, nextSplit)
      ) {
        count += 1
      } else {
        break
      }
      if (count > 100_000) throw new RangeError('too many recycling events in one month')
    }
  }
  const runOrdinaryRecycles = (month: ISODate) => {
    if (trancheStrategy.type === 'fixed') runFixedRecycles(month)
    else runSteppedRecycles(month)
  }

  // Opening allocatable offset cash is strategy capital and can recycle before
  // first-month interest or investment returns.
  runOrdinaryRecycles(projectionStart)
  if (!hasMeaningfulDebt(debtState.privateDebt) && recyclingPool > 0) {
    contributeDirect(recyclingPool)
    recyclingPool = 0
  }

  const captureSnapshot = (date: ISODate, anniversary: boolean) => {
    const allInvestments = mergeInvestmentStates(
      mergeInvestmentStates(directInvestments, recycledInvestments),
      ladderInvestmentState(),
    )
    const investment = totalInvestmentState(allInvestments)
    const embeddedCgt = calculateEmbeddedCgtTax(
      allInvestments,
      input.people,
      { ...resolveInvestmentTaxRules(date, rules), relationshipStatus: input.relationshipStatus },
    ).cgtTaxNominal
    const grossDebt = debtState.privateDebt + debtState.deductibleDebt
    const afterTaxWealth = recyclingPool + investment.marketValueNominal - grossDebt - embeddedCgt
    const snapshot: DebtRecyclingWealthSnapshot = {
      date,
      afterTaxWealthNominal: afterTaxWealth,
      afterTaxWealthReal: realAtDate(input, afterTaxWealth, date),
      privateDebtNominal: debtState.privateDebt,
      deductibleDebtNominal: debtState.deductibleDebt,
      recyclingPoolNominal: recyclingPool,
      investmentMarketValueNominal: investment.marketValueNominal,
      aggregateInvestmentCostBaseNominal:
        investment.aggregateCostBaseNominal,
      embeddedCgtTaxNominal: embeddedCgt,
      activeLadderRungNominal: currentLadderHoldings.at(-1)?.rungNominal,
      activeLadderHoldingCount: currentLadderHoldings.length,
      nextLadderTargetNominal: trancheStrategy.type === 'ladder' && hasMeaningfulDebt(debtState.privateDebt)
        ? nextPrivateSteppedSplit()?.openingNominal
        : undefined,
    }
    if (anniversary) wealthLedger?.closePeriod(snapshot)
    wealthSnapshots.push(snapshot)
  }

  captureSnapshot(projectionStart, false)

  for (let index = 0; index < monthsToSimulate; index += 1) {
    const month = addCalendarMonths(projectionStart, index)
    investmentPurchasesThisMonth = 0
    realisedCgtThisMonth = 0
    let repaymentCash = 0
    let interestCharged = 0
    const openingGrossDebt = debtState.privateDebt + debtState.deductibleDebt
    if (!hasMeaningfulDebt(openingGrossDebt)) {
      repaymentCash = input.mortgage.scheduledMonthlyRepaymentExcludingFees
      contributeDirect(input.monthlyExcessCash + repaymentCash)
    } else if (!hasMeaningfulDebt(debtState.privateDebt)) {
      contributeDirect(input.monthlyExcessCash)
    } else {
      recyclingPool += input.monthlyExcessCash
    }

    runOrdinaryRecycles(month)

    if (!hasMeaningfulDebt(debtState.privateDebt) && recyclingPool > 0) {
      contributeDirect(recyclingPool)
      recyclingPool = 0
    }

    let deductibleInterestThisMonth = 0
    const grossDebtBeforePayment = debtState.privateDebt + debtState.deductibleDebt
    if (hasMeaningfulDebt(grossDebtBeforePayment)) {
      const privateBeforePayment = debtState.privateDebt
      const deductibleBeforePayment = debtState.deductibleDebt
      const mortgageMonth = calculateDebtMortgageMonth(mortgage, { ...debtState, offset: recyclingPool })
      repaymentCash = mortgageMonth.cashRepaymentExcludingFees
      interestCharged = mortgageMonth.interest
      cumulativeGrossMortgageInterestNominal += mortgageMonth.interest
      cumulativeDeductibleInterestNominal += mortgageMonth.deductibleInterest
      cumulativeDeductibleInterestReal += realAtDate(input, mortgageMonth.deductibleInterest, month)
      deductibleInterestThisMonth = mortgageMonth.deductibleInterest
      debtState = normalizeMortgageDebtState(mortgageMonth.closingDebtState)
      recyclingPool = debtState.offset
      plannedLoanSplitStates = plannedLoanSplitStates.map((split) => {
        const purposeBalance = split.purpose === 'private'
          ? privateBeforePayment
          : deductibleBeforePayment
        const purposePrincipalPaid = split.purpose === 'private'
          ? mortgageMonth.privatePrincipalPaid
          : mortgageMonth.deductiblePrincipalPaid
        return {
          ...split,
          remainingPrincipalNominal: hasMeaningfulDebt(purposeBalance)
            ? normalizeDebtBalance(Math.max(
                0,
                split.remainingPrincipalNominal -
                  purposePrincipalPaid * (split.remainingPrincipalNominal / purposeBalance),
              ))
            : split.remainingPrincipalNominal,
        }
      })
      currentLadderHoldings = currentLadderHoldings.map((holding) => ({
        ...holding,
        linkedDeductiblePrincipalNominal:
          plannedLoanSplitStates.find((split) => split.splitId === holding.splitId)
            ?.remainingPrincipalNominal ?? holding.linkedDeductiblePrincipalNominal,
      }))
      if (
        mortgageMonth.isRepaid ||
        isEffectivelyZeroDebt(debtState.privateDebt + debtState.deductibleDebt)
      ) {
        debtState = { ...debtState, privateDebt: 0, deductibleDebt: 0 }
        mortgagePayoffDate = month
        const unusedScheduledRepayment = Math.max(0, input.mortgage.scheduledMonthlyRepaymentExcludingFees - mortgageMonth.cashRepaymentExcludingFees)
        contributeDirect(unusedScheduledRepayment)
        repaymentCash += unusedScheduledRepayment
      }
      if (!hasMeaningfulDebt(debtState.privateDebt)) {
        if (currentLadderHoldings.length > 0) releaseLadderHoldings()
        if (recyclingPool > 0) {
          contributeDirect(recyclingPool)
          recyclingPool = 0
        }
      }
    }

    let investmentReturnBeforeTax = 0
    let frankingCredits = 0
    const applyMonth = (state: AttributedInvestmentState) => {
      const result = applyGrossInvestmentMonth(state, input.assumptions)
      cumulativeInvestmentCashIncomeNominal += result.cashIncomeNominal
      cumulativeInvestmentFrankingCreditsNominal += result.frankingCreditsNominal
      cumulativeInvestmentCapitalGrowthNominal += result.capitalGrowthNominal
      investmentReturnBeforeTax += result.cashIncomeNominal + result.capitalGrowthNominal
      frankingCredits += result.frankingCreditsNominal
      return result
    }
    const directMonth = applyMonth(directInvestments)
    directInvestments = directMonth.state
    const recycledMonth = applyMonth(recycledInvestments)
    recycledInvestments = recycledMonth.state
    const ladderMonths = currentLadderHoldings.map((holding) => ({
      holding,
      month: applyMonth(holding.investmentState),
    }))
    currentLadderHoldings = ladderMonths.map(({ holding, month: holdingMonth }) => ({
      ...holding,
      investmentState: holdingMonth.state,
    }))
    const recycledCashByPerson = addPersonAmounts(
      recycledMonth.cashIncomeByPersonNominal,
      ...ladderMonths.map(({ month: holdingMonth }) =>
        holdingMonth.cashIncomeByPersonNominal),
    )
    const recycledFrankingByPerson = addPersonAmounts(
      recycledMonth.frankingCreditsByPersonNominal,
      ...ladderMonths.map(({ month: holdingMonth }) =>
        holdingMonth.frankingCreditsByPersonNominal),
    )
    const totalCashByPerson = addPersonAmounts(
      directMonth.cashIncomeByPersonNominal,
      recycledCashByPerson,
    )
    const totalFrankingByPerson = addPersonAmounts(
      directMonth.frankingCreditsByPersonNominal,
      recycledFrankingByPerson,
    )
    const totalGrossedUpIncomeByPerson = addPersonAmounts(
      totalCashByPerson,
      totalFrankingByPerson,
    )
    const directGrossedUpIncomeByPerson = addPersonAmounts(
      directMonth.cashIncomeByPersonNominal,
      directMonth.frankingCreditsByPersonNominal,
    )
    const resolved = resolveInvestmentTaxRules(month, rules)
    const settlement = settleStandaloneStrategyTaxMonth({
      month,
      people: input.people,
      relationshipStatus: input.relationshipStatus,
      grossedUpInvestmentIncomeByPersonNominal:
        totalGrossedUpIncomeByPerson,
      frankingCreditsByPersonNominal: totalFrankingByPerson,
      deductibleInterestByPersonNominal: allocateByOwnership(
        deductibleInterestThisMonth,
        input.debtRecyclingOwnership,
      ),
      previousState: strategyTaxState,
      taxRules: resolved.taxRules,
      medicareRules: resolved.medicareRules,
    })
    strategyTaxState = settlement.state
    cumulativeInvestmentIncomeTaxNominal +=
      settlement.investmentIncomeTaxNominal
    cumulativeDeductibleInterestTaxBenefitNominal +=
      settlement.deductibleInterestTaxBenefitNominal
    cumulativeDeductibleInterestTaxBenefitReal += realAtDate(
      input,
      settlement.deductibleInterestTaxBenefitNominal,
      month,
    )
    cumulativeNetOrdinaryStrategyTaxNominal +=
      settlement.netOrdinaryStrategyTaxNominal

    const directInvestmentTaxByPerson = Object.fromEntries(
      input.people.map((person) => {
        const personId = person.personId
        const totalGrossedUp = totalGrossedUpIncomeByPerson[personId] ?? 0
        const directShare = totalGrossedUp === 0
          ? 0
          : (directGrossedUpIncomeByPerson[personId] ?? 0) / totalGrossedUp
        return [
          personId,
          (settlement.investmentIncomeTaxByPersonNominal[personId] ?? 0) *
            directShare,
        ]
      }),
    )
    const recycledInvestmentTaxByPerson = subtractPersonAmounts(
      settlement.investmentIncomeTaxByPersonNominal,
      directInvestmentTaxByPerson,
    )
    directInvestments = applyInvestmentCashByPerson(
      directInvestments,
      subtractPersonAmounts(
        directMonth.cashIncomeByPersonNominal,
        directInvestmentTaxByPerson,
      ),
    )
    const recycledAfterTaxCashByPerson = subtractPersonAmounts(
      recycledCashByPerson,
      recycledInvestmentTaxByPerson,
    )

    const generatedCash =
      Object.values(recycledAfterTaxCashByPerson).reduce(
        (sum, amount) => sum + amount,
        0,
      ) + settlement.deductibleInterestTaxBenefitNominal
    if (generatedCash > 0) {
      if (hasMeaningfulDebt(debtState.privateDebt)) {
        recyclingPool += generatedCash
        runOrdinaryRecycles(month)
      } else contributeDirect(generatedCash)
      if (!hasMeaningfulDebt(debtState.privateDebt) && recyclingPool > 0) {
        contributeDirect(recyclingPool)
        recyclingPool = 0
      }
    } else if (generatedCash < 0) {
      const debited = debitDebtRecycleStrategyCash(
        -generatedCash,
        recyclingPool,
        directInvestments,
        [
          recycledInvestments,
          ...currentLadderHoldings.map((holding) => holding.investmentState),
        ],
      )
      recyclingPool = debited.recyclingPool
      directInvestments = debited.directInvestments
      recycledInvestments = debited.recycledHoldings[0]!
      currentLadderHoldings = currentLadderHoldings.map((holding, index) => ({
        ...holding,
        investmentState: debited.recycledHoldings[index + 1]!,
      }))
    }
    debtState = { ...debtState, offset: recyclingPool }
    if (
      strategyTaxState !== undefined &&
      (month.slice(5, 7) === '06' || index === monthsToSimulate - 1)
    ) {
      strategyTaxCheckpoints.push({
        financialYearEnding: strategyTaxState.financialYearEnding,
        throughMonth: month,
        debtRecycledInvestmentMarketValueNominal: totalInvestmentState(
          mergeInvestmentStates(
            recycledInvestments,
            ladderInvestmentState(),
          ),
        ).marketValueNominal,
        byPerson: Object.fromEntries(
          Object.entries(strategyTaxState.byPerson).map(
            ([personId, person]) => [personId, { ...person }],
          ),
        ),
      })
    }
    const closingGrossDebt = debtState.privateDebt + debtState.deductibleDebt
    if (
      !Number.isFinite(closingGrossDebt) ||
      closingGrossDebt < -DEBT_BALANCE_EPSILON
    ) {
      throw new RangeError('invalid closing gross debt')
    }
    wealthLedger?.recordMonth(month, {
      cashPutIn: input.monthlyExcessCash + repaymentCash,
      investmentReturnBeforeTax,
      investmentIncomeTax: -settlement.investmentIncomeTaxNominal,
      deductibleInterestTaxBenefit: settlement.deductibleInterestTaxBenefitNominal,
      interestCharged: -interestCharged,
      realisedCgt: -realisedCgtThisMonth,
      investmentPurchases: investmentPurchasesThisMonth,
      deductibleInterest: deductibleInterestThisMonth,
      frankingCredits,
    })
    if ((index + 1) % 12 === 0) {
      const checkpointDate = addCalendarMonths(projectionStart, index + 1)
      captureSnapshot(checkpointDate, true)
    }
  }

  if (mortgagePayoffDate === undefined) throw new RangeError(`debt-recycling mortgage did not repay by comparison date (${debtState.privateDebt} private, ${debtState.deductibleDebt} deductible)`)
  const allInvestments = mergeInvestmentStates(
    mergeInvestmentStates(directInvestments, recycledInvestments),
    ladderInvestmentState(),
  )
  const investment = totalInvestmentState(allInvestments)
  const terminalEmbeddedCgtTaxNominal = calculateEmbeddedCgtTax(
    allInvestments,
    input.people,
    { ...resolveInvestmentTaxRules(comparisonDate, rules), relationshipStatus: input.relationshipStatus },
  ).cgtTaxNominal
  const grossMortgageDebtNominal = debtState.privateDebt + debtState.deductibleDebt
  const cashOffsetNominal = recyclingPool
  const afterTaxStrategyWealthNominal = cashOffsetNominal + investment.marketValueNominal - grossMortgageDebtNominal - terminalEmbeddedCgtTaxNominal
  const realAtComparison = (amount: number) => realAtDate(input, amount, comparisonDate)
  const eventGaps = recyclingEvents.slice(1).map((event, index) => calendarMonthsBetween(recyclingEvents[index]!.date, event.date))
  return {
    strategy: 'debt_recycle', comparisonDate, mortgagePayoffDate, monthsSimulated: monthsToSimulate,
    cashOffsetNominal, cashOffsetReal: realAtComparison(cashOffsetNominal),
    commonStartingOffsetNominal: input.mortgage.currentOffsetBalance,
    remainingRecyclingPoolNominal: recyclingPool,
    investmentMarketValueNominal: investment.marketValueNominal,
    investmentMarketValueReal: realAtComparison(investment.marketValueNominal),
    aggregateInvestmentCostBaseNominal: investment.aggregateCostBaseNominal,
    aggregateInvestmentCostBaseReal: realAtComparison(investment.aggregateCostBaseNominal),
    terminalEmbeddedCgtTaxNominal, terminalEmbeddedCgtTaxReal: realAtComparison(terminalEmbeddedCgtTaxNominal),
    cumulativeRealisedGainNominal, cumulativeRealisedCgtTaxNominal,
    cumulativeInvestmentCashIncomeNominal, cumulativeInvestmentFrankingCreditsNominal,
    cumulativeInvestmentIncomeTaxNominal, cumulativeNetOrdinaryStrategyTaxNominal,
    cumulativeInvestmentCapitalGrowthNominal,
    strategyTaxCheckpoints,
    grossMortgageDebtNominal, grossMortgageDebtReal: realAtComparison(grossMortgageDebtNominal),
    privateDebtNominal: debtState.privateDebt, privateDebtReal: realAtComparison(debtState.privateDebt),
    deductibleDebtNominal: debtState.deductibleDebt, deductibleDebtReal: realAtComparison(debtState.deductibleDebt),
    cumulativeGrossMortgageInterestNominal, cumulativeDeductibleInterestNominal,
    cumulativeDeductibleInterestReal, cumulativeDeductibleInterestTaxBenefitNominal,
    cumulativeDeductibleInterestTaxBenefitReal, totalRecycledNominal, totalRecycledReal,
    recyclingEventCount: recyclingEvents.length,
    firstRecyclingDate: recyclingEvents[0]?.date, lastRecyclingDate: recyclingEvents.at(-1)?.date,
    averageMonthsBetweenRecyclingEvents: eventGaps.length === 0 ? null : eventGaps.reduce((sum, gap) => sum + gap, 0) / eventGaps.length,
    recyclingEvents,
    directOwnership: input.ownership,
    debtRecyclingOwnership: input.debtRecyclingOwnership,
    trancheStrategy,
    ladderRolloverCount,
    plannedLoanSplits,
    loanSplitsRequired: plannedLoanSplits.length,
    maximumInvestmentLoanSplits,
    mortgageDebtNominal: grossMortgageDebtNominal, mortgageDebtReal: realAtComparison(grossMortgageDebtNominal),
    afterTaxStrategyWealthNominal, afterTaxStrategyWealthReal: realAtComparison(afterTaxStrategyWealthNominal),
    totalExternalExcessCashNominal: input.monthlyExcessCash * monthsToSimulate,
    totalInvestmentContributionsNominal,
    wealthSnapshots,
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
    baselineMortgagePayoffDate: baseline.baselinePayoffDate,
    offset: simulateBaselineScenario(
      input,
      'offset',
      baseline.comparisonDate,
      baseline.comparisonMonths,
      rules,
    ),
    directInvest: simulateBaselineScenario(
      input,
      'direct_invest',
      baseline.comparisonDate,
      baseline.comparisonMonths,
      rules,
    ),
    debtRecycle: simulateDebtRecycleScenario(
      input,
      baseline.comparisonDate,
      baseline.comparisonMonths,
      rules,
    ),
  }
}
