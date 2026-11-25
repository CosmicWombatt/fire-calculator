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
  realisedOpeningCapitalGainYtd?: number
}

export interface ProgressiveInvestmentTaxPersonYtdResult {
  baselineTaxYtd: number
  taxWithInvestmentIncomeYtd: number
  taxAfterSupportedDeductionsYtd: number
  frankingCreditsYtd: number
  cumulativeInvestmentIncomeTaxNominal: number
  cumulativeDeductibleInterestTaxBenefitNominal: number
  cumulativeNetInvestmentTaxNominal: number
  cumulativeOpeningCapitalGainsTaxNominal: number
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
  let baselineHouseholdIncome = 0
  let householdIncomeWithInvestments = 0
  let householdIncomeAfterDeductions = 0
  let householdIncomeAfterDeductionsAndOpeningGains = 0
  for (const person of args.people) {
    if (personIds.has(person.personId)) {
      throw new RangeError(`duplicate personId: ${person.personId}`)
    }
    personIds.add(person.personId)
    assertFiniteField(person.personId, 'taxableNonInvestmentIncomeYtd', person.taxableNonInvestmentIncomeYtd)
    assertFiniteField(person.personId, 'grossedUpInvestmentIncomeYtd', person.grossedUpInvestmentIncomeYtd)
    assertFiniteField(person.personId, 'frankingCreditsYtd', person.frankingCreditsYtd)
    assertFiniteField(person.personId, 'deductibleInterestYtd', person.deductibleInterestYtd)
    assertFiniteField(person.personId, 'realisedOpeningCapitalGainYtd', person.realisedOpeningCapitalGainYtd ?? 0)
    // MODEL §7.6: each person's taxable income is floored at zero before it
    // enters the couple's Medicare household income.
    baselineHouseholdIncome += Math.max(0, person.taxableNonInvestmentIncomeYtd)
    householdIncomeWithInvestments += Math.max(
      0,
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd,
    )
    householdIncomeAfterDeductions += Math.max(
      0,
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd -
        person.deductibleInterestYtd,
    )
    householdIncomeAfterDeductionsAndOpeningGains += Math.max(
      0,
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd -
        person.deductibleInterestYtd +
        (person.realisedOpeningCapitalGainYtd ?? 0),
    )
  }

  const byPerson: Record<string, ProgressiveInvestmentTaxPersonYtdResult> = {}
  let totalInvestmentIncomeTaxNominal = 0
  let totalDeductibleInterestTaxBenefitNominal = 0
  let totalNetInvestmentTaxNominal = 0
  for (const person of args.people) {
    const baselineTaxYtd = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd,
      baselineHouseholdIncome,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    ).totalTax
    const taxWithInvestmentIncomeYtd = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd,
      householdIncomeWithInvestments,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    ).totalTax
    const taxAfterSupportedDeductionsBreakdown = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd -
        person.deductibleInterestYtd,
      householdIncomeAfterDeductions,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const taxAfterSupportedDeductionsYtd =
      taxAfterSupportedDeductionsBreakdown.totalTax
    const realisedOpeningCapitalGainYtd =
      person.realisedOpeningCapitalGainYtd ?? 0
    const taxAfterOpeningGainYtd = supportedAnnualTax(
      person.taxableNonInvestmentIncomeYtd +
        person.grossedUpInvestmentIncomeYtd -
        person.deductibleInterestYtd +
        realisedOpeningCapitalGainYtd,
      householdIncomeAfterDeductionsAndOpeningGains,
      person.taxableNonInvestmentIncomeYtd,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const progressiveGainIncomeTax = Math.max(
      0,
      taxAfterOpeningGainYtd.incomeTaxAfterOffsets -
        taxAfterSupportedDeductionsBreakdown.incomeTaxAfterOffsets,
    )
    const cumulativeOpeningCapitalGainsTaxNominal =
      Math.max(
        progressiveGainIncomeTax,
        realisedOpeningCapitalGainYtd * args.taxRules.minimumCapitalGainsTaxRate.value,
      ) +
      Math.max(
        0,
        taxAfterOpeningGainYtd.medicareLevy -
          taxAfterSupportedDeductionsBreakdown.medicareLevy,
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
      cumulativeOpeningCapitalGainsTaxNominal,
      cumulativeNetInvestmentTaxNominal:
        cumulativeInvestmentIncomeTaxNominal -
        cumulativeDeductibleInterestTaxBenefitNominal +
        cumulativeOpeningCapitalGainsTaxNominal,
    }
    totalInvestmentIncomeTaxNominal += cumulativeInvestmentIncomeTaxNominal
    totalDeductibleInterestTaxBenefitNominal +=
      cumulativeDeductibleInterestTaxBenefitNominal
    totalNetInvestmentTaxNominal +=
      cumulativeInvestmentIncomeTaxNominal -
      cumulativeDeductibleInterestTaxBenefitNominal +
      cumulativeOpeningCapitalGainsTaxNominal
  }

  return {
    byPerson,
    cumulativeInvestmentIncomeTaxNominal: totalInvestmentIncomeTaxNominal,
    cumulativeDeductibleInterestTaxBenefitNominal:
      totalDeductibleInterestTaxBenefitNominal,
    cumulativeNetInvestmentTaxNominal: totalNetInvestmentTaxNominal,
  }
}

function assertFiniteField(
  personId: string,
  name: string,
  value: number,
): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${personId}.${name} must be finite`)
  }
}

function supportedAnnualTax(
  taxableIncome: number,
  householdTaxableIncome: number,
  baselineNetLabourIncome: number,
  relationshipStatus: 'single' | 'couple',
  taxRules: ResidentIncomeTaxRuleSet,
  medicareRules: MedicareRuleSet,
): ReturnType<typeof calculateResidentIncomeTax> {
  const income = Math.max(0, taxableIncome)
  const householdIncome = Math.max(0, householdTaxableIncome)
  return calculateResidentIncomeTax(income, taxRules, {
    netLabourIncome: baselineNetLabourIncome,
    medicareLevy: calculateMedicareLevy(
      income,
      { relationshipStatus, householdTaxableIncome: householdIncome },
      medicareRules,
    ),
  })
}
