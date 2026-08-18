import type {
  ResidentIncomeTaxBracket,
  ResidentIncomeTaxRuleSet,
} from '../rules/repository'

export interface TaxBreakdown {
  taxableIncome: number
  grossIncomeTax: number
  // Unavailable until LITO rule values are added to the rule repository.
  lowIncomeTaxOffset: null
  // Calculated separately once a date-applicable Medicare rule exists.
  medicareLevy: null
  // Unavailable until all required tax components are calculated.
  totalTax: null
}

function validateTaxableIncome(taxableIncome: number): void {
  if (!Number.isFinite(taxableIncome)) {
    throw new RangeError('taxableIncome must be finite')
  }
}

function findApplicableBracket(
  taxableIncome: number,
  brackets: readonly ResidentIncomeTaxBracket[],
): ResidentIncomeTaxBracket {
  if (brackets.length === 0) {
    throw new RangeError('resident tax rules must contain at least one bracket')
  }

  let applicableBracket: ResidentIncomeTaxBracket | undefined

  for (const bracket of brackets) {
    if (
      !Number.isFinite(bracket.threshold) ||
      !Number.isFinite(bracket.baseTax) ||
      !Number.isFinite(bracket.marginalRate)
    ) {
      throw new RangeError('resident tax bracket values must be finite')
    }

    if (bracket.threshold <= taxableIncome) {
      applicableBracket = bracket
    }
  }

  if (applicableBracket === undefined) {
    throw new RangeError('resident tax rules do not cover taxable income')
  }

  return applicableBracket
}

export function calculateResidentIncomeTax(
  taxableIncome: number,
  taxRules: ResidentIncomeTaxRuleSet,
): TaxBreakdown {
  validateTaxableIncome(taxableIncome)

  const clampedTaxableIncome = Math.max(0, taxableIncome)
  const bracket = findApplicableBracket(
    clampedTaxableIncome,
    taxRules.residentRates.value,
  )
  const grossIncomeTax =
    bracket.baseTax +
    (clampedTaxableIncome - bracket.threshold) * bracket.marginalRate

  if (!Number.isFinite(grossIncomeTax) || grossIncomeTax < 0) {
    throw new RangeError('calculated gross income tax must be finite and non-negative')
  }

  return {
    taxableIncome: clampedTaxableIncome,
    grossIncomeTax,
    lowIncomeTaxOffset: null,
    medicareLevy: null,
    totalTax: null,
  }
}
