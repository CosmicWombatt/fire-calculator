import { australianRuleRepository } from '../rules/repository'
import { getEarliestModelledSuperAccess } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import {
  buildAccessibilityPeriods,
  type AccessibleSuperPoint,
} from './accessibilityPeriods'
import { compareISODates, lastDayOfMonth } from './dates'
import {
  simulateRetirement,
  type RetirementRuleResolver,
  type RetirementSimulationResult,
  type RetirementStartingState,
} from './retirementSimulation'
import { solveMinimumFeasible, type BisectionSolverResult } from './solver'
import {
  removeFromAccessibleAssets,
  type AccountWithdrawal,
  type RetirementWithdrawalState,
} from './withdrawalPolicy'
import { createNonSuperLedger } from './nonSuperLedger'
import {
  cloneFireMortgageDebtCharacterState,
  createZeroFireNonSuperState,
  reconcileFireNonSuperStateToLedger,
} from './fireInfrastructureState'

export interface PostSuperFundingGapInput {
  inputs: FireInputs
  candidateRetirementMonth: ISODate
  projectionEndDate: ISODate
  retirementStartingState: RetirementStartingState
  rules?: RetirementRuleResolver
  assessableIncomePerFortnightExcludingDeemingNominal?: number
}

export interface PostSuperCandidateEvaluation {
  x: number
  adjustmentApplied: boolean
  removalWithdrawals: readonly AccountWithdrawal[]
  simulation?: RetirementSimulationResult
  feasible: boolean
}

export interface PostSuperFundingGapResult {
  firstAccessibleSuperPointAtCandidate: AccessibleSuperPoint
  normalisedFirstAccessState: RetirementStartingState
  postSuperFundingGapAtFirstAccess: number
  solver: BisectionSolverResult
  solutionEvaluation: PostSuperCandidateEvaluation
}

interface PreparedFirstAccessState {
  point: AccessibleSuperPoint
  state: RetirementStartingState
  accessDateByPerson: ReadonlyMap<string, ISODate>
}

export function calculatePostSuperFundingGap(
  input: PostSuperFundingGapInput,
): PostSuperFundingGapResult {
  const prepared = prepareNormalisedFirstAccessState(input)
  const solver = solveMinimumFeasible(
    (x) => evaluatePreparedCandidate(input, prepared, x).feasible,
  )
  const solutionEvaluation = evaluatePreparedCandidate(
    input,
    prepared,
    solver.solution,
  )

  return {
    firstAccessibleSuperPointAtCandidate: prepared.point,
    normalisedFirstAccessState: prepared.state,
    postSuperFundingGapAtFirstAccess: solver.solution,
    solver,
    solutionEvaluation,
  }
}

/** Exposed for monotonicity and candidate-search equivalence tests. */
export function evaluatePostSuperFundingGapCandidate(
  input: PostSuperFundingGapInput,
  x: number,
): PostSuperCandidateEvaluation {
  return evaluatePreparedCandidate(
    input,
    prepareNormalisedFirstAccessState(input),
    x,
  )
}

