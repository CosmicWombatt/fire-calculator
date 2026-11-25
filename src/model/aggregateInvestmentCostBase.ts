import type {
  AggregateInvestmentState,
  DebtRecyclingComparisonInput,
  InvestmentOwnership,
  StandalonePersonTaxInput,
} from '../types/debtRecycling'
import {
  calculatePersonInvestmentIncomeReturn,
  decomposeMonthlyInvestmentReturn,
  type MarginalInvestmentTaxRate,
} from './investmentTax'
import { calculateProgressiveInvestmentTaxYtd } from './progressiveInvestmentTax'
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

/**
 * Applies only gross market return and cost-base indexation. Ordinary income
 * remains outside the returned state so the standalone Debt Recycling model
 * can settle it through its owner-level progressive financial-year tax state.
 */
export function applyGrossInvestmentMonth(
  state: AttributedInvestmentState,
  assumptions: DebtRecyclingComparisonInput['assumptions'],
): GrossInvestmentMonthResult {
  validateState(state)
  const {
    incomeReturnRate: monthlyIncomeRate,
    capitalGrowthRate: monthlyCapitalGrowthRate,
    frankingCreditRateOnBalance: monthlyFrankingRate,
  } = decomposeMonthlyInvestmentReturn(
    assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    assumptions.incomeReturnShare,
    assumptions.frankingCreditRate,
  )
  const monthlyInflationRate = annualEffectiveRateToMonthly(assumptions.inflation)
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
  assumptions: DebtRecyclingComparisonInput['assumptions'],
  taxByPerson: Readonly<Record<string, MarginalInvestmentTaxRate>>,
  reinvestAfterTaxIncome = true,
): InvestmentMonthResult {
  validateState(state)
  const monthlyDecomposition = decomposeMonthlyInvestmentReturn(
    assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    assumptions.incomeReturnShare,
    assumptions.frankingCreditRate,
  )
  const monthlyInflationRate = annualEffectiveRateToMonthly(assumptions.inflation)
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
    const cashIncome = openingMarketValue * monthlyDecomposition.incomeReturnRate
    const frankingCredits = openingMarketValue * monthlyDecomposition.frankingCreditRateOnBalance
    const monthlyIncome = calculatePersonInvestmentIncomeReturn(
      monthlyDecomposition,
      tax,
    )
    const incomeTax = openingMarketValue * monthlyIncome.incomeTaxDragRate
    const afterTaxIncome = cashIncome - incomeTax
    const capitalGrowth = openingMarketValue * monthlyDecomposition.capitalGrowthRate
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

type CgtRules = Omit<Parameters<typeof calculateProgressiveInvestmentTaxYtd>[0], 'people'>

function positiveGain(state: AggregateInvestmentState): number {
  return Math.max(0, state.marketValueNominal - state.aggregateCostBaseNominal)
}

function calculateCgtByPerson(
  states: readonly AttributedInvestmentState[],
  people: readonly StandalonePersonTaxInput[],
  rules: CgtRules,
  useBaselineIncome: boolean,
) {
  const gains = new Map(people.map(({ personId }) => [personId, 0]))
  for (const state of states) {
    validateState(state)
    for (const [personId, holding] of Object.entries(state)) {
      const gainSoFar = gains.get(personId)
      if (gainSoFar === undefined) {
        throw new RangeError(`Missing investment tax context for ${personId}`)
      }
      gains.set(personId, gainSoFar + positiveGain(holding))
    }
  }

  const { byPerson } = calculateProgressiveInvestmentTaxYtd({
    ...rules,
    people: people.map(({ personId, taxableNonInvestmentIncome }) => ({
      personId,
      taxableNonInvestmentIncomeYtd: useBaselineIncome ? taxableNonInvestmentIncome : 0,
      realisedOpeningCapitalGainYtd: gains.get(personId)!,
      grossedUpInvestmentIncomeYtd: 0,
      frankingCreditsYtd: 0,
      deductibleInterestYtd: 0,
    })),
  })
  return { gains, taxByPerson: byPerson }
}

export function calculateEmbeddedCgtTax(
  state: AttributedInvestmentState,
  people: readonly StandalonePersonTaxInput[],
  rules: CgtRules,
): { taxableRealGainNominal: number; cgtTaxNominal: number } {
  const { gains, taxByPerson } = calculateCgtByPerson([state], people, rules, false)
  return {
    taxableRealGainNominal: [...gains.values()].reduce((sum, gain) => sum + gain, 0),
    cgtTaxNominal: Object.values(taxByPerson).reduce(
      (sum, tax) => sum + tax.cumulativeOpeningCapitalGainsTaxNominal,
      0,
    ),
  }
}

export function sellAndRebuyInvestment(
  states: readonly AttributedInvestmentState[],
  people: readonly StandalonePersonTaxInput[],
  rules: CgtRules,
): InvestmentRealisationResult[] {
  const { gains, taxByPerson } = calculateCgtByPerson(states, people, rules, true)
  let householdGain = 0
  let taxWithoutGain = 0
  for (const [personId, gain] of gains) {
    householdGain += gain
    if (gain === 0) {
      taxWithoutGain += taxByPerson[personId]!.cumulativeOpeningCapitalGainsTaxNominal
    }
  }

  return states.map((state) => {
    let realisedGainNominal = 0
    let cgtTaxNominal = 0
    const result = Object.fromEntries(
      Object.entries(state).map(([personId, holding]) => {
        const gain = positiveGain(holding)
        const personTax = taxByPerson[personId]!.cumulativeOpeningCapitalGainsTaxNominal
        const tax = gain > 0
          ? personTax * (gain / gains.get(personId)!) +
            taxWithoutGain * (gain / householdGain)
          : 0
        const proceeds = holding.marketValueNominal - tax
        realisedGainNominal += gain
        cgtTaxNominal += tax
        return [personId, { marketValueNominal: proceeds, aggregateCostBaseNominal: proceeds }]
      }),
    )
    validateState(result)
    return { state: result, realisedGainNominal, cgtTaxNominal }
  })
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
