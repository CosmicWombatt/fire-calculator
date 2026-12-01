import { createProjectedAustralianRuleRepository } from '../rules/continuation'
import { NATIONAL_REAL_WAGE_GROWTH } from '../rules/indexation'
import type { PensionRuleSet, ResidentIncomeTaxRuleSet, RuleRepository, SuperRuleSet } from '../rules/repository'
import { ProjectionRuleGapError } from '../rules/ruleGapError'
import { buildVersionsUsed, summariseResolution } from '../rules/ruleSetSummary'
import { calculateContributions } from '../super/calculateContributions'
import { getEarliestModelledSuperAccess } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import type { ProjectionMonth } from '../types/projection'
import type { FireCapitalRequirement, FireResult, RuleSetSummary } from '../types/result'
import type { ModelWarning } from '../types/warnings'
import { buildWorkingAccumulationPath, nominalEmploymentInputs, type AccumulationMedicareLevyCalculator, type WorkingAccumulationMonth, type WorkingAccumulationPath } from './accumulate'
import { assessRuleCurrency } from './assessRuleCurrency'
import { searchEarliestFireDate, type CandidateFireSearchDiagnostics, type CandidateRetirementFeasibilityEvaluator } from './candidateFireSearch'
import { addCalendarMonths, calculateExactAge, calendarMonthsBetween, compareISODates, firstDayOfMonth, getMonthTargetAgeReached, getProjectionStartMonth } from './dates'
import type { FireCapitalRequirementCalculation } from './fireCapitalRequirement'
import { solveAuthoritativeCapitalRequirement, type AuthoritativeCapitalRequirementResult } from './authoritativeCapitalRequirement'
import { toAsOfReal } from './money'
import { MODEL_VERSION } from './modelVersion'
import { type RetirementSimulationResult, type RetirementStartingState } from './retirementSimulation'
import { sumNonSuperLedger } from './nonSuperLedger'
import { runSequenceOfReturns } from './runSequenceOfReturns'
import { searchReserveAwareRetirementDate } from './reserveAwareRetirementSearch'
import { validateFireDate } from './validateFireDate'
import { validateInputs, type InputValidationError } from './validateInputs'
import { cloneFireMortgageDebtCharacterState, cloneFireNonSuperState } from './fireInfrastructureState'
import { buildWorkingProjectionLedger } from './workingProjectionLedger'
import { buildRetirementProjectionLedger } from './retirementProjectionLedger'

type FirePlanRuleRepository = RuleRepository<ResidentIncomeTaxRuleSet, SuperRuleSet, PensionRuleSet>
type FireProjectionResult = Omit<FireResult, 'ruleCurrency'>

export interface CalculateFirePlanOptions {
  rules?: FirePlanRuleRepository
  calculateMedicareLevy?: AccumulationMedicareLevyCalculator
  evaluateRetirementFeasibility?: CandidateRetirementFeasibilityEvaluator
  /** Reference-test seam; production always builds the normal accumulation path. */
  accumulationPathOverride?: WorkingAccumulationPath
}

export class FireInputValidationError extends Error {
  readonly errors: readonly InputValidationError[]
  constructor(errors: readonly InputValidationError[]) {
    super(`Invalid FireInputs: ${errors.map(({ path }) => path).join(', ')}`)
    this.name = 'FireInputValidationError'
    this.errors = errors
  }
}

export function calculateFirePlan(inputs: FireInputs, options: CalculateFirePlanOptions = {}): FireResult {
  const result = projectFirePlan(inputs, options)
  const ruleCurrency = assessRuleCurrency(result.asOfDate)
  if (ruleCurrency.overdue) {
    result.warnings.push({
      code: 'RULES_REFRESH_OVERDUE',
      message: 'Government rules may be out of date',
    })
  }
  return { ...result, ruleCurrency }
}

