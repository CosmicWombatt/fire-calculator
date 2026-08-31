import type {
  AggregateInvestmentState,
  InvestmentOwnership,
} from '../types/debtRecycling'
import type {
  MarginalInvestmentTaxRate,
  ReturnDecomposition,
} from './investmentTax'
import {
  calculateFutureCgtTaxRate,
  calculatePersonInvestmentIncomeReturn,
} from './investmentTax'
import { annualEffectiveRateToMonthly } from './returns'

export type AttributedInvestmentState = Readonly<
  Record<string, AggregateInvestmentState>
>

export interface InvestmentMonthResult {
  state: AttributedInvestmentState
  cashIncomeNominal: number
  frankingCreditsNominal: number
  incomeTaxNominal: number
  afterTaxIncomeReinvestedNominal: number
  capitalGrowthNominal: number
}

export interface GrossInvestmentMonthResult {
  state: AttributedInvestmentState
  cashIncomeByPersonNominal: Readonly<Record<string, number>>
  frankingCreditsByPersonNominal: Readonly<Record<string, number>>
  capitalGrowthByPersonNominal: Readonly<Record<string, number>>
  cashIncomeNominal: number
  frankingCreditsNominal: number
  capitalGrowthNominal: number
}

export interface InvestmentRealisationResult {
  state: AttributedInvestmentState
  realisedGainNominal: number
  cgtTaxNominal: number
}

