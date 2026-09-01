import type {
  ResidentIncomeTaxRuleSet,
  RuleResolution,
  SuperRuleSet,
} from '../rules/repository'
import { australianRuleRepository } from '../rules/repository'
import { calculateContributions } from '../super/calculateContributions'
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
import { calculateMortgageMonth } from './debt'
import { calculateHouseholdExpensesForMonth } from './expenses'
import { toNominalAtDate } from './money'
import { annualEffectiveRateToMonthly } from './returns'
import { calculateSuperEffectiveReturns, decomposeInvestmentReturn } from './investmentTax'
import { annualRateComponentToMonthly, calculateNonSuperMonthlyReturn } from './nonSuperReturnSchedule'
import {
  addToNonSuperLedger,
  applyHouseholdReturnToNonSuperLedger,
  cloneNonSuperLedger,
  createNonSuperLedger,
  reconcileNonSuperLedger,
  withdrawFromNonSuperLedgerProRata,
  type NonSuperBalanceByPersonNominal,
} from './nonSuperLedger'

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
  monthlyEmploymentTaxNominal: number
  monthlyMedicareLevyNominal: number
  monthlyNetEmploymentCashNominal: number
  monthlyGrossConcessionalContributionsNominal: number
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
}

export interface WorkingAccumulationMonth {
  month: ISODate
  transactionDate: ISODate
  openingNonSuperBalanceNominal: number
  openingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
  nonSuperInvestmentReturnNominal: number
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
  workingCashSurplusNominal: number
  unfundedWorkingCashFlowNominal: number
  closingNonSuperBalanceNominal: number
  closingNonSuperBalanceByPersonNominal: NonSuperBalanceByPersonNominal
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

export class ProjectionRuleGapError extends Error {
  readonly ruleKind: 'tax' | 'super'
  readonly transactionDate: ISODate

