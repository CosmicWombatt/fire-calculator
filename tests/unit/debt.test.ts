import { describe, expect, it } from 'vitest'

import {
  calculateDebtMortgageMonth,
  calculateMortgageMonth,
  calculateMortgageRepaymentForTerm,
  deriveMortgageAmortisationTermMonths,
  releaseExcessMortgageOffset,
} from '../../src/model/debt'
import type { MortgageInput } from '../../src/types/inputs'

function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage-1',
    name: 'Home loan',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

describe('releaseExcessMortgageOffset', () => {
  it('retains only useful excess offset and leaves the Emergency fund in place', () => {
    expect(releaseExcessMortgageOffset(5_000, 5_000, 9_000)).toEqual({
      retainedExcessOffset: 4_000,
      releasedExcessOffset: 1_000,
    })
    expect(releaseExcessMortgageOffset(1_000, 5_000, 3_000)).toEqual({
      retainedExcessOffset: 0,
      releasedExcessOffset: 1_000,
    })
    expect(releaseExcessMortgageOffset(0, 5_000, 3_000)).toEqual({
      retainedExcessOffset: 0,
      releasedExcessOffset: 0,
    })
  })
})

describe('calculateMortgageMonth', () => {
  it('amortises a mortgage without an offset from current principal', () => {
    // 1,000 * (12% / 12) = 10 interest; 110 - 10 = 100 principal.
    const result = calculateMortgageMonth(mortgage())

    expect(result.monthlyLoanRate).toBe(0.01)
    expect(result.interestBearingBalance).toBe(1_000)
    expect(result.interest).toBe(10)
    expect(result.cashRepaymentExcludingFees).toBe(110)
    expect(result.principalPaid).toBe(100)
    expect(result.closingPrincipalBalance).toBe(900)
    expect(result.fees).toBe(10)
    expect(result.totalCashOutflow).toBe(120)
  })

  it('uses closing principal as the next month opening state', () => {
    // Month 1 closes at 900. Month 2 interest is 9 and principal paid is 101.
    const loan = mortgage()
    const monthOne = calculateMortgageMonth(loan)
    const monthTwo = calculateMortgageMonth(
      loan,
      monthOne.closingPrincipalBalance,
    )

    expect(monthTwo.openingPrincipalBalance).toBe(900)
    expect(monthTwo.interest).toBe(9)
    expect(monthTwo.principalPaid).toBe(101)
    expect(monthTwo.closingPrincipalBalance).toBe(799)
  })

  it('uses a material offset only to reduce the interest-bearing balance', () => {
    // (1,000 - 400) * 1% = 6 interest; the principal itself remains 1,000.
    const result = calculateMortgageMonth(
      mortgage({ minimumRingfencedOffsetBalance: 400 }),
    )

    expect(result.openingPrincipalBalance).toBe(1_000)
    expect(result.interestBearingBalance).toBe(600)
    expect(result.interest).toBe(6)
    expect(result.principalPaid).toBe(104)
    expect(result.closingPrincipalBalance).toBe(896)
  })

  it('matches a three-month worked amortisation with a ring-fenced offset', () => {
    const loan = mortgage({ minimumRingfencedOffsetBalance: 400 })
    const monthOne = calculateMortgageMonth(loan, 1_000)
    const monthTwo = calculateMortgageMonth(
      loan,
      monthOne.closingPrincipalBalance,
    )
    const monthThree = calculateMortgageMonth(
      loan,
      monthTwo.closingPrincipalBalance,
    )

    // The $400 offset remains separate. Interest-bearing balances are $600,
    // $496, and $390.96; worked closing principals are shown below.
    expect(monthOne).toMatchObject({
      interest: 6,
      principalPaid: 104,
      closingPrincipalBalance: 896,
    })
    expect(monthTwo).toMatchObject({
      interest: 4.96,
      principalPaid: 105.04,
      closingPrincipalBalance: 790.96,
    })
    expect(monthThree.interest).toBeCloseTo(3.9096, 12)
    expect(monthThree.principalPaid).toBeCloseTo(106.0904, 12)
    expect(monthThree.closingPrincipalBalance).toBeCloseTo(684.8696, 12)
  })

  it('charges no interest when the offset exceeds principal', () => {
    const result = calculateMortgageMonth(
      mortgage({ minimumRingfencedOffsetBalance: 1_500 }),
    )

    expect(result.interestBearingBalance).toBe(0)
    expect(result.interest).toBe(0)
    expect(result.principalPaid).toBe(110)
    expect(result.closingPrincipalBalance).toBe(890)
  })

  it('reduces the final repayment to principal plus interest', () => {
    // 50 principal + 0.50 interest requires only a 50.50 final repayment.
    const result = calculateMortgageMonth(mortgage(), 50)

    expect(result.cashRepaymentExcludingFees).toBe(50.5)
    expect(result.principalPaid).toBe(50)
    expect(result.closingPrincipalBalance).toBe(0)
    expect(result.isRepaid).toBe(true)
    expect(result.totalCashOutflow).toBe(60.5)
  })

  it('charges fees as cash without reducing principal', () => {
    const withoutFees = calculateMortgageMonth(mortgage({ annualFees: 0 }))
    const withFees = calculateMortgageMonth(mortgage({ annualFees: 120 }))

    expect(withFees.closingPrincipalBalance).toBe(
      withoutFees.closingPrincipalBalance,
    )
    expect(withFees.totalCashOutflow - withoutFees.totalCashOutflow).toBe(10)
  })

  it('generates no later cash flow after repayment', () => {
    const result = calculateMortgageMonth(mortgage(), 0)

    expect(result.interest).toBe(0)
    expect(result.cashRepaymentExcludingFees).toBe(0)
    expect(result.principalPaid).toBe(0)
    expect(result.fees).toBe(0)
    expect(result.totalCashOutflow).toBe(0)
    expect(result.closingPrincipalBalance).toBe(0)
  })

  it('does not interpret the retirement payoff strategy during amortisation', () => {
    const result = calculateMortgageMonth(
      mortgage({ mortgageAtRetirement: 'pay_off' }),
    )

    expect(result.cashRepaymentExcludingFees).toBe(110)
    expect(result.closingPrincipalBalance).toBe(900)
  })
})

