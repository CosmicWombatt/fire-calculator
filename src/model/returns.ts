function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
}

function requireEffectiveAnnualRate(rate: number, name: string): void {
  requireFinite(rate, name)

  if (rate < -1) {
    throw new RangeError(`${name} must be greater than or equal to -1`)
  }
}

export function annualEffectiveRateToMonthly(annualRate: number): number {
  requireEffectiveAnnualRate(annualRate, 'annualRate')

  return (1 + annualRate) ** (1 / 12) - 1
}

export function calculateRealAnnualReturn(
  nominalAnnualReturn: number,
  annualInflationRate: number,
): number {
  requireEffectiveAnnualRate(nominalAnnualReturn, 'nominalAnnualReturn')
  requireFinite(annualInflationRate, 'annualInflationRate')

  if (annualInflationRate <= -1) {
    throw new RangeError('annualInflationRate must be greater than -1')
  }

  return (1 + nominalAnnualReturn) / (1 + annualInflationRate) - 1
}
