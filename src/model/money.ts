function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
}

function inflationFactor(
  yearsFromAsOfDate: number,
  annualInflationRate: number,
): number {
  requireFinite(yearsFromAsOfDate, 'yearsFromAsOfDate')
  requireFinite(annualInflationRate, 'annualInflationRate')

  if (annualInflationRate <= -1) {
    throw new RangeError('annualInflationRate must be greater than -1')
  }

  const factor = (1 + annualInflationRate) ** yearsFromAsOfDate

  if (!Number.isFinite(factor) || factor === 0) {
    throw new RangeError('inflation factor must be finite and non-zero')
  }

  return factor
}

export function toNominalAtDate(
  asOfRealAmount: number,
  yearsFromAsOfDate: number,
  annualInflationRate: number,
): number {
  requireFinite(asOfRealAmount, 'asOfRealAmount')

  const nominalAmount =
    asOfRealAmount *
    inflationFactor(yearsFromAsOfDate, annualInflationRate)

  if (!Number.isFinite(nominalAmount)) {
    throw new RangeError('nominal amount must be finite')
  }

  return nominalAmount
}

export function toAsOfReal(
  nominalAmount: number,
  yearsFromAsOfDate: number,
  annualInflationRate: number,
): number {
  requireFinite(nominalAmount, 'nominalAmount')

  const asOfRealAmount =
    nominalAmount /
    inflationFactor(yearsFromAsOfDate, annualInflationRate)

  if (!Number.isFinite(asOfRealAmount)) {
    throw new RangeError('as-of real amount must be finite')
  }

  return asOfRealAmount
}
