import type {
  ResidentIncomeTaxRuleSet,
  RuleResolution,
  SuperRuleSet,
} from '../rules/repository'
import { australianRuleRepository } from '../rules/repository'
import { ProjectionRuleGapError } from '../rules/ruleGapError'
import { calculateContributions, calculateMaxSuperSalarySacrifice } from '../super/calculateContributions'
import { calculateDivision293 } from '../super/calculateDivision293'
import { calculateEmploymentCashflow } from '../tax/calculateEmploymentCashflow'
import { calculateMedicareLevy as calculateProductionMedicareLevy } from '../tax/calculateMedicareLevy'
import type { FireInputs, ISODate, PersonInputs } from '../types/inputs'
import type { MedicareRuleSet } from '../rules/repository'
import type { ModelWarning, ModelWarningCode } from '../types/warnings'
import {
  addCalendarMonths,
  calendarMonthsBetween,
  compareISODates,
  firstDayOfMonth,
  isFirstDayOfMonth,
  lastDayOfMonth,
} from './dates'
import { allocateOpeningMortgageOffset, calculateDebtMortgageMonth, releaseExcessMortgageOffset } from './debt'
import { hasMeaningfulDebt } from './debtRecycling'
import { calculateHouseholdExpensesForMonth } from './expenses'
import { toNominalAtDate } from './money'
import { annualEffectiveRateToMonthly } from './returns'
import {
  calculateSuperEffectiveReturns,
  decomposeInvestmentReturn,
} from './investmentTax'
import { calculateProgressiveInvestmentTaxYtd } from './progressiveInvestmentTax'
import { annualRateComponentToMonthly, calculateNonSuperMonthlyReturn } from './nonSuperReturnSchedule'
import {
  addToNonSuperLedger,
  applyPersonReturnsToNonSuperLedger,
  cloneNonSuperLedger,
  reconcileNonSuperLedger,
  type NonSuperBalanceByPersonNominal,
} from './nonSuperLedger'
import {
  applyAuthoritativeReturnToFireNonSuperState,
  applyMortgageClosingDebtCharacter,
  addUnlinkedToFireNonSuperPool,
  cloneFireMortgageDebtCharacterState,
  cloneFireNonSuperState,
  createFireMortgageDebtCharacterState,
  createFireNonSuperState,
  fireNonSuperBalanceByPerson,
  reconcileFireNonSuperStateToLedger,
  recycleEligibleWorkingCash,
  setFireLinkedDeductiblePrincipalFromDebts,
  sumFireNonSuperState,
  type FireMortgageDebtCharacterState,
  type FireNonSuperState,
} from './fireInfrastructureState'
import {
  allocateSaleTaxPaidByPerson,
  commitFireRetirementNonSuperSale,
  planFireRetirementNonSuperSale,
} from './fireRetirementSale'

export interface AccumulationRuleResolver {
  resolveTax(date: ISODate): RuleResolution<ResidentIncomeTaxRuleSet>
  resolveSuper(date: ISODate): RuleResolution<SuperRuleSet>
  resolveMedicare?: (date: ISODate) => RuleResolution<MedicareRuleSet>
}

export type AccumulationMedicareLevyCalculator = (
  taxableEmploymentIncome: number,
  transactionDate: ISODate,
  personId: string,
) => number

export interface WorkingPersonMonthState {
  id: string
  openingSuperBalanceNominal: number
  superInvestmentReturnNominal: number
  superInvestmentTaxDragNominal: number
  monthlyGrossEmploymentCashNominal: number
  /** Income tax after offsets, including Medicare levy. */
  monthlyEmploymentTaxNominal: number
  monthlyMedicareLevyNominal: number
  monthlyNetEmploymentCashNominal: number
  annualisedModelledDrDeductionNominal?: number
  annualTaxWithoutModelledDrDeductionNominal?: number
  annualTaxWithModelledDrDeductionNominal?: number
  monthlyDeductibleInterestTaxBenefitNominal?: number
  monthlyGrossConcessionalContributionsNominal: number
  annualConcessionalContributionHeadroomNominal: number
  monthlyStandardContributionsTaxNominal: number
  monthlyNetConcessionalContributionsNominal: number
  monthlyDivision293TaxNominal: number
  division293PaymentSource: 'cash' | 'super'
  closingSuperBalanceNominal: number
}

export interface WorkingDebtMonthState {
  id: string
  openingPrincipalBalanceNominal: number
  interestBearingBalanceNominal: number
  interestNominal: number
  repaymentExcludingFeesNominal: number
  feesNominal: number
  totalCashOutflowNominal: number
  closingPrincipalBalanceNominal: number
  openingMortgageExcessOffsetNominal: number
  closingMortgageExcessOffsetNominal: number
  openingOffsetBalanceNominal?: number
  offsetAgainstPrivateNominal?: number
  offsetAgainstDeductibleNominal?: number
  privateInterestNominal?: number
  deductibleInterestNominal?: number
  privatePrincipalPaidNominal?: number
  deductiblePrincipalPaidNominal?: number
  baselinePrincipalPaidNominal?: number
  additionalPrivatePrincipalPaidNominal?: number
  additionalDeductiblePrincipalPaidNominal?: number
  openingDebtCharacterState?: FireMortgageDebtCharacterState
  closingDebtCharacterState?: FireMortgageDebtCharacterState
}