function prepareNormalisedFirstAccessState(
  input: PostSuperFundingGapInput,
): PreparedFirstAccessState {
  const rules = input.rules ?? australianRuleRepository
  const accessDates = input.inputs.people.map((person) => ({
    personId: person.id,
    exactAccessDate: getEarliestModelledSuperAccess(
      person.dateOfBirth,
      input.candidateRetirementMonth,
      rules,
      input.inputs.asOfDate,
    ).exactAccessDate,
  }))
  const point = buildAccessibilityPeriods(
    input.candidateRetirementMonth,
    accessDates,
  ).firstAccessibleSuperPointAtCandidate

  if (point === null) {
    throw new RangeError('at least one person is required for super access')
  }

  const accessDateByPerson = new Map(
    accessDates.map(({ personId, exactAccessDate }) => [personId, exactAccessDate]),
  )
  if (point.instant === 'start_of_month') {
    return {
      point,
      state: cloneWithZeroNonSuper(input.retirementStartingState),
      accessDateByPerson,
    }
  }

  /*
   * The bridge deliberately starts with zero investable non-super. Pre-access
   * reserves are assumed to fund its reported shortfalls. The access-month
   * withdrawals are reversed below to recover the exact state after returns
   * and eligibility transition but before that month's cash flows.
   */
  const bridge = simulateRetirement({
    inputs: input.inputs,
    retirementStartDate: input.candidateRetirementMonth,
    projectionEndDate: point.month,
    startingState: cloneWithZeroNonSuper(input.retirementStartingState),
    enableProgressiveInvestmentTaxShadow: false,
    ...(input.rules === undefined ? {} : { rules: input.rules }),
    ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
      ? {}
      : {
          assessableIncomePerFortnightExcludingDeemingNominal:
            input.assessableIncomePerFortnightExcludingDeemingNominal,
        }),
  })
  const accessMonth = bridge.months.at(-1)!
  const personIds = accessMonth.people.map(({ personId }) => personId)
  const accessTransactionDate = lastDayOfMonth(point.month)
  const withdrawalByPersonAndAccount = new Map<string, number>()
  for (const withdrawal of accessMonth.withdrawals) {
    if (withdrawal.personId === undefined) continue
    const key = `${withdrawal.personId}:${withdrawal.accountType}`
    withdrawalByPersonAndAccount.set(
      key,
      (withdrawalByPersonAndAccount.get(key) ?? 0) + withdrawal.amount,
    )
  }

  return {
    point,
    accessDateByPerson,
    state: {
      nonSuperInvestmentsBalanceNominal: 0,
      nonSuperBalanceByPersonNominal: Object.fromEntries(
        personIds.map((id) => [id, 0]),
      ),
      fireNonSuperState: createZeroFireNonSuperState(personIds),
      people: accessMonth.people.map((person) => ({
        personId: person.personId,
        accumulationSuperBalanceNominal:
          person.closingAccumulationSuperBalanceNominal +
          (withdrawalByPersonAndAccount.get(
            `${person.personId}:accessible_accumulation_super`,
          ) ?? 0),
        retirementPhaseSuperBalanceNominal:
          person.closingRetirementPhaseSuperBalanceNominal +
          (withdrawalByPersonAndAccount.get(
            `${person.personId}:retirement_phase_super`,
          ) ?? 0),
        retirementPhaseCommenced:
          compareISODates(
            accessDateByPerson.get(person.personId)!,
            accessTransactionDate,
          ) <= 0 ||
          input.retirementStartingState.people.find(
            ({ personId }) => personId === person.personId,
          )!.retirementPhaseCommenced,
        ...copyTransferBalanceCapBasis(
          input.retirementStartingState.people.find(
            ({ personId }) => personId === person.personId,
          )!,
        ),
      })),
      debts: accessMonth.debts.map((debt) => {
        const continuesRepayments = debt.strategy === 'continue_repayments'
        return {
          debtId: debt.debtId,
          principalBalanceNominal: continuesRepayments
            ? debt.openingPrincipalBalanceNominal
            : 0,
          mortgageExcessOffsetNominal: continuesRepayments
            ? debt.openingMortgageExcessOffsetNominal
            : 0,
          debtCharacterState: cloneFireMortgageDebtCharacterState(
            continuesRepayments
              ? debt.openingDebtCharacterState
              : debt.closingDebtCharacterState,
          ),
        }
      }),
    },
  }
}

function evaluatePreparedCandidate(
  input: PostSuperFundingGapInput,
  prepared: PreparedFirstAccessState,
  x: number,
): PostSuperCandidateEvaluation {
  if (!Number.isFinite(x)) throw new RangeError('x must be finite')

  let adjustedState = cloneWithZeroNonSuper(prepared.state)
  let removalWithdrawals: readonly AccountWithdrawal[] = []

  if (x >= 0) {
    adjustedState.nonSuperInvestmentsBalanceNominal = x
    adjustedState.nonSuperBalanceByPersonNominal = createNonSuperLedger(
      x,
      input.inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
      input.inputs.people.map(({ id }) => id),
    )
  } else {
    const withdrawalState = toWithdrawalState(adjustedState, input, prepared)
    const removal = removeFromAccessibleAssets(withdrawalState, -x)
    if (!removal.success) {
      return {
        x,
        adjustmentApplied: false,
        removalWithdrawals: [],
        feasible: false,
      }
    }
    adjustedState = fromWithdrawalState(adjustedState, removal.updatedBalances)
    removalWithdrawals = removal.withdrawals
  }

  const simulation = simulateRetirement({
    inputs: input.inputs,
    retirementStartDate: input.candidateRetirementMonth,
    projectionEndDate: input.projectionEndDate,
    simulationStartDate: prepared.point.month,
    startingStateInstant:
      prepared.point.instant === 'start_of_month'
        ? 'start_of_month'
        : 'end_of_month_before_cashflows',
    startingState: adjustedState,
    enableProgressiveInvestmentTaxShadow: false,
    ...(input.rules === undefined ? {} : { rules: input.rules }),
    ...(input.assessableIncomePerFortnightExcludingDeemingNominal === undefined
      ? {}
      : {
          assessableIncomePerFortnightExcludingDeemingNominal:
            input.assessableIncomePerFortnightExcludingDeemingNominal,
        }),
  })

  return {
    x,
    adjustmentApplied: true,
    removalWithdrawals,
    simulation,
    feasible:
      simulation.allRequiredCashFlowsFunded &&
      simulation.targetEndingBalanceMet,
  }
}

