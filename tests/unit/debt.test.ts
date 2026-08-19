import { describe, expect, it } from 'vitest'

import { calculateMortgageMonth } from '../../src/model/debt'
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
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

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
