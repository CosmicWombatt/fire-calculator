import { australianRuleRepository } from '../rules/repository'
import type { PensionRuleSet, ResidentIncomeTaxRuleSet, RuleRepository, RuleResolution, SuperRuleSet } from '../rules/repository'
import { calculateContributions } from '../super/calculateContributions'
import { getEarliestModelledSuperAccess } from '../super/preservation'
import type { FireInputs, ISODate } from '../types/inputs'
import type { ProjectionMonth } from '../types/projection'
import type { FireCapitalRequirement, FireResult } from '../types/result'
import type { ModelWarning } from '../types/warnings'
import { buildWorkingAccumulationPath, type AccumulationMedicareLevyCalculator, type WorkingAccumulationMonth, type WorkingAccumulationPath } from './accumulate'
import { searchEarliestFireDate, type CandidateRetirementFeasibilityEvaluator } from './candidateFireSearch'
import { addCalendarMonths, calculateExactAge, calendarMonthsBetween, compareISODates, firstDayOfMonth, getMonthTargetAgeReached, getProjectionStartMonth } from './dates'
import { calculateFireCapitalRequirement, type FireCapitalRequirementCalculation } from './fireCapitalRequirement'
import { toAsOfReal } from './money'
import { simulateRetirement, type RetirementSimulationResult, type RetirementStartingState } from './retirementSimulation'
import { validateFireDate } from './validateFireDate'
import { validateInputs, type InputValidationError } from './validateInputs'

type FirePlanRuleRepository = RuleRepository<ResidentIncomeTaxRuleSet, SuperRuleSet, PensionRuleSet>

export interface CalculateFirePlanOptions {
  rules?: FirePlanRuleRepository
  calculateMedicareLevy?: AccumulationMedicareLevyCalculator
  evaluateRetirementFeasibility?: CandidateRetirementFeasibilityEvaluator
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
  const inputValidation = validateInputs(inputs)
  if (!inputValidation.valid) throw new FireInputValidationError(inputValidation.errors)

