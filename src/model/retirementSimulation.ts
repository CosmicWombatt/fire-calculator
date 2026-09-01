import { calculateAgePension } from '../pension/calculateAgePension'
import type {
  MedicareRuleSet,
  PensionRuleSet,
  ResidentIncomeTaxRuleSet,
  RuleResolution,
  SuperRuleSet,
} from '../rules/repository'
import { australianRuleRepository } from '../rules/repository'
import { getEarliestModelledSuperAccess } from '../super/preservation'
import {
  calculateRetirementPhaseCommencement,
  type PersonalTransferBalanceCapBasis,
} from '../super/retirementPhase'
import type { FireInputs, ISODate } from '../types/inputs'
import type { ModelWarning, ModelWarningCode } from '../types/warnings'
import type { SequenceOfReturnsScenarioId } from '../types/result'
import {
  addCalendarMonths,
  calculateExactAge,
  calendarMonthsBetween,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
  lastDayOfMonth,
} from './dates'
import { calculateMortgageMonth } from './debt'
import { calculateHouseholdExpensesForMonth } from './expenses'
import { toNominalAtDate } from './money'
import { annualEffectiveRateToMonthly } from './returns'
import { calculateSuperEffectiveReturns, decomposeInvestmentReturn } from './investmentTax'
import { annualRateComponentToMonthly, resolveRetiredInvestmentTaxRules, resolveRetiredNonSuperMonthlyReturn } from './nonSuperReturnSchedule'
import {
  addToNonSuperLedger,
  applyHouseholdReturnToNonSuperLedger,
  applyPersonReturnsToNonSuperLedger,
  cloneNonSuperLedger,
  createNonSuperLedger,
  reconcileNonSuperLedger,
  sumNonSuperLedger,
  withdrawFromNonSuperLedgerProRata,
  type NonSuperBalanceByPersonNominal,
} from './nonSuperLedger'
import {
  settleRetirementInvestmentTaxMonth,
  type RetirementInvestmentTaxMonth,
  type RetirementInvestmentTaxState,
} from './retirementInvestmentTax'
import {
  advanceReferenceMarketState,
  createReferenceMarketState,
  getScenarioMonthlyReturnFromSchedule,
} from './sequenceOfReturns'
import {
  allocateRetirementWithdrawal,
  type AccountWithdrawal,
  type RetirementWithdrawalState,
} from './withdrawalPolicy'

export interface RetirementStartingPersonState {
  personId: string
  accumulationSuperBalanceNominal: number
  retirementPhaseSuperBalanceNominal: number
  retirementPhaseCommenced: boolean
  transferBalanceCapBasis?: PersonalTransferBalanceCapBasis
}

export interface RetirementStartingDebtState {
  debtId: string
  principalBalanceNominal: number
  mortgageExcessOffsetNominal?: number
}

export interface RetirementStartingState {
  nonSuperInvestmentsBalanceNominal: number
  nonSuperBalanceByPersonNominal?: NonSuperBalanceByPersonNominal
  people: readonly RetirementStartingPersonState[]
  debts: readonly RetirementStartingDebtState[]
}

export interface RetirementRuleResolver {
  resolveTax?(date: ISODate): RuleResolution<ResidentIncomeTaxRuleSet>
  resolveMedicare?(date: ISODate): RuleResolution<MedicareRuleSet>
  resolveSuper(date: ISODate): RuleResolution<SuperRuleSet>
  resolvePension(date: ISODate): RuleResolution<PensionRuleSet>
}

export interface RetirementSimulationOptions {
  inputs: FireInputs
  retirementStartDate: ISODate
  projectionEndDate: ISODate
  startingState: RetirementStartingState
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
  /** Resume at a later model instant while retaining the household retirement date. */
  simulationStartDate?: ISODate
  startingStateInstant?:
    | 'start_of_month'
    | 'end_of_month_before_cashflows'
  /** Present only for the four downstream informational SOR reruns. */
  sequenceOfReturnsScenario?: SequenceOfReturnsScenarioId
  /** Splits the selected reserve at retirement and rejects partial funding. */
  requireFullRetirementCashReserve?: boolean
  /** Internal seam for keeping the legacy signed-gap solver shadow-free. */
  enableProgressiveInvestmentTaxShadow?: boolean
  /** Legacy remains the explicit default for analytical/SOR compatibility callers. */
  nonSuperTaxation?: RetirementNonSuperTaxation
  /** Normal-return schedule seam; production omits this and uses derived model returns. */
  resolveNormalMonthlyReturn?: (
    environment: 'non_super' | 'super_accumulation' | 'super_retirement',
    month: ISODate,
    derivedMonthlyReturn: number,
  ) => number
}

export type RetirementNonSuperTaxation =
  | 'legacy_effective_return'
  | 'person_progressive_ytd'

export interface RetirementProgressiveTaxPersonApplication {
  /** Positive is tax payable; negative is a refundable credit. */
  monthlySettlementNominal: number
  /** Positive liability consumed directly from this owner's non-super. */
  fundedByOwnerNonSuperNominal: number
  /** Remaining positive liability funded through the normal household withdrawal order. */
  fundedByHouseholdWithdrawalNominal: number
  /** Positive liability that no accessible household asset could fund. */
  unfundedNominal: number
  /** Signed change made directly to this owner's non-super: tax is negative, refund positive. */
  ownerNonSuperBalanceChangeNominal: number
}

export interface RetirementPersonMonthState {
  personId: string
  exactAgeAtMonthEnd: number
  exactSuperAccessDate: ISODate
  superAccessibleAtOpening: boolean
  superAccessibleForEndOfMonth: boolean
  retirementPhaseCommencedThisMonth: boolean
  openingAccumulationSuperBalanceNominal: number
  openingRetirementPhaseSuperBalanceNominal: number
  accumulationReturnNominal: number
  retirementPhaseReturnNominal: number
  closingAccumulationSuperBalanceNominal: number
  closingRetirementPhaseSuperBalanceNominal: number
}

export interface RetirementDebtMonthState {
  debtId: string
  strategy: 'continue_repayments' | 'pay_off'
  openingPrincipalBalanceNominal: number
  openingPayoffNominal: number
  interestNominal: number
  repaymentExcludingFeesNominal: number
  feesNominal: number
  endOfMonthCashOutflowNominal: number
  closingPrincipalBalanceNominal: number
}

