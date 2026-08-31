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
  DebtRecyclingWealthSnapshot,
  InvestmentOwnership,
  PlannedLoanSplit,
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
import {
  DEBT_BALANCE_EPSILON,
  hasMeaningfulDebt,
  isEffectivelyZeroDebt,
  normalizeDebtBalance,
  normalizeMortgageDebtState,
  recycleDebtFromPool,
} from './debtRecycling'
import { buildPlannedLoanSplits } from './debtRecyclingLoanSplits'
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

function resolveEmbeddedCgtTaxByPerson(
  input: DebtRecyclingComparisonInput,
  month: ISODate,
  rules: DebtRecyclingComparisonRuleResolver,
): Readonly<Record<string, MarginalInvestmentTaxRate>> {
  const resolved = resolveInvestmentTaxRules(month, rules)
  return Object.fromEntries(
    input.people.map((person) => [
      person.personId,
      calculateMarginalInvestmentTaxRate(
        0,
        0,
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
  let cashOffset =
    strategy === 'offset' ? input.mortgage.currentOffsetBalance : 0
  let investmentState: AttributedInvestmentState =
    emptyAttributedInvestmentState(input.ownership)
  let mortgagePayoffDate: ISODate | undefined
  let cumulativeRealisedGainNominal = 0
  let cumulativeRealisedCgtTaxNominal = 0
  let totalInvestmentContributionsNominal = 0
  const projectionStart = getProjectionStartMonth(input.asOfDate)
  const terminalYearsFromAsOf = monthsToSimulate / 12
  const wealthSnapshots: DebtRecyclingWealthSnapshot[] = []

  const contributeInvestment = (amount: number) => {
    if (amount <= 0) return
    investmentState = contributeToInvestment(investmentState, amount, input.ownership)
    totalInvestmentContributionsNominal += amount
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

  const captureSnapshot = (date: ISODate, elapsedMonths: number, taxDate: ISODate) => {
    const investment = totalInvestmentState(investmentState)
    const embeddedCgt = calculateEmbeddedCgtTax(
      investmentState,
      resolveEmbeddedCgtTaxByPerson(input, taxDate, rules),
    ).cgtTaxNominal
    const afterTaxWealth = cashOffset + investment.marketValueNominal - mortgageDebt - embeddedCgt
    wealthSnapshots.push({
      date,
      afterTaxWealthNominal: afterTaxWealth,
      afterTaxWealthReal: toAsOfReal(afterTaxWealth, elapsedMonths / 12, input.assumptions.inflation),
      cashOffsetNominal: cashOffset,
      investmentMarketValueNominal: investment.marketValueNominal,
      aggregateInvestmentCostBaseNominal:
        investment.aggregateCostBaseNominal,
      embeddedCgtTaxNominal: embeddedCgt,
      mortgageDebtNominal: mortgageDebt,
    })
  }

  captureSnapshot(input.asOfDate, 0, projectionStart)

  for (let index = 0; index < monthsToSimulate; index += 1) {
    const month = addCalendarMonths(projectionStart, index)
    let investmentContribution = 0

    if (mortgageDebt > 0) {
      if (strategy === 'offset') {
        cashOffset += input.monthlyExcessCash
        releaseOffsetAboveUsefulCap()
      } else {
        investmentContribution = input.monthlyExcessCash
      }
    } else {
      investmentContribution =
        input.monthlyExcessCash +
        input.mortgage.scheduledMonthlyRepaymentExcludingFees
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
      mortgageDebt = mortgageMonth.closingPrincipalBalance
      if (mortgageDebt === 0) {
        mortgagePayoffDate = month
        const unusedScheduledRepayment = Math.max(
          0,
          input.mortgage.scheduledMonthlyRepaymentExcludingFees -
            mortgageMonth.cashRepaymentExcludingFees,
        )
        if (unusedScheduledRepayment > 0) {
          contributeInvestment(unusedScheduledRepayment)
        }
      }
      releaseOffsetAboveUsefulCap()
    }

    const taxByPerson = resolveTaxByPerson(input, month, rules)
    investmentState = applyInvestmentMonth(
      investmentState,
      decomposition,
      input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
      input.assumptions.inflation,
      taxByPerson,
    ).state

    if ((index + 1) % 12 === 0 || index === monthsToSimulate - 1) {
      captureSnapshot(month, index + 1, month)
    }

  }

  if (mortgagePayoffDate === undefined) {
    throw new RangeError('scenario mortgage did not repay by comparison date')
  }
  const investment = totalInvestmentState(investmentState)
  const terminalEmbeddedCgtTaxNominal = calculateEmbeddedCgtTax(
    investmentState,
    resolveEmbeddedCgtTaxByPerson(input, comparisonDate, rules),
  ).cgtTaxNominal
  const afterTaxStrategyWealthNominal =
    cashOffset +
    investment.marketValueNominal -
    mortgageDebt -
    terminalEmbeddedCgtTaxNominal
  const realAtComparison = (amount: number) =>
    toAsOfReal(
      amount,
      terminalYearsFromAsOf,
      input.assumptions.inflation,
    )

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
): StandaloneDebtRecyclingResult {
  const mortgage = mortgageWithoutConfiguredOffset(input.mortgage)
  const trancheStrategy = input.recyclingTrancheStrategy
  const decomposition = decomposeInvestmentReturn(
    input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    input.assumptions.incomeReturnShare,
    input.assumptions.frankingCreditRate,
  )
  const projectionStart = getProjectionStartMonth(input.asOfDate)
  const terminalYearsFromAsOf = monthsToSimulate / 12
  const realAtMonth = (amount: number, month: ISODate) =>
    toAsOfReal(
      amount,
      calendarMonthsBetween(firstDayOfMonth(input.asOfDate), firstDayOfMonth(month)) / 12,
      input.assumptions.inflation,
    )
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
  let ladderRolloverCount = 0
  let cumulativeInvestmentCashIncomeNominal = 0
  let cumulativeInvestmentFrankingCreditsNominal = 0
  let cumulativeInvestmentIncomeTaxNominal = 0
  let cumulativeInvestmentCapitalGrowthNominal = 0
  const recyclingEvents: StandaloneDebtRecyclingResult['recyclingEvents'] = []
  const wealthSnapshots: DebtRecyclingWealthSnapshot[] = []

  const contributeDirect = (amount: number) => {
    if (amount <= 0) return
    directInvestments = contributeToInvestment(directInvestments, amount, input.ownership)
    totalInvestmentContributionsNominal += amount
  }
  const recordRecycle = (
    month: ISODate,
    target: number,
    before: typeof debtState,
    poolBefore: number,
    plannedSplit?: PlannedLoanSplitState,
  ) => {
    const activeInvestmentLoanSplitsBefore = activeInvestmentLoanSplits
    activeInvestmentLoanSplits += 1
    maximumInvestmentLoanSplits = Math.max(
      maximumInvestmentLoanSplits,
      activeInvestmentLoanSplits,
    )
    totalRecycledNominal += target
    totalRecycledReal += realAtMonth(target, month)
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
      plannedSplitId: plannedSplit?.splitId,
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

    const taxByPerson = resolveTaxByPerson(input, month, rules)
    const selected = requiredHoldings.map((holding) => {
      const requiredHolding = holding!
      const sale = sellAndRebuyInvestment(requiredHolding.investmentState, taxByPerson)
      const proceeds = totalInvestmentState(sale.state).marketValueNominal
      return {
        holding: requiredHolding,
        sale,
        proceeds,
        holdingMonths: calendarMonthsBetween(requiredHolding.acquisitionMonth, month),
      }
    })
    const selectedProceeds = selected.reduce((sum, item) => sum + item.proceeds, 0)
    const selectedLinkedPrincipal = selected.reduce(
      (sum, item) => sum + item.holding.linkedDeductiblePrincipalNominal,
      0,
    )
    const target = Math.min(
      targetSplit.remainingPrincipalNominal,
      debtState.privateDebt + selectedLinkedPrincipal,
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
    debtState = normalizeMortgageDebtState({
      ...debtState,
      privateDebt: debtState.privateDebt + selectedLinkedPrincipal - target,
      deductibleDebt: debtState.deductibleDebt - selectedLinkedPrincipal + target,
    })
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
    ladderRolloverCount += 1
    const activeInvestmentLoanSplitsBefore = activeInvestmentLoanSplits
    activeInvestmentLoanSplits += 1 - selected.length
    maximumInvestmentLoanSplits = Math.max(
      maximumInvestmentLoanSplits,
      activeInvestmentLoanSplits,
    )
    const newlyRecycled = target - selectedLinkedPrincipal
    totalRecycledNominal += newlyRecycled
    totalRecycledReal += realAtMonth(newlyRecycled, month)
    totalInvestmentContributionsNominal += target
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
    totalInvestmentContributionsNominal += target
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
      if (trancheStrategy.type !== 'fixed') return
      const standardTarget = trancheStrategy.trancheNominal
      const target = Math.min(standardTarget, debtState.privateDebt)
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
      totalInvestmentContributionsNominal += target
      recycledInvestments = contributeToInvestment(
        recycledInvestments,
        target,
        input.debtRecyclingOwnership,
      )
      recordRecycle(month, target, before, poolBefore)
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

  const captureSnapshot = (date: ISODate, elapsedMonths: number, taxDate: ISODate) => {
    const allInvestments = mergeInvestmentStates(
      mergeInvestmentStates(directInvestments, recycledInvestments),
      ladderInvestmentState(),
    )
    const investment = totalInvestmentState(allInvestments)
    const embeddedCgt = calculateEmbeddedCgtTax(
      allInvestments,
      resolveEmbeddedCgtTaxByPerson(input, taxDate, rules),
    ).cgtTaxNominal
    const grossDebt = debtState.privateDebt + debtState.deductibleDebt
    const afterTaxWealth = recyclingPool + investment.marketValueNominal - grossDebt - embeddedCgt
    wealthSnapshots.push({
      date,
      afterTaxWealthNominal: afterTaxWealth,
      afterTaxWealthReal: toAsOfReal(afterTaxWealth, elapsedMonths / 12, input.assumptions.inflation),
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
    })
  }

  captureSnapshot(input.asOfDate, 0, projectionStart)

  for (let index = 0; index < monthsToSimulate; index += 1) {
    const month = addCalendarMonths(projectionStart, index)
    const openingGrossDebt = debtState.privateDebt + debtState.deductibleDebt
    if (!hasMeaningfulDebt(openingGrossDebt)) {
      contributeDirect(input.monthlyExcessCash + input.mortgage.scheduledMonthlyRepaymentExcludingFees)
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
      cumulativeGrossMortgageInterestNominal += mortgageMonth.interest
      cumulativeDeductibleInterestNominal += mortgageMonth.deductibleInterest
      cumulativeDeductibleInterestReal += realAtMonth(mortgageMonth.deductibleInterest, month)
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
        contributeDirect(Math.max(0, input.mortgage.scheduledMonthlyRepaymentExcludingFees - mortgageMonth.cashRepaymentExcludingFees))
      }
      if (!hasMeaningfulDebt(debtState.privateDebt)) {
        if (currentLadderHoldings.length > 0) releaseLadderHoldings()
        if (recyclingPool > 0) {
          contributeDirect(recyclingPool)
          recyclingPool = 0
        }
      }
    }

    const taxByPerson = resolveTaxByPerson(input, month, rules)
    const distributableIncome = decomposition.incomeReturnRate >= 0
    const applyMonth = (state: AttributedInvestmentState, reinvestIncome: boolean) => {
      const result = applyInvestmentMonth(
        state,
        decomposition,
        input.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
        input.assumptions.inflation,
        taxByPerson,
        reinvestIncome,
      )
      cumulativeInvestmentCashIncomeNominal += result.cashIncomeNominal
      cumulativeInvestmentFrankingCreditsNominal += result.frankingCreditsNominal
      cumulativeInvestmentIncomeTaxNominal += result.incomeTaxNominal
      cumulativeInvestmentCapitalGrowthNominal += result.capitalGrowthNominal
      return result
    }
    directInvestments = applyMonth(directInvestments, true).state
    const recycledMonth = applyMonth(recycledInvestments, !distributableIncome)
    recycledInvestments = recycledMonth.state
    let generatedCash = distributableIncome
      ? recycledMonth.afterTaxIncomeReinvestedNominal
      : 0
    currentLadderHoldings = currentLadderHoldings.map((holding) => {
      const holdingMonth = applyMonth(holding.investmentState, !distributableIncome)
      generatedCash += distributableIncome ? holdingMonth.afterTaxIncomeReinvestedNominal : 0
      return { ...holding, investmentState: holdingMonth.state }
    })
    if (generatedCash > 0) {
      if (hasMeaningfulDebt(debtState.privateDebt)) {
        recyclingPool += generatedCash
        runOrdinaryRecycles(month)
      } else contributeDirect(generatedCash)
      if (!hasMeaningfulDebt(debtState.privateDebt) && recyclingPool > 0) {
        contributeDirect(recyclingPool)
        recyclingPool = 0
      }
    }

    if (deductibleInterestThisMonth > 0) {
      const resolved = resolveInvestmentTaxRules(month, rules)
      const benefit = calculateMonthlyDeductibleInterestTaxBenefit(
        input.people,
        input.relationshipStatus,
        input.debtRecyclingOwnership,
        deductibleInterestThisMonth,
        resolved.taxRules,
        resolved.medicareRules,
      )
      cumulativeDeductibleInterestTaxBenefitNominal += benefit
      cumulativeDeductibleInterestTaxBenefitReal += realAtMonth(benefit, month)
      if (hasMeaningfulDebt(debtState.privateDebt)) {
        recyclingPool += benefit
        runOrdinaryRecycles(month)
      } else contributeDirect(benefit)
      if (!hasMeaningfulDebt(debtState.privateDebt) && recyclingPool > 0) {
        contributeDirect(recyclingPool)
        recyclingPool = 0
      }
    }
    debtState = { ...debtState, offset: recyclingPool }
    const closingGrossDebt = debtState.privateDebt + debtState.deductibleDebt
    if (
      !Number.isFinite(closingGrossDebt) ||
      closingGrossDebt < -DEBT_BALANCE_EPSILON
    ) {
      throw new RangeError('invalid closing gross debt')
    }
    if ((index + 1) % 12 === 0 || index === monthsToSimulate - 1) {
      captureSnapshot(month, index + 1, month)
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
    resolveEmbeddedCgtTaxByPerson(input, comparisonDate, rules),
  ).cgtTaxNominal
  const grossMortgageDebtNominal = debtState.privateDebt + debtState.deductibleDebt
  const cashOffsetNominal = recyclingPool
  const afterTaxStrategyWealthNominal = cashOffsetNominal + investment.marketValueNominal - grossMortgageDebtNominal - terminalEmbeddedCgtTaxNominal
  const realAtComparison = (amount: number) => toAsOfReal(amount, terminalYearsFromAsOf, input.assumptions.inflation)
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
    cumulativeInvestmentIncomeTaxNominal, cumulativeInvestmentCapitalGrowthNominal,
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
