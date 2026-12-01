import { roundDownToIncrement } from '../indexation'

interface ShareReturns {
  australianShares: number
  internationalShares: number
}

interface ReturnAssumptionInputs {
  yearlyReturns: readonly ShareReturns[]
  cpi: {
    start: { value: number }
    end: { value: number }
  }
  mix: ShareReturns
  method: {
    defaultInflation: number
    annualFeeAllowance: number
    roundDownIncrement: number
  }
}

function annualisedReturn(yearlyReturns: readonly number[]): number {
  const growth = yearlyReturns.reduce((factor, rate) => factor * (1 + rate), 1)
  return growth ** (1 / yearlyReturns.length) - 1
}

export function deriveReturnAssumptions({ yearlyReturns, cpi, mix, method }: ReturnAssumptionInputs) {
  const australianSharesAnnualised = annualisedReturn(yearlyReturns.map((year) => year.australianShares))
  const internationalSharesAnnualised = annualisedReturn(yearlyReturns.map((year) => year.internationalShares))
  // Apply the target weights each year to model annual rebalancing.
  const mixAnnualised = annualisedReturn(yearlyReturns.map((year) =>
    mix.australianShares * year.australianShares + mix.internationalShares * year.internationalShares,
  ))
  const cpiAnnualised = (cpi.end.value / cpi.start.value) ** (1 / yearlyReturns.length) - 1
  const realAnnualised = (1 + mixAnnualised) / (1 + cpiAnnualised) - 1
  const beforeRounding = (1 + realAnnualised) * (1 + method.defaultInflation) - 1 - method.annualFeeAllowance
  const roundedDefault = roundDownToIncrement(beforeRounding, method.roundDownIncrement)

  return {
    australianSharesAnnualised,
    internationalSharesAnnualised,
    mixAnnualised,
    cpiAnnualised,
    realAnnualised,
    beforeRounding,
    roundedDefault,
  }
}
