import { describe, expect, it } from 'vitest'
import { calculateProgressiveInvestmentTaxYtd } from '../../src/model/progressiveInvestmentTax'
import { medicareRules2026_27 } from '../../src/rules/medicare/2026-27'
import { residentIncomeTaxRules2026_27 } from '../../src/rules/tax/2026-27'

const taxRules = residentIncomeTaxRules2026_27
const medicareRules = medicareRules2026_27

describe('generic progressive investment tax', () => {
  it('supports refundable franking below the tax-free threshold', () => {
    const result = calculateProgressiveInvestmentTaxYtd({
      people: [{
        personId: 'owner',
        taxableNonInvestmentIncomeYtd: 0,
        grossedUpInvestmentIncomeYtd: 1_500,
        frankingCreditsYtd: 500,
        deductibleInterestYtd: 0,
      }],
      relationshipStatus: 'single',
      taxRules,
      medicareRules,
    })

    expect(result.byPerson.owner).toMatchObject({
      baselineTaxYtd: 0,
      taxWithInvestmentIncomeYtd: 0,
      taxAfterSupportedDeductionsYtd: 0,
      cumulativeInvestmentIncomeTaxNominal: -500,
      cumulativeNetInvestmentTaxNominal: -500,
    })
  })

  it('uses progressive brackets and values deductions in the same cumulative context', () => {
    const result = calculateProgressiveInvestmentTaxYtd({
      people: [{
        personId: 'owner',
        taxableNonInvestmentIncomeYtd: 130_000,
        grossedUpInvestmentIncomeYtd: 10_000,
        frankingCreditsYtd: 1_000,
        deductibleInterestYtd: 8_000,
      }],
      relationshipStatus: 'single',
      taxRules,
      medicareRules,
    })
    const owner = result.byPerson.owner!

    expect(owner.taxWithInvestmentIncomeYtd).toBeGreaterThan(owner.baselineTaxYtd)
    expect(owner.taxAfterSupportedDeductionsYtd).toBeLessThan(owner.taxWithInvestmentIncomeYtd)
    expect(owner.cumulativeNetInvestmentTaxNominal).toBeCloseTo(
      owner.cumulativeInvestmentIncomeTaxNominal -
        owner.cumulativeDeductibleInterestTaxBenefitNominal,
      12,
    )
  })

  it('taxes couple members independently and sums only their resulting tax', () => {
    const result = calculateProgressiveInvestmentTaxYtd({
      people: [
        { personId: 'high', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: 60_000, frankingCreditsYtd: 0, deductibleInterestYtd: 0 },
        { personId: 'low', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: 6_000, frankingCreditsYtd: 0, deductibleInterestYtd: 0 },
      ],
      relationshipStatus: 'couple',
      taxRules,
      medicareRules,
    })

    expect(result.byPerson.high!.cumulativeNetInvestmentTaxNominal).toBeGreaterThan(0)
    expect(result.byPerson.low!.cumulativeNetInvestmentTaxNominal).toBe(0)
    expect(result.cumulativeNetInvestmentTaxNominal).toBe(
      result.byPerson.high!.cumulativeNetInvestmentTaxNominal +
        result.byPerson.low!.cumulativeNetInvestmentTaxNominal,
    )
    const incorrectlyCombined = calculateProgressiveInvestmentTaxYtd({
      people: [{ personId: 'household', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: 66_000, frankingCreditsYtd: 0, deductibleInterestYtd: 0 }],
      relationshipStatus: 'single',
      taxRules,
      medicareRules,
    })
    expect(result.cumulativeNetInvestmentTaxNominal).not.toBe(
      incorrectlyCombined.cumulativeNetInvestmentTaxNominal,
    )
  })
})