export interface WorkingAccumulationMonth {
  month: ISODate
  transactionDate: ISODate
  openingNonSuperBalanceNominal: number
  openingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  openingFireNonSuperState?: FireNonSuperState
  nonSuperInvestmentReturnNominal: number
  nonSuperInvestmentReturnByPersonNominal?: NonSuperBalanceByPersonNominal
  surplusInvestedByPersonNominal?: NonSuperBalanceByPersonNominal
  releasedExcessOffsetByPersonNominal?: NonSuperBalanceByPersonNominal
  workingNonSuperSale?: {
    saleByPersonNominal: NonSuperBalanceByPersonNominal
    incrementalSaleTaxByPersonNominal: NonSuperBalanceByPersonNominal
  }
  nonSuperInvestmentTaxDragNominal: number
  estimatedFutureCgtDragNominal: number
  people: WorkingPersonMonthState[]
  debts: WorkingDebtMonthState[]
  ringfencedOffsetEmergencyCashNominal: number
  openingMortgageExcessOffsetNominal: number
  closingMortgageExcessOffsetNominal: number
  householdNetEmploymentCashNominal: number
  cashPaidDivision293Nominal: number
  nonEmploymentIncomeNominal: number
  livingExpensesNominal: number
  mortgageCashOutflowNominal: number
  deductibleInterestNominal?: number
  deductibleInterestTaxBenefitNominal?: number
  cumulativeDeductibleInterestNominal?: number
  cumulativeEstimatedDeductibleInterestTaxBenefitNominal?: number
  workingCashSurplusBeforeDrTaxBenefitNominal?: number
  workingCashSurplusNominal: number
  unfundedWorkingCashFlowNominal: number
  closingNonSuperBalanceNominal: number
  closingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  closingFireNonSuperState?: FireNonSuperState
  openingRecycledNominal?: number
  openingDirectRemainderNominal?: number
  workingRecycledNominal?: number
  workingDirectAdditionNominal?: number
  workingOffsetAllocationNominal?: number
  releasedExcessOffsetNominal?: number
  workingNonSuperGrossSaleNominal?: number
  workingDebtRecycledGrossSaleNominal?: number
  workingLinkedPrincipalReleasedNominal?: number
  workingNetCashProducedNominal?: number
  workingOpeningEmbeddedGainRealisedNominal?: number
  workingOpeningCgtAssessedNominal?: number
  workingOpeningCgtPaidNominal?: number
  workingOpeningCgtPaidByPersonNominal?: NonSuperBalanceByPersonNominal
  workingOpeningCgtFundingShortfallNominal?: number
  warnings: ModelWarning[]
}

export interface WorkingAccumulationPath {
  projectionStartDate: ISODate
  projectionEndDate: ISODate
  months: WorkingAccumulationMonth[]
}

export interface BuildWorkingAccumulationPathOptions {
  inputs: FireInputs
  projectionStartDate: ISODate
  projectionEndDate: ISODate
  calculateMedicareLevy?: AccumulationMedicareLevyCalculator
  rules?: AccumulationRuleResolver
}

export { ProjectionRuleGapError }

function requireProjectionMonth(date: ISODate, name: string): void {
  if (!isFirstDayOfMonth(date)) {
    throw new RangeError(`${name} must be a first-of-month date`)
  }
}

function resolveRules<T>(
  resolution: RuleResolution<T>,
  ruleKind: 'tax' | 'super',
  transactionDate: ISODate,
): T {
  if (resolution.status === 'missing') {
    throw new ProjectionRuleGapError(ruleKind, transactionDate)
  }

  return resolution.value
}

function addWarning(
  warnings: ModelWarning[],
  code: ModelWarningCode,
  message: string,
): void {
  if (!warnings.some((warning) => warning.code === code && warning.message === message)) {
    warnings.push({ code, message })
  }
}

function addRuleResolutionWarnings<T>(
  warnings: ModelWarning[],
  resolution: RuleResolution<T>,
): void {
  if (resolution.status === 'missing') return

  if (resolution.projectedBeyondKnownHorizon) {
    addWarning(
      warnings,
      'RULES_PROJECTED_BEYOND_KNOWN_HORIZON',
      `${resolution.ruleKind} rules use ${resolution.appliedFuturePolicy === 'statutory_indexation' ? 'projected statutory indexation' : 'nominal holding'} after explicit coverage ends.`,
    )
  }

  if (resolution.unsupportedStatutoryIndexation) {
    addWarning(
      warnings,
      'UNSUPPORTED_RULE_INDEXATION',
      `${resolution.ruleKind} statutory indexation is unsupported and the last value is held nominally.`,
    )
  }
}

export function nominalEmploymentInputs(
  person: PersonInputs,
  inputs: FireInputs,
  month: ISODate,
  superRules: SuperRuleSet,
): PersonInputs {
  const monthsFromAsOfDate = calendarMonthsBetween(
    firstDayOfMonth(inputs.asOfDate),
    month,
  )
  const yearsFromAsOfDate = monthsFromAsOfDate / 12
  const salaryNominalGrowth =
    inputs.assumptions.inflation + (person.realSalaryGrowth ?? 0)
  // MODEL §4.6: bonus uses the same additive growth as salary.
  const bonusNominalGrowth = salaryNominalGrowth

  const nominalPerson = {
    ...person,
    annualSalaryExcludingSuper: toNominalAtDate(
      person.annualSalaryExcludingSuper,
      yearsFromAsOfDate,
      salaryNominalGrowth,
    ),
    annualBonus: toNominalAtDate(
      person.annualBonus,
      yearsFromAsOfDate,
      bonusNominalGrowth,
    ),
    annualTaxDeductions: toNominalAtDate(
      person.annualTaxDeductions,
      yearsFromAsOfDate,
      inputs.assumptions.inflation,
    ),
  }
  nominalPerson.annualSalarySacrifice = person.extraContributionMode === 'max_super'
    ? calculateMaxSuperSalarySacrifice(nominalPerson, superRules)
    : toNominalAtDate(person.annualSalarySacrifice, yearsFromAsOfDate, inputs.assumptions.inflation)
  return nominalPerson
}

function requireFiniteState(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
  return value
}

export interface WorkingDeductionTaxBenefitResult {
  annualTaxWithoutDeductionNominal: number
  annualTaxWithDeductionNominal: number
  annualIncomeTaxBenefitNominal: number
  annualMedicareBenefitNominal: number
  monthlyTaxBenefitNominal: number
}

/**
 * Values one month's modelled DR interest in FIRE's annual run-rate employment
 * tax convention. The user's expected deductions remain unchanged; the
 * modelled mortgage-interest deduction is added to the already-effective
 * ordinary deduction so the statutory minimum is not counted twice.
 */