export interface RetirementSimulationMonth {
  month: ISODate
  transactionDate: ISODate
  openingNonSuperBalanceNominal: number
  openingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  returnBearingOpeningNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  openingRetirementCashReserveNominal: number
  nonSuperInvestmentReturnNominal: number
  nonSuperInvestmentReturnByPersonNominal: NonSuperBalanceByPersonNominal
  nonSuperInvestmentTaxDragNominal: number
  progressiveInvestmentTaxShadow: RetirementInvestmentTaxMonth | null
  progressiveInvestmentTax: RetirementInvestmentTaxMonth | null
  progressiveTaxApplicationByPerson: Readonly<
    Record<string, RetirementProgressiveTaxPersonApplication>
  >
  progressiveTaxFundingWithdrawals: readonly AccountWithdrawal[]
  estimatedFutureCgtDragNominal: number
  superInvestmentTaxDragNominal: number
  people: readonly RetirementPersonMonthState[]
  debts: readonly RetirementDebtMonthState[]
  ringfencedOffsetEmergencyCashNominal: number
  mortgageExcessOffsetNominal: number
  openingMortgagePayoffRequiredNominal: number
  openingMortgagePayoffFundedNominal: number
  openingMortgagePayoffUnfundedNominal: number
  agePensionIncomeNominal: number
  livingExpensesNominal: number
  mortgageCashOutflowNominal: number
  endOfMonthCashSurplusBeforeWithdrawalsNominal: number
  withdrawals: readonly AccountWithdrawal[]
  amountFundedByWithdrawalsNominal: number
  grossPortfolioWithdrawalsNominal: number
  retirementCashWithdrawalNominal: number
  referenceMarketIndex: number | null
  reserveProtectionActive: boolean
  unfundedCashFlowNominal: number
  closingNonSuperBalanceNominal: number
  closingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  closingRetirementCashReserveNominal: number
  closingInvestableAssetsNominal: number
  warnings: readonly ModelWarning[]
}

export interface RetirementSimulationResult {
  retirementStartDate: ISODate
  projectionEndDate: ISODate
  months: readonly RetirementSimulationMonth[]
  allRequiredCashFlowsFunded: boolean
  firstUnfundedMonth?: ISODate
  endingInvestableAssetsNominal: number
  targetRetirementCashReserveAtFireNominal: number
  openingRetirementCashReserveAtFireNominal: number
  endingRetirementCashReserveNominal: number
  retirementCashUsedNominal: number
  retirementCashReserveFullyFunded: boolean
  minimumInvestedAssetsNominal: number
  targetEndingBalanceNominal: number
  targetEndingBalanceMet: boolean
  feasible: boolean
  warnings: readonly ModelWarning[]
}

interface MutablePersonState extends RetirementStartingPersonState {
  exactAccessDate: ISODate
}

export class RetirementProjectionRuleGapError extends Error {
  readonly ruleKind: 'super' | 'pension'
  readonly transactionDate: ISODate

  constructor(ruleKind: 'super' | 'pension', transactionDate: ISODate) {
    super(`No ${ruleKind} rule coverage for ${transactionDate}`)
    this.name = 'RetirementProjectionRuleGapError'
    this.ruleKind = ruleKind
    this.transactionDate = transactionDate
  }
}