function requireNonNegativeFinite(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${name} must be finite and not negative`)
  }
}

function validateState(state: AttributedInvestmentState): void {
  for (const [personId, personState] of Object.entries(state)) {
    requireNonNegativeFinite(
      personState.marketValueNominal,
      `${personId}.marketValueNominal`,
    )
    requireNonNegativeFinite(
      personState.aggregateCostBaseNominal,
      `${personId}.aggregateCostBaseNominal`,
    )
  }
}

export function ownershipShares(
  ownership: InvestmentOwnership,
): Readonly<Record<string, number>> {
  if (ownership.type === 'person') {
    return { [ownership.personId]: 1 }
  }
  if (ownership.personAId === ownership.personBId) {
    throw new RangeError('joint owners must be different people')
  }
  return { [ownership.personAId]: 0.5, [ownership.personBId]: 0.5 }
}

export function emptyAttributedInvestmentState(
  ownership: InvestmentOwnership,
): AttributedInvestmentState {
  return Object.fromEntries(
    Object.keys(ownershipShares(ownership)).map((personId) => [
      personId,
      { marketValueNominal: 0, aggregateCostBaseNominal: 0 },
    ]),
  )
}

export function contributeToInvestment(
  state: AttributedInvestmentState,
  contributionNominal: number,
  ownership: InvestmentOwnership,
): AttributedInvestmentState {
  validateState(state)
  requireNonNegativeFinite(contributionNominal, 'contributionNominal')
  const shares = ownershipShares(ownership)
  const result: Record<string, AggregateInvestmentState> = { ...state }

  for (const [personId, share] of Object.entries(shares)) {
    const current = result[personId] ?? {
      marketValueNominal: 0,
      aggregateCostBaseNominal: 0,
    }
    const contribution = contributionNominal * share
    result[personId] = {
      marketValueNominal: current.marketValueNominal + contribution,
      aggregateCostBaseNominal:
        current.aggregateCostBaseNominal + contribution,
    }
  }

  validateState(result)
  return result
}

function monthlyComponentRate(
  annualComponent: number,
  annualTotalReturn: number,
): number {
  if (annualTotalReturn === 0) return 0
  return (
    annualEffectiveRateToMonthly(annualTotalReturn) *
    (annualComponent / annualTotalReturn)
  )
}

/**
 * Applies only gross market return and cost-base indexation. Ordinary income
 * remains outside the returned state so the standalone Debt Recycling model
 * can settle it through its owner-level progressive financial-year tax state.
 */
export function applyGrossInvestmentMonth(
  state: AttributedInvestmentState,
  decomposition: ReturnDecomposition,
  annualTotalReturn: number,
  annualInflation: number,
): GrossInvestmentMonthResult {
  validateState(state)
  const monthlyIncomeRate = monthlyComponentRate(
    decomposition.incomeReturnRate,
    annualTotalReturn,
  )
  const monthlyCapitalGrowthRate = monthlyComponentRate(
    decomposition.capitalGrowthRate,
    annualTotalReturn,
  )
  const monthlyFrankingRate = monthlyComponentRate(
    decomposition.frankingCreditRateOnBalance,
    annualTotalReturn,
  )
  const monthlyInflationRate = annualEffectiveRateToMonthly(annualInflation)
  const result: Record<string, AggregateInvestmentState> = {}
  const cashIncomeByPersonNominal: Record<string, number> = {}
  const frankingCreditsByPersonNominal: Record<string, number> = {}
  const capitalGrowthByPersonNominal: Record<string, number> = {}

  for (const [personId, personState] of Object.entries(state)) {
    const openingMarketValue = personState.marketValueNominal
    const cashIncome = openingMarketValue * monthlyIncomeRate
    const frankingCredits = openingMarketValue * monthlyFrankingRate
    const capitalGrowth = openingMarketValue * monthlyCapitalGrowthRate
    result[personId] = {
      marketValueNominal: openingMarketValue + capitalGrowth,
      aggregateCostBaseNominal:
        personState.aggregateCostBaseNominal * (1 + monthlyInflationRate),
    }
    cashIncomeByPersonNominal[personId] = cashIncome
    frankingCreditsByPersonNominal[personId] = frankingCredits
    capitalGrowthByPersonNominal[personId] = capitalGrowth
  }

  validateState(result)
  return {
    state: result,
    cashIncomeByPersonNominal,
    frankingCreditsByPersonNominal,
    capitalGrowthByPersonNominal,
    cashIncomeNominal: Object.values(cashIncomeByPersonNominal).reduce(
      (sum, amount) => sum + amount,
      0,
    ),
    frankingCreditsNominal: Object.values(
      frankingCreditsByPersonNominal,
    ).reduce((sum, amount) => sum + amount, 0),
    capitalGrowthNominal: Object.values(capitalGrowthByPersonNominal).reduce(
      (sum, amount) => sum + amount,
      0,
    ),
  }
}

export function applyInvestmentCashByPerson(
  state: AttributedInvestmentState,
  cashByPersonNominal: Readonly<Record<string, number>>,
): AttributedInvestmentState {
  validateState(state)
  const result: Record<string, AggregateInvestmentState> = { ...state }
  for (const [personId, cash] of Object.entries(cashByPersonNominal)) {
    if (!Number.isFinite(cash)) {
      throw new RangeError(`${personId}.investmentCash must be finite`)
    }
    const current = result[personId]
    if (current === undefined) {
      if (cash === 0) continue
      throw new RangeError(`Missing investment state for ${personId}`)
    }
    result[personId] = {
      marketValueNominal: current.marketValueNominal + cash,
      aggregateCostBaseNominal: current.aggregateCostBaseNominal + cash,
    }
  }
  validateState(result)
  return result
}

export function applyInvestmentMonth(
  state: AttributedInvestmentState,
  decomposition: ReturnDecomposition,
  annualTotalReturn: number,
  annualInflation: number,
  taxByPerson: Readonly<Record<string, MarginalInvestmentTaxRate>>,
  reinvestAfterTaxIncome = true,
): InvestmentMonthResult {
  validateState(state)
  const monthlyIncomeRate = monthlyComponentRate(
    decomposition.incomeReturnRate,
    annualTotalReturn,
  )
  const monthlyCapitalGrowthRate = monthlyComponentRate(
    decomposition.capitalGrowthRate,
    annualTotalReturn,
  )
  const monthlyFrankingRate = monthlyComponentRate(
    decomposition.frankingCreditRateOnBalance,
    annualTotalReturn,
  )
  const monthlyInflationRate = annualEffectiveRateToMonthly(annualInflation)
  const result: Record<string, AggregateInvestmentState> = {}
  let cashIncomeNominal = 0
  let frankingCreditsNominal = 0
  let incomeTaxNominal = 0
  let afterTaxIncomeReinvestedNominal = 0
  let capitalGrowthNominal = 0

  for (const [personId, personState] of Object.entries(state)) {
    const tax = taxByPerson[personId]
    if (tax === undefined) {
      throw new RangeError(`Missing investment tax context for ${personId}`)
    }
    const openingMarketValue = personState.marketValueNominal
    const cashIncome = openingMarketValue * monthlyIncomeRate
    const frankingCredits = openingMarketValue * monthlyFrankingRate
    const monthlyIncome = calculatePersonInvestmentIncomeReturn(
      {
        incomeReturnRate: monthlyIncomeRate,
        capitalGrowthRate: monthlyCapitalGrowthRate,
        frankingCreditRateOnBalance: monthlyFrankingRate,
      },
      tax,
    )
    const incomeTax = openingMarketValue * monthlyIncome.incomeTaxDragRate
    const afterTaxIncome = cashIncome - incomeTax
    const capitalGrowth = openingMarketValue * monthlyCapitalGrowthRate
    const reinvestedIncome = reinvestAfterTaxIncome ? afterTaxIncome : 0
    result[personId] = {
      marketValueNominal:
        openingMarketValue + capitalGrowth + reinvestedIncome,
      // The specification's future-CGT proxy indexes future cost base with
      // inflation. Monthly compounding gives each aggregate contribution
      // indexation only for the periods in which it is actually invested.
      aggregateCostBaseNominal:
        personState.aggregateCostBaseNominal * (1 + monthlyInflationRate) +
        reinvestedIncome,
    }
    cashIncomeNominal += cashIncome
    frankingCreditsNominal += frankingCredits
    incomeTaxNominal += incomeTax
    afterTaxIncomeReinvestedNominal += afterTaxIncome
    capitalGrowthNominal += capitalGrowth
  }

  validateState(result)
  return {
    state: result,
    cashIncomeNominal,
    frankingCreditsNominal,
    incomeTaxNominal,
    afterTaxIncomeReinvestedNominal,
    capitalGrowthNominal,
  }
}

export function calculateEmbeddedCgtTax(
  state: AttributedInvestmentState,
  taxByPerson: Readonly<Record<string, MarginalInvestmentTaxRate>>,
): { taxableRealGainNominal: number; cgtTaxNominal: number } {
  validateState(state)
  let taxableRealGainNominal = 0
  let cgtTaxNominal = 0

  for (const [personId, personState] of Object.entries(state)) {
    const tax = taxByPerson[personId]
    if (tax === undefined) {
      throw new RangeError(`Missing investment tax context for ${personId}`)
    }
    const gain = Math.max(
      0,
      personState.marketValueNominal -
        personState.aggregateCostBaseNominal,
    )
    taxableRealGainNominal += gain
    cgtTaxNominal += gain * calculateFutureCgtTaxRate(tax)
  }

  return { taxableRealGainNominal, cgtTaxNominal }
}

export function sellAndRebuyInvestment(
  state: AttributedInvestmentState,
  taxByPerson: Readonly<Record<string, MarginalInvestmentTaxRate>>,
): InvestmentRealisationResult {
  const { taxableRealGainNominal, cgtTaxNominal } =
    calculateEmbeddedCgtTax(state, taxByPerson)
  const result = Object.fromEntries(
    Object.entries(state).map(([personId, personState]) => {
      const tax = taxByPerson[personId]
      if (tax === undefined) {
        throw new RangeError(`Missing investment tax context for ${personId}`)
      }
      const gain = Math.max(
        0,
        personState.marketValueNominal -
          personState.aggregateCostBaseNominal,
      )
      const proceeds =
        personState.marketValueNominal -
        gain * calculateFutureCgtTaxRate(tax)
      return [
        personId,
        {
          marketValueNominal: proceeds,
          aggregateCostBaseNominal: proceeds,
        },
      ]
    }),
  )
  validateState(result)
  return {
    state: result,
    realisedGainNominal: taxableRealGainNominal,
    cgtTaxNominal,
  }
}

export function totalInvestmentState(
  state: AttributedInvestmentState,
): AggregateInvestmentState {
  validateState(state)
  return Object.values(state).reduce(
    (total, personState) => ({
      marketValueNominal:
        total.marketValueNominal + personState.marketValueNominal,
      aggregateCostBaseNominal:
        total.aggregateCostBaseNominal +
        personState.aggregateCostBaseNominal,
    }),
    { marketValueNominal: 0, aggregateCostBaseNominal: 0 },
  )
}
