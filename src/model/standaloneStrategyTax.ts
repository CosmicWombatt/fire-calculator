import type {
  MedicareRuleSet,
  ResidentIncomeTaxRuleSet,
} from '../rules/repository'
import { calculateResidentIncomeTax } from '../tax/calculateIncomeTax'
import { calculateMedicareLevy } from '../tax/calculateMedicareLevy'
import type { ISODate } from '../types/inputs'

export interface StandaloneTaxPersonInput {
  personId: string
  taxableNonInvestmentIncome: number
}

export interface StandaloneTaxPersonYtd {
  grossedUpInvestmentIncomeNominal: number
  frankingCreditsNominal: number
  deductibleInterestNominal: number
  investmentIncomeTaxNominal: number
  deductibleInterestTaxBenefitNominal: number
  netOrdinaryStrategyTaxNominal: number
}

export interface StandaloneStrategyTaxState {
  financialYearEnding: number
  byPerson: Readonly<Record<string, StandaloneTaxPersonYtd>>
}

export interface StandaloneStrategyTaxMonthResult {
  state: StandaloneStrategyTaxState
  investmentIncomeTaxByPersonNominal: Readonly<Record<string, number>>
  deductibleInterestTaxBenefitByPersonNominal: Readonly<Record<string, number>>
  netOrdinaryStrategyTaxByPersonNominal: Readonly<Record<string, number>>
  investmentIncomeTaxNominal: number
  deductibleInterestTaxBenefitNominal: number
  netOrdinaryStrategyTaxNominal: number
}

const ZERO_YTD: StandaloneTaxPersonYtd = {
  grossedUpInvestmentIncomeNominal: 0,
  frankingCreditsNominal: 0,
  deductibleInterestNominal: 0,
  investmentIncomeTaxNominal: 0,
  deductibleInterestTaxBenefitNominal: 0,
  netOrdinaryStrategyTaxNominal: 0,
}

export function australianFinancialYearEnding(month: ISODate): number {
  const year = Number(month.slice(0, 4))
  const monthNumber = Number(month.slice(5, 7))
  if (!Number.isInteger(year) || monthNumber < 1 || monthNumber > 12) {
    throw new RangeError(`Invalid projection month ${month}`)
  }
  return monthNumber >= 7 ? year + 1 : year
}

function amount(
  values: Readonly<Record<string, number>>,
  personId: string,
): number {
  const value = values[personId] ?? 0
  if (!Number.isFinite(value)) {
    throw new RangeError(`${personId} strategy-tax amount must be finite`)
  }
  return value
}