describe('offset-driven early repayment', () => {
  function monthsUntilRepaid(loan: MortgageInput): number {
    let principal = loan.currentPrincipalBalance
    let months = 0

    while (principal > 0) {
      const result = calculateMortgageMonth(loan, principal)
      principal = result.closingPrincipalBalance
      months += 1
    }

    return months
  }

  it('repays earlier because the offset reduces interest, not principal', () => {
    const base = mortgage({
      currentPrincipalBalance: 300,
      scheduledMonthlyRepaymentExcludingFees: 102,
      annualFees: 0,
    })

    // No offset closes after balances 201, 101.01, 0.0201, then 0.
    expect(monthsUntilRepaid(base)).toBe(4)
    // A 100 offset closes after balances 200, 99, then 0.
    expect(
      monthsUntilRepaid({
        ...base,
        minimumRingfencedOffsetBalance: 100,
      }),
    ).toBe(3)
  })
})

describe('FIRE private/deductible mortgage mechanics', () => {
  const fireOptions = {
    offsetAllocation: 'private_then_deductible' as const,
    offsetPrincipalAcceleration: 'matched_character' as const,
  }

  it.each([
    ['below NDD', 400_000, 200_000, 50_000, 50_000, 0],
    ['equal to NDD', 100_000, 200_000, 100_000, 100_000, 0],
    ['spills into DD', 100_000, 200_000, 150_000, 100_000, 50_000],
    ['zero NDD', 0, 200_000, 50_000, 0, 50_000],
  ])('applies offset NDD-first: %s', (_, privateDebt, deductibleDebt, offset, expectedPrivate, expectedDeductible) => {
    const result = calculateDebtMortgageMonth(
      mortgage({
        currentPrincipalBalance: privateDebt + deductibleDebt,
        scheduledMonthlyRepaymentExcludingFees: 10_000,
        annualInterestRate: 0.06,
        annualFees: 0,
      }),
      { privateDebt, deductibleDebt, offset },
      fireOptions,
    )

    expect(result.offsetAgainstPrivate).toBe(expectedPrivate)
    expect(result.offsetAgainstDeductible).toBe(expectedDeductible)
    expect(result.usefulOffset).toBe(expectedPrivate + expectedDeductible)
    expect(result.interest).toBe(
      result.privateInterest + result.deductibleInterest,
    )
  })

  it('allocates no-offset baseline principal pro rata without changing payoff', () => {
    const split = calculateDebtMortgageMonth(
      mortgage({
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 3_500,
        annualInterestRate: 0.06,
        annualFees: 0,
      }),
      { privateDebt: 300_000, deductibleDebt: 200_000, offset: 0 },
      fireOptions,
    )
    const unsplit = calculateMortgageMonth(
      mortgage({
        currentPrincipalBalance: 500_000,
        scheduledMonthlyRepaymentExcludingFees: 3_500,
        annualInterestRate: 0.06,
        annualFees: 0,
      }),
    )

    expect(split.baselinePrincipalPaid).toBe(1_000)
    expect(split.privatePrincipalPaid).toBe(600)
    expect(split.deductiblePrincipalPaid).toBe(400)
    expect(split.closingGrossDebt).toBe(unsplit.closingPrincipalBalance)
  })

  it('keeps the no-offset split and unsplit payoff month identical', () => {
    const loan = mortgage({
      currentPrincipalBalance: 500_000,
      scheduledMonthlyRepaymentExcludingFees: 3_500,
      annualInterestRate: 0.06,
      annualFees: 0,
    })
    let splitState = {
      privateDebt: 300_000,
      deductibleDebt: 200_000,
      offset: 0,
    }
    let unsplitPrincipal = 500_000
    let splitMonths = 0
    let unsplitMonths = 0
    while (splitState.privateDebt + splitState.deductibleDebt > 0) {
      const month = calculateDebtMortgageMonth(
        loan,
        splitState,
        fireOptions,
      )
      splitState = month.closingDebtState
      splitMonths += 1
    }
    while (unsplitPrincipal > 0) {
      const month = calculateMortgageMonth(loan, unsplitPrincipal)
      unsplitPrincipal = month.closingPrincipalBalance
      unsplitMonths += 1
    }
    expect(splitMonths).toBe(unsplitMonths)
    expect(splitState.privateDebt).toBe(0)
    expect(splitState.deductibleDebt).toBe(0)
  })

  it('matches private and deductible offset acceleration to each character', () => {
    const privateOnly = calculateDebtMortgageMonth(
      mortgage({ currentPrincipalBalance: 500_000, scheduledMonthlyRepaymentExcludingFees: 6_000, annualInterestRate: 0.12, annualFees: 0 }),
      { privateDebt: 300_000, deductibleDebt: 200_000, offset: 50_000 },
      fireOptions,
    )
    expect(privateOnly.baselinePrincipalPaid).toBe(1_000)
    expect(privateOnly.additionalPrivatePrincipalPaid).toBe(500)
    expect(privateOnly.additionalDeductiblePrincipalPaid).toBe(0)
    expect(privateOnly.privatePrincipalPaid).toBe(1_100)
    expect(privateOnly.deductiblePrincipalPaid).toBe(400)

    const spill = calculateDebtMortgageMonth(
      mortgage({ currentPrincipalBalance: 500_000, scheduledMonthlyRepaymentExcludingFees: 6_000, annualInterestRate: 0.12, annualFees: 0 }),
      { privateDebt: 300_000, deductibleDebt: 200_000, offset: 350_000 },
      fireOptions,
    )
    expect(spill.additionalPrivatePrincipalPaid).toBe(3_000)
    expect(spill.additionalDeductiblePrincipalPaid).toBe(500)
    expect(spill.privatePrincipalPaid + spill.deductiblePrincipalPaid).toBe(
      spill.principalPaid,
    )
  })

  it('uses opening offset savings and splits baseline principal after reclassification', () => {
    const loan = mortgage({
      currentPrincipalBalance: 300_000,
      scheduledMonthlyRepaymentExcludingFees: 2_000,
      annualInterestRate: 0.06,
      annualFees: 0,
    })
    const opening = { privateDebt: 100_000, deductibleDebt: 200_000, offset: 150_000 }
    const unchanged = calculateDebtMortgageMonth(loan, opening, fireOptions)
    const reclassified = calculateDebtMortgageMonth(loan, opening, {
      ...fireOptions,
      debtStateBeforeRepayment: { privateDebt: 120_000, deductibleDebt: 180_000 },
    })

    for (const month of [unchanged, reclassified]) {
      expect(month).toMatchObject({
        monthlyLoanRate: 0.005,
        privateInterest: 0,
        deductibleInterest: 750,
        interest: 750,
        principalPaid: 1_250,
        baselinePrincipalPaid: 500,
        additionalPrivatePrincipalPaid: 500,
        additionalDeductiblePrincipalPaid: 250,
        closingGrossDebt: 298_750,
      })
    }
    expect(unchanged.closingDebtState.privateDebt).toBeCloseTo(99_333.333333, 6)
    expect(unchanged.closingDebtState.deductibleDebt).toBeCloseTo(199_416.666667, 6)
    expect(reclassified.privatePrincipalPaid - reclassified.additionalPrivatePrincipalPaid).toBe(200)
    expect(reclassified.deductiblePrincipalPaid - reclassified.additionalDeductiblePrincipalPaid).toBe(300)
    expect(reclassified.closingDebtState).toEqual({
      privateDebt: 119_300,
      deductibleDebt: 179_450,
      offset: 150_000,
    })
  })

  it('caps the final repayment and clears both debt characters exactly', () => {
    const result = calculateDebtMortgageMonth(
      mortgage({ scheduledMonthlyRepaymentExcludingFees: 110, annualInterestRate: 0.12 }),
      { privateDebt: 30, deductibleDebt: 20, offset: 15 },
      fireOptions,
    )

    expect(result.cashRepaymentExcludingFees).toBe(50.35)
    expect(result.principalPaid).toBe(50)
    expect(result.closingDebtState).toMatchObject({ privateDebt: 0, deductibleDebt: 0 })
    expect(result.closingGrossDebt).toBe(0)
  })

  it('rejects negative amortisation using actual offset-adjusted interest', () => {
    expect(() => calculateDebtMortgageMonth(
      mortgage({ scheduledMonthlyRepaymentExcludingFees: 1_000, annualInterestRate: 0.12 }),
      { privateDebt: 450_000, deductibleDebt: 50_000, offset: 0 },
      fireOptions,
    )).toThrow('does not cover mortgage interest')
    expect(() => calculateDebtMortgageMonth(
      mortgage({ scheduledMonthlyRepaymentExcludingFees: 1_000, annualInterestRate: 0.12 }),
      { privateDebt: 50_000, deductibleDebt: 450_000, offset: 0 },
      fireOptions,
    )).toThrow('does not cover mortgage interest')
    expect(() => calculateDebtMortgageMonth(
      mortgage({ scheduledMonthlyRepaymentExcludingFees: 999, annualInterestRate: 0.12 }),
      { privateDebt: 100_000, deductibleDebt: 100_000, offset: 100_000 },
      fireOptions,
    )).toThrow('does not cover mortgage interest')
  })
})

