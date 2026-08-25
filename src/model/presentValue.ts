function requireFinite(value: number, name: string): void {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }
}

function requireMonthlyRate(monthlyRate: number): void {
  requireFinite(monthlyRate, 'monthlyRate')

  if (monthlyRate <= -1) {
    throw new RangeError('monthlyRate must be greater than -1')
  }
}

function requirePeriods(periods: number): void {
  if (!Number.isSafeInteger(periods) || periods < 0) {
    throw new RangeError('periods must be a non-negative safe integer')
  }
}

function growthFactor(monthlyRate: number, periods: number): number {
  const factor = (1 + monthlyRate) ** periods

  if (!Number.isFinite(factor) || factor === 0) {
    throw new RangeError('growth factor must be finite and non-zero')
  }

  return factor
}

function requireFiniteResult(value: number, name: string): number {
  if (!Number.isFinite(value)) {
    throw new RangeError(`${name} must be finite`)
  }

  return value
}

export function presentValueOfEndOfMonthCashFlows(
  nominalCashFlows: readonly number[],
  monthlyRate: number,
): number {
  requireMonthlyRate(monthlyRate)

  let presentValue = 0

  for (const [index, cashFlow] of nominalCashFlows.entries()) {
    requireFinite(cashFlow, `nominalCashFlows[${index}]`)
    presentValue += cashFlow / growthFactor(monthlyRate, index + 1)
    requireFiniteResult(presentValue, 'present value')
  }

  return presentValue
}

export function presentValueOfEndOfMonthCashFlowsThroughSchedule(
  nominalCashFlows: readonly number[],
  monthlyRates: readonly number[],
): number {
  if (monthlyRates.length !== nominalCashFlows.length) {
    throw new RangeError('monthlyRates must match nominalCashFlows')
  }
  let cumulativeFactor = 1
  return nominalCashFlows.reduce((presentValue, cashFlow, index) => {
    requireFinite(cashFlow, `nominalCashFlows[${index}]`)
    const rate = monthlyRates[index]!
    requireMonthlyRate(rate)
    cumulativeFactor *= 1 + rate
    return requireFiniteResult(presentValue + cashFlow / cumulativeFactor, 'present value')
  }, 0)
}

export function applyReturnSchedule(
  nominalAmount: number,
  monthlyRates: readonly number[],
): number {
  requireFinite(nominalAmount, 'nominalAmount')
  return monthlyRates.reduce((amount, rate) => {
    requireMonthlyRate(rate)
    return requireFiniteResult(amount * (1 + rate), 'future value')
  }, nominalAmount)
}

export function presentValueOfLevelEndOfMonthAnnuity(
  nominalPayment: number,
  periods: number,
  monthlyRate: number,
): number {
  requireFinite(nominalPayment, 'nominalPayment')
  requirePeriods(periods)
  requireMonthlyRate(monthlyRate)

  if (periods === 0) return 0

  if (monthlyRate === 0) {
    return requireFiniteResult(nominalPayment * periods, 'annuity present value')
  }

  const annuityFactor =
    -Math.expm1(-periods * Math.log1p(monthlyRate)) / monthlyRate

  return requireFiniteResult(
    nominalPayment * annuityFactor,
    'annuity present value',
  )
}

export function presentValueOfTerminalAmount(
  nominalTerminalAmount: number,
  periodsUntilPayment: number,
  monthlyRate: number,
): number {
  requireFinite(nominalTerminalAmount, 'nominalTerminalAmount')
  requirePeriods(periodsUntilPayment)
  requireMonthlyRate(monthlyRate)

  return requireFiniteResult(
    nominalTerminalAmount / growthFactor(monthlyRate, periodsUntilPayment),
    'terminal present value',
  )
}

export function futureValueAfterPeriods(
  nominalAmount: number,
  periods: number,
  monthlyRate: number,
): number {
  requireFinite(nominalAmount, 'nominalAmount')
  requirePeriods(periods)
  requireMonthlyRate(monthlyRate)

  return requireFiniteResult(
    nominalAmount * growthFactor(monthlyRate, periods),
    'future value',
  )
}