function toWithdrawalState(
  state: RetirementStartingState,
  input: PostSuperFundingGapInput,
  { point, accessDateByPerson }: PreparedFirstAccessState,
): RetirementWithdrawalState {
  const atDate =
    point.instant === 'start_of_month' ? point.month : lastDayOfMonth(point.month)

  return {
    nonSuperInvestmentsBalance: state.nonSuperInvestmentsBalanceNominal,
    ...(state.nonSuperBalanceByPersonNominal === undefined ? {} : {
      nonSuperBalanceByPersonNominal: {
        ...state.nonSuperBalanceByPersonNominal,
      },
    }),
    minimumRingfencedOffsetBalance: input.inputs.debts.reduce(
      (sum, debt) => sum + debt.minimumRingfencedOffsetBalance,
      0,
    ),
    people: state.people.map((person) => ({
      personId: person.personId,
      accumulationSuperBalance: person.accumulationSuperBalanceNominal,
      retirementPhaseSuperBalance: person.retirementPhaseSuperBalanceNominal,
      isSuperAccessible:
        compareISODates(accessDateByPerson.get(person.personId)!, atDate) <= 0,
    })),
  }
}

function fromWithdrawalState(
  state: RetirementStartingState,
  withdrawn: RetirementWithdrawalState,
): RetirementStartingState {
  const nonSuperBalanceByPersonNominal =
    withdrawn.nonSuperBalanceByPersonNominal === undefined
      ? undefined
      : { ...withdrawn.nonSuperBalanceByPersonNominal }
  return {
    nonSuperInvestmentsBalanceNominal:
      withdrawn.nonSuperInvestmentsBalance,
    ...(nonSuperBalanceByPersonNominal === undefined ? {} : {
      nonSuperBalanceByPersonNominal,
    }),
    ...(state.fireNonSuperState === undefined || nonSuperBalanceByPersonNominal === undefined ? {} : {
      fireNonSuperState: reconcileFireNonSuperStateToLedger(
        state.fireNonSuperState,
        nonSuperBalanceByPersonNominal,
      ),
    }),
    people: state.people.map((person) => {
      const balance = withdrawn.people.find(
        ({ personId }) => personId === person.personId,
      )!
      return {
        ...person,
        accumulationSuperBalanceNominal: balance.accumulationSuperBalance,
        retirementPhaseSuperBalanceNominal:
          balance.retirementPhaseSuperBalance,
      }
    }),
    debts: state.debts.map((debt) => ({
      ...debt,
      ...(debt.debtCharacterState === undefined ? {} : {
        debtCharacterState: cloneFireMortgageDebtCharacterState(
          debt.debtCharacterState,
        ),
      }),
    })),
  }
}

function cloneWithZeroNonSuper(
  state: RetirementStartingState,
): RetirementStartingState & { nonSuperInvestmentsBalanceNominal: number } {
  const personIds = state.people.map(({ personId }) => personId)
  return {
    nonSuperInvestmentsBalanceNominal: 0,
    nonSuperBalanceByPersonNominal: Object.fromEntries(
      personIds.map((id) => [id, 0]),
    ),
    fireNonSuperState: createZeroFireNonSuperState(personIds),
    people: state.people.map((person) => ({ ...person })),
    debts: state.debts.map((debt) => ({
      ...debt,
      ...(debt.debtCharacterState === undefined ? {} : {
        debtCharacterState: cloneFireMortgageDebtCharacterState(
          debt.debtCharacterState,
        ),
      }),
    })),
  }
}

function copyTransferBalanceCapBasis(
  person: RetirementStartingState['people'][number],
): Pick<
  RetirementStartingState['people'][number],
  'transferBalanceCapBasis'
> {
  return person.transferBalanceCapBasis === undefined
    ? {}
    : { transferBalanceCapBasis: person.transferBalanceCapBasis }
}