function projectFirePlan(inputs: FireInputs, options: CalculateFirePlanOptions): FireProjectionResult {
  const inputValidation = validateInputs(inputs, options.rules)
  if (!inputValidation.valid) throw new FireInputValidationError(inputValidation.errors)

  const rules = options.rules ?? createProjectedAustralianRuleRepository(inputs.assumptions.inflation)
  const projectionStartDate = getProjectionStartMonth(inputs.asOfDate)
  const youngestPerson = [...inputs.people].sort((a, b) => compareISODates(b.dateOfBirth, a.dateOfBirth))[0]!
  const projectionEndDate = getMonthTargetAgeReached(youngestPerson.dateOfBirth, inputs.assumptions.targetAge)
  const accumulationPath = options.accumulationPathOverride ?? buildWorkingAccumulationPath({
    inputs,
    projectionStartDate,
    projectionEndDate,
    ...(options.calculateMedicareLevy === undefined ? {} : { calculateMedicareLevy: options.calculateMedicareLevy }),
    rules,
  })
  const asOfSuperResolution = rules.resolveSuper(inputs.asOfDate)
  if (asOfSuperResolution.status === 'missing') throw new ProjectionRuleGapError('super', inputs.asOfDate)

  const search = searchEarliestFireDate({
    inputs,
    accumulationPath,
    projectionEndDate,
    rules,
    ...(options.evaluateRetirementFeasibility === undefined ? {} : { evaluateRetirementFeasibility: options.evaluateRetirementFeasibility }),
  })
  const modelLimitationWarnings: ModelWarning[] = [
    {
      code: 'MLS_NOT_MODELLED',
      message: 'Medicare Levy Surcharge is outside the v1 model.',
    },
    {
      code: 'HELP_NOT_MODELLED',
      message: 'HELP/HECS repayments are outside the v1 model.',
    },
  ]
  const baseWarnings = mergeWarnings(
    collectWorkingWarnings(accumulationPath),
    modelLimitationWarnings,
  )
  const common = {
    concessionalCapHeadroomRealByPerson: calculateHeadroom(inputs, asOfSuperResolution.value),
  }
  const calculateImmediateRequirement = (): {
    totalRequiredAccessibleCapitalReal: number | null
    authoritative?: AuthoritativeCapitalRequirementResult
    warnings: ModelWarning[]
  } => {
    const retirementStartingState = toRetirementOpeningState(
      findOpeningMonth(accumulationPath, projectionStartDate),
    )
    try {
      const authoritative = solveAuthoritativeCapitalRequirement({
        inputs,
        retirementStartDate: projectionStartDate,
        projectionEndDate,
        retirementStartingState,
        rules,
      })
      const years = yearsFromAsOf(inputs.asOfDate, projectionStartDate)
      const authoritativeReal = toAsOfReal(
        authoritative.requiredAccessibleCapitalAtRetirementNominal,
        years,
        inputs.assumptions.inflation,
      )
      return {
        totalRequiredAccessibleCapitalReal: authoritativeReal,
        authoritative,
        warnings: collectImmediatePensionWarnings(authoritative),
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return {
        totalRequiredAccessibleCapitalReal: null,
        warnings: [{
          code: 'SOLVER_FAILED_TO_BRACKET',
          message: `Immediate-retirement capital requirement could not be calculated: ${message}`,
        }],
      }
    }
  }

  if (search.fireDate === null) {
    const immediate = calculateImmediateRequirement()
    const projection = buildWorkingProjection(inputs, accumulationPath.months, rules)
    return {
      modelVersion: MODEL_VERSION,
      asOfDate: inputs.asOfDate,
      projectionStartDate,
      projectionEndDate,
      financialIndependenceDate: null,
      strategyReadyDate: null,
      fireDate: null,
      fireAgeByPerson: null,
      yearsToFire: null,
      fireNumberTodayReal:
        immediate.totalRequiredAccessibleCapitalReal,
      capitalRequirementAtFire: null,
      accessibleNonSuperAtFireReal: null,
      ringfencedOffsetEmergencyCashAtFireReal: inputs.debts.reduce((sum, debt) => sum + debt.minimumRingfencedOffsetBalance, 0),
      mortgageExcessOffsetAtFireReal: 0,
      mortgageOffsetBalanceAtFireReal: inputs.debts.reduce((sum, debt) => sum + debt.minimumRingfencedOffsetBalance, 0),
      capitalSurplusAtFireReal: null,
      additionalWorkAfterFireMonths: inputs.assumptions.additionalWorkAfterFireMonths,
      targetAge: inputs.assumptions.targetAge,
      targetEndingBalanceReal: inputs.assumptions.targetEndingBalanceReal,
      projectedEndingBalanceAtFireReal: null,
      additionalProjectedLegacyFromAdditionalWorkReal: null,
      ...common,
      ruleSetSummary: buildRuleSetSummary(inputs, rules, projectionEndDate, projection),
      assumptionsSummary: {
        ...inputs.assumptions,
        nonSuperOwnershipShareByPerson: inputs.nonSuper.ownershipShareByPerson,
        nonSuperFutureAdditionsOwnershipShareByPerson:
          inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
        investmentReturnTaxMethod: 'working analytical marginal tax; normal retirement person-progressive FY tax',
        searchDiagnostics: search.diagnostics,
        performanceDiagnostics: {
          workingAccumulationPathBuilds: 1,
          totalCandidateMonthsExamined:
            search.diagnostics.candidateMonthsExamined.length,
          candidatesRejectedByPreSuperTest:
            search.diagnostics.candidatesRejectedByPreSuperTest,
          postAccessFeasibilitySimulationsExecuted:
            search.diagnostics.postAccessFeasibilitySimulationsExecuted,
          fullProgressiveCandidateSimulationsExecuted:
            search.diagnostics.fullProgressiveCandidateSimulationsExecuted,
          safeStructuralRejections:
            search.diagnostics.safeStructuralRejections,
          signedGapSolverCalls: 0,
          signedGapSolverIterations: 0,
          authoritativeCapitalSolverCalls: 1,
          authoritativeCapitalSolverIterations: immediate.authoritative?.iterations ?? 0,
          authoritativeCapitalSolverSimulations:
            immediate.authoritative?.simulationsExecuted ?? 0,
          capitalRequirementAtFireSimulations: 0,
          fireNumberTodaySimulations:
            immediate.authoritative?.simulationsExecuted ?? 0,
          sorRuns: 0,
          totalRetirementSimulations:
            search.diagnostics.fullProgressiveCandidateSimulationsExecuted +
            (immediate.authoritative?.simulationsExecuted ?? 0),
        },
      },
      superAccessByPerson: buildSuperAccessSummary(inputs, rules, null, projection),
      sequenceOfReturns: null,
      validation: { authoritativeRetirementSimulationValidated: null },
      warnings: mergeWarnings(baseWarnings, immediate.warnings),
      firstUnfundedMonthInProjection: findFirstUnfundedMonthInProjection(projection),
      projection,
    }
  }

  const financialIndependenceDate = search.fireDate
  const thresholdValidation = validateFireDate({
    inputs,
    accumulationPath,
    fireDate: financialIndependenceDate,
    projectionEndDate,
    rules,
    calculateCapitalRequirement: false,
  })
  const reserveMonths = inputs.assumptions.retirementCashReserveMonths
  const strategySearch = reserveMonths === 0
    ? null
    : searchReserveAwareRetirementDate({
        inputs,
        accumulationPath,
        projectionEndDate,
        startDate: financialIndependenceDate,
        rules,
      })
  const strategyReadyDate = reserveMonths === 0
    ? financialIndependenceDate
    : strategySearch!.retirementDate
  if (strategyReadyDate === null) {
    const immediate = calculateImmediateRequirement()
    return buildNoStrategyReadyResult({
      inputs,
      rules,
      accumulationPath,
      projectionStartDate,
      projectionEndDate,
      financialIndependenceDate,
      fireNumberTodayReal:
        immediate.totalRequiredAccessibleCapitalReal,
      immediateAuthoritativeRequirement: immediate.authoritative,
      thresholdValidation,
      searchDiagnostics: search.diagnostics,
      strategyCandidateMonthsExamined:
        strategySearch!.candidateMonthsExamined,
      strategySimulationsExecuted: strategySearch!.simulationsExecuted,
      common,
      warnings: mergeWarnings(baseWarnings, immediate.warnings),
    })
  }
  const minimumRetirementDateFromExtraWork = addCalendarMonths(
    financialIndependenceDate,
    inputs.assumptions.additionalWorkAfterFireMonths,
  )
  const initialFinalCandidate = compareISODates(
    strategyReadyDate,
    minimumRetirementDateFromExtraWork,
  ) >= 0
    ? strategyReadyDate
    : minimumRetirementDateFromExtraWork
  const finalStrategySearch = searchReserveAwareRetirementDate({
    inputs,
    accumulationPath,
    projectionEndDate,
    startDate: initialFinalCandidate,
    rules,
    requireFullRetirementCashReserve: reserveMonths > 0,
    requireCoreFeasibility: reserveMonths > 0,
    knownCoreCandidateSimulation: search.winningCandidate ?? undefined,
    knownCandidateSimulation:
      strategySearch?.winningCandidate?.knownSimulation ??
      search.winningCandidate ?? undefined,
  })
  const fireDate = finalStrategySearch.retirementDate
  if (fireDate === null || compareISODates(fireDate, projectionEndDate) > 0) {
    const immediate = calculateImmediateRequirement()
    return buildNoStrategyReadyResult({
      inputs,
      rules,
      accumulationPath,
      projectionStartDate,
      projectionEndDate,
      financialIndependenceDate,
      strategyReadyDate,
      fireNumberTodayReal:
        immediate.totalRequiredAccessibleCapitalReal,
      immediateAuthoritativeRequirement: immediate.authoritative,
      thresholdValidation,
      searchDiagnostics: search.diagnostics,
      strategyCandidateMonthsExamined: [
        ...(strategySearch?.candidateMonthsExamined ?? []),
        ...(finalStrategySearch?.candidateMonthsExamined ?? []),
      ],
      strategySimulationsExecuted:
        (strategySearch?.simulationsExecuted ?? 0) +
        finalStrategySearch.simulationsExecuted,
      common,
      warnings: mergeWarnings(baseWarnings, immediate.warnings),
    })
  }
  const validation = validateFireDate({
    inputs,
    accumulationPath,
    fireDate,
    projectionEndDate,
    rules,
    reserveAware: reserveMonths > 0,
    recordProjectionLedger: true,
  })
  const immediate = fireDate === projectionStartDate
    ? {
        totalRequiredAccessibleCapitalReal:
          validation.capitalRequirement
            ?.totalRequiredAccessibleCapitalAtFireReal ?? null,
        authoritative: validation.authoritativeCapitalRequirement,
        warnings: collectImmediatePensionWarnings(validation.authoritativeCapitalRequirement),
      }
    : calculateImmediateRequirement()
  const fireNumberTodayReal =
    immediate.totalRequiredAccessibleCapitalReal
  const fireCandidate = findOpeningMonth(accumulationPath, fireDate)
  const fireYears = yearsFromAsOf(inputs.asOfDate, fireDate)
  const accessibleNonSuperAtFireReal = toAsOfReal(fireCandidate.openingNonSuperBalanceNominal, fireYears, inputs.assumptions.inflation)
  const capitalSurplusAtFireReal = validation.capitalSurplusAtFireNominal === undefined
    ? null
    : toAsOfReal(
        validation.capitalSurplusAtFireNominal,
        fireYears,
        inputs.assumptions.inflation,
      )
  const estimatedDebtRecyclingTaxBenefitToFireReal = inputs.debts.some(
    ({ debtRecycling }) => debtRecycling?.enabled === true,
  )
    ? accumulationPath.months
        .filter(({ month }) => compareISODates(month, fireDate) < 0)
        .reduce(
          (sum, month) => sum + toAsOfReal(
            month.deductibleInterestTaxBenefitNominal ?? 0,
            yearsFromAsOf(inputs.asOfDate, month.month),
            inputs.assumptions.inflation,
          ),
          0,
        )
    : null
  const endingYears = yearsFromAsOf(inputs.asOfDate, projectionEndDate)
  const endingAtThresholdReal = toAsOfReal(thresholdValidation.retirementSimulation!.endingInvestableAssetsNominal, endingYears, inputs.assumptions.inflation)
  const endingAtFireReal = toAsOfReal(
    validation.retirementSimulation!.endingInvestableAssetsNominal +
      validation.retirementSimulation!.endingRetirementCashReserveNominal,
    endingYears,
    inputs.assumptions.inflation,
  )
  const sequenceOfReturns = runSequenceOfReturns({
    inputs,
    fireDate,
    projectionEndDate,
    startingState: toRetirementOpeningState(fireCandidate),
    rules,
  })
  const sorRuns = sequenceOfReturns.scenarios.length
  const expectedScenarioFailed = sequenceOfReturns.scenarios.some(
    ({ id, passed }) => id === 'expected' && !passed,
  )
  const warnings = mergeWarnings(mergeWarnings(
    collectWorkingWarnings(accumulationPath, fireDate),
    modelLimitationWarnings,
  ), [
    ...thresholdValidation.warnings,
    ...validation.warnings,
    ...validation.retirementSimulation!.warnings,
    ...immediate.warnings,
    ...(expectedScenarioFailed ? [{
      code: 'AUTHORITATIVE_SIMULATION_INCONSISTENCY' as const,
      message: 'The expected sequence-of-returns scenario failed.',
    }] : []),
  ])
  const immediateSolveWasReused = fireDate === projectionStartDate
  const signedGapSolver = validation.capitalRequirement?.postSuperFundingGapCalculation?.solver
  const signedGapSolverCalls = signedGapSolver === undefined ? 0 : 1
  const signedGapSolverIterations = signedGapSolver?.iterations ?? 0
  const authoritativeCapitalSolverCalls = immediateSolveWasReused ? 1 : 2
  const authoritativeCapitalSolverIterations =
    (immediateSolveWasReused ? 0 : immediate.authoritative?.iterations ?? 0) +
    (validation.authoritativeCapitalRequirement?.iterations ?? 0)
  const authoritativeCapitalSolverSimulations =
    (immediateSolveWasReused
      ? 0
      : immediate.authoritative?.simulationsExecuted ?? 0) +
    (validation.authoritativeCapitalRequirement?.simulationsExecuted ?? 0)
  const capitalRequirementAtFireSimulations =
    validation.authoritativeCapitalRequirement?.simulationsExecuted ?? 0
  const fireNumberTodaySimulations = immediateSolveWasReused
    ? 0
    : immediate.authoritative?.simulationsExecuted ?? 0
  const reserveAwareCandidateMonthsExamined = [
    ...(strategySearch?.candidateMonthsExamined ?? []),
    ...(finalStrategySearch?.candidateMonthsExamined ?? []),
  ]
  const reserveAwareSimulationsExecuted =
    (strategySearch?.simulationsExecuted ?? 0) +
    finalStrategySearch.simulationsExecuted
  const totalProgressiveCandidatesExamined =
    search.diagnostics.candidateMonthsExamined.length +
    reserveAwareCandidateMonthsExamined.length
  const projection = buildCombinedProjection(inputs, accumulationPath, rules, fireDate, validation.retirementSimulation!)
  return {
    modelVersion: MODEL_VERSION,
    asOfDate: inputs.asOfDate,
    projectionStartDate,
    projectionEndDate,
    financialIndependenceDate,
    strategyReadyDate,
    fireDate,
    fireAgeByPerson: agesByPerson(inputs, fireDate),
    yearsToFire: calendarMonthsBetween(firstDayOfMonth(inputs.asOfDate), fireDate) / 12,
    fireNumberTodayReal,
    capitalRequirementAtFire: validation.capitalRequirement === undefined
      ? null
      : toPublicCapitalRequirement(validation.capitalRequirement),
    accessibleNonSuperAtFireReal,
    ringfencedOffsetEmergencyCashAtFireReal: toAsOfReal(fireCandidate.ringfencedOffsetEmergencyCashNominal, fireYears, inputs.assumptions.inflation),
    mortgageExcessOffsetAtFireReal: toAsOfReal(fireCandidate.openingMortgageExcessOffsetNominal, fireYears, inputs.assumptions.inflation),
    mortgageOffsetBalanceAtFireReal: toAsOfReal(fireCandidate.ringfencedOffsetEmergencyCashNominal + fireCandidate.openingMortgageExcessOffsetNominal, fireYears, inputs.assumptions.inflation),
    capitalSurplusAtFireReal,
    estimatedDebtRecyclingTaxBenefitToFireReal,
    additionalWorkAfterFireMonths: inputs.assumptions.additionalWorkAfterFireMonths,
    targetAge: inputs.assumptions.targetAge,
    targetEndingBalanceReal: inputs.assumptions.targetEndingBalanceReal,
    projectedEndingBalanceAtFireReal: endingAtFireReal,
    additionalProjectedLegacyFromAdditionalWorkReal: endingAtFireReal - endingAtThresholdReal,
    ...common,
    ruleSetSummary: buildRuleSetSummary(inputs, rules, projectionEndDate, projection),
    assumptionsSummary: {
      ...inputs.assumptions,
      nonSuperOwnershipShareByPerson: inputs.nonSuper.ownershipShareByPerson,
      nonSuperFutureAdditionsOwnershipShareByPerson:
        inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
      investmentReturnTaxMethod: 'working analytical marginal tax; normal retirement person-progressive FY tax',
      searchDiagnostics: search.diagnostics,
      performanceDiagnostics: {
        workingAccumulationPathBuilds: 1,
        totalCandidateMonthsExamined: totalProgressiveCandidatesExamined,
        candidatesRejectedByPreSuperTest:
          search.diagnostics.candidatesRejectedByPreSuperTest,
        postAccessFeasibilitySimulationsExecuted:
          search.diagnostics.postAccessFeasibilitySimulationsExecuted +
          reserveAwareSimulationsExecuted,
        fullProgressiveCandidateSimulationsExecuted:
          search.diagnostics.fullProgressiveCandidateSimulationsExecuted +
          reserveAwareSimulationsExecuted,
        safeStructuralRejections:
          search.diagnostics.safeStructuralRejections,
        signedGapSolverCalls,
        signedGapSolverIterations,
        authoritativeCapitalSolverCalls,
        authoritativeCapitalSolverIterations,
        authoritativeCapitalSolverSimulations,
        capitalRequirementAtFireSimulations,
        fireNumberTodaySimulations,
        sorRuns,
        totalRetirementSimulations:
          search.diagnostics.fullProgressiveCandidateSimulationsExecuted +
          reserveAwareSimulationsExecuted +
          authoritativeCapitalSolverSimulations +
          sorRuns +
          2, // One forward simulation for each of the core FI and final FIRE validations.
        reserveAwareCandidateMonthsExamined,
      },
    },
    superAccessByPerson: buildSuperAccessSummary(inputs, rules, fireDate, projection),
    balancesAtFire: buildBalancesAtFire(inputs, fireCandidate, fireYears),
    mortgagesAtFire: buildMortgagesAtFire(inputs, fireCandidate, fireYears),
    sequenceOfReturns,
    // A failed core-FI rerun (§14.9) reports its own validation; the solve only runs at fireDate.
    validation: thresholdValidation.validation.authoritativeRetirementSimulationValidated === false
      ? {
          ...thresholdValidation.validation,
          ...(validation.validation.solverError === undefined ? {} : { solverError: validation.validation.solverError }),
        }
      : validation.validation,
    warnings,
    firstUnfundedMonthInProjection: findFirstUnfundedMonthInProjection(projection),
    projection,
  }
}

function buildNoStrategyReadyResult(input: {
  inputs: FireInputs
  rules: FirePlanRuleRepository
  accumulationPath: WorkingAccumulationPath
  projectionStartDate: ISODate
  projectionEndDate: ISODate
  financialIndependenceDate: ISODate
  strategyReadyDate?: ISODate
  fireNumberTodayReal: number | null
  immediateAuthoritativeRequirement?: AuthoritativeCapitalRequirementResult
  thresholdValidation: ReturnType<typeof validateFireDate>
  searchDiagnostics: CandidateFireSearchDiagnostics
  strategyCandidateMonthsExamined: readonly ISODate[]
  strategySimulationsExecuted: number
  common: Pick<FireResult, 'concessionalCapHeadroomRealByPerson'>
  warnings: ModelWarning[]
}): FireProjectionResult {
  const warnings = mergeWarnings(input.warnings, [
    ...input.thresholdValidation.warnings,
    ...(input.thresholdValidation.retirementSimulation?.warnings ?? []),
  ])
  const projection = buildWorkingProjection(input.inputs, input.accumulationPath.months, input.rules)
  return {
    modelVersion: MODEL_VERSION,
    asOfDate: input.inputs.asOfDate,
    projectionStartDate: input.projectionStartDate,
    projectionEndDate: input.projectionEndDate,
    financialIndependenceDate: input.financialIndependenceDate,
    strategyReadyDate: input.strategyReadyDate ?? null,
    fireDate: null,
    fireAgeByPerson: null,
    yearsToFire: null,
    fireNumberTodayReal: input.fireNumberTodayReal,
    capitalRequirementAtFire: null,
    accessibleNonSuperAtFireReal: null,
    ringfencedOffsetEmergencyCashAtFireReal: input.inputs.debts.reduce(
      (sum, debt) => sum + debt.minimumRingfencedOffsetBalance,
      0,
    ),
    mortgageExcessOffsetAtFireReal: 0,
    mortgageOffsetBalanceAtFireReal: input.inputs.debts.reduce(
      (sum, debt) => sum + debt.minimumRingfencedOffsetBalance,
      0,
    ),
    capitalSurplusAtFireReal: null,
    additionalWorkAfterFireMonths:
      input.inputs.assumptions.additionalWorkAfterFireMonths,
    targetAge: input.inputs.assumptions.targetAge,
    targetEndingBalanceReal: input.inputs.assumptions.targetEndingBalanceReal,
    projectedEndingBalanceAtFireReal: null,
    additionalProjectedLegacyFromAdditionalWorkReal: null,
    ...input.common,
    ruleSetSummary: buildRuleSetSummary(input.inputs, input.rules, input.projectionEndDate, projection),
    assumptionsSummary: {
      ...input.inputs.assumptions,
      nonSuperOwnershipShareByPerson:
        input.inputs.nonSuper.ownershipShareByPerson,
      nonSuperFutureAdditionsOwnershipShareByPerson:
        input.inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
      investmentReturnTaxMethod:
        'working analytical marginal tax; normal retirement person-progressive FY tax',
      searchDiagnostics: input.searchDiagnostics,
      reserveAwareCandidateMonthsExamined:
        input.strategyCandidateMonthsExamined,
      performanceDiagnostics: {
        workingAccumulationPathBuilds: 1,
        totalCandidateMonthsExamined:
          input.searchDiagnostics.candidateMonthsExamined.length +
          input.strategyCandidateMonthsExamined.length,
        candidatesRejectedByPreSuperTest:
          input.searchDiagnostics.candidatesRejectedByPreSuperTest,
        postAccessFeasibilitySimulationsExecuted:
          input.searchDiagnostics.postAccessFeasibilitySimulationsExecuted +
          input.strategySimulationsExecuted,
        fullProgressiveCandidateSimulationsExecuted:
          input.searchDiagnostics.fullProgressiveCandidateSimulationsExecuted +
          input.strategySimulationsExecuted,
        safeStructuralRejections:
          input.searchDiagnostics.safeStructuralRejections,
        reserveAwareCandidateMonthsExamined:
          input.strategyCandidateMonthsExamined,
        signedGapSolverCalls: 0,
        signedGapSolverIterations: 0,
        authoritativeCapitalSolverCalls: 1,
        authoritativeCapitalSolverIterations:
          input.immediateAuthoritativeRequirement?.iterations ?? 0,
          authoritativeCapitalSolverSimulations:
            input.immediateAuthoritativeRequirement?.simulationsExecuted ?? 0,
          capitalRequirementAtFireSimulations: 0,
          fireNumberTodaySimulations:
            input.immediateAuthoritativeRequirement?.simulationsExecuted ?? 0,
          sorRuns: 0,
          totalRetirementSimulations:
            input.searchDiagnostics.fullProgressiveCandidateSimulationsExecuted +
            input.strategySimulationsExecuted +
            (input.immediateAuthoritativeRequirement?.simulationsExecuted ?? 0) +
            1, // Core FI validation still runs when there is no final FIRE date.
      },
    },
    superAccessByPerson: buildSuperAccessSummary(input.inputs, input.rules, null, projection),
    sequenceOfReturns: null,
    validation: input.thresholdValidation.validation,
    warnings,
    firstUnfundedMonthInProjection: findFirstUnfundedMonthInProjection(projection),
    projection,
  }
}

function calculateHeadroom(inputs: FireInputs, superRules: SuperRuleSet): Record<string, number> {
  const asOfMonth = firstDayOfMonth(inputs.asOfDate)
  return Object.fromEntries(inputs.people.map((person) => {
    const asOfEmployment = nominalEmploymentInputs(person, inputs, asOfMonth, superRules)
    return [person.id, calculateContributions(asOfEmployment, superRules).additionalConcessionalContributionHeadroom]
  }))
}

function buildRuleSetSummary(
  inputs: FireInputs,
  rules: FirePlanRuleRepository,
  projectionEndDate: ISODate,
  projection: readonly ProjectionMonth[],
): RuleSetSummary {
  const { asOfDate } = inputs
  const { inflation } = inputs.assumptions
  const months = projection.map(({ date }) => ({
    month: date,
    resolveAt: date < asOfDate ? asOfDate : date,
  }))
  return {
    asOf: {
      tax: summariseResolution(rules.resolveTax(asOfDate)),
      medicare: summariseResolution(rules.resolveMedicare(asOfDate)),
      super: summariseResolution(rules.resolveSuper(asOfDate)),
      pension: summariseResolution(rules.resolvePension(asOfDate)),
    },
    projectionEnd: {
      tax: summariseResolution(rules.resolveTax(projectionEndDate)),
      medicare: summariseResolution(rules.resolveMedicare(projectionEndDate)),
      super: summariseResolution(rules.resolveSuper(projectionEndDate)),
      pension: summariseResolution(rules.resolvePension(projectionEndDate)),
    },
    versionsUsed: {
      tax: buildVersionsUsed(months, (date) => rules.resolveTax(date)),
      medicare: buildVersionsUsed(months, (date) => rules.resolveMedicare(date)),
      super: buildVersionsUsed(months, (date) => rules.resolveSuper(date)),
      pension: buildVersionsUsed(months, (date) => rules.resolvePension(date)),
    },
    methodology: {
      cpiProxy: inflation,
      nationalRealWageGrowthProxy: NATIONAL_REAL_WAGE_GROWTH,
      nationalNominalWageGrowthProxy: inflation + NATIONAL_REAL_WAGE_GROWTH,
      deductions: 'single expected-total input with statutory standard-deduction floor',
      agePensionRate: 'combined maximum rate projected at March and September using Inflation',
    },
  }
}

function buildSuperAccessSummary(inputs: FireInputs, rules: FirePlanRuleRepository, retirementDate: ISODate | null, projection: ProjectionMonth[]): FireResult['superAccessByPerson'] {
  const projectionStart = getProjectionStartMonth(inputs.asOfDate)
  return Object.fromEntries(inputs.people.map((person) => {
    const accessDate = getEarliestModelledSuperAccess(
      person.dateOfBirth, retirementDate ?? projectionStart, rules, inputs.asOfDate,
    ).exactAccessDate
    const accessMonth = firstDayOfMonth(accessDate)
    const row = compareISODates(accessMonth, projectionStart) < 0
      ? projection[0]
      : projection.find(({ date }) => date === accessMonth)
    const state = row?.people.find(({ id }) => id === person.id)
    const projectedBalanceAtAccessReal = state === undefined
      ? null
      : state.superAccumulationBalanceReal + state.superRetirementBalanceReal
    return [person.id, { accessDate, projectedBalanceAtAccessReal }]
  }))
}

function buildBalancesAtFire(inputs: FireInputs, candidate: WorkingAccumulationMonth, years: number) {
  const real = (amount: number) => toAsOfReal(amount, years, inputs.assumptions.inflation)
  return {
    nonSuperReal: real(candidate.openingNonSuperBalanceNominal),
    nonSuperRealByPerson: Object.fromEntries(
      Object.entries(candidate.openingNonSuperBalanceByPersonNominal)
        .map(([id, balance]) => [id, real(balance)]),
    ),
    ringfencedOffsetEmergencyCashReal: real(candidate.ringfencedOffsetEmergencyCashNominal),
    mortgageExcessOffsetReal: real(candidate.openingMortgageExcessOffsetNominal),
    mortgageOffsetBalanceReal: real(candidate.ringfencedOffsetEmergencyCashNominal + candidate.openingMortgageExcessOffsetNominal),
    superRealByPerson: Object.fromEntries(candidate.people.map((person) => [person.id, real(person.openingSuperBalanceNominal)])),
    debtReal: real(candidate.debts.reduce((sum, debt) => sum + debt.openingPrincipalBalanceNominal, 0)),
  }
}

function findFirstUnfundedMonthInProjection(projection: readonly ProjectionMonth[]): ISODate | null {
  return projection.find(({ unfundedCashFlowReal }) => unfundedCashFlowReal > 0)?.date ?? null
}

function buildWorkingProjection(inputs: FireInputs, months: readonly WorkingAccumulationMonth[], rules: FirePlanRuleRepository): ProjectionMonth[] {
  if (months.length === 0) return []

  const unrestrictedAccessDates = new Map(inputs.people.map((person) => [
    person.id,
    getEarliestModelledSuperAccess(person.dateOfBirth, months[0]!.month, rules, inputs.asOfDate).age65Date,
  ]))
  return months.map((month) => workingProjectionMonth(inputs, month, unrestrictedAccessDates))
}

function buildCombinedProjection(inputs: FireInputs, path: WorkingAccumulationPath, rules: FirePlanRuleRepository, retirementDate: ISODate, simulation: RetirementSimulationResult): ProjectionMonth[] {
  const working = buildWorkingProjection(
    inputs, path.months.filter(({ month }) => compareISODates(month, retirementDate) < 0), rules,
  )
  const retirement: ProjectionMonth[] = simulation.months.map((month) => {
    const real = realAtMonth(inputs, month.month)
    const nonSuperBalanceRealByPerson = Object.fromEntries(
      Object.entries(month.closingNonSuperBalanceByPersonNominal)
        .map(([id, balance]) => [id, real(balance)]),
    )
    const accessibleSuper = month.people.reduce((sum, person) => sum + (person.superAccessibleForEndOfMonth ? person.closingAccumulationSuperBalanceNominal + person.closingRetirementPhaseSuperBalanceNominal : 0), 0)
    return {
      date: month.month,
      people: month.people.map((person) => ({
        id: person.personId,
        exactAge: person.exactAgeAtMonthEnd,
        nonSuperBalanceReal: nonSuperBalanceRealByPerson[person.personId]!,
        retirementOrdinaryInvestmentTaxReal: real(
          month.progressiveInvestmentTax?.byPerson[person.personId]?.monthlyProgressiveTaxSettlementNominal ?? 0,
        ),
        superAccumulationBalanceReal: real(person.closingAccumulationSuperBalanceNominal),
        superRetirementBalanceReal: real(person.closingRetirementPhaseSuperBalanceNominal),
        canAccessSuper: person.superAccessibleForEndOfMonth,
        grossConcessionalContributionsReal: 0,
        additionalConcessionalContributionHeadroomReal: 0,
        contributionsTaxReal: 0,
        division293TaxReal: 0,
        grossEmploymentIncomeReal: 0,
        incomeTaxReal: 0,
        medicareLevyReal: 0,
        netEmploymentIncomeReal: 0,
        deductibleInterestTaxBenefitReal: 0,
        division293PaidFromCashReal: 0,
      })),
      nonSuperBalanceReal: real(sumNonSuperLedger(month.closingNonSuperBalanceByPersonNominal)),
      nonSuperBalanceRealByPerson,
      ringfencedOffsetEmergencyCashReal: real(month.ringfencedOffsetEmergencyCashNominal),
      debtBalanceReal: real(month.debts.reduce((sum, debt) => sum + debt.closingPrincipalBalanceNominal, 0)),
      householdEmploymentIncomeReal: 0,
      householdTaxReal: 0,
      nonSuperOrdinaryInvestmentTaxReal: real(
        month.progressiveInvestmentTax?.monthlyProgressiveTaxSettlementNominal ?? 0,
      ),
      nonSuperInvestmentTaxDragReal: real(month.nonSuperInvestmentTaxDragNominal),
      superInvestmentTaxDragReal: real(month.superInvestmentTaxDragNominal),
      estimatedFutureCgtDragReal: real(month.estimatedFutureCgtDragNominal),
      expensesReal: real(month.livingExpensesNominal),
      debtRepaymentsReal: real(month.mortgageCashOutflowNominal),
      agePensionReal: real(month.agePensionIncomeNominal),
      householdSpendingReal: real(month.livingExpensesNominal + month.mortgageCashOutflowNominal),
      retirementPortfolioWithdrawalsReal: real(month.grossPortfolioWithdrawalsNominal),
      mortgageExcessOffsetReal: real(month.mortgageExcessOffsetNominal),
      retirementCashReserveReal: real(month.closingRetirementCashReserveNominal),
      cashReservesReal: real(
        month.ringfencedOffsetEmergencyCashNominal +
          month.mortgageExcessOffsetNominal +
          month.closingRetirementCashReserveNominal,
      ),
      accessibleInvestableAssetsReal: real(
        sumNonSuperLedger(month.closingNonSuperBalanceByPersonNominal) +
          accessibleSuper +
          month.closingRetirementCashReserveNominal,
      ),
      totalInvestableAssetsReal: real(
        month.closingInvestableAssetsNominal +
          month.closingRetirementCashReserveNominal,
      ),
      hasRetired: true,
      retirementFeasibleFromHere: month.unfundedCashFlowNominal === 0,
      todayDollarFactor: real(1),
      unfundedCashFlowReal: real(month.unfundedCashFlowNominal),
      ledger: buildRetirementProjectionLedger(month),
      warnings: [...month.warnings],
    }
  })
  return [...working, ...retirement]
}

function workingProjectionMonth(inputs: FireInputs, month: WorkingAccumulationMonth, unrestrictedAccessDates: ReadonlyMap<string, ISODate>): ProjectionMonth {
  const real = realAtMonth(inputs, month.month)
  const nonSuperBalanceRealByPerson = Object.fromEntries(
    Object.entries(month.closingNonSuperBalanceByPersonNominal)
      .map(([id, balance]) => [id, real(balance)]),
  )
  const totalSuper = month.people.reduce((sum, person) => sum + person.closingSuperBalanceNominal, 0)
  return {
    date: month.month,
    people: month.people.map((person) => {
      const { dateOfBirth } = inputs.people.find(({ id }) => id === person.id)!
      const exactAge = calculateExactAge(dateOfBirth, month.transactionDate)
      return {
        id: person.id,
        exactAge,
        nonSuperBalanceReal: nonSuperBalanceRealByPerson[person.id]!,
        superAccumulationBalanceReal: real(person.closingSuperBalanceNominal),
        superRetirementBalanceReal: 0,
        canAccessSuper: compareISODates(month.transactionDate, unrestrictedAccessDates.get(person.id)!) >= 0,
        grossConcessionalContributionsReal: real(person.monthlyGrossConcessionalContributionsNominal),
        additionalConcessionalContributionHeadroomReal: real(person.annualConcessionalContributionHeadroomNominal),
        contributionsTaxReal: real(person.monthlyStandardContributionsTaxNominal),
        division293TaxReal: real(person.monthlyDivision293TaxNominal),
        grossEmploymentIncomeReal: real(person.monthlyGrossEmploymentCashNominal),
        incomeTaxReal: real(person.monthlyEmploymentTaxNominal - person.monthlyMedicareLevyNominal),
        medicareLevyReal: real(person.monthlyMedicareLevyNominal),
        netEmploymentIncomeReal: real(person.monthlyNetEmploymentCashNominal),
        deductibleInterestTaxBenefitReal: real(person.monthlyDeductibleInterestTaxBenefitNominal ?? 0),
        division293PaidFromCashReal: person.division293PaymentSource === 'cash' ? real(person.monthlyDivision293TaxNominal) : 0,
      }
    }),
    nonSuperBalanceReal: real(sumNonSuperLedger(month.closingNonSuperBalanceByPersonNominal)),
    nonSuperBalanceRealByPerson,
    ringfencedOffsetEmergencyCashReal: real(month.ringfencedOffsetEmergencyCashNominal),
    debtBalanceReal: real(month.debts.reduce((sum, debt) => sum + debt.closingPrincipalBalanceNominal, 0)),
    householdEmploymentIncomeReal: real(
      month.householdNetEmploymentCashNominal +
        (month.deductibleInterestTaxBenefitNominal ?? 0),
    ),
    householdTaxReal: real(
      month.people.reduce(
        (sum, person) => sum + person.monthlyEmploymentTaxNominal,
        0,
      ) - (month.deductibleInterestTaxBenefitNominal ?? 0),
    ),
    nonSuperOrdinaryInvestmentTaxReal: 0,
    nonSuperInvestmentTaxDragReal: real(month.nonSuperInvestmentTaxDragNominal),
    superInvestmentTaxDragReal: real(month.people.reduce((sum, person) => sum + person.superInvestmentTaxDragNominal, 0)),
    estimatedFutureCgtDragReal: real(month.estimatedFutureCgtDragNominal),
    expensesReal: real(month.livingExpensesNominal),
    debtRepaymentsReal: real(month.mortgageCashOutflowNominal),
    agePensionReal: 0,
    householdSpendingReal: real(month.livingExpensesNominal + month.mortgageCashOutflowNominal),
    retirementPortfolioWithdrawalsReal: 0,
    mortgageExcessOffsetReal: real(month.closingMortgageExcessOffsetNominal),
    retirementCashReserveReal: 0,
    cashReservesReal: real(month.ringfencedOffsetEmergencyCashNominal + month.closingMortgageExcessOffsetNominal),
    accessibleInvestableAssetsReal: real(sumNonSuperLedger(month.closingNonSuperBalanceByPersonNominal)),
    totalInvestableAssetsReal: real(sumNonSuperLedger(month.closingNonSuperBalanceByPersonNominal) + totalSuper),
    hasRetired: false,
    todayDollarFactor: real(1),
    unfundedCashFlowReal: real(month.unfundedWorkingCashFlowNominal),
    ledger: buildWorkingProjectionLedger(month),
    warnings: [...month.warnings],
  }
}

function buildMortgagesAtFire(
  inputs: FireInputs,
  candidate: WorkingAccumulationMonth,
  years: number,
) {
  const balances = new Map(
    candidate.debts.map((debt) => [debt.id, debt.openingPrincipalBalanceNominal]),
  )
  return inputs.debts.map((debt) => ({
    id: debt.id,
    treatment: debt.mortgageAtRetirement,
    projectedBalanceReal: toAsOfReal(
      balances.get(debt.id) ?? 0,
      years,
      inputs.assumptions.inflation,
    ),
    mortgageOffsetBalanceReal: toAsOfReal(
      debt.minimumRingfencedOffsetBalance + (candidate.debts.find(({ id }) => id === debt.id)?.openingMortgageExcessOffsetNominal ?? 0),
      years,
      inputs.assumptions.inflation,
    ),
    ringfencedOffsetEmergencyCashReal: toAsOfReal(
      debt.minimumRingfencedOffsetBalance,
      years,
      inputs.assumptions.inflation,
    ),
    offsetAvailableForPayoffReal: toAsOfReal(
      candidate.debts.find(({ id }) => id === debt.id)?.openingMortgageExcessOffsetNominal ?? 0,
      years,
      inputs.assumptions.inflation,
    ),
    remainingPayoffFromAccessibleAssetsReal: toAsOfReal(
      debt.mortgageAtRetirement === 'pay_off'
        ? Math.max(0, (candidate.debts.find(({ id }) => id === debt.id)?.openingPrincipalBalanceNominal ?? 0) - (candidate.debts.find(({ id }) => id === debt.id)?.openingMortgageExcessOffsetNominal ?? 0))
        : 0,
      years,
      inputs.assumptions.inflation,
    ),
  }))
}

function realAtMonth(inputs: FireInputs, month: ISODate) {
  return (amount: number) => toAsOfReal(amount, yearsFromAsOf(inputs.asOfDate, month), inputs.assumptions.inflation)
}

function collectWorkingWarnings(path: WorkingAccumulationPath, retirementDate?: ISODate): ModelWarning[] {
  const warnings = path.months
    .filter(({ month }) => retirementDate === undefined || compareISODates(month, retirementDate) < 0)
    .flatMap(({ warnings }) => warnings)
  return mergeWarnings([], warnings)
}

function collectImmediatePensionWarnings(authoritative?: AuthoritativeCapitalRequirementResult): ModelWarning[] {
  return authoritative?.simulationAtRequiredCapital.warnings.filter(({ code }) =>
    code === 'AGE_PENSION_TAX_APPROXIMATED' ||
    code === 'AGE_PENSION_RATE_INDEXATION_APPROXIMATED' ||
    code === 'AGE_PENSION_RESIDENCE_ASSUMED' ||
    code === 'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED'
  ) ?? []
}

function mergeWarnings(initial: readonly ModelWarning[], additions: readonly ModelWarning[]): ModelWarning[] {
  const result = [...initial]
  for (const warning of additions) if (!result.some((existing) =>
    existing.code === warning.code &&
    existing.message === warning.message
  )) result.push(warning)
  return result
}

function findOpeningMonth(path: WorkingAccumulationPath, date: ISODate) {
  const month = path.months.find(({ month }) => month === date)
  if (month === undefined) throw new RangeError(`No accumulation state for ${date}`)
  return month
}

function toRetirementOpeningState(candidate: WorkingAccumulationMonth): RetirementStartingState {
  return {
    nonSuperInvestmentsBalanceNominal: candidate.openingNonSuperBalanceNominal,
    nonSuperBalanceByPersonNominal: {
      ...candidate.openingNonSuperBalanceByPersonNominal,
    },
    ...(candidate.openingFireNonSuperState === undefined ? {} : { fireNonSuperState: cloneFireNonSuperState(candidate.openingFireNonSuperState) }),
    people: candidate.people.map((person) => ({ personId: person.id, accumulationSuperBalanceNominal: person.openingSuperBalanceNominal, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false })),
    debts: candidate.debts.map((debt) => ({ debtId: debt.id, principalBalanceNominal: debt.openingPrincipalBalanceNominal, mortgageExcessOffsetNominal: debt.openingMortgageExcessOffsetNominal, ...(debt.openingDebtCharacterState === undefined ? {} : { debtCharacterState: cloneFireMortgageDebtCharacterState(debt.openingDebtCharacterState) }) })),
  }
}

function agesByPerson(inputs: FireInputs, date: ISODate) {
  return Object.fromEntries(inputs.people.map((person) => [person.id, calculateExactAge(person.dateOfBirth, date)]))
}

function yearsFromAsOf(asOfDate: ISODate, date: ISODate): number {
  return calendarMonthsBetween(firstDayOfMonth(asOfDate), firstDayOfMonth(date)) / 12
}

function toPublicCapitalRequirement(calculation: FireCapitalRequirementCalculation): FireCapitalRequirement {
  return {
    preSuperLivingCapitalAtFireReal: calculation.preSuperLivingCapitalAtFireReal,
    preSuperMortgageCapitalAtFireReal: calculation.preSuperMortgageCapitalAtFireReal,
    postSuperFundingGapAtFirstAccessReal: calculation.postSuperFundingGapAtFirstAccessReal,
    positivePostSuperGapCapitalAtFireReal: calculation.positivePostSuperGapCapitalAtFireReal,
    analyticalTotalRequiredAccessibleCapitalAtFireReal:
      calculation.analyticalTotalRequiredAccessibleCapitalAtFireReal,
    simulationAdjustmentReal: calculation.simulationAdjustmentReal,
    totalRequiredAccessibleCapitalAtFireReal: calculation.totalRequiredAccessibleCapitalAtFireReal,
  }
}
