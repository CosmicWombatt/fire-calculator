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
import { annualRateComponentToMonthly, resolveRetiredNonSuperMonthlyReturn } from './nonSuperReturnSchedule'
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
  nonSuperInvestmentReturnNominal: number
  nonSuperInvestmentTaxDragNominal: number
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
  unfundedCashFlowNominal: number
  closingNonSuperBalanceNominal: number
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
  const nonSuperDecomposition = decomposeInvestmentReturn(inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax, inputs.assumptions.incomeReturnShare, inputs.assumptions.frankingCreditRate)
  const superEffectiveReturns = calculateSuperEffectiveReturns(decomposeInvestmentReturn(inputs.assumptions.superNominalReturnAfterFeesBeforeTax, inputs.assumptions.incomeReturnShare, inputs.assumptions.frankingCreditRate))
  const monthlyAccumulationReturn = annualEffectiveRateToMonthly(superEffectiveReturns.accumulation)
  const monthlyRetirementReturn = annualEffectiveRateToMonthly(superEffectiveReturns.retirement)
  const monthlyAccumulationTaxDragRate = annualRateComponentToMonthly(superEffectiveReturns.incomeTaxDragRate + superEffectiveReturns.cgtDragRate, superEffectiveReturns.accumulation, monthlyAccumulationReturn)
  const ringfencedOffsetEmergencyCashNominal = inputs.debts.reduce(
    (total, debt) => total + debt.minimumRingfencedOffsetBalance,
    0,
  )
  const months: RetirementSimulationMonth[] = []
  const resultWarnings: ModelWarning[] = []
  let firstUnfundedMonth: ISODate | undefined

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
    const nonSuperReturn = resolveRetiredNonSuperMonthlyReturn(inputs, month, rules)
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
            ringfencedOffsetEmergencyCashNominal,
            people,
            month,
          ),
          openingMortgagePayoffRequiredNominal,
        )
        applyWithdrawalState(payoff.updatedBalances, people)
        nonSuperBalanceNominal =
          payoff.updatedBalances.nonSuperInvestmentsBalance
        openingMortgagePayoffFundedNominal = payoff.amountSuccessfullyFunded
        openingMortgagePayoffUnfundedNominal = payoff.unfundedAmount

        for (const debt of inputs.debts) {
          if (debt.mortgageAtRetirement === 'pay_off') {
            debtBalances.set(debt.id, 0)
          }
        }
      }
    }

    const nonSuperReturnOpeningBalanceNominal = nonSuperBalanceNominal
    const nonSuperInvestmentReturnNominal = finite(
      resumesBeforeEndOfMonthCashFlows
        ? 0
        : nonSuperReturnOpeningBalanceNominal * nonSuperReturn.monthlyEffectiveReturn,
      'nonSuperInvestmentReturnNominal',
    )
    nonSuperBalanceNominal += nonSuperInvestmentReturnNominal
    const nonSuperInvestmentTaxDragNominal = resumesBeforeEndOfMonthCashFlows ? 0 : nonSuperReturnOpeningBalanceNominal * nonSuperReturn.monthlyIncomeTaxDragRate
    const estimatedFutureCgtDragNominal = resumesBeforeEndOfMonthCashFlows ? 0 : nonSuperReturnOpeningBalanceNominal * nonSuperReturn.monthlyEstimatedCgtDragRate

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
          : person.accumulationSuperBalanceNominal * monthlyAccumulationReturn,
        'accumulationReturnNominal',
      )
      const retirementPhaseReturnNominal = finite(
        resumesBeforeEndOfMonthCashFlows
          ? 0
          : person.retirementPhaseSuperBalanceNominal * monthlyRetirementReturn,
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

    const agePension = calculateAgePension(
      {
        relationshipStatus: inputs.household.relationshipStatus,
        homeownership: inputs.household.homeownership,
        assumeAgePensionResidenceEligible:
          inputs.household.assumeAgePensionResidenceEligible,
        assets: {
          nonSuperInvestmentsNominal: nonSuperBalanceNominal,
          ringfencedOffsetEmergencyCashNominal,
          // Earmarked payoff cash remains assessable while it exists.
          mortgageExcessOffsetNominal: [...excessOffsets.values()].reduce((sum, value) => sum + value, 0),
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
    let unfundedCashFlowNominal = openingMortgagePayoffUnfundedNominal

    if (endOfMonthCashSurplusBeforeWithdrawalsNominal >= 0) {
      nonSuperBalanceNominal += endOfMonthCashSurplusBeforeWithdrawalsNominal
    } else {
      const withdrawal = allocateRetirementWithdrawal(
        toWithdrawalState(
          nonSuperBalanceNominal,
          ringfencedOffsetEmergencyCashNominal,
          people,
          transactionDate,
        ),
        -endOfMonthCashSurplusBeforeWithdrawalsNominal,
      )
      applyWithdrawalState(withdrawal.updatedBalances, people)
      nonSuperBalanceNominal =
        withdrawal.updatedBalances.nonSuperInvestmentsBalance
      withdrawals = withdrawal.withdrawals
      amountFundedByWithdrawalsNominal =
        withdrawal.amountSuccessfullyFunded
      grossPortfolioWithdrawalsNominal = withdrawal.withdrawals.reduce(
        (sum, item) => sum + item.amount,
        0,
      )
      unfundedCashFlowNominal += withdrawal.unfundedAmount
    }

    if (unfundedCashFlowNominal > 0 && firstUnfundedMonth === undefined) {
      firstUnfundedMonth = month
    }
    const closingInvestableAssetsNominal = totalInvestableAssets(
      nonSuperBalanceNominal,
      people,
    )
    const monthResult: RetirementSimulationMonth = {
      month,
      transactionDate,
      openingNonSuperBalanceNominal,
      nonSuperInvestmentReturnNominal,
      nonSuperInvestmentTaxDragNominal,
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
      unfundedCashFlowNominal,
      closingNonSuperBalanceNominal: nonSuperBalanceNominal,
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
    endingInvestableAssetsNominal >= targetEndingBalanceNominal
  const allRequiredCashFlowsFunded = firstUnfundedMonth === undefined

  return {
    retirementStartDate,
    projectionEndDate,
    months,
    allRequiredCashFlowsFunded,
    ...(firstUnfundedMonth === undefined ? {} : { firstUnfundedMonth }),
    endingInvestableAssetsNominal,
    targetEndingBalanceNominal,
    targetEndingBalanceMet,
    feasible: allRequiredCashFlowsFunded && targetEndingBalanceMet,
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
  minimumRingfencedOffsetBalance: number,
  people: readonly MutablePersonState[],
  atDate: ISODate,
): RetirementWithdrawalState {
  return {
    nonSuperInvestmentsBalance,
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
