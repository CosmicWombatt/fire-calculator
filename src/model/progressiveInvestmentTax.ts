import type {
  MedicareRuleSet,
  ResidentIncomeTaxRuleSet,
} from '../rules/repository'
import { calculateResidentIncomeTax } from '../tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../tax/calculateMedicareLevy'
import type { ISODate } from '../types/inputs'

export interface ProgressiveInvestmentTaxPersonYtdInput {
  personId: string
  taxableNonInvestmentIncomeYtd: number
  grossedUpInvestmentIncomeYtd: number
  frankingCreditsYtd: number
  deductibleInterestYtd: number
}

export interface ProgressiveInvestmentTaxPersonYtdResult {
  baselineTaxYtd: number
  taxWithInvestmentIncomeYtd: number
  taxAfterSupportedDeductionsYtd: number
  frankingCreditsYtd: number
  cumulativeInvestmentIncomeTaxNominal: number
  cumulativeDeductibleInterestTaxBenefitNominal: number
  cumulativeNetInvestmentTaxNominal: number
}

export interface ProgressiveInvestmentTaxYtdResult {
  byPerson: Readonly<Record<string, ProgressiveInvestmentTaxPersonYtdResult>>
  cumulativeInvestmentIncomeTaxNominal: number
  cumulativeDeductibleInterestTaxBenefitNominal: number
  cumulativeNetInvestmentTaxNominal: number
}

export function australianFinancialYearEnding(month: ISODate): number {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  if (!Number.isInteger(year) || monthNumber < 1 || monthNumber > 12) {
    throw new RangeError(`Invalid projection month ${month}`)
  }
  return monthNumber >= 7 ? year + 1 : year
}

export function calculateProgressiveInvestmentTaxYtd(args: {
  people: readonly ProgressiveInvestmentTaxPersonYtdInput[]
  relationshipStatus: 'single' | 'couple'
  taxRules: ResidentIncomeTaxRuleSet
  medicareRules: MedicareRuleSet
}): ProgressiveInvestmentTaxYtdResult {
  const personIds = new Set<string>()
  for (const person of args.people) {
    if (personIds.has(person.personId)) {
      throw new RangeError(`duplicate personId: ${person.personId}`)
    }
    personIds.add(person.personId)
    for (const [name, value] of [
      ['taxableNonInvestmentIncomeYtd', person.taxableNonInvestmentIncomeYtd],
      ['grossedUpInvestmentIncomeYtd', person.grossedUpInvestmentIncomeYtd],
      ['frankingCreditsYtd', person.frankingCreditsYtd],
      ['deductibleInterestYtd', person.deductibleInterestYtd],
    ] as const) {
      if (!Number.isFinite(value)) {
        throw new RangeError(`${person.personId}.${name} must be finite`)
      }
    }
  }

  const baselineHouseholdIncome = args.people.reduce(
    (sum, person) => sum + person.taxableNonInvestmentIncomeYtd,
    0,
  )
  const householdIncomeWithInvestments = args.people.reduce(
    (sum, person) =>
      sum +
      person.taxableNonInvestmentIncomeYtd +
      person.grossedUpInvestmentIncomeYtd,
    0,
  )
  const householdIncomeAfterDeductions = args.people.reduce(
    (sum, person) =>
      sum +
      person.taxableNonInvestmentIncomeYtd +
      person.grossedUpInvestmentIncomeYtd -
      person.deductibleInterestYtd,
    0,
  )

  const byPerson: Record<string, ProgressiveInvestmentTaxPersonYtdResult> = {}
  for (const person of args.people) {
    const baselineTaxYtd = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd,
      baselineHouseholdIncome,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const taxWithInvestmentIncomeYtd = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd,
      householdIncomeWithInvestments,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const taxAfterSupportedDeductionsYtd = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd -
        person.deductibleInterestYtd,
      householdIncomeAfterDeductions,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const cumulativeInvestmentIncomeTaxNominal =
      taxWithInvestmentIncomeYtd -
      baselineTaxYtd -
      person.frankingCreditsYtd
    const cumulativeDeductibleInterestTaxBenefitNominal =
      taxWithInvestmentIncomeYtd - taxAfterSupportedDeductionsYtd
    byPerson[person.personId] = {
      baselineTaxYtd,
      taxWithInvestmentIncomeYtd,
      taxAfterSupportedDeductionsYtd,
      frankingCreditsYtd: person.frankingCreditsYtd,
      cumulativeInvestmentIncomeTaxNominal,
      cumulativeDeductibleInterestTaxBenefitNominal,
      cumulativeNetInvestmentTaxNominal:
        cumulativeInvestmentIncomeTaxNominal -
        cumulativeDeductibleInterestTaxBenefitNominal,
    }
  }

  const sum = (
    select: (person: ProgressiveInvestmentTaxPersonYtdResult) => number,
  ) => Object.values(byPerson).reduce(
    (total, person) => total + select(person),
    0,
  )
  return {
    byPerson,
    cumulativeInvestmentIncomeTaxNominal: sum(
      (person) => person.cumulativeInvestmentIncomeTaxNominal,
    ),
    cumulativeDeductibleInterestTaxBenefitNominal: sum(
      (person) => person.cumulativeDeductibleInterestTaxBenefitNominal,
    ),
    cumulativeNetInvestmentTaxNominal: sum(
      (person) => person.cumulativeNetInvestmentTaxNominal,
    ),
  }
}

function supportedAnnualTax(
  taxableIncome: number,
  householdTaxableIncome: number,
  baselineNetLabourIncome: number,
  relationshipStatus: 'single' | 'couple',
  taxRules: ResidentIncomeTaxRuleSet,
  medicareRules: MedicareRuleSet,
): number {
  const income = Math.max(0, taxableIncome)
  const householdIncome = Math.max(0, householdTaxableIncome)
  return calculateResidentIncomeTax(income, taxRules, {
    netLabourIncome: baselineNetLabourIncome,
    medicareLevy: calculateMedicareLevy(
      income,
      { relationshipStatus, householdTaxableIncome: householdIncome },
      medicareRules,
    ),
  }).totalTax
}