export function simulateRetirement(
  options: RetirementSimulationOptions,
): RetirementSimulationResult {
  validateOptions(options)
  const { inputs, retirementStartDate, projectionEndDate } = options
  const simulationStartDate = options.simulationStartDate ?? retirementStartDate
  const rules = options.rules ?? australianRuleRepository
  const personInputs = new Map(inputs.people.map((person) => [person.id, person]))
  const debtInputs = new Map(inputs.debts.map((debt) => [debt.id, debt]))
  const people: MutablePersonState[] = options.startingState.people.map(
    (person) => {
      const modelPerson = personInputs.get(person.personId)!
      return {
        ...person,
        exactAccessDate: getEarliestModelledSuperAccess(
          modelPerson.dateOfBirth,
          retirementStartDate,
        ).exactAccessDate,
      }
    },
  )
  const debtBalances = new Map(
    options.startingState.debts.map(({ debtId, principalBalanceNominal }) => [
      debtId,
      principalBalanceNominal,
    ]),
  )
  const excessOffsets = new Map(options.startingState.debts.map((debt) => [debt.debtId, debt.mortgageExcessOffsetNominal ?? 0]))
  let nonSuperBalanceNominal =
    options.startingState.nonSuperInvestmentsBalanceNominal
  const nonSuperPersonIds = inputs.people.map(({ id }) => id)
  let nonSuperBalanceByPersonNominal = options.startingState.nonSuperBalanceByPersonNominal === undefined
    ? createNonSuperLedger(
        nonSuperBalanceNominal,
        inputs.nonSuper.ownershipShareByPerson,
        nonSuperPersonIds,
      )
    : reconcileNonSuperLedger(
        cloneNonSuperLedger(options.startingState.nonSuperBalanceByPersonNominal),
        nonSuperBalanceNominal,
        nonSuperPersonIds,
      )
  let retirementCashReserveNominal = 0
  let targetRetirementCashReserveAtFireNominal = 0
  let openingRetirementCashReserveAtFireNominal = 0
  let retirementCashUsedNominal = 0
  let referenceMarketState = createReferenceMarketState()
  let minimumInvestedAssetsNominal = Number.POSITIVE_INFINITY
  const nonSuperDecomposition = decomposeInvestmentReturn(inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax, inputs.assumptions.incomeReturnShare, inputs.assumptions.frankingCreditRate)
  const superEffectiveReturns = calculateSuperEffectiveReturns(decomposeInvestmentReturn(inputs.assumptions.superNominalReturnAfterFeesBeforeTax, inputs.assumptions.incomeReturnShare, inputs.assumptions.frankingCreditRate))
  const monthlyAccumulationReturn = annualEffectiveRateToMonthly(superEffectiveReturns.accumulation)
  const monthlyRetirementReturn = annualEffectiveRateToMonthly(superEffectiveReturns.retirement)
  const sequenceScenarioId = options.sequenceOfReturnsScenario
  const nonSuperTaxation =
    options.nonSuperTaxation ?? 'legacy_effective_return'
  const resolveNormalMonthlyReturn = (
    environment: 'non_super' | 'super_accumulation' | 'super_retirement',
    month: ISODate,
    derivedMonthlyReturn: number,
  ): number => options.resolveNormalMonthlyReturn?.(environment, month, derivedMonthlyReturn) ?? derivedMonthlyReturn
  const normalNonSuperFirstTenYears = sequenceScenarioId === undefined ? [] : Array.from({ length: 120 }, (_, index) =>
    resolveNormalMonthlyReturn('non_super', addCalendarMonths(retirementStartDate, index), resolveRetiredNonSuperMonthlyReturn(inputs, addCalendarMonths(retirementStartDate, index), rules).monthlyEffectiveReturn))
  const normalAccumulationFirstTenYears = sequenceScenarioId === undefined ? [] : Array.from({ length: 120 }, (_, index) =>
    resolveNormalMonthlyReturn('super_accumulation', addCalendarMonths(retirementStartDate, index), monthlyAccumulationReturn))
  const normalRetirementFirstTenYears = sequenceScenarioId === undefined ? [] : Array.from({ length: 120 }, (_, index) =>
    resolveNormalMonthlyReturn('super_retirement', addCalendarMonths(retirementStartDate, index), monthlyRetirementReturn))
  const monthlyAccumulationTaxDragRate = annualRateComponentToMonthly(superEffectiveReturns.incomeTaxDragRate + superEffectiveReturns.cgtDragRate, superEffectiveReturns.accumulation, monthlyAccumulationReturn)
  const ringfencedOffsetEmergencyCashNominal = inputs.debts.reduce(
    (total, debt) => total + debt.minimumRingfencedOffsetBalance,
    0,
  )
  const months: RetirementSimulationMonth[] = []
  const resultWarnings: ModelWarning[] = []
  let firstUnfundedMonth: ISODate | undefined
  let progressiveInvestmentTaxState: RetirementInvestmentTaxState | undefined

  for (
    let month = simulationStartDate;
    compareISODates(month, projectionEndDate) <= 0;
    month = addCalendarMonths(month, 1)
  ) {
    const transactionDate = lastDayOfMonth(month)
    const warnings: ModelWarning[] = []
    const openingSuperResolution = rules.resolveSuper(month)
    const superResolution = rules.resolveSuper(transactionDate)
    const pensionResolution = rules.resolvePension(transactionDate)
    const superRules = resolveRules(superResolution, 'super', transactionDate)
    const openingSuperRules = resolveRules(
      openingSuperResolution,
      'super',
      month,
    )
    const pensionRules = resolveRules(
      pensionResolution,
      'pension',
      transactionDate,
    )
    addRuleWarnings(warnings, superResolution)
    addRuleWarnings(warnings, pensionResolution)

    const openingNonSuperBalanceNominal = nonSuperBalanceNominal
    const openingNonSuperBalanceByPersonNominal = cloneNonSuperLedger(
      nonSuperBalanceByPersonNominal,
    )
    let openingRetirementCashReserveNominal = retirementCashReserveNominal
    const nonSuperReturn = resolveRetiredNonSuperMonthlyReturn(inputs, month, rules)
    const normalNonSuperMonthlyReturn = resolveNormalMonthlyReturn('non_super', month, nonSuperReturn.monthlyEffectiveReturn)
    const progressiveMarketMonthlyReturnByPerson = Object.fromEntries(
      nonSuperPersonIds.map((personId) => [
        personId,
        resolveNormalMonthlyReturn(
          'non_super',
          month,
          nonSuperReturn.monthlyProgressiveMarketReturnByPerson[personId]!,
        ),
      ]),
    )
    const normalAccumulationMonthlyReturn = resolveNormalMonthlyReturn('super_accumulation', month, monthlyAccumulationReturn)
    const normalRetirementMonthlyReturn = resolveNormalMonthlyReturn('super_retirement', month, monthlyRetirementReturn)
    const openingPeople = people.map((person) => ({ ...person }))
    const resumesBeforeEndOfMonthCashFlows =
      month === simulationStartDate &&
      options.startingStateInstant === 'end_of_month_before_cashflows'
    let openingMortgagePayoffRequiredNominal = 0
    let openingMortgagePayoffFundedNominal = 0
    let openingMortgagePayoffUnfundedNominal = 0

    for (const person of people) {
      if (resumesBeforeEndOfMonthCashFlows) continue
      if (
        !person.retirementPhaseCommenced &&
        compareISODates(person.exactAccessDate, month) <= 0
      ) {
        commenceRetirementPhase(
          person,
          openingSuperRules,
          retirementStartDate,
        )
      }
    }

    if (month === retirementStartDate && !resumesBeforeEndOfMonthCashFlows) {
      openingMortgagePayoffRequiredNominal = inputs.debts.reduce((total, debt) => {
        if (debt.mortgageAtRetirement !== 'pay_off') return total
        const principal = debtBalances.get(debt.id) ?? 0
        const reserveUsed = Math.min(excessOffsets.get(debt.id) ?? 0, principal)
        excessOffsets.set(debt.id, 0)
        debtBalances.set(debt.id, principal - reserveUsed)
        return total + principal - reserveUsed
      }, 0)

      if (openingMortgagePayoffRequiredNominal > 0) {
        const payoff = allocateRetirementWithdrawal(
          toWithdrawalState(
            nonSuperBalanceNominal,
            nonSuperBalanceByPersonNominal,
            ringfencedOffsetEmergencyCashNominal,
            people,
            month,
          ),
          openingMortgagePayoffRequiredNominal,
        )
        applyWithdrawalState(payoff.updatedBalances, people)
        nonSuperBalanceNominal =
          payoff.updatedBalances.nonSuperInvestmentsBalance
        nonSuperBalanceByPersonNominal = cloneNonSuperLedger(
          payoff.updatedBalances.nonSuperBalanceByPersonNominal!,
        )
        openingMortgagePayoffFundedNominal = payoff.amountSuccessfullyFunded
        openingMortgagePayoffUnfundedNominal = payoff.unfundedAmount

        for (const debt of inputs.debts) {
          if (debt.mortgageAtRetirement === 'pay_off') {
            debtBalances.set(debt.id, 0)
          }
        }
      }

      if (
        options.sequenceOfReturnsScenario !== undefined ||
        options.requireFullRetirementCashReserve === true
      ) {
        const firstRetiredMonthLivingExpenses = calculateHouseholdExpensesForMonth(
          inputs.expenses,
          inputs.asOfDate,
          month,
          inputs.assumptions.inflation,
          true,
        ).totalNominalMonthlyCashFlow
        targetRetirementCashReserveAtFireNominal =
          firstRetiredMonthLivingExpenses *
          (inputs.assumptions.retirementCashReserveMonths ?? 0)
        retirementCashReserveNominal = Math.min(
          targetRetirementCashReserveAtFireNominal,
          nonSuperBalanceNominal,
        )
        openingRetirementCashReserveAtFireNominal = retirementCashReserveNominal
        openingRetirementCashReserveNominal = retirementCashReserveNominal
        nonSuperBalanceNominal -= retirementCashReserveNominal
        nonSuperBalanceByPersonNominal = withdrawFromNonSuperLedgerProRata(
          nonSuperBalanceByPersonNominal,
          retirementCashReserveNominal,
        ).balances
        nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
          nonSuperBalanceByPersonNominal,
          nonSuperBalanceNominal,
          nonSuperPersonIds,
        )
      }
    }

    const nonSuperReturnOpeningBalanceNominal = nonSuperBalanceNominal
    const nonSuperReturnOpeningBalanceByPersonNominal = cloneNonSuperLedger(
      nonSuperBalanceByPersonNominal,
    )
    const retirementMonthIndex = calendarMonthsBetween(retirementStartDate, month)
    const scenarioId = sequenceScenarioId
    const scenarioNonSuperMonthlyReturn = scenarioId === undefined
      ? normalNonSuperMonthlyReturn
      : getScenarioMonthlyReturnFromSchedule(
          scenarioId,
          retirementMonthIndex,
          normalNonSuperMonthlyReturn,
          normalNonSuperFirstTenYears,
        )
    let nonSuperInvestmentReturnNominal: number
    let nonSuperInvestmentReturnByPersonNominal: Record<string, number>
    if (
      nonSuperTaxation === 'person_progressive_ytd' &&
      !resumesBeforeEndOfMonthCashFlows
    ) {
      const applied = applyPersonReturnsToNonSuperLedger(
        nonSuperBalanceByPersonNominal,
        progressiveMarketMonthlyReturnByPerson,
      )
      nonSuperInvestmentReturnNominal = finite(
        applied.totalReturnNominal,
        'nonSuperInvestmentReturnNominal',
      )
      nonSuperInvestmentReturnByPersonNominal =
        applied.returnByPersonNominal
      nonSuperBalanceByPersonNominal = applied.balances
      nonSuperBalanceNominal = sumNonSuperLedger(
        nonSuperBalanceByPersonNominal,
      )
    } else {
      nonSuperInvestmentReturnNominal = finite(
        resumesBeforeEndOfMonthCashFlows
          ? 0
          : nonSuperReturnOpeningBalanceNominal * scenarioNonSuperMonthlyReturn,
        'nonSuperInvestmentReturnNominal',
      )
      nonSuperBalanceNominal += nonSuperInvestmentReturnNominal
      nonSuperBalanceByPersonNominal = applyHouseholdReturnToNonSuperLedger(
        nonSuperBalanceByPersonNominal,
        nonSuperInvestmentReturnNominal,
        nonSuperReturn.monthlyEffectiveReturnByPerson,
      )
      nonSuperInvestmentReturnByPersonNominal = Object.fromEntries(
        nonSuperPersonIds.map((personId) => [
          personId,
          nonSuperBalanceByPersonNominal[personId]! -
            nonSuperReturnOpeningBalanceByPersonNominal[personId]!,
        ]),
      )
    }
    nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
      nonSuperBalanceByPersonNominal,
      nonSuperBalanceNominal,
      nonSuperPersonIds,
    )
    if (scenarioId !== undefined && !resumesBeforeEndOfMonthCashFlows) {
      referenceMarketState = advanceReferenceMarketState(
        referenceMarketState,
        scenarioNonSuperMonthlyReturn,
      )
    }
    const nonSuperInvestmentTaxDragNominal =
      resumesBeforeEndOfMonthCashFlows ||
      nonSuperTaxation === 'person_progressive_ytd'
        ? 0
        : nonSuperReturnOpeningBalanceNominal *
          nonSuperReturn.monthlyIncomeTaxDragRate
    const estimatedFutureCgtDragNominal = resumesBeforeEndOfMonthCashFlows
      ? 0
      : nonSuperTaxation === 'person_progressive_ytd'
        ? nonSuperPersonIds.reduce(
            (total, personId) =>
              total +
              nonSuperReturnOpeningBalanceByPersonNominal[personId]! *
                nonSuperReturn.monthlyProgressiveCgtDragRateByPerson[personId]!,
            0,
          )
        : nonSuperReturnOpeningBalanceNominal *
          nonSuperReturn.monthlyEstimatedCgtDragRate

    const personMonthStates: RetirementPersonMonthState[] = []
    let superInvestmentTaxDragNominal = 0
    for (let index = 0; index < people.length; index += 1) {
      const person = people[index]!
      const opening = openingPeople[index]!
      const retirementPhaseCommencedBeforeReturns =
        person.retirementPhaseCommenced
      const accumulationReturnNominal = finite(
        resumesBeforeEndOfMonthCashFlows
          ? 0
          : person.accumulationSuperBalanceNominal * (scenarioId === undefined
              ? normalAccumulationMonthlyReturn
              : getScenarioMonthlyReturnFromSchedule(scenarioId, retirementMonthIndex, normalAccumulationMonthlyReturn, normalAccumulationFirstTenYears)),
        'accumulationReturnNominal',
      )
      const retirementPhaseReturnNominal = finite(
        resumesBeforeEndOfMonthCashFlows
          ? 0
          : person.retirementPhaseSuperBalanceNominal * (scenarioId === undefined
              ? normalRetirementMonthlyReturn
              : getScenarioMonthlyReturnFromSchedule(scenarioId, retirementMonthIndex, normalRetirementMonthlyReturn, normalRetirementFirstTenYears)),
        'retirementPhaseReturnNominal',
      )
      superInvestmentTaxDragNominal += resumesBeforeEndOfMonthCashFlows ? 0 : person.accumulationSuperBalanceNominal * monthlyAccumulationTaxDragRate
      person.accumulationSuperBalanceNominal += accumulationReturnNominal
      person.retirementPhaseSuperBalanceNominal +=
        retirementPhaseReturnNominal

      let retirementPhaseCommencedThisMonth =
        !opening.retirementPhaseCommenced &&
        retirementPhaseCommencedBeforeReturns
      if (
        !resumesBeforeEndOfMonthCashFlows &&
        !person.retirementPhaseCommenced &&
        compareISODates(person.exactAccessDate, transactionDate) <= 0
      ) {
        commenceRetirementPhase(person, superRules, retirementStartDate)
        retirementPhaseCommencedThisMonth = true
      }

      personMonthStates.push({
        personId: person.personId,
        exactAgeAtMonthEnd: calculateExactAge(
          personInputs.get(person.personId)!.dateOfBirth,
          transactionDate,
        ),
        exactSuperAccessDate: person.exactAccessDate,
        superAccessibleAtOpening:
          compareISODates(person.exactAccessDate, month) <= 0,
        superAccessibleForEndOfMonth:
          compareISODates(person.exactAccessDate, transactionDate) <= 0,
        retirementPhaseCommencedThisMonth,
        openingAccumulationSuperBalanceNominal:
          opening.accumulationSuperBalanceNominal,
        openingRetirementPhaseSuperBalanceNominal:
          opening.retirementPhaseSuperBalanceNominal,
        accumulationReturnNominal,
        retirementPhaseReturnNominal,
        closingAccumulationSuperBalanceNominal:
          person.accumulationSuperBalanceNominal,
        closingRetirementPhaseSuperBalanceNominal:
          person.retirementPhaseSuperBalanceNominal,
      })
      if (
        person.accumulationSuperBalanceNominal + person.retirementPhaseSuperBalanceNominal >=
        superRules.division296LargeBalanceThreshold.value
      ) {
        addWarning(
          warnings,
          'DIV296_NOT_MODELLED',
          `Division 296 is not separately calculated for ${person.personId}; its additional tax effect is excluded from the derived super investment return.`,
        )
      }
    }

    const debtMonthStates = inputs.debts.map(
      (debt): RetirementDebtMonthState => {
        const openingPrincipalBalanceNominal = debtBalances.get(debt.id)!
        if (debt.mortgageAtRetirement === 'pay_off') {
          return {
            debtId: debt.id,
            strategy: 'pay_off',
            openingPrincipalBalanceNominal:
              month === retirementStartDate
                ? (options.startingState.debts.find(
                    ({ debtId }) => debtId === debt.id,
                  )?.principalBalanceNominal ?? 0)
                : 0,
            openingPayoffNominal:
              month === retirementStartDate
                ? (options.startingState.debts.find(
                    ({ debtId }) => debtId === debt.id,
                  )?.principalBalanceNominal ?? 0)
                : 0,
            interestNominal: 0,
            repaymentExcludingFeesNominal: 0,
            feesNominal: 0,
            endOfMonthCashOutflowNominal: 0,
            closingPrincipalBalanceNominal: 0,
          }
        }

        const mortgageMonth = calculateMortgageMonth(
          debtInputs.get(debt.id)!,
          openingPrincipalBalanceNominal,
        )
        debtBalances.set(debt.id, mortgageMonth.closingPrincipalBalance)
        return {
          debtId: debt.id,
          strategy: 'continue_repayments',
          openingPrincipalBalanceNominal,
          openingPayoffNominal: 0,
          interestNominal: mortgageMonth.interest,
          repaymentExcludingFeesNominal:
            mortgageMonth.cashRepaymentExcludingFees,
          feesNominal: mortgageMonth.fees,
          endOfMonthCashOutflowNominal: mortgageMonth.totalCashOutflow,
          closingPrincipalBalanceNominal:
            mortgageMonth.closingPrincipalBalance,
        }
      },
    )

    let progressiveInvestmentTaxShadow: RetirementInvestmentTaxMonth | null = null
    let progressiveInvestmentTax: RetirementInvestmentTaxMonth | null = null
    const progressiveTaxApplicationByPerson: Record<
      string,
      RetirementProgressiveTaxPersonApplication
    > = {}
    let progressiveTaxFundingWithdrawals: readonly AccountWithdrawal[] = []
    let progressiveTaxUnfundedNominal = 0
    if (
      scenarioId === undefined &&
      (nonSuperTaxation === 'person_progressive_ytd' ||
        options.enableProgressiveInvestmentTaxShadow !== false)
    ) {
      const investmentTaxRules = resolveRetiredInvestmentTaxRules(
        month,
        rules,
      )
      const settlement = settleRetirementInvestmentTaxMonth({
        month,
        personIds: nonSuperPersonIds,
        relationshipStatus: inputs.household.relationshipStatus,
        openingNonSuperBalanceByPersonNominal:
          nonSuperReturnOpeningBalanceByPersonNominal,
        annualNominalReturnAfterFeesBeforeTax: resumesBeforeEndOfMonthCashFlows
          ? 0
          : inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
        incomeReturnShare: inputs.assumptions.incomeReturnShare,
        frankingCreditRate: inputs.assumptions.frankingCreditRate,
        previousState: progressiveInvestmentTaxState,
        taxRules: investmentTaxRules.taxRules,
        medicareRules: investmentTaxRules.medicareRules,
      })
      progressiveInvestmentTaxState = settlement.state
      if (nonSuperTaxation === 'legacy_effective_return') {
        progressiveInvestmentTaxShadow = settlement
      } else {
        progressiveInvestmentTax = settlement
        const remainingTaxByPerson: Record<string, number> = {}
        // Apply every owner's directly attributable tax/refund first. Only then
        // fund any residual liabilities through the household withdrawal order.
        for (const personId of nonSuperPersonIds) {
          const monthlySettlementNominal =
            settlement.byPerson[personId]!
              .monthlyProgressiveTaxSettlementNominal
          let fundedByOwnerNonSuperNominal = 0
          let ownerNonSuperBalanceChangeNominal = 0
          if (monthlySettlementNominal < 0) {
            const refund = -monthlySettlementNominal
            nonSuperBalanceByPersonNominal = {
              ...nonSuperBalanceByPersonNominal,
              [personId]:
                nonSuperBalanceByPersonNominal[personId]! + refund,
            }
            nonSuperBalanceNominal += refund
            ownerNonSuperBalanceChangeNominal = refund
          } else if (monthlySettlementNominal > 0) {
            fundedByOwnerNonSuperNominal = Math.min(
              nonSuperBalanceByPersonNominal[personId]!,
              monthlySettlementNominal,
            )
            nonSuperBalanceByPersonNominal = {
              ...nonSuperBalanceByPersonNominal,
              [personId]:
                nonSuperBalanceByPersonNominal[personId]! -
                fundedByOwnerNonSuperNominal,
            }
            nonSuperBalanceNominal -= fundedByOwnerNonSuperNominal
            ownerNonSuperBalanceChangeNominal =
              -fundedByOwnerNonSuperNominal
            remainingTaxByPerson[personId] =
              monthlySettlementNominal - fundedByOwnerNonSuperNominal
          }
          progressiveTaxApplicationByPerson[personId] = {
            monthlySettlementNominal,
            fundedByOwnerNonSuperNominal,
            fundedByHouseholdWithdrawalNominal: 0,
            unfundedNominal: 0,
            ownerNonSuperBalanceChangeNominal,
          }
        }
        for (const personId of nonSuperPersonIds) {
          const remainingTax = remainingTaxByPerson[personId] ?? 0
          if (remainingTax <= 0) continue
          const funding = allocateRetirementWithdrawal(
            toWithdrawalState(
              nonSuperBalanceNominal,
              nonSuperBalanceByPersonNominal,
              ringfencedOffsetEmergencyCashNominal,
              people,
              transactionDate,
            ),
            remainingTax,
          )
          applyWithdrawalState(funding.updatedBalances, people)
          nonSuperBalanceNominal =
            funding.updatedBalances.nonSuperInvestmentsBalance
          nonSuperBalanceByPersonNominal = cloneNonSuperLedger(
            funding.updatedBalances.nonSuperBalanceByPersonNominal!,
          )
          progressiveTaxApplicationByPerson[personId] = {
            ...progressiveTaxApplicationByPerson[personId]!,
            fundedByHouseholdWithdrawalNominal:
              funding.amountSuccessfullyFunded,
            unfundedNominal: funding.unfundedAmount,
          }
          progressiveTaxFundingWithdrawals = [
            ...progressiveTaxFundingWithdrawals,
            ...funding.withdrawals,
          ]
          progressiveTaxUnfundedNominal += funding.unfundedAmount
        }
        nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
          nonSuperBalanceByPersonNominal,
          nonSuperBalanceNominal,
          nonSuperPersonIds,
        )
      }
    }

    const agePension = calculateAgePension(
      {
        relationshipStatus: inputs.household.relationshipStatus,
        homeownership: inputs.household.homeownership,
        assumeAgePensionResidenceEligible:
          inputs.household.assumeAgePensionResidenceEligible,
        assets: {
          nonSuperInvestmentsNominal: sumNonSuperLedger(nonSuperBalanceByPersonNominal),
          ringfencedOffsetEmergencyCashNominal,
          // Earmarked payoff cash remains assessable while it exists.
          mortgageExcessOffsetNominal: [...excessOffsets.values()].reduce((sum, value) => sum + value, 0),
          retirementCashReserveNominal,
          principalHomeValueNominal: 0,
          people: people.map((person) => ({
            personId: person.personId,
            exactAge: calculateExactAge(
              personInputs.get(person.personId)!.dateOfBirth,
              transactionDate,
            ),
            accumulationSuperBalanceNominal:
              person.accumulationSuperBalanceNominal,
            retirementPhaseSuperBalanceNominal:
              person.retirementPhaseSuperBalanceNominal,
          })),
        },
        assessableIncomePerFortnightExcludingDeemingNominal:
          options.assessableIncomePerFortnightExcludingDeemingNominal,
      },
      pensionRules,
    )
    const agePensionIncomeNominal =
      agePension.annualPensionPayableNominal / 12
    if (agePensionIncomeNominal > 0) {
      if (nonSuperDecomposition.capitalGrowthRate > inputs.assumptions.inflation) {
        addWarning(
          warnings,
          'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED',
          'The minimum-rate future-CGT approximation does not model exemptions for Age Pension recipients and may overstate CGT drag.',
        )
      }
      addWarning(
        warnings,
        'AGE_PENSION_TAX_APPROXIMATED',
        'Age Pension is treated as available cash without detailed retirement tax or SAPTO.',
      )
      if (compareISODates(transactionDate, '2026-09-20') >= 0) {
        addWarning(
          warnings,
          'AGE_PENSION_RATE_INDEXATION_APPROXIMATED',
          'Future maximum Age Pension rates are approximated using the Inflation assumption at March and September adjustment points.',
        )
      }
      addWarning(
        warnings,
        'AGE_PENSION_RESIDENCE_ASSUMED',
        'Age Pension residence requirements are assumed to be satisfied.',
      )
    }

    const livingExpensesNominal = calculateHouseholdExpensesForMonth(
      inputs.expenses,
      inputs.asOfDate,
      month,
      inputs.assumptions.inflation,
      true,
    ).totalNominalMonthlyCashFlow
    const mortgageCashOutflowNominal = debtMonthStates.reduce(
      (total, debt) => total + debt.endOfMonthCashOutflowNominal,
      0,
    )
    const endOfMonthCashSurplusBeforeWithdrawalsNominal =
      agePensionIncomeNominal -
      livingExpensesNominal -
      mortgageCashOutflowNominal
    let withdrawals: readonly AccountWithdrawal[] = []
    let amountFundedByWithdrawalsNominal = 0
    let grossPortfolioWithdrawalsNominal = 0
    let retirementCashWithdrawalNominal = 0
    let unfundedCashFlowNominal =
      openingMortgagePayoffUnfundedNominal + progressiveTaxUnfundedNominal

    if (endOfMonthCashSurplusBeforeWithdrawalsNominal >= 0) {
      nonSuperBalanceNominal += endOfMonthCashSurplusBeforeWithdrawalsNominal
      nonSuperBalanceByPersonNominal = addToNonSuperLedger(
        nonSuperBalanceByPersonNominal,
        endOfMonthCashSurplusBeforeWithdrawalsNominal,
        inputs.nonSuper.ownershipShareByPerson,
      )
      nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
        nonSuperBalanceByPersonNominal,
        nonSuperBalanceNominal,
        nonSuperPersonIds,
      )
    } else {
      let requiredCash = -endOfMonthCashSurplusBeforeWithdrawalsNominal
      if (
        scenarioId !== undefined &&
        referenceMarketState.reserveProtectionActive
      ) {
        retirementCashWithdrawalNominal = Math.min(retirementCashReserveNominal, requiredCash)
        retirementCashReserveNominal -= retirementCashWithdrawalNominal
        retirementCashUsedNominal += retirementCashWithdrawalNominal
        requiredCash -= retirementCashWithdrawalNominal
      }
      const withdrawal = allocateRetirementWithdrawal(
        toWithdrawalState(
          nonSuperBalanceNominal,
          nonSuperBalanceByPersonNominal,
          ringfencedOffsetEmergencyCashNominal,
          people,
          transactionDate,
        ),
        requiredCash,
      )
      applyWithdrawalState(withdrawal.updatedBalances, people)
      nonSuperBalanceNominal =
        withdrawal.updatedBalances.nonSuperInvestmentsBalance
      nonSuperBalanceByPersonNominal = cloneNonSuperLedger(
        withdrawal.updatedBalances.nonSuperBalanceByPersonNominal!,
      )
      withdrawals = withdrawal.withdrawals
      amountFundedByWithdrawalsNominal =
        retirementCashWithdrawalNominal + withdrawal.amountSuccessfullyFunded
      grossPortfolioWithdrawalsNominal = withdrawal.withdrawals.reduce(
        (sum, item) => sum + item.amount,
        0,
      )
      unfundedCashFlowNominal += withdrawal.unfundedAmount
      if (retirementCashWithdrawalNominal > 0) {
        withdrawals = [
          { accountType: 'retirement_cash_reserve', amount: retirementCashWithdrawalNominal },
          ...withdrawal.withdrawals,
        ]
      }
    }

    if (unfundedCashFlowNominal > 0 && firstUnfundedMonth === undefined) {
      firstUnfundedMonth = month
    }
    const closingInvestableAssetsNominal = totalInvestableAssets(
      nonSuperBalanceNominal,
      people,
    )
    minimumInvestedAssetsNominal = Math.min(minimumInvestedAssetsNominal, closingInvestableAssetsNominal)
    const monthResult: RetirementSimulationMonth = {
      month,
      transactionDate,
      openingNonSuperBalanceNominal,
      openingNonSuperBalanceByPersonNominal,
      returnBearingOpeningNonSuperBalanceByPersonNominal:
        nonSuperReturnOpeningBalanceByPersonNominal,
      openingRetirementCashReserveNominal,
      nonSuperInvestmentReturnNominal,
      nonSuperInvestmentReturnByPersonNominal,
      nonSuperInvestmentTaxDragNominal,
      progressiveInvestmentTaxShadow,
      progressiveInvestmentTax,
      progressiveTaxApplicationByPerson,
      progressiveTaxFundingWithdrawals,
      estimatedFutureCgtDragNominal,
      superInvestmentTaxDragNominal,
      people: personMonthStates.map((state) => {
        const person = people.find(({ personId }) => personId === state.personId)!
        return {
          ...state,
          closingAccumulationSuperBalanceNominal:
            person.accumulationSuperBalanceNominal,
          closingRetirementPhaseSuperBalanceNominal:
            person.retirementPhaseSuperBalanceNominal,
        }
      }),
      debts: debtMonthStates,
      ringfencedOffsetEmergencyCashNominal,
      mortgageExcessOffsetNominal: [...excessOffsets.values()].reduce((sum, value) => sum + value, 0),
      openingMortgagePayoffRequiredNominal,
      openingMortgagePayoffFundedNominal,
      openingMortgagePayoffUnfundedNominal,
      agePensionIncomeNominal,
      livingExpensesNominal,
      mortgageCashOutflowNominal,
      endOfMonthCashSurplusBeforeWithdrawalsNominal,
      withdrawals,
      amountFundedByWithdrawalsNominal,
      grossPortfolioWithdrawalsNominal,
      retirementCashWithdrawalNominal,
      referenceMarketIndex:
        scenarioId === undefined ? null : referenceMarketState.index,
      reserveProtectionActive:
        scenarioId !== undefined && referenceMarketState.reserveProtectionActive,
      unfundedCashFlowNominal,
      closingNonSuperBalanceNominal: nonSuperBalanceNominal,
      closingNonSuperBalanceByPersonNominal: cloneNonSuperLedger(
        nonSuperBalanceByPersonNominal,
      ),
      closingRetirementCashReserveNominal: retirementCashReserveNominal,
      closingInvestableAssetsNominal,
      warnings,
    }
    months.push(monthResult)
    mergeWarnings(resultWarnings, warnings)
  }

  const endingInvestableAssetsNominal = totalInvestableAssets(
    nonSuperBalanceNominal,
    people,
  )
  const targetEndingBalanceNominal = toNominalAtDate(
    inputs.assumptions.targetEndingBalanceReal,
    calendarMonthsBetween(firstDayOfMonth(inputs.asOfDate), projectionEndDate) /
      12,
    inputs.assumptions.inflation,
  )
  const targetEndingBalanceMet =
    endingInvestableAssetsNominal + retirementCashReserveNominal >= targetEndingBalanceNominal
  const allRequiredCashFlowsFunded = firstUnfundedMonth === undefined
  const retirementCashReserveFullyFunded =
    targetRetirementCashReserveAtFireNominal -
      openingRetirementCashReserveAtFireNominal <= 1e-9

  return {
    retirementStartDate,
    projectionEndDate,
    months,
    allRequiredCashFlowsFunded,
    ...(firstUnfundedMonth === undefined ? {} : { firstUnfundedMonth }),
    endingInvestableAssetsNominal,
    targetRetirementCashReserveAtFireNominal,
    openingRetirementCashReserveAtFireNominal,
    endingRetirementCashReserveNominal: retirementCashReserveNominal,
    retirementCashUsedNominal,
    retirementCashReserveFullyFunded,
    minimumInvestedAssetsNominal: Number.isFinite(minimumInvestedAssetsNominal)
      ? minimumInvestedAssetsNominal
      : endingInvestableAssetsNominal,
    targetEndingBalanceNominal,
    targetEndingBalanceMet,
    feasible:
      retirementCashReserveFullyFunded &&
      allRequiredCashFlowsFunded &&
      targetEndingBalanceMet,
    warnings: resultWarnings,
  }
}

