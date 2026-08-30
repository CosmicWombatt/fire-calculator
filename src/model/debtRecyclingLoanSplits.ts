import type {
  PlannedLoanSplit,
  RecyclingTrancheStrategy,
} from '../types/debtRecycling'

const FIRST_STEPPED_RUNG_NOMINAL = 25_000

function requireOpeningLoan(openingLoanNominal: number): void {
  if (!Number.isFinite(openingLoanNominal) || openingLoanNominal <= 0) {
    throw new RangeError('opening loan must be finite and greater than zero')
  }
}

export function buildFixedPlannedLoanSplits(
  openingLoanNominal: number,
  splitNominal: number,
): PlannedLoanSplit[] {
  requireOpeningLoan(openingLoanNominal)
  if (!Number.isFinite(splitNominal) || splitNominal <= 0) {
    throw new RangeError('fixed split must be finite and greater than zero')
  }
  const fullSplitCount = Math.floor(openingLoanNominal / splitNominal)
  const planned: PlannedLoanSplit[] = Array.from({ length: fullSplitCount }, (_, index) => ({
    splitId: `fixed-${splitNominal}-${index + 1}`,
    openingNominal: splitNominal,
    standardRungNominal: splitNominal,
    isFinalResidual: false,
  }))
  const residual = openingLoanNominal - fullSplitCount * splitNominal
  if (residual > 0) {
    planned.push({
      splitId: `fixed-${splitNominal}-residual`,
      openingNominal: residual,
      isFinalResidual: true,
    })
  }
  return planned
}

export function buildSteppedPlannedLoanSplits(
  openingLoanNominal: number,
): PlannedLoanSplit[] {
  requireOpeningLoan(openingLoanNominal)
  const planned: PlannedLoanSplit[] = []
  let remaining = openingLoanNominal
  let standardRung = FIRST_STEPPED_RUNG_NOMINAL

  while (remaining > 0) {
    if (remaining <= standardRung) {
      const isStandardRung = remaining === standardRung
      planned.push({
        splitId: isStandardRung
          ? `stepped-${standardRung}`
          : 'stepped-residual',
        openingNominal: remaining,
        ...(isStandardRung ? { standardRungNominal: standardRung } : {}),
        isFinalResidual: !isStandardRung,
      })
      break
    }

    const remainderAfterRung = remaining - standardRung
    const duplicatesExistingRung = planned.some(
      (split) => split.standardRungNominal === remainderAfterRung,
    )
    if (duplicatesExistingRung || remainderAfterRung === standardRung) {
      planned.push({
        splitId: 'stepped-residual',
        openingNominal: remaining,
        isFinalResidual: true,
      })
      break
    }

    planned.push({
      splitId: `stepped-${standardRung}`,
      openingNominal: standardRung,
      standardRungNominal: standardRung,
      isFinalResidual: false,
    })
    remaining = remainderAfterRung
    standardRung *= 2
  }

  return planned
}

export function buildPlannedLoanSplits(
  openingLoanNominal: number,
  strategy: RecyclingTrancheStrategy,
): PlannedLoanSplit[] {
  return strategy.type === 'fixed'
    ? buildFixedPlannedLoanSplits(openingLoanNominal, strategy.trancheNominal)
    : buildSteppedPlannedLoanSplits(openingLoanNominal)
}