function annualTax(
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

export function settleStandaloneStrategyTaxMonth(args: {
  month: ISODate
  people: readonly StandaloneTaxPersonInput[]
  relationshipStatus: 'single' | 'couple'
  grossedUpInvestmentIncomeByPersonNominal: Readonly<Record<string, number>>
  frankingCreditsByPersonNominal: Readonly<Record<string, number>>
  deductibleInterestByPersonNominal: Readonly<Record<string, number>>
  previousState?: StandaloneStrategyTaxState
  taxRules: ResidentIncomeTaxRuleSet
  medicareRules: MedicareRuleSet
}): StandaloneStrategyTaxMonthResult {
  const financialYearEnding = australianFinancialYearEnding(args.month)
  const previousByPerson =
    args.previousState?.financialYearEnding === financialYearEnding
      ? args.previousState.byPerson
      : {}
  const baselineHouseholdIncome = args.people.reduce(
    (sum, person) => sum + person.taxableNonInvestmentIncome,
    0,
  )
  const accumulated = Object.fromEntries(
    args.people.map((person) => {
      const previous = previousByPerson[person.personId] ?? ZERO_YTD
      return [
        person.personId,
        {
          grossedUpInvestmentIncomeNominal:
            previous.grossedUpInvestmentIncomeNominal +
            amount(
              args.grossedUpInvestmentIncomeByPersonNominal,
              person.personId,
            ),
          frankingCreditsNominal:
            previous.frankingCreditsNominal +
            amount(args.frankingCreditsByPersonNominal, person.personId),
          deductibleInterestNominal:
            previous.deductibleInterestNominal +
            amount(args.deductibleInterestByPersonNominal, person.personId),
        },
      ]
    }),
  ) as Record<
    string,
    Pick<
      StandaloneTaxPersonYtd,
      | 'grossedUpInvestmentIncomeNominal'
      | 'frankingCreditsNominal'
      | 'deductibleInterestNominal'
    >
  >
  const householdIncomeWithInvestments =
    baselineHouseholdIncome +
    Object.values(accumulated).reduce(
      (sum, person) => sum + person.grossedUpInvestmentIncomeNominal,
      0,
    )
  const householdIncomeWithInvestmentsAndDeductions =
    householdIncomeWithInvestments -
    Object.values(accumulated).reduce(
      (sum, person) => sum + person.deductibleInterestNominal,
      0,
    )

  const byPerson: Record<string, StandaloneTaxPersonYtd> = {}
  const investmentIncomeTaxByPersonNominal: Record<string, number> = {}
  const deductibleInterestTaxBenefitByPersonNominal: Record<string, number> = {}
  const netOrdinaryStrategyTaxByPersonNominal: Record<string, number> = {}

  for (const person of args.people) {
    const previous = previousByPerson[person.personId] ?? ZERO_YTD
    const current = accumulated[person.personId]!
    const baselineTax = annualTax(
      person.taxableNonInvestmentIncome,
      baselineHouseholdIncome,
      person.taxableNonInvestmentIncome,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const taxWithInvestmentIncome = annualTax(
      person.taxableNonInvestmentIncome +
        current.grossedUpInvestmentIncomeNominal,
      householdIncomeWithInvestments,
      person.taxableNonInvestmentIncome,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const taxWithIncomeAndDeduction = annualTax(
      person.taxableNonInvestmentIncome +
        current.grossedUpInvestmentIncomeNominal -
        current.deductibleInterestNominal,
      householdIncomeWithInvestmentsAndDeductions,
      person.taxableNonInvestmentIncome,
      args.relationshipStatus,
      args.taxRules,
      args.medicareRules,
    )
    const investmentIncomeTaxNominal =
      taxWithInvestmentIncome - baselineTax - current.frankingCreditsNominal
    const deductibleInterestTaxBenefitNominal =
      taxWithInvestmentIncome - taxWithIncomeAndDeduction
    const netOrdinaryStrategyTaxNominal =
      investmentIncomeTaxNominal - deductibleInterestTaxBenefitNominal
    byPerson[person.personId] = {
      ...current,
      investmentIncomeTaxNominal,
      deductibleInterestTaxBenefitNominal,
      netOrdinaryStrategyTaxNominal,
    }
    investmentIncomeTaxByPersonNominal[person.personId] =
      investmentIncomeTaxNominal - previous.investmentIncomeTaxNominal
    deductibleInterestTaxBenefitByPersonNominal[person.personId] =
      deductibleInterestTaxBenefitNominal -
      previous.deductibleInterestTaxBenefitNominal
    netOrdinaryStrategyTaxByPersonNominal[person.personId] =
      netOrdinaryStrategyTaxNominal - previous.netOrdinaryStrategyTaxNominal
  }

  const sum = (values: Readonly<Record<string, number>>) =>
    Object.values(values).reduce((total, value) => total + value, 0)
  const investmentIncomeTaxNominal = sum(
    investmentIncomeTaxByPersonNominal,
  )
  const deductibleInterestTaxBenefitNominal = sum(
    deductibleInterestTaxBenefitByPersonNominal,
  )
  const netOrdinaryStrategyTaxNominal = sum(
    netOrdinaryStrategyTaxByPersonNominal,
  )
  return {
    state: { financialYearEnding, byPerson },
    investmentIncomeTaxByPersonNominal,
    deductibleInterestTaxBenefitByPersonNominal,
    netOrdinaryStrategyTaxByPersonNominal,
    investmentIncomeTaxNominal,
    deductibleInterestTaxBenefitNominal,
    netOrdinaryStrategyTaxNominal,
  }
}