function commenceRetirementPhase(
  person: MutablePersonState,
  rules: SuperRuleSet,
  householdRetirementDate: ISODate,
): void {
  const result = calculateRetirementPhaseCommencement(
    {
      personId: person.personId,
      householdRetirementDate,
      personSuperAccessDate: person.exactAccessDate,
      eligibleSuper: person.accumulationSuperBalanceNominal,
      transferBalanceCapBasis: person.transferBalanceCapBasis,
    },
    rules,
  )
  if (result.status === 'transfer_balance_history_required') {
    throw new RangeError(
      `transfer balance history is required for ${person.personId}`,
    )
  }
  person.retirementPhaseSuperBalanceNominal +=
    result.retirementPhaseOpeningBalance
  person.accumulationSuperBalanceNominal =
    result.remainingAccumulationSuper
  person.retirementPhaseCommenced = true
}

function toWithdrawalState(
  nonSuperInvestmentsBalance: number,
  nonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal,
  minimumRingfencedOffsetBalance: number,
  people: readonly MutablePersonState[],
  atDate: ISODate,
): RetirementWithdrawalState {
  return {
    nonSuperInvestmentsBalance,
    nonSuperBalanceByPersonNominal: cloneNonSuperLedger(
      nonSuperBalanceByPersonNominal,
    ),
    minimumRingfencedOffsetBalance,
    people: people.map((person) => ({
      personId: person.personId,
      accumulationSuperBalance: person.accumulationSuperBalanceNominal,
      retirementPhaseSuperBalance: person.retirementPhaseSuperBalanceNominal,
      isSuperAccessible: compareISODates(person.exactAccessDate, atDate) <= 0,
    })),
  }
}