describe('standalone mortgage amortisation sensitivity helpers', () => {
  it('derives a positive-rate continuous term from independent worked values', () => {
    expect(
      deriveMortgageAmortisationTermMonths(1_000, 0.12, 100),
    ).toBeCloseTo(10.588644459423223, 12)
  })

  it.each([
    ['higher rate', 500_000, 0.07, 360, 3_326.512475895912],
    ['lower rate', 500_000, 0.03, 360, 2_108.02016864728],
    ['zero rate', 500_000, 0, 360, 1_388.888888888889],
    ['short mortgage', 1_000, 0.12, 12, 88.84878867834168],
  ])('calculates repayment for a %s fixture', (_, principal, rate, term, expected) => {
    expect(
      calculateMortgageRepaymentForTerm(principal, rate, term),
    ).toBeCloseTo(expected, 10)
  })

  it('round-trips a long mortgage at its starting rate', () => {
    const term = deriveMortgageAmortisationTermMonths(460_000, 0.058, 3_200)

    expect(term).toBeCloseTo(246.12959495988494, 11)
    expect(
      calculateMortgageRepaymentForTerm(460_000, 0.058, term),
    ).toBeCloseTo(3_200, 11)
  })

  it('rejects non-amortising and invalid terms', () => {
    expect(() =>
      deriveMortgageAmortisationTermMonths(1_000, 0.12, 10),
    ).toThrow('monthlyRepayment must amortise the mortgage')
    expect(() =>
      calculateMortgageRepaymentForTerm(1_000, 0.05, 0),
    ).toThrow('termMonths must be greater than zero')
  })
})