  constructor(ruleKind: 'tax' | 'super', transactionDate: ISODate) {
    super(`No ${ruleKind} rule coverage for ${transactionDate}`)
    this.name = 'ProjectionRuleGapError'
    this.ruleKind = ruleKind
    this.transactionDate = transactionDate
  }
}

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
  if (!warnings.some((warning) => warning.code === code)) {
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
      `${resolution.ruleKind} rules use ${resolution.appliedFuturePolicy === 'statutory_indexation' ? 'projected statutory indexation' : 'nominal holding'} beyond ${resolution.explicitKnownHorizonEnd ?? 'their known horizon'}.`,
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

function nominalEmploymentInputs(
  person: PersonInputs,
  inputs: FireInputs,
  month: ISODate,
): PersonInputs {
  const monthsFromAsOfDate = calendarMonthsBetween(
    firstDayOfMonth(inputs.asOfDate),
    month,
  )
  const yearsFromAsOfDate = monthsFromAsOfDate / 12
  const salaryNominalGrowth =
    inputs.assumptions.inflation + (person.realSalaryGrowth ?? 0)
  // Bonus growth is deliberately unchanged by the salary-only semantic
  // correction in MODEL.md §4.6.
  const bonusNominalGrowth =
    (1 + inputs.assumptions.inflation) *
      (1 + (person.realSalaryGrowth ?? 0)) -
    1

  return {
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
    annualSalarySacrifice: toNominalAtDate(
      person.annualSalarySacrifice,
      yearsFromAsOfDate,
      inputs.assumptions.inflation,
    ),
    annualTaxDeductions: toNominalAtDate(
      person.annualTaxDeductions,
      yearsFromAsOfDate,
      inputs.assumptions.inflation,
    ),
  }
}

function requireFiniteState(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
  return value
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

  const superEffectiveReturns = calculateSuperEffectiveReturns(decomposeInvestmentReturn(
    inputs.assumptions.superNominalReturnAfterFeesBeforeTax,
    inputs.assumptions.incomeReturnShare,
    inputs.assumptions.frankingCreditRate,
  ))
  const monthlySuperReturn = annualEffectiveRateToMonthly(superEffectiveReturns.accumulation)
  const monthlySuperTaxDragRate = annualRateComponentToMonthly(superEffectiveReturns.incomeTaxDragRate + superEffectiveReturns.cgtDragRate, superEffectiveReturns.accumulation, monthlySuperReturn)
  const ringfencedOffsetEmergencyCashNominal = inputs.debts.reduce(
    (total, debt) => total + debt.minimumRingfencedOffsetBalance,
    0,
  )
  let nonSuperBalanceNominal = inputs.nonSuper.balance + inputs.debts.reduce(
    (total, debt) => {
      const emergencyFund = debt.minimumRingfencedOffsetBalance
      if (debt.mortgageAtRetirement === 'continue_repayments') {
        return total + ((debt.currentOffsetBalance ?? emergencyFund) - emergencyFund)
      }
      const targetOffsetBalance = Math.max(
        emergencyFund,
        debt.currentPrincipalBalance,
      )
      return total + Math.max(0, (debt.currentOffsetBalance ?? emergencyFund) - targetOffsetBalance)
    },
    0,
  )
  let nonSuperBalanceByPersonNominal = createNonSuperLedger(
    nonSuperBalanceNominal,
    inputs.nonSuper.ownershipShareByPerson,
    inputs.people.map(({ id }) => id),
  )
  const superBalances = new Map(
    inputs.people.map((person) => [person.id, person.superBalance]),
  )
  const debtBalances = new Map(
    inputs.debts.map((debt) => [debt.id, debt.currentPrincipalBalance]),
  )
  const excessOffsets = new Map(inputs.debts.map((debt) => {
    if (debt.mortgageAtRetirement === 'continue_repayments') {
      return [debt.id, 0] as const
    }
    const targetOffsetBalance = Math.max(
      debt.minimumRingfencedOffsetBalance,
      debt.currentPrincipalBalance,
    )
    const openingOffsetBalance = Math.min(
      debt.currentOffsetBalance ?? debt.minimumRingfencedOffsetBalance,
      targetOffsetBalance,
    )
    return [
      debt.id,
      Math.max(0, openingOffsetBalance - debt.minimumRingfencedOffsetBalance),
    ] as const
  }))
  const months: WorkingAccumulationMonth[] = []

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
    addRuleResolutionWarnings(warnings, taxResolution)
    addRuleResolutionWarnings(warnings, superResolution)
    if (medicareResolution !== undefined) addRuleResolutionWarnings(warnings, medicareResolution)

    const peopleForMonth = new Map(inputs.people.map((person) => [person.id, nominalEmploymentInputs(person, inputs, month)]))
    const householdTaxableIncome = [...peopleForMonth.values()].reduce((sum, person) => {
      const gross = person.annualSalaryExcludingSuper + person.annualBonus - person.annualSalarySacrifice
      const standard = taxRules.standardWorkExpenseDeduction.value
      const deductions = standard.enabled ? Math.max(person.annualTaxDeductions, Math.min(standard.maximum, Math.max(0, gross))) : person.annualTaxDeductions
      return sum + Math.max(0, gross - deductions)
    }, 0)

    const effectiveMedicareResolution = medicareResolution ?? australianRuleRepository.resolveMedicare(transactionDate)
    if (effectiveMedicareResolution.status === 'missing') throw new ProjectionRuleGapError('tax', transactionDate)
    const taxableIncomeByPerson = Object.fromEntries([...peopleForMonth.values()].map((person) => {
      const gross = person.annualSalaryExcludingSuper + person.annualBonus - person.annualSalarySacrifice
      const standard = taxRules.standardWorkExpenseDeduction.value
      const deductions = standard.enabled ? Math.max(person.annualTaxDeductions, Math.min(standard.maximum, Math.max(0, gross))) : person.annualTaxDeductions
      return [person.id, Math.max(0, gross - deductions)]
    }))
    const nonSuperReturn = calculateNonSuperMonthlyReturn(inputs, month, taxRules, effectiveMedicareResolution.value, taxableIncomeByPerson, householdTaxableIncome)
    const monthlyNonSuperReturn = nonSuperReturn.monthlyEffectiveReturn
    const monthlyNonSuperTaxDragRate = nonSuperReturn.monthlyIncomeTaxDragRate
    const monthlyEstimatedCgtDragRate = nonSuperReturn.monthlyEstimatedCgtDragRate

    const openingNonSuperBalanceNominal = nonSuperBalanceNominal
    const openingNonSuperBalanceByPersonNominal = cloneNonSuperLedger(
      nonSuperBalanceByPersonNominal,
    )
    const nonSuperInvestmentReturnNominal = requireFiniteState(
      openingNonSuperBalanceNominal * monthlyNonSuperReturn,
      'nonSuperInvestmentReturnNominal',
    )
    const nonSuperInvestmentTaxDragNominal = openingNonSuperBalanceNominal * monthlyNonSuperTaxDragRate
    const estimatedFutureCgtDragNominal = openingNonSuperBalanceNominal * monthlyEstimatedCgtDragRate
    nonSuperBalanceByPersonNominal = applyHouseholdReturnToNonSuperLedger(
      nonSuperBalanceByPersonNominal,
      nonSuperInvestmentReturnNominal,
      nonSuperReturn.monthlyEffectiveReturnByPerson,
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
          if (medicareResolution === undefined || medicareResolution.status === 'missing') throw new ProjectionRuleGapError('tax', transactionDate)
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

      if (contributions.capExcess > 0) {
        const [year, monthNumber] = transactionDate.split('-').map(Number)
        const financialYearStart = monthNumber! >= 7 ? year! : year! - 1
        warnings.push({
          code: 'CONCESSIONAL_CAP_EXCEEDED',
          message: `Projected full-year concessional contributions exceed the cap for ${person.id}.`,
          concessionalCapBreach: {
            personId: person.id,
            firstBreachTransactionDate: transactionDate,
            financialYear: `${financialYearStart}-${String((financialYearStart + 1) % 100).padStart(2, '0')}`,
            generalConcessionalCap: superRules.generalConcessionalCap.value,
            employerContribution: contributions.employerContribution,
            voluntaryConcessionalContribution: personForMonth.annualSalarySacrifice,
            totalConcessionalContributions: contributions.grossConcessional,
            capExcess: contributions.capExcess,
          },
        })
      }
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
          employmentCashflow.monthly.grossResidentIncomeTax,
        monthlyMedicareLevyNominal: employmentCashflow.monthly.medicareLevy,
        monthlyNetEmploymentCashNominal:
          employmentCashflow.monthly.netEmploymentCash,
        monthlyGrossConcessionalContributionsNominal:
          contributions.grossConcessional / 12,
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
      const mortgageMonth = calculateMortgageMonth(
        debt,
        openingPrincipalBalanceNominal,
        debt.mortgageAtRetirement === 'pay_off' ? openingMortgageExcessOffsetNominal : 0,
      )
      debtBalances.set(debt.id, mortgageMonth.closingPrincipalBalance)
      const emergencyApplied = Math.min(debt.minimumRingfencedOffsetBalance, mortgageMonth.closingPrincipalBalance)
      const maximumUsefulReserve = debt.mortgageAtRetirement === 'pay_off'
        ? Math.max(0, mortgageMonth.closingPrincipalBalance - emergencyApplied)
        : 0
      const closingMortgageExcessOffsetNominal = Math.min(openingMortgageExcessOffsetNominal, maximumUsefulReserve)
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
      }
    })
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
    const workingCashSurplusNominal = requireFiniteState(
      householdNetEmploymentCashNominal +
        nonEmploymentIncomeNominal -
        cashPaidDivision293Nominal -
        livingExpensesNominal -
        mortgageCashOutflowNominal,
      'workingCashSurplusNominal',
    )
    const releasedReserveNominal = debts.reduce((sum, debt) => sum + debt.openingMortgageExcessOffsetNominal - debt.closingMortgageExcessOffsetNominal, 0)
    let surplusRemainingNominal = Math.max(0, workingCashSurplusNominal)
    for (const debt of debts) {
      const inputDebt = inputs.debts.find(({ id }) => id === debt.id)!
      if (inputDebt.mortgageAtRetirement !== 'pay_off') continue
      const emergencyApplied = Math.min(inputDebt.minimumRingfencedOffsetBalance, debt.closingPrincipalBalanceNominal)
      const capacity = Math.max(0, debt.closingPrincipalBalanceNominal - emergencyApplied - debt.closingMortgageExcessOffsetNominal)
      const allocation = Math.min(surplusRemainingNominal, capacity)
      debt.closingMortgageExcessOffsetNominal += allocation
      excessOffsets.set(debt.id, debt.closingMortgageExcessOffsetNominal)
      surplusRemainingNominal -= allocation
    }
    const availableNonSuperNominal =
      openingNonSuperBalanceNominal + nonSuperInvestmentReturnNominal
    const rawClosingNonSuperBalanceNominal =
      availableNonSuperNominal + Math.min(0, workingCashSurplusNominal) + surplusRemainingNominal + releasedReserveNominal
    const unfundedWorkingCashFlowNominal = Math.max(
      0,
      -rawClosingNonSuperBalanceNominal,
    )
    const closingNonSuperBalanceNominal = Math.max(
      0,
      rawClosingNonSuperBalanceNominal,
    )
    if (workingCashSurplusNominal < 0) {
      nonSuperBalanceByPersonNominal = withdrawFromNonSuperLedgerProRata(
        nonSuperBalanceByPersonNominal,
        -workingCashSurplusNominal,
      ).balances
    }
    nonSuperBalanceByPersonNominal = addToNonSuperLedger(
      nonSuperBalanceByPersonNominal,
      surplusRemainingNominal + releasedReserveNominal,
      inputs.nonSuper.ownershipShareByPerson,
    )
    nonSuperBalanceByPersonNominal = reconcileNonSuperLedger(
      nonSuperBalanceByPersonNominal,
      closingNonSuperBalanceNominal,
      inputs.people.map(({ id }) => id),
    )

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
      nonSuperInvestmentReturnNominal,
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
      workingCashSurplusNominal,
      unfundedWorkingCashFlowNominal,
      closingNonSuperBalanceNominal,
      closingNonSuperBalanceByPersonNominal: cloneNonSuperLedger(
        nonSuperBalanceByPersonNominal,
      ),
      warnings,
    })
  }

  return { projectionStartDate, projectionEndDate, months }
}