function applyWithdrawalState(
  withdrawalState: RetirementWithdrawalState,
  people: MutablePersonState[],
): void {
  for (const withdrawnPerson of withdrawalState.people) {
    const person = people.find(
      ({ personId }) => personId === withdrawnPerson.personId,
    )!
    person.accumulationSuperBalanceNominal =
      withdrawnPerson.accumulationSuperBalance
    person.retirementPhaseSuperBalanceNominal =
      withdrawnPerson.retirementPhaseSuperBalance
  }
}

function totalInvestableAssets(
  nonSuperBalanceNominal: number,
  people: readonly MutablePersonState[],
): number {
  return people.reduce(
    (total, person) =>
      total +
      person.accumulationSuperBalanceNominal +
      person.retirementPhaseSuperBalanceNominal,
    nonSuperBalanceNominal,
  )
}

function resolveRules<T>(
  resolution: RuleResolution<T>,
  ruleKind: 'super' | 'pension',
  transactionDate: ISODate,
): T {
  if (resolution.status === 'missing') {
    throw new RetirementProjectionRuleGapError(ruleKind, transactionDate)
  }
  return resolution.value
}

function addRuleWarnings<T>(
  warnings: ModelWarning[],
  resolution: RuleResolution<T>,
): void {
  if (resolution.status === 'missing') return
  if (resolution.projectedBeyondKnownHorizon) {
    addWarning(
      warnings,
      'RULES_PROJECTED_BEYOND_KNOWN_HORIZON',
      `${resolution.ruleKind} rules use ${resolution.appliedFuturePolicy === 'statutory_indexation' ? 'projected statutory indexation' : 'nominal holding'} beyond ${resolution.explicitKnownHorizonEnd ?? 'their known horizon'}.`,
    )
  }
  if (resolution.unsupportedStatutoryIndexation) {
    addWarning(
      warnings,
      'UNSUPPORTED_RULE_INDEXATION',
      `${resolution.ruleKind} statutory indexation is unsupported and held nominally.`,
    )
  }
}

