import type {
  ResidentIncomeTaxRuleSet,
  RuleResolution,
  SuperRuleSet,
} from '../rules/repository'
import { australianRuleRepository } from '../rules/repository'
import { calculateContributions } from '../super/calculateContributions'
import { calculateDivision293 } from '../super/calculateDivision293'
import { calculateEmploymentCashflow } from '../tax/calculateEmploymentCashflow'
import type { FireInputs, ISODate, PersonInputs } from '../types/inputs'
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

export interface AccumulationRuleResolver {
  resolveTax(date: ISODate): RuleResolution<ResidentIncomeTaxRuleSet>
  resolveSuper(date: ISODate): RuleResolution<SuperRuleSet>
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
}

export interface WorkingAccumulationMonth {
  month: ISODate
  transactionDate: ISODate
  openingNonSuperBalanceNominal: number
  nonSuperInvestmentReturnNominal: number
  people: WorkingPersonMonthState[]
  debts: WorkingDebtMonthState[]
  ringfencedOffsetEmergencyCashNominal: number
  householdNetEmploymentCashNominal: number
  cashPaidDivision293Nominal: number
  nonEmploymentIncomeNominal: number
  livingExpensesNominal: number
  mortgageCashOutflowNominal: number
  workingCashSurplusNominal: number
  unfundedWorkingCashFlowNominal: number
  closingNonSuperBalanceNominal: number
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
  calculateMedicareLevy: AccumulationMedicareLevyCalculator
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
      `${resolution.ruleKind} rules are held nominally beyond ${resolution.explicitKnownHorizonEnd ?? 'their known horizon'}.`,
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

  const monthlyNonSuperReturn = annualEffectiveRateToMonthly(
    inputs.assumptions.nonSuperNominalReturnAfterTaxFees,
  )
  const monthlySuperReturn = annualEffectiveRateToMonthly(
    inputs.assumptions.superAccumulationNominalReturnAfterTaxFees,
  )
  const ringfencedOffsetEmergencyCashNominal = inputs.debts.reduce(
    (total, debt) => total + debt.minimumRingfencedOffsetBalance,
    0,
  )
  let nonSuperBalanceNominal = inputs.nonSuper.balance
  const superBalances = new Map(
    inputs.people.map((person) => [person.id, person.superBalance]),
  )
  const debtBalances = new Map(
    inputs.debts.map((debt) => [debt.id, debt.currentPrincipalBalance]),
  )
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
    const taxRules = resolveRules(taxResolution, 'tax', transactionDate)
    const superRules = resolveRules(superResolution, 'super', transactionDate)
    addRuleResolutionWarnings(warnings, taxResolution)
    addRuleResolutionWarnings(warnings, superResolution)

    const openingNonSuperBalanceNominal = nonSuperBalanceNominal
    const nonSuperInvestmentReturnNominal = requireFiniteState(
      openingNonSuperBalanceNominal * monthlyNonSuperReturn,
      'nonSuperInvestmentReturnNominal',
    )

    let householdNetEmploymentCashNominal = 0
    let cashPaidDivision293Nominal = 0
    const people = inputs.people.map((person): WorkingPersonMonthState => {
      const openingSuperBalanceNominal = superBalances.get(person.id)
      if (openingSuperBalanceNominal === undefined) {
        throw new RangeError(`Missing super state for person ${person.id}`)
      }

      const personForMonth = nominalEmploymentInputs(person, inputs, month)
      const employmentCashflow = calculateEmploymentCashflow(
        personForMonth,
        taxRules,
        (taxableIncome) =>
          calculateMedicareLevy(taxableIncome, transactionDate, person.id),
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
        addWarning(
          warnings,
          'CONCESSIONAL_CAP_EXCEEDED',
          `Projected full-year concessional contributions exceed the cap for ${person.id}.`,
        )
      }
      if (division293.division293Tax > 0) {
        addWarning(
          warnings,
          'DIV293_APPLIES',
          `Division 293 applies to ${person.id} under the v1 income approximation.`,
        )
      }

      return {
        id: person.id,
        openingSuperBalanceNominal,
        superInvestmentReturnNominal,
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

      const mortgageMonth = calculateMortgageMonth(
        debt,
        openingPrincipalBalanceNominal,
      )
      debtBalances.set(debt.id, mortgageMonth.closingPrincipalBalance)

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
    const availableNonSuperNominal =
      openingNonSuperBalanceNominal + nonSuperInvestmentReturnNominal
    const rawClosingNonSuperBalanceNominal =
      availableNonSuperNominal + workingCashSurplusNominal
    const unfundedWorkingCashFlowNominal = Math.max(
      0,
      -rawClosingNonSuperBalanceNominal,
    )
    const closingNonSuperBalanceNominal = Math.max(
      0,
      rawClosingNonSuperBalanceNominal,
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
      nonSuperInvestmentReturnNominal,
      people,
      debts,
      ringfencedOffsetEmergencyCashNominal,
      householdNetEmploymentCashNominal,
      cashPaidDivision293Nominal,
      nonEmploymentIncomeNominal,
      livingExpensesNominal,
      mortgageCashOutflowNominal,
      workingCashSurplusNominal,
      unfundedWorkingCashFlowNominal,
      closingNonSuperBalanceNominal,
      warnings,
    })
  }

  return { projectionStartDate, projectionEndDate, months }
}
