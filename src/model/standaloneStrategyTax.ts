import type {
  MedicareRuleSet,
  ResidentIncomeTaxRuleSet,
} from '../rules/repository'
import type { ISODate } from '../types/inputs'
import {
  australianFinancialYearEnding,
  calculateProgressiveInvestmentTaxYtd,
} from './progressiveInvestmentTax'

export { australianFinancialYearEnding } from './progressiveInvestmentTax'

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
  const progressive = calculateProgressiveInvestmentTaxYtd({
    people: args.people.map((person) => ({
      personId: person.personId,
      taxableNonInvestmentIncomeYtd: person.taxableNonInvestmentIncome,
      grossedUpInvestmentIncomeYtd:
        accumulated[person.personId]!.grossedUpInvestmentIncomeNominal,
      frankingCreditsYtd:
        accumulated[person.personId]!.frankingCreditsNominal,
      deductibleInterestYtd:
        accumulated[person.personId]!.deductibleInterestNominal,
    })),
    relationshipStatus: args.relationshipStatus,
    taxRules: args.taxRules,
    medicareRules: args.medicareRules,
  })

  const byPerson: Record<string, StandaloneTaxPersonYtd> = {}
  const investmentIncomeTaxByPersonNominal: Record<string, number> = {}
  const deductibleInterestTaxBenefitByPersonNominal: Record<string, number> = {}
  const netOrdinaryStrategyTaxByPersonNominal: Record<string, number> = {}

  for (const person of args.people) {
    const previous = previousByPerson[person.personId] ?? ZERO_YTD
    const current = accumulated[person.personId]!
    const calculated = progressive.byPerson[person.personId]!
    const investmentIncomeTaxNominal =
      calculated.cumulativeInvestmentIncomeTaxNominal
    const deductibleInterestTaxBenefitNominal =
      calculated.cumulativeDeductibleInterestTaxBenefitNominal
    const netOrdinaryStrategyTaxNominal =
      calculated.cumulativeNetInvestmentTaxNominal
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