export function calculateWorkingDeductionTaxBenefit(args: {
  person: PersonInputs
  annualisedModelledDrDeductionNominal: number
  taxRules: ResidentIncomeTaxRuleSet
  calculateMedicareWithoutDeduction: (taxableIncome: number) => number
  calculateMedicareWithDeduction: (taxableIncome: number) => number
}): WorkingDeductionTaxBenefitResult {
  const annualisedDeduction = requireFiniteState(
    args.annualisedModelledDrDeductionNominal,
    'annualisedModelledDrDeductionNominal',
  )
  if (annualisedDeduction < 0) {
    throw new RangeError('annualisedModelledDrDeductionNominal must be non-negative')
  }
  const withoutDeduction = calculateEmploymentCashflow(
    args.person,
    args.taxRules,
    args.calculateMedicareWithoutDeduction,
  )
  const withDeduction = calculateEmploymentCashflow(
    {
      ...args.person,
      annualTaxDeductions:
        withoutDeduction.annual.effectiveAnnualTaxDeductions +
        annualisedDeduction,
    },
    args.taxRules,
    args.calculateMedicareWithDeduction,
  )
  const annualIncomeTaxBenefitNominal =
    withoutDeduction.annual.incomeTaxAfterOffsets -
    withDeduction.annual.incomeTaxAfterOffsets
  const annualMedicareBenefitNominal =
    withoutDeduction.annual.medicareLevy - withDeduction.annual.medicareLevy
  return {
    annualTaxWithoutDeductionNominal:
      withoutDeduction.annual.incomeTaxAfterOffsets +
      withoutDeduction.annual.medicareLevy,
    annualTaxWithDeductionNominal:
      withDeduction.annual.incomeTaxAfterOffsets +
      withDeduction.annual.medicareLevy,
    annualIncomeTaxBenefitNominal,
    annualMedicareBenefitNominal,
    monthlyTaxBenefitNominal: Math.max(
      0,
      annualIncomeTaxBenefitNominal + annualMedicareBenefitNominal,
    ) / 12,
  }
}

