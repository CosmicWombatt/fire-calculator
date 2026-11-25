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

  it('floors each person at zero in the couple Medicare household income (MODEL §7.6)', () => {
    // A's excess deduction must not lower B's levy. H = 0 + 50,000.
    // B: income tax 4,020 + 0.3 x 5,000 = 5,520, LITO 325 - 0.015 x 5,000 = 250,
    // Medicare min(1,000, 0.1 x (50,000 - 47,238) x 50,000 / 50,000) = 276.20.
    const result = calculateProgressiveInvestmentTaxYtd({
      people: [
        { personId: 'a', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: 0, frankingCreditsYtd: 0, deductibleInterestYtd: 50_000 },
        { personId: 'b', taxableNonInvestmentIncomeYtd: 50_000, grossedUpInvestmentIncomeYtd: 0, frankingCreditsYtd: 0, deductibleInterestYtd: 0 },
      ],
      relationshipStatus: 'couple',
      taxRules,
      medicareRules,
    })
    expect(result.byPerson.b!.taxAfterSupportedDeductionsYtd).toBeCloseTo(5_546.2, 6)
  })

  it('floors each person at zero in the after-opening-gain household income', () => {
    // A: 0 - 50,000 + 10,000 floors to 0, so H after gains = 60,000 (not 20,000).
    // B gain tax: income tax 8,420 - 5,270 = 3,150 (above 0.3 x 10,000), plus
    // Medicare 1,200 at H 60,000 less 276.20 at H 50,000 = 923.80.
    const result = calculateProgressiveInvestmentTaxYtd({
      people: [
        { personId: 'a', taxableNonInvestmentIncomeYtd: 0, grossedUpInvestmentIncomeYtd: 0, frankingCreditsYtd: 0, deductibleInterestYtd: 50_000, realisedOpeningCapitalGainYtd: 10_000 },
        { personId: 'b', taxableNonInvestmentIncomeYtd: 50_000, grossedUpInvestmentIncomeYtd: 0, frankingCreditsYtd: 0, deductibleInterestYtd: 0, realisedOpeningCapitalGainYtd: 10_000 },
      ],
      relationshipStatus: 'couple',
      taxRules,
      medicareRules,
    })
    expect(result.byPerson.b!.cumulativeOpeningCapitalGainsTaxNominal).toBeCloseTo(4_073.8, 6)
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