  const rules = options.rules ?? australianRuleRepository
  const projectionStartDate = getProjectionStartMonth(inputs.asOfDate)
  const youngestPerson = [...inputs.people].sort((a, b) => compareISODates(b.dateOfBirth, a.dateOfBirth))[0]!
  const projectionEndDate = getMonthTargetAgeReached(youngestPerson.dateOfBirth, inputs.assumptions.targetAge)
  const accumulationPath = buildWorkingAccumulationPath({
    inputs,
    projectionStartDate,
    projectionEndDate,
    calculateMedicareLevy: options.calculateMedicareLevy ?? (() => 0),
    rules,
  })
  const search = searchEarliestFireDate({
    inputs,
    accumulationPath,
    projectionEndDate,
    rules,
    ...(options.evaluateRetirementFeasibility === undefined ? {} : { evaluateRetirementFeasibility: options.evaluateRetirementFeasibility }),
  })
  const accumulatedWarnings = collectWorkingWarnings(accumulationPath)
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
    accumulatedWarnings,
    modelLimitationWarnings,
  )
  const common = {
    concessionalCapHeadroomRealByPerson: calculateHeadroom(inputs, rules),
    ruleSetSummary: buildRuleSetSummary(rules, inputs.asOfDate),
  }

  if (search.fireDate === null) {
    return {
      asOfDate: inputs.asOfDate,
      projectionStartDate,
      projectionEndDate,
      fireDate: null,
      fireAgeByPerson: null,
      yearsToFire: null,
      capitalRequirementAtFire: null,
      accessibleNonSuperAtFireReal: null,
      ringfencedOffsetEmergencyCashAtFireReal: inputs.debts.reduce((sum, debt) => sum + debt.minimumRingfencedOffsetBalance, 0),
      capitalSurplusAtFireReal: null,
      additionalWorkAfterFireMonths: inputs.assumptions.additionalWorkAfterFireMonths,
      plannedRetirementDate: null,
      plannedRetirementAgeByPerson: null,
      targetAge: inputs.assumptions.targetAge,
      targetEndingBalanceReal: inputs.assumptions.targetEndingBalanceReal,
      projectedEndingBalanceIfRetireAtFireReal: null,
      projectedEndingBalanceAtPlannedRetirementReal: null,
      additionalProjectedLegacyFromAdditionalWorkReal: null,
      ...common,
      assumptionsSummary: {
        ...inputs.assumptions,
        searchDiagnostics: search.diagnostics,
        performanceDiagnostics: {
          workingAccumulationPathBuilds: 1,
          totalCandidateMonthsExamined:
            search.diagnostics.candidateMonthsExamined.length,
          candidatesRejectedByPreSuperTest:
            search.diagnostics.candidatesRejectedByPreSuperTest,
          postAccessFeasibilitySimulationsExecuted:
            search.diagnostics.postAccessFeasibilitySimulationsExecuted,
          signedGapSolverCalls: 0,
          signedGapSolverIterations: 0,
        },
      },
      superAccessByPerson: buildSuperAccessSummary(inputs, null, undefined),
      validation: { pvDefinedFireDateValidated: null },
      warnings: baseWarnings,
      projection: buildWorkingProjection(inputs, accumulationPath),
    }
  }

  const fireDate = search.fireDate
  const validation = validateFireDate({ inputs, accumulationPath, fireDate, projectionEndDate, rules })
  const fireCandidate = findOpeningMonth(accumulationPath, fireDate)
  const fireYears = yearsFromAsOf(inputs.asOfDate, fireDate)
  const accessibleNonSuperAtFireReal = toAsOfReal(fireCandidate.openingNonSuperBalanceNominal, fireYears, inputs.assumptions.inflation)
  const capitalSurplusAtFireReal = toAsOfReal(validation.capitalSurplusAtFireNominal!, fireYears, inputs.assumptions.inflation)
  const plannedRetirementDate = addCalendarMonths(fireDate, inputs.assumptions.additionalWorkAfterFireMonths)
  let plannedRequirement = validation.capitalRequirement!
  let plannedSimulation = validation.retirementSimulation!
  let plannedSurplusReal = capitalSurplusAtFireReal

  if (plannedRetirementDate !== fireDate) {
    if (compareISODates(plannedRetirementDate, projectionEndDate) > 0) throw new RangeError('plannedRetirementDate exceeds projectionEndDate')
    const candidate = findOpeningMonth(accumulationPath, plannedRetirementDate)
    const state = toRetirementOpeningState(candidate)
    plannedRequirement = calculateFireCapitalRequirement({ inputs, candidateRetirementMonth: plannedRetirementDate, projectionEndDate, retirementStartingState: state, rules })
    plannedSimulation = simulateRetirement({ inputs, retirementStartDate: plannedRetirementDate, projectionEndDate, startingState: state, rules })
    plannedSurplusReal = toAsOfReal(
      candidate.openingNonSuperBalanceNominal - plannedRequirement.totalRequiredAccessibleCapitalAtFireNominal,
      yearsFromAsOf(inputs.asOfDate, plannedRetirementDate),
      inputs.assumptions.inflation,
    )
  }

  const endingYears = yearsFromAsOf(inputs.asOfDate, projectionEndDate)
  const endingAtFireReal = toAsOfReal(validation.retirementSimulation!.endingInvestableAssetsNominal, endingYears, inputs.assumptions.inflation)
  const endingAtPlannedReal = toAsOfReal(plannedSimulation.endingInvestableAssetsNominal, endingYears, inputs.assumptions.inflation)
  const warnings = mergeWarnings(baseWarnings, [
    ...validation.warnings,
    ...validation.retirementSimulation!.warnings,
    ...(plannedRetirementDate === fireDate ? [] : plannedSimulation.warnings),
  ])
  const signedGapSolverCalls = plannedRetirementDate === fireDate ? 1 : 2
  const signedGapSolverIterations =
    validation.capitalRequirement!.postSuperFundingGapCalculation.solver
      .iterations +
    (plannedRetirementDate === fireDate
      ? 0
      : plannedRequirement.postSuperFundingGapCalculation.solver.iterations)

  return {
    asOfDate: inputs.asOfDate,
    projectionStartDate,
    projectionEndDate,
    fireDate,
    fireAgeByPerson: agesByPerson(inputs, fireDate),
    yearsToFire: calendarMonthsBetween(firstDayOfMonth(inputs.asOfDate), fireDate) / 12,
    capitalRequirementAtFire: toPublicCapitalRequirement(validation.capitalRequirement!),
    accessibleNonSuperAtFireReal,
    ringfencedOffsetEmergencyCashAtFireReal: toAsOfReal(fireCandidate.ringfencedOffsetEmergencyCashNominal, fireYears, inputs.assumptions.inflation),
    capitalSurplusAtFireReal,
    additionalWorkAfterFireMonths: inputs.assumptions.additionalWorkAfterFireMonths,
    plannedRetirementDate,
    plannedRetirementAgeByPerson: agesByPerson(inputs, plannedRetirementDate),
    capitalRequirementAtPlannedRetirement: toPublicCapitalRequirement(plannedRequirement),
    capitalSurplusAtPlannedRetirementReal: plannedSurplusReal,
    targetAge: inputs.assumptions.targetAge,
    targetEndingBalanceReal: inputs.assumptions.targetEndingBalanceReal,
    projectedEndingBalanceIfRetireAtFireReal: endingAtFireReal,
    projectedEndingBalanceAtPlannedRetirementReal: endingAtPlannedReal,
    additionalProjectedLegacyFromAdditionalWorkReal: endingAtPlannedReal - endingAtFireReal,
    ...common,
    assumptionsSummary: {
      ...inputs.assumptions,
      searchDiagnostics: search.diagnostics,
      performanceDiagnostics: {
        workingAccumulationPathBuilds: 1,
        totalCandidateMonthsExamined:
          search.diagnostics.candidateMonthsExamined.length,
        candidatesRejectedByPreSuperTest:
          search.diagnostics.candidatesRejectedByPreSuperTest,
        postAccessFeasibilitySimulationsExecuted:
          search.diagnostics.postAccessFeasibilitySimulationsExecuted,
        signedGapSolverCalls,
        signedGapSolverIterations,
      },
    },
    superAccessByPerson: buildSuperAccessSummary(inputs, plannedRetirementDate, plannedSimulation),
    balancesAtFire: buildBalancesAtFire(inputs, fireCandidate, fireYears),
    mortgagesAtFire: buildMortgagesAtFire(inputs, fireCandidate, fireYears),
    validation: validation.validation,
    warnings,
    projection: buildCombinedProjection(inputs, accumulationPath, plannedRetirementDate, plannedSimulation),
  }
}