function addWarning(
  warnings: ModelWarning[],
  code: ModelWarningCode,
  message: string,
): void {
  if (!warnings.some((warning) => warning.code === code)) {
    warnings.push({ code, message })
  }
}

function mergeWarnings(
  destination: ModelWarning[],
  source: readonly ModelWarning[],
): void {
  for (const warning of source) {
    addWarning(destination, warning.code, warning.message)
  }
}

function finite(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
  return value
}

function validateOptions(options: RetirementSimulationOptions): void {
  if (
    options.nonSuperTaxation !== undefined &&
    options.nonSuperTaxation !== 'legacy_effective_return' &&
    options.nonSuperTaxation !== 'person_progressive_ytd'
  ) {
    throw new RangeError('unsupported retirement non-super taxation mode')
  }
  if (
    options.nonSuperTaxation === 'person_progressive_ytd' &&
    options.sequenceOfReturnsScenario !== undefined
  ) {
    throw new RangeError(
      'person-progressive retirement taxation is not supported for effective-return SOR scenarios',
    )
  }
  if (
    options.nonSuperTaxation === 'person_progressive_ytd' &&
    (options.startingStateInstant !== undefined ||
      (options.simulationStartDate !== undefined &&
        options.simulationStartDate !== options.retirementStartDate))
  ) {
    throw new RangeError(
      'person-progressive retirement taxation requires a fresh retirement-start FY state',
    )
  }
  if (!isFirstDayOfMonth(options.retirementStartDate)) {
    throw new RangeError('retirementStartDate must be a first-of-month date')
  }
  if (!isFirstDayOfMonth(options.projectionEndDate)) {
    throw new RangeError('projectionEndDate must be a first-of-month date')
  }
  if (
    options.simulationStartDate !== undefined &&
    !isFirstDayOfMonth(options.simulationStartDate)
  ) {
    throw new RangeError('simulationStartDate must be a first-of-month date')
  }
  const simulationStartDate =
    options.simulationStartDate ?? options.retirementStartDate
  if (compareISODates(simulationStartDate, options.retirementStartDate) < 0) {
    throw new RangeError('simulationStartDate must not precede retirementStartDate')
  }
  if (compareISODates(options.projectionEndDate, simulationStartDate) < 0) {
    throw new RangeError('projectionEndDate must not precede simulationStartDate')
  }
  if (
    compareISODates(options.projectionEndDate, options.retirementStartDate) < 0
  ) {
    throw new RangeError('projectionEndDate must not precede retirementStartDate')
  }
  const inputPersonIds = new Set(options.inputs.people.map(({ id }) => id))
  const statePersonIds = new Set(
    options.startingState.people.map(({ personId }) => personId),
  )
  if (
    inputPersonIds.size !== statePersonIds.size ||
    [...inputPersonIds].some((id) => !statePersonIds.has(id))
  ) {
    throw new RangeError('starting person state must match input people')
  }
  const inputDebtIds = new Set(options.inputs.debts.map(({ id }) => id))
  const stateDebtIds = new Set(
    options.startingState.debts.map(({ debtId }) => debtId),
  )
  if (
    inputDebtIds.size !== stateDebtIds.size ||
    [...inputDebtIds].some((id) => !stateDebtIds.has(id))
  ) {
    throw new RangeError('starting debt state must match input debts')
  }
  finite(
    options.startingState.nonSuperInvestmentsBalanceNominal,
    'nonSuperInvestmentsBalanceNominal',
  )
  if (options.startingState.nonSuperInvestmentsBalanceNominal < 0) {
    throw new RangeError('nonSuperInvestmentsBalanceNominal must not be negative')
  }
  if (options.startingState.nonSuperBalanceByPersonNominal !== undefined) {
    reconcileNonSuperLedger(
      options.startingState.nonSuperBalanceByPersonNominal,
      options.startingState.nonSuperInvestmentsBalanceNominal,
      options.inputs.people.map(({ id }) => id),
    )
  }
  for (const person of options.startingState.people) {
    finite(
      person.accumulationSuperBalanceNominal,
      'accumulationSuperBalanceNominal',
    )
    finite(
      person.retirementPhaseSuperBalanceNominal,
      'retirementPhaseSuperBalanceNominal',
    )
    if (
      person.accumulationSuperBalanceNominal < 0 ||
      person.retirementPhaseSuperBalanceNominal < 0
    ) {
      throw new RangeError('starting super balances must not be negative')
    }
  }
  for (const debt of options.startingState.debts) {
    finite(debt.principalBalanceNominal, 'principalBalanceNominal')
    if (debt.principalBalanceNominal < 0) {
      throw new RangeError('principalBalanceNominal must not be negative')
    }
  }
}