describe('final repayment month (M2 defect 101)', () => {
  it.each([
    [53_276.72, 21_895.92],
    [83_096.53, 3_457.21],
    [26_614.45, 9_073.29],
    [52_974.74, 46_444.58],
  ])('clears a split loan exactly when the repayment covers it (%d private, %d deductible)', (privateDebt, deductibleDebt) => {
    const result = calculateDebtMortgageMonth(
      mortgage({
        currentPrincipalBalance: privateDebt + deductibleDebt,
        scheduledMonthlyRepaymentExcludingFees: 200_000,
        annualInterestRate: 0.06,
      }),
      { privateDebt, deductibleDebt, offset: 0 },
    )

    // These splits used to leave 4.5e-13 to 7.3e-12 of principal, so the
    // loan was not repaid and the next month charged another fee.
    expect(result.isRepaid).toBe(true)
    expect(result.closingDebtState.privateDebt).toBe(0)
    expect(result.closingDebtState.deductibleDebt).toBe(0)
    expect(result.closingGrossDebt).toBe(0)

    // MODEL §22 invariant 4: the next month opens repaid and charges no fee.
    const next = calculateDebtMortgageMonth(
      mortgage({
        currentPrincipalBalance: privateDebt + deductibleDebt,
        scheduledMonthlyRepaymentExcludingFees: 200_000,
        annualInterestRate: 0.06,
      }),
      result.closingDebtState,
    )
    expect(next.fees).toBe(0)
    expect(next.totalCashOutflow).toBe(0)
  })
})