function calculateHeadroom(inputs: FireInputs, rules: FirePlanRuleRepository): Record<string, number> {
  const resolution = rules.resolveSuper(inputs.asOfDate)
  if (resolution.status === 'missing') throw new RangeError('No super rule coverage at asOfDate')
  return Object.fromEntries(inputs.people.map((person) => [person.id, calculateContributions(person, resolution.value).additionalConcessionalContributionHeadroom]))
}

function buildRuleSetSummary(rules: FirePlanRuleRepository, date: ISODate) {
  return {
    tax: summariseResolution(rules.resolveTax(date)),
    super: summariseResolution(rules.resolveSuper(date)),
    pension: summariseResolution(rules.resolvePension(date)),
  }
}

function summariseResolution<T>(resolution: RuleResolution<T>) {
  if (resolution.status === 'missing') return resolution
  return { status: resolution.status, requestedDate: resolution.requestedDate, metadata: resolution.metadata, configuredFuturePolicy: resolution.configuredFuturePolicy }
}

function buildSuperAccessSummary(inputs: FireInputs, retirementDate: ISODate | null, simulation: RetirementSimulationResult | undefined) {
  return Object.fromEntries(inputs.people.map((person) => {
    const accessDate = getEarliestModelledSuperAccess(person.dateOfBirth, retirementDate ?? getProjectionStartMonth(inputs.asOfDate)).exactAccessDate
    const accessMonth = simulation?.months.find(({ month }) => firstDayOfMonth(accessDate) === month)
    const state = accessMonth?.people.find(({ personId }) => personId === person.id)
    const nominal = state === undefined ? person.superBalance : state.closingAccumulationSuperBalanceNominal + state.closingRetirementPhaseSuperBalanceNominal
    return [person.id, { accessDate, projectedBalanceAtAccessReal: toAsOfReal(nominal, yearsFromAsOf(inputs.asOfDate, firstDayOfMonth(accessDate)), inputs.assumptions.inflation) }]
  }))
}

function buildBalancesAtFire(inputs: FireInputs, candidate: WorkingAccumulationMonth, years: number) {
  const real = (amount: number) => toAsOfReal(amount, years, inputs.assumptions.inflation)
  return {
    nonSuperReal: real(candidate.openingNonSuperBalanceNominal),
    ringfencedOffsetEmergencyCashReal: real(candidate.ringfencedOffsetEmergencyCashNominal),
    superRealByPerson: Object.fromEntries(candidate.people.map((person) => [person.id, real(person.openingSuperBalanceNominal)])),
    debtReal: real(candidate.debts.reduce((sum, debt) => sum + debt.openingPrincipalBalanceNominal, 0)),
  }
}

function buildWorkingProjection(inputs: FireInputs, path: WorkingAccumulationPath): ProjectionMonth[] {
  return path.months.map((month) => workingProjectionMonth(inputs, month))
}