export function buildWorkingAccumulationPath(
  options: BuildWorkingAccumulationPathOptions,
): WorkingAccumulationPath {
  const {
    inputs,
    projectionStartDate,
    projectionEndDate,
    calculateMedicareLevy,
  } = options
  const rules = options.rules ?? australianRuleRepository

  requireProjectionMonth(projectionStartDate, 'projectionStartDate')
  requireProjectionMonth(projectionEndDate, 'projectionEndDate')
  if (compareISODates(projectionEndDate, projectionStartDate) < 0) {
    throw new RangeError('projectionEndDate must not precede projectionStartDate')
  }

  const superDecomposition = decomposeInvestmentReturn(
    inputs.assumptions.superNominalReturnAfterFeesBeforeTax,
    inputs.assumptions.incomeReturnShare,
    inputs.assumptions.frankingCreditRate,
  )
  const ringfencedOffsetEmergencyCashNominal = inputs.debts.reduce(
    (total, debt) => total + debt.minimumRingfencedOffsetBalance,
    0,
  )
  const debtCharacterStates = new Map(inputs.debts.map((debt) => [
    debt.id,
    createFireMortgageDebtCharacterState(debt),
  ]))
  let fireNonSuperState = createFireNonSuperState(inputs)
  const excessOffsets = new Map<string, number>()
  let openingRecycledNominal = 0
  let openingDirectRemainderNominal = 0
  for (const debt of inputs.debts) {
    const { retainedExcessOffset, cashForInvestment } = allocateOpeningMortgageOffset(debt)
    excessOffsets.set(debt.id, retainedExcessOffset)
    const debtRecycling = debt.debtRecycling
    if (debtRecycling?.enabled === true) {
      const transition = recycleEligibleWorkingCash(
        debtCharacterStates.get(debt.id)!,
        fireNonSuperState,
        cashForInvestment,
        debtRecycling.ownershipShareByPerson,
        inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
      )
      debtCharacterStates.set(debt.id, transition.debtState)
      fireNonSuperState = transition.nonSuperState
      openingRecycledNominal += transition.recycledAmountNominal
      openingDirectRemainderNominal += transition.directRemainderNominal
      continue
    }

    fireNonSuperState = addUnlinkedToFireNonSuperPool(
      fireNonSuperState,
      'ordinary',
      cashForInvestment,
      inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
    )
    openingDirectRemainderNominal += cashForInvestment
  }
  fireNonSuperState = setFireLinkedDeductiblePrincipalFromDebts(
    fireNonSuperState,
    [...debtCharacterStates.values()],
  )
  let nonSuperBalanceNominal = sumFireNonSuperState(fireNonSuperState)
  let nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
    fireNonSuperBalanceByPerson(fireNonSuperState),
    nonSuperBalanceNominal,
    inputs.people.map(({ id }) => id),
  )
  const superBalances = new Map(
    inputs.people.map((person) => [person.id, person.superBalance]),
  )
  const debtBalances = new Map(
    inputs.debts.map((debt) => [debt.id, debt.currentPrincipalBalance]),
  )
  const months: WorkingAccumulationMonth[] = []
  let cumulativeDeductibleInterestNominal = 0
  let cumulativeEstimatedDeductibleInterestTaxBenefitNominal = 0

  for (
    let month = projectionStartDate;
    compareISODates(month, projectionEndDate) <= 0;
    month = addCalendarMonths(month, 1)
  ) {
    const transactionDate = lastDayOfMonth(month)
    const warnings: ModelWarning[] = []
    const taxResolution = rules.resolveTax(transactionDate)
    const superResolution = rules.resolveSuper(transactionDate)
    const medicareResolution = rules.resolveMedicare?.(transactionDate)
    const taxRules = resolveRules(taxResolution, 'tax', transactionDate)
    const superRules = resolveRules(superResolution, 'super', transactionDate)
    const superEffectiveReturns = calculateSuperEffectiveReturns(superDecomposition, superRules)
    const monthlySuperReturn = annualEffectiveRateToMonthly(superEffectiveReturns.accumulation)
    const monthlySuperTaxDragRate = annualRateComponentToMonthly(superEffectiveReturns.incomeTaxDragRate + superEffectiveReturns.cgtDragRate, superEffectiveReturns.accumulation, monthlySuperReturn)
    addRuleResolutionWarnings(warnings, taxResolution)
    addRuleResolutionWarnings(warnings, superResolution)
    if (medicareResolution !== undefined) addRuleResolutionWarnings(warnings, medicareResolution)

    const peopleForMonth = new Map(inputs.people.map((person) => [person.id, nominalEmploymentInputs(person, inputs, month, superRules)]))
    const householdTaxableIncome = [...peopleForMonth.values()].reduce((sum, person) => {
      const gross = person.annualSalaryExcludingSuper + person.annualBonus - person.annualSalarySacrifice
      const standard = taxRules.standardWorkExpenseDeduction.value
      const deductions = standard.enabled ? Math.max(person.annualTaxDeductions, Math.min(standard.maximum, Math.max(0, gross))) : person.annualTaxDeductions
      return sum + Math.max(0, gross - deductions)
    }, 0)

    const effectiveMedicareResolution = medicareResolution ?? australianRuleRepository.resolveMedicare(transactionDate)
    if (effectiveMedicareResolution.status === 'missing') throw new ProjectionRuleGapError('medicare', transactionDate)
    const taxableIncomeByPerson = Object.fromEntries([...peopleForMonth.values()].map((person) => {
      const gross = person.annualSalaryExcludingSuper + person.annualBonus - person.annualSalarySacrifice
      const standard = taxRules.standardWorkExpenseDeduction.value
      const deductions = standard.enabled ? Math.max(person.annualTaxDeductions, Math.min(standard.maximum, Math.max(0, gross))) : person.annualTaxDeductions
      return [person.id, Math.max(0, gross - deductions)]
    }))
    const nonSuperReturn = calculateNonSuperMonthlyReturn(inputs, month, taxRules, effectiveMedicareResolution.value, taxableIncomeByPerson, householdTaxableIncome)

    const openingNonSuperBalanceNominal = nonSuperBalanceNominal
    const openingNonSuperBalanceByPersonNominal = cloneNonSuperLedger(
      nonSuperBalanceByPersonNominal,
    )
    const openingFireNonSuperState = cloneFireNonSuperState(fireNonSuperState)
    const appliedNonSuperReturn = applyPersonReturnsToNonSuperLedger(
      openingNonSuperBalanceByPersonNominal,
      nonSuperReturn.monthlyEffectiveReturnByPerson,
    )
    const nonSuperInvestmentReturnNominal = requireFiniteState(
      appliedNonSuperReturn.totalReturnNominal,
      'nonSuperInvestmentReturnNominal',
    )
    let nonSuperInvestmentTaxDragNominal = 0
    let estimatedFutureCgtDragNominal = 0
    for (const [personId, openingBalance] of Object.entries(openingNonSuperBalanceByPersonNominal)) {
      nonSuperInvestmentTaxDragNominal += openingBalance * nonSuperReturn.monthlyIncomeTaxDragRateByPerson[personId]!
      estimatedFutureCgtDragNominal += openingBalance * nonSuperReturn.monthlyEstimatedCgtDragRateByPerson[personId]!
    }
    nonSuperBalanceByPersonNominal = appliedNonSuperReturn.balances
    fireNonSuperState = applyAuthoritativeReturnToFireNonSuperState(
      fireNonSuperState,
      openingNonSuperBalanceByPersonNominal,
      nonSuperBalanceByPersonNominal,
    )

    let householdNetEmploymentCashNominal = 0
    let cashPaidDivision293Nominal = 0
    const people = inputs.people.map((person): WorkingPersonMonthState => {
      const openingSuperBalanceNominal = superBalances.get(person.id)
      if (openingSuperBalanceNominal === undefined) {
        throw new RangeError(`Missing super state for person ${person.id}`)
      }

      const personForMonth = peopleForMonth.get(person.id)!
      const employmentCashflow = calculateEmploymentCashflow(
        personForMonth,
        taxRules,
        (taxableIncome) => {
          if (calculateMedicareLevy !== undefined) return calculateMedicareLevy(taxableIncome, transactionDate, person.id)
          if (medicareResolution === undefined || medicareResolution.status === 'missing') throw new ProjectionRuleGapError('medicare', transactionDate)
          return calculateProductionMedicareLevy(taxableIncome, {
            relationshipStatus: inputs.household.relationshipStatus,
            householdTaxableIncome,
          }, medicareResolution.value)
        },
      )
      const contributions = calculateContributions(personForMonth, superRules)
      const division293 = calculateDivision293(
        {
          taxableEmploymentIncome:
            employmentCashflow.annual.taxableEmploymentIncome,
          grossConcessional: contributions.grossConcessional,
        },
        superRules,
      )
      const division293PaymentSource =
        person.division293PaymentSource ?? 'cash'
      const monthlyDivision293TaxNominal = division293.division293Tax / 12
      const monthlyNetConcessionalContributionsNominal =
        contributions.netConcessional / 12
      const superInvestmentReturnNominal = requireFiniteState(
        openingSuperBalanceNominal * monthlySuperReturn,
        'superInvestmentReturnNominal',
      )
      const superInvestmentTaxDragNominal = openingSuperBalanceNominal * monthlySuperTaxDragRate
      const closingSuperBalanceNominal = requireFiniteState(
        openingSuperBalanceNominal +
          superInvestmentReturnNominal +
          monthlyNetConcessionalContributionsNominal -
          (division293PaymentSource === 'super'
            ? monthlyDivision293TaxNominal
            : 0),
        'closingSuperBalanceNominal',
      )

      householdNetEmploymentCashNominal +=
        employmentCashflow.monthly.netEmploymentCash
      if (division293PaymentSource === 'cash') {
        cashPaidDivision293Nominal += monthlyDivision293TaxNominal
      }
      superBalances.set(person.id, closingSuperBalanceNominal)

      if (division293.division293Tax > 0) {
        addWarning(
          warnings,
          'DIV293_APPLIES',
          `Division 293 applies to ${person.id} under the v1 income approximation.`,
        )
      }
      if (closingSuperBalanceNominal >= superRules.division296LargeBalanceThreshold.value) {
        addWarning(
          warnings,
          'DIV296_NOT_MODELLED',
          `Division 296 is not separately calculated for ${person.id}; its additional tax effect is excluded from the derived super investment return.`,
        )
      }

      return {
        id: person.id,
        openingSuperBalanceNominal,
        superInvestmentReturnNominal,
        superInvestmentTaxDragNominal,
        monthlyGrossEmploymentCashNominal:
          employmentCashflow.monthly.grossCashIncome,
        monthlyEmploymentTaxNominal:
          employmentCashflow.monthly.incomeTaxAfterOffsets +
          employmentCashflow.monthly.medicareLevy,
        monthlyMedicareLevyNominal: employmentCashflow.monthly.medicareLevy,
        monthlyNetEmploymentCashNominal:
          employmentCashflow.monthly.netEmploymentCash,
        annualisedModelledDrDeductionNominal: 0,
        annualTaxWithoutModelledDrDeductionNominal:
          employmentCashflow.annual.incomeTaxAfterOffsets +
          employmentCashflow.annual.medicareLevy,
        annualTaxWithModelledDrDeductionNominal:
          employmentCashflow.annual.incomeTaxAfterOffsets +
          employmentCashflow.annual.medicareLevy,
        monthlyDeductibleInterestTaxBenefitNominal: 0,
        monthlyGrossConcessionalContributionsNominal:
          contributions.grossConcessional / 12,
        annualConcessionalContributionHeadroomNominal:
          contributions.additionalConcessionalContributionHeadroom,
        monthlyStandardContributionsTaxNominal:
          contributions.standardContributionsTax / 12,
        monthlyNetConcessionalContributionsNominal,
        monthlyDivision293TaxNominal,
        division293PaymentSource,
        closingSuperBalanceNominal,
      }
    })

    const debts = inputs.debts.map((debt): WorkingDebtMonthState => {
      const openingPrincipalBalanceNominal = debtBalances.get(debt.id)
      if (openingPrincipalBalanceNominal === undefined) {
        throw new RangeError(`Missing debt state for ${debt.id}`)
      }

      const openingMortgageExcessOffsetNominal = excessOffsets.get(debt.id) ?? 0
      const openingDebtCharacterState = debtCharacterStates.get(debt.id)
      if (openingDebtCharacterState === undefined) {
        throw new RangeError(`Missing debt-character state for ${debt.id}`)
      }
      const openingOffsetBalanceNominal =
        debt.minimumRingfencedOffsetBalance +
        openingMortgageExcessOffsetNominal
      const mortgageMonth = calculateDebtMortgageMonth(
        debt,
        {
          privateDebt: openingDebtCharacterState.privateDebtNominal,
          deductibleDebt: openingDebtCharacterState.deductibleDebtNominal,
          offset: openingOffsetBalanceNominal,
        },
        {
          offsetAllocation: 'private_then_deductible',
          offsetPrincipalAcceleration: 'matched_character',
        },
      )
      debtBalances.set(debt.id, mortgageMonth.closingPrincipalBalance)
      const closingDebtCharacterState = applyMortgageClosingDebtCharacter(
        openingDebtCharacterState,
        mortgageMonth.closingDebtState.privateDebt,
        mortgageMonth.closingDebtState.deductibleDebt,
      )
      debtCharacterStates.set(debt.id, closingDebtCharacterState)
      const closingMortgageExcessOffsetNominal = debt.prioritiseOffsetDuringAccumulation
        ? releaseExcessMortgageOffset(
            openingMortgageExcessOffsetNominal,
            debt.minimumRingfencedOffsetBalance,
            mortgageMonth.closingPrincipalBalance,
          ).retainedExcessOffset
        : 0
      excessOffsets.set(debt.id, closingMortgageExcessOffsetNominal)

      return {
        id: debt.id,
        openingPrincipalBalanceNominal,
        interestBearingBalanceNominal:
          mortgageMonth.interestBearingBalance,
        interestNominal: mortgageMonth.interest,
        repaymentExcludingFeesNominal:
          mortgageMonth.cashRepaymentExcludingFees,
        feesNominal: mortgageMonth.fees,
        totalCashOutflowNominal: mortgageMonth.totalCashOutflow,
        closingPrincipalBalanceNominal:
          mortgageMonth.closingPrincipalBalance,
        openingMortgageExcessOffsetNominal,
        closingMortgageExcessOffsetNominal,
        openingOffsetBalanceNominal,
        offsetAgainstPrivateNominal: mortgageMonth.offsetAgainstPrivate,
        offsetAgainstDeductibleNominal:
          mortgageMonth.offsetAgainstDeductible,
        privateInterestNominal: mortgageMonth.privateInterest,
        deductibleInterestNominal: mortgageMonth.deductibleInterest,
        privatePrincipalPaidNominal: mortgageMonth.privatePrincipalPaid,
        deductiblePrincipalPaidNominal: mortgageMonth.deductiblePrincipalPaid,
        baselinePrincipalPaidNominal: mortgageMonth.baselinePrincipalPaid,
        additionalPrivatePrincipalPaidNominal:
          mortgageMonth.additionalPrivatePrincipalPaid,
        additionalDeductiblePrincipalPaidNominal:
          mortgageMonth.additionalDeductiblePrincipalPaid,
        openingDebtCharacterState:
          cloneFireMortgageDebtCharacterState(openingDebtCharacterState),
        closingDebtCharacterState:
          cloneFireMortgageDebtCharacterState(closingDebtCharacterState),
      }
    })
    fireNonSuperState = setFireLinkedDeductiblePrincipalFromDebts(
      fireNonSuperState,
      debts.map((debt) => debt.closingDebtCharacterState!),
    )
    const livingExpensesNominal = calculateHouseholdExpensesForMonth(
      inputs.expenses,
      inputs.asOfDate,
      month,
      inputs.assumptions.inflation,
      false,
    ).totalNominalMonthlyCashFlow
    const mortgageCashOutflowNominal = debts.reduce(
      (total, debt) => total + debt.totalCashOutflowNominal,
      0,
    )
    const nonEmploymentIncomeNominal = 0
    const deductibleInterestNominal = debts.reduce(
      (total, debt) => total + (debt.deductibleInterestNominal ?? 0),
      0,
    )
    const annualisedDeductibleInterestByPerson = Object.fromEntries(
      inputs.people.map(({ id }) => [id, 0]),
    ) as Record<string, number>
    for (const debt of debts) {
      const openingDebt = debt.openingDebtCharacterState
      if (openingDebt === undefined) continue
      const debtLinkedAtInterest =
        openingDebt.linkedDeductiblePrincipalNominal
      for (const person of inputs.people) {
        annualisedDeductibleInterestByPerson[person.id] +=
          (debt.deductibleInterestNominal ?? 0) * 12 *
          (debtLinkedAtInterest === 0
            ? 0
            : (openingDebt.linkedDeductiblePrincipalByPersonNominal[
                person.id
              ] ?? 0) / debtLinkedAtInterest)
      }
    }
    const householdTaxableIncomeAfterDrDeduction = inputs.people.reduce(
      (sum, person) => sum + Math.max(
        0,
        taxableIncomeByPerson[person.id]! -
          annualisedDeductibleInterestByPerson[person.id]!,
      ),
      0,
    )
    let deductibleInterestTaxBenefitNominal = 0
    for (const personState of people) {
      const personForMonth = peopleForMonth.get(personState.id)!
      const benefit = calculateWorkingDeductionTaxBenefit({
        person: personForMonth,
        annualisedModelledDrDeductionNominal:
          annualisedDeductibleInterestByPerson[personState.id]!,
        taxRules,
        calculateMedicareWithoutDeduction: (taxableIncome) => {
          if (calculateMedicareLevy !== undefined) {
            return calculateMedicareLevy(taxableIncome, transactionDate, personState.id)
          }
          return calculateProductionMedicareLevy(taxableIncome, {
            relationshipStatus: inputs.household.relationshipStatus,
            householdTaxableIncome,
          }, effectiveMedicareResolution.value)
        },
        calculateMedicareWithDeduction: (taxableIncome) => {
          if (calculateMedicareLevy !== undefined) {
            return calculateMedicareLevy(taxableIncome, transactionDate, personState.id)
          }
          return calculateProductionMedicareLevy(taxableIncome, {
            relationshipStatus: inputs.household.relationshipStatus,
            householdTaxableIncome: householdTaxableIncomeAfterDrDeduction,
          }, effectiveMedicareResolution.value)
        },
      })
      personState.annualisedModelledDrDeductionNominal =
        annualisedDeductibleInterestByPerson[personState.id]!
      personState.annualTaxWithoutModelledDrDeductionNominal =
        benefit.annualTaxWithoutDeductionNominal
      personState.annualTaxWithModelledDrDeductionNominal =
        benefit.annualTaxWithDeductionNominal
      personState.monthlyDeductibleInterestTaxBenefitNominal =
        benefit.monthlyTaxBenefitNominal
      deductibleInterestTaxBenefitNominal += benefit.monthlyTaxBenefitNominal
    }
    cumulativeDeductibleInterestNominal += deductibleInterestNominal
    cumulativeEstimatedDeductibleInterestTaxBenefitNominal +=
      deductibleInterestTaxBenefitNominal
    const workingCashSurplusBeforeDrTaxBenefitNominal = requireFiniteState(
      householdNetEmploymentCashNominal +
        nonEmploymentIncomeNominal -
        cashPaidDivision293Nominal -
        livingExpensesNominal -
        mortgageCashOutflowNominal,
      'workingCashSurplusBeforeDrTaxBenefitNominal',
    )
    const workingCashSurplusNominal = requireFiniteState(
      workingCashSurplusBeforeDrTaxBenefitNominal +
        deductibleInterestTaxBenefitNominal,
      'workingCashSurplusNominal',
    )
    const releasedReserveNominal = debts.reduce(
      (sum, debt) => sum + debt.openingMortgageExcessOffsetNominal -
        debt.closingMortgageExcessOffsetNominal,
      0,
    )
    let surplusRemainingNominal = Math.max(0, workingCashSurplusNominal)
    let workingOffsetAllocationNominal = 0
    for (const debt of debts) {
      const inputDebt = inputs.debts.find(({ id }) => id === debt.id)!
      if (!inputDebt.prioritiseOffsetDuringAccumulation) continue
      const emergencyApplied = Math.min(inputDebt.minimumRingfencedOffsetBalance, debt.closingPrincipalBalanceNominal)
      const capacity = Math.max(0, debt.closingPrincipalBalanceNominal - emergencyApplied - debt.closingMortgageExcessOffsetNominal)
      const allocation = Math.min(surplusRemainingNominal, capacity)
      debt.closingMortgageExcessOffsetNominal += allocation
      excessOffsets.set(debt.id, debt.closingMortgageExcessOffsetNominal)
      surplusRemainingNominal -= allocation
      workingOffsetAllocationNominal += allocation
    }

    let workingRecycledNominal = 0
    let workingDirectAdditionNominal = surplusRemainingNominal
    let workingNonSuperGrossSaleNominal = 0
    let workingDebtRecycledGrossSaleNominal = 0
    let workingLinkedPrincipalReleasedNominal = 0
    let workingNetCashProducedNominal = 0
    let workingOpeningEmbeddedGainRealisedNominal = 0
    let workingOpeningCgtAssessedNominal = 0
    let workingOpeningCgtPaidNominal = 0
    let workingOpeningCgtPaidByPersonNominal: NonSuperBalanceByPersonNominal | undefined
    let workingOpeningCgtFundingShortfallNominal = 0
    const surplusInvestedByPersonNominal: Record<string, number> = Object.create(null)
    const releasedExcessOffsetByPersonNominal: Record<string, number> = Object.create(null)
    let workingNonSuperSale: WorkingAccumulationMonth['workingNonSuperSale']
    let closingNonSuperBalanceNominal: number
    let unfundedWorkingCashFlowNominal = 0
    const workingTaxableIncomeAfterDrByPerson = Object.fromEntries(
      inputs.people.map(({ id }) => [
        id,
        Math.max(
          0,
          taxableIncomeByPerson[id]! -
            annualisedDeductibleInterestByPerson[id]!,
        ),
      ]),
    )
    const executeWorkingNonSuperSale = (requiredNetCashNominal: number) => {
      const saleState = {
        nonSuper: fireNonSuperState,
        debtById: Object.fromEntries(debtCharacterStates),
      }
      const plan = planFireRetirementNonSuperSale(
        saleState,
        requiredNetCashNominal,
        undefined,
        (realisedGainByPersonNominal) => {
          const progressive = calculateProgressiveInvestmentTaxYtd({
            people: inputs.people.map(({ id }) => ({
              personId: id,
              taxableNonInvestmentIncomeYtd:
                workingTaxableIncomeAfterDrByPerson[id]!,
              grossedUpInvestmentIncomeYtd: 0,
              frankingCreditsYtd: 0,
              deductibleInterestYtd: 0,
              realisedOpeningCapitalGainYtd:
                realisedGainByPersonNominal[id] ?? 0,
            })),
            relationshipStatus: inputs.household.relationshipStatus,
            taxRules,
            medicareRules: effectiveMedicareResolution.value,
          })
          const incrementalTaxByPersonNominal = Object.fromEntries(
            inputs.people.map(({ id }) => [
              id,
              progressive.byPerson[id]!
                .cumulativeOpeningCapitalGainsTaxNominal,
            ]),
          )
          return {
            incrementalTaxNominal: Object.values(
              incrementalTaxByPersonNominal,
            ).reduce((sum, value) => sum + value, 0),
            incrementalTaxByPersonNominal,
          }
        },
      )
      const committed = commitFireRetirementNonSuperSale(saleState, plan)
      fireNonSuperState = committed.nonSuper
      for (const [debtId, debtState] of Object.entries(committed.debtById)) {
        debtCharacterStates.set(debtId, debtState)
        const monthDebt = debts.find(({ id }) => id === debtId)
        if (monthDebt !== undefined) {
          monthDebt.closingDebtCharacterState =
            cloneFireMortgageDebtCharacterState(debtState)
        }
      }
      workingNonSuperGrossSaleNominal += plan.grossSaleNominal
      workingNonSuperSale = {
        saleByPersonNominal: plan.saleByPersonNominal,
        incrementalSaleTaxByPersonNominal: plan.incrementalSaleTaxByPersonNominal,
      }
      workingDebtRecycledGrossSaleNominal += Object.values(
        plan.debtRecycledSaleByPersonNominal,
      ).reduce((sum, value) => sum + value, 0)
      workingLinkedPrincipalReleasedNominal += Object.values(
        plan.linkedPrincipalReleasedByPersonNominal,
      ).reduce((sum, value) => sum + value, 0)
      workingNetCashProducedNominal += plan.netCashProducedNominal
      workingOpeningEmbeddedGainRealisedNominal += Object.values(
        plan.realisedOpeningEmbeddedGainByPersonNominal,
      ).reduce((sum, value) => sum + value, 0)
      workingOpeningCgtAssessedNominal += plan.incrementalSaleTaxNominal
      workingOpeningCgtFundingShortfallNominal +=
        plan.saleTaxFundingShortfallNominal
      const saleTaxPaidNominal =
        plan.incrementalSaleTaxNominal -
        plan.saleTaxFundingShortfallNominal
      workingOpeningCgtPaidNominal += saleTaxPaidNominal
      if (saleTaxPaidNominal > 0) {
        workingOpeningCgtPaidByPersonNominal = allocateSaleTaxPaidByPerson(plan, saleTaxPaidNominal)
      }
      return plan
    }
    const usesLegacyWorkingAllocation = inputs.debts.every((debt) =>
      debt.prioritiseOffsetDuringAccumulation !== true &&
      debt.debtRecycling?.enabled !== true)

    if (usesLegacyWorkingAllocation) {
      if (workingCashSurplusNominal >= 0) {
        closingNonSuperBalanceNominal =
          openingNonSuperBalanceNominal + nonSuperInvestmentReturnNominal +
          surplusRemainingNominal + releasedReserveNominal
        nonSuperBalanceByPersonNominal = addToNonSuperLedger(
          nonSuperBalanceByPersonNominal,
          surplusRemainingNominal + releasedReserveNominal,
          inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
          // This branch has no prioritised offset, so the release is zero.
          surplusInvestedByPersonNominal,
        )
        nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
          nonSuperBalanceByPersonNominal,
          closingNonSuperBalanceNominal,
          inputs.people.map(({ id }) => id),
        )
        fireNonSuperState = reconcileFireNonSuperStateToLedger(
          fireNonSuperState,
          nonSuperBalanceByPersonNominal,
        )
      } else {
        const sale = executeWorkingNonSuperSale(-workingCashSurplusNominal)
        unfundedWorkingCashFlowNominal =
          sale.totalExternalFundingNeedNominal
        nonSuperBalanceByPersonNominal =
          fireNonSuperBalanceByPerson(fireNonSuperState)
        fireNonSuperState = addUnlinkedToFireNonSuperPool(
          fireNonSuperState,
          'ordinary',
          releasedReserveNominal,
          inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
          releasedExcessOffsetByPersonNominal,
        )
        closingNonSuperBalanceNominal = sumFireNonSuperState(fireNonSuperState)
        nonSuperBalanceByPersonNominal = fireNonSuperBalanceByPerson(
          fireNonSuperState,
        )
      }
    } else {
      fireNonSuperState = addUnlinkedToFireNonSuperPool(
        fireNonSuperState,
        'ordinary',
        releasedReserveNominal,
        inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
        releasedExcessOffsetByPersonNominal,
      )
      let eligibleWorkingAdditionNominal = surplusRemainingNominal
      for (const debt of debts) {
        const inputDebt = inputs.debts.find(({ id }) => id === debt.id)!
        const config = inputDebt.debtRecycling
        if (config?.enabled !== true || eligibleWorkingAdditionNominal === 0) {
          continue
        }
        const currentDebtState = debtCharacterStates.get(debt.id)!
        // Private debt within the shared tolerance is treated as repaid, so
        // none of this cash is recycled against it (DEBT_RECYCLING §23.1).
        if (!hasMeaningfulDebt(currentDebtState.privateDebtNominal)) continue
        const amountForThisDebt = Math.min(
          eligibleWorkingAdditionNominal,
          currentDebtState.privateDebtNominal,
        )
        const transition = recycleEligibleWorkingCash(
          currentDebtState,
          fireNonSuperState,
          amountForThisDebt,
          config.ownershipShareByPerson,
          inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
          surplusInvestedByPersonNominal,
        )
        debtCharacterStates.set(debt.id, transition.debtState)
        debt.closingDebtCharacterState = cloneFireMortgageDebtCharacterState(
          transition.debtState,
        )
        fireNonSuperState = transition.nonSuperState
        workingRecycledNominal += transition.recycledAmountNominal
        eligibleWorkingAdditionNominal -= transition.recycledAmountNominal
      }
      workingDirectAdditionNominal = eligibleWorkingAdditionNominal
      fireNonSuperState = addUnlinkedToFireNonSuperPool(
        fireNonSuperState,
        'ordinary',
        workingDirectAdditionNominal,
        inputs.nonSuper.futureAdditionsOwnershipShareByPerson,
        surplusInvestedByPersonNominal,
      )
      fireNonSuperState = setFireLinkedDeductiblePrincipalFromDebts(
        fireNonSuperState,
        debts.map((debt) => debt.closingDebtCharacterState!),
      )

      nonSuperBalanceByPersonNominal = fireNonSuperBalanceByPerson(
        fireNonSuperState,
      )
      if (workingCashSurplusNominal < 0) {
        const sale = executeWorkingNonSuperSale(-workingCashSurplusNominal)
        unfundedWorkingCashFlowNominal =
          sale.totalExternalFundingNeedNominal
        nonSuperBalanceByPersonNominal =
          fireNonSuperBalanceByPerson(fireNonSuperState)
      }
      closingNonSuperBalanceNominal =
        sumFireNonSuperState(fireNonSuperState)
      if (workingCashSurplusNominal >= 0) {
        unfundedWorkingCashFlowNominal = 0
      }
      nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
        nonSuperBalanceByPersonNominal,
        closingNonSuperBalanceNominal,
        inputs.people.map(({ id }) => id),
      )
    }

    if (workingCashSurplusNominal < 0) {
      addWarning(
        warnings,
        'NEGATIVE_INVESTABLE_SURPLUS',
        unfundedWorkingCashFlowNominal > 0
          ? `Working cash requirements exceed available non-super assets by ${unfundedWorkingCashFlowNominal}.`
          : 'Working cash flow is negative and reduces non-super assets.',
      )
    }

    nonSuperBalanceNominal = closingNonSuperBalanceNominal
    months.push({
      month,
      transactionDate,
      openingNonSuperBalanceNominal,
      openingNonSuperBalanceByPersonNominal,
      openingFireNonSuperState,
      nonSuperInvestmentReturnNominal,
      nonSuperInvestmentReturnByPersonNominal: appliedNonSuperReturn.returnByPersonNominal,
      surplusInvestedByPersonNominal,
      releasedExcessOffsetByPersonNominal,
      ...(workingNonSuperSale === undefined ? {} : { workingNonSuperSale }),
      nonSuperInvestmentTaxDragNominal,
      estimatedFutureCgtDragNominal,
      people,
      debts,
      ringfencedOffsetEmergencyCashNominal,
      openingMortgageExcessOffsetNominal: debts.reduce((sum, debt) => sum + debt.openingMortgageExcessOffsetNominal, 0),
      closingMortgageExcessOffsetNominal: debts.reduce((sum, debt) => sum + debt.closingMortgageExcessOffsetNominal, 0),
      householdNetEmploymentCashNominal,
      cashPaidDivision293Nominal,
      nonEmploymentIncomeNominal,
      livingExpensesNominal,
      mortgageCashOutflowNominal,
      deductibleInterestNominal,
      deductibleInterestTaxBenefitNominal,
      cumulativeDeductibleInterestNominal,
      cumulativeEstimatedDeductibleInterestTaxBenefitNominal,
      workingCashSurplusBeforeDrTaxBenefitNominal,
      workingCashSurplusNominal,
      unfundedWorkingCashFlowNominal,
      closingNonSuperBalanceNominal,
      closingNonSuperBalanceByPersonNominal: cloneNonSuperLedger(
        nonSuperBalanceByPersonNominal,
      ),
      closingFireNonSuperState: cloneFireNonSuperState(fireNonSuperState),
      openingRecycledNominal:
        month === projectionStartDate ? openingRecycledNominal : 0,
      openingDirectRemainderNominal:
        month === projectionStartDate ? openingDirectRemainderNominal : 0,
      workingRecycledNominal,
      workingDirectAdditionNominal,
      workingOffsetAllocationNominal,
      releasedExcessOffsetNominal: releasedReserveNominal,
      workingNonSuperGrossSaleNominal,
      workingDebtRecycledGrossSaleNominal,
      workingLinkedPrincipalReleasedNominal,
      workingNetCashProducedNominal,
      workingOpeningEmbeddedGainRealisedNominal,
      workingOpeningCgtAssessedNominal,
      workingOpeningCgtPaidNominal,
      ...(workingOpeningCgtPaidByPersonNominal === undefined ? {} : { workingOpeningCgtPaidByPersonNominal }),
      workingOpeningCgtFundingShortfallNominal,
      warnings,
    })
  }

  return { projectionStartDate, projectionEndDate, months }
}