function buildCombinedProjection(inputs: FireInputs, path: WorkingAccumulationPath, retirementDate: ISODate, simulation: RetirementSimulationResult): ProjectionMonth[] {
  const working = path.months.filter(({ month }) => compareISODates(month, retirementDate) < 0).map((month) => workingProjectionMonth(inputs, month))
  const retirement: ProjectionMonth[] = simulation.months.map((month) => {
    const real = realAtMonth(inputs, month.month)
    const accessibleSuper = month.people.reduce((sum, person) => sum + (person.superAccessibleForEndOfMonth ? person.closingAccumulationSuperBalanceNominal + person.closingRetirementPhaseSuperBalanceNominal : 0), 0)
    return {
      date: month.month,
      people: month.people.map((person) => ({
        id: person.personId,
        exactAge: person.exactAgeAtMonthEnd,
        superAccumulationBalanceReal: real(person.closingAccumulationSuperBalanceNominal),
        superRetirementBalanceReal: real(person.closingRetirementPhaseSuperBalanceNominal),
        canAccessSuper: person.superAccessibleForEndOfMonth,
        grossConcessionalContributionsReal: 0,
        additionalConcessionalContributionHeadroomReal: 0,
        contributionsTaxReal: 0,
        division293TaxReal: 0,
      })),
      nonSuperBalanceReal: real(month.closingNonSuperBalanceNominal),
      ringfencedOffsetEmergencyCashReal: real(month.ringfencedOffsetEmergencyCashNominal),
      debtBalanceReal: real(month.debts.reduce((sum, debt) => sum + debt.closingPrincipalBalanceNominal, 0)),
      householdEmploymentIncomeReal: 0,
      householdTaxReal: 0,
      expensesReal: real(month.livingExpensesNominal),
      debtRepaymentsReal: real(month.mortgageCashOutflowNominal),
      agePensionReal: real(month.agePensionIncomeNominal),
      portfolioFundingRequiredReal: real(
        month.amountFundedByWithdrawalsNominal,
      ),
      accessibleInvestableAssetsReal: real(month.closingNonSuperBalanceNominal + accessibleSuper),
      totalInvestableAssetsReal: real(month.closingInvestableAssetsNominal),
      hasRetired: true,
      retirementFeasibleFromHere: month.unfundedCashFlowNominal === 0,
      warnings: [...month.warnings],
    }
  })
  return [...working, ...retirement]
}

function workingProjectionMonth(inputs: FireInputs, month: WorkingAccumulationMonth): ProjectionMonth {
  const real = realAtMonth(inputs, month.month)
  const totalSuper = month.people.reduce((sum, person) => sum + person.closingSuperBalanceNominal, 0)
  return {
    date: month.month,
    people: month.people.map((person) => ({
      id: person.id,
      exactAge: calculateExactAge(inputs.people.find(({ id }) => id === person.id)!.dateOfBirth, month.transactionDate),
      superAccumulationBalanceReal: real(person.closingSuperBalanceNominal),
      superRetirementBalanceReal: 0,
      canAccessSuper: false,
      grossConcessionalContributionsReal: real(person.monthlyGrossConcessionalContributionsNominal),
      additionalConcessionalContributionHeadroomReal: 0,
      contributionsTaxReal: real(person.monthlyStandardContributionsTaxNominal),
      division293TaxReal: real(person.monthlyDivision293TaxNominal),
    })),
    nonSuperBalanceReal: real(month.closingNonSuperBalanceNominal),
    ringfencedOffsetEmergencyCashReal: real(month.ringfencedOffsetEmergencyCashNominal),
    debtBalanceReal: real(month.debts.reduce((sum, debt) => sum + debt.closingPrincipalBalanceNominal, 0)),
    householdEmploymentIncomeReal: real(month.householdNetEmploymentCashNominal),
    householdTaxReal: real(month.people.reduce((sum, person) => sum + person.monthlyEmploymentTaxNominal + person.monthlyMedicareLevyNominal, 0)),
    expensesReal: real(month.livingExpensesNominal),
    debtRepaymentsReal: real(month.mortgageCashOutflowNominal),
    agePensionReal: 0,
    portfolioFundingRequiredReal: 0,
    accessibleInvestableAssetsReal: real(month.closingNonSuperBalanceNominal),
    totalInvestableAssetsReal: real(month.closingNonSuperBalanceNominal + totalSuper),
    hasRetired: false,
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
  }))
}

function realAtMonth(inputs: FireInputs, month: ISODate) {
  return (amount: number) => toAsOfReal(amount, yearsFromAsOf(inputs.asOfDate, month), inputs.assumptions.inflation)
}

function collectWorkingWarnings(path: WorkingAccumulationPath): ModelWarning[] {
  return mergeWarnings([], path.months.flatMap(({ warnings }) => warnings))
}

function mergeWarnings(initial: readonly ModelWarning[], additions: readonly ModelWarning[]): ModelWarning[] {
  const result = [...initial]
  for (const warning of additions) if (!result.some(({ code, message }) => code === warning.code && message === warning.message)) result.push(warning)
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
    people: candidate.people.map((person) => ({ personId: person.id, accumulationSuperBalanceNominal: person.openingSuperBalanceNominal, retirementPhaseSuperBalanceNominal: 0, retirementPhaseCommenced: false })),
    debts: candidate.debts.map((debt) => ({ debtId: debt.id, principalBalanceNominal: debt.openingPrincipalBalanceNominal })),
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
    totalRequiredAccessibleCapitalAtFireReal: calculation.totalRequiredAccessibleCapitalAtFireReal,
  }
}
