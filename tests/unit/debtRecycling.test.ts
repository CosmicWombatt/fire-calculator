import { describe, expect, it } from 'vitest'

import {
  calculateDebtMortgageMonth,
  calculateMortgageMonth,
} from '../../src/model/debt'
import {
  DEBT_BALANCE_EPSILON,
  hasMeaningfulDebt,
  recycleDebt,
  recycleDebtFromPool,
  reverseDebtRecycling,
} from '../../src/model/debtRecycling'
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

describe('debt-component mortgage amortisation', () => {
  it('conserves gross debt at opening and closing', () => {
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 600,
      deductibleDebt: 400,
      offset: 0,
    })

    expect(result.openingGrossDebt).toBe(1_000)
    expect(result.openingDebtState.privateDebt + result.openingDebtState.deductibleDebt).toBe(1_000)
    expect(result.closingGrossDebt).toBe(900)
    expect(result.closingDebtState.privateDebt + result.closingDebtState.deductibleDebt).toBe(900)
  })

  it('leaves ordinary mortgage calculations unchanged', () => {
    const ordinary = calculateMortgageMonth(
      mortgage({ minimumRingfencedOffsetBalance: 400 }),
    )

    expect(ordinary).toMatchObject({
      openingPrincipalBalance: 1_000,
      interestBearingBalance: 600,
      interest: 6,
      cashRepaymentExcludingFees: 110,
      principalPaid: 104,
      closingPrincipalBalance: 896,
      fees: 10,
      totalCashOutflow: 120,
      isRepaid: false,
    })
  })

  it('uses the ordinary result when deductible debt is zero', () => {
    const loan = mortgage()
    const ordinary = calculateMortgageMonth(loan, 1_000, 400)
    const decomposed = calculateDebtMortgageMonth(loan, {
      privateDebt: 1_000,
      deductibleDebt: 0,
      offset: 400,
    })

    expect(decomposed.interest).toBe(ordinary.interest)
    expect(decomposed.principalPaid).toBe(ordinary.principalPaid)
    expect(decomposed.closingGrossDebt).toBe(ordinary.closingPrincipalBalance)
  })

  it('applies offset only to private interest and exposes deductible interest', () => {
    // Private: (600 - 200) * 1% = 4. Deductible: 400 * 1% = 4.
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 600,
      deductibleDebt: 400,
      offset: 200,
    })

    expect(result.privateInterest).toBe(4)
    expect(result.deductibleInterest).toBe(4)
    expect(result.interest).toBe(8)
  })

  it('does not let an offset larger than private debt reduce deductible interest', () => {
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 200,
      deductibleDebt: 800,
      offset: 500,
    })

    expect(result.usefulOffset).toBe(200)
    expect(result.privateInterest).toBe(0)
    expect(result.deductibleInterest).toBe(8)
    expect(result.interest).toBe(8)
  })

  it('charges no private interest when all debt is deductible', () => {
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 0,
      deductibleDebt: 1_000,
      offset: 400,
    })

    expect(result.privateInterest).toBe(0)
    expect(result.deductibleInterest).toBe(10)
  })

  it('amortises baseline principal pro rata across both components', () => {
    // Gross interest is 10, so baseline principal is 100. The 60/40 debt
    // split receives 60 and 40 of that principal reduction.
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 600,
      deductibleDebt: 400,
      offset: 0,
    })

    expect(result.baselinePrincipalPaid).toBe(100)
    expect(result.privatePrincipalPaid).toBe(60)
    expect(result.deductiblePrincipalPaid).toBe(40)
    expect(result.closingDebtState.privateDebt).toBe(540)
    expect(result.closingDebtState.deductibleDebt).toBe(360)
  })

  it('applies offset-generated additional principal only to private debt', () => {
    // Baseline principal is 100: 60 private and 40 deductible. The $2 offset
    // interest saving is additional private principal.
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 600,
      deductibleDebt: 400,
      offset: 200,
    })

    expect(result.baselinePrincipalPaid).toBe(100)
    expect(result.additionalPrivatePrincipalPaid).toBe(2)
    expect(result.privatePrincipalPaid).toBe(62)
    expect(result.deductiblePrincipalPaid).toBe(40)
    expect(result.closingDebtState).toEqual({
      privateDebt: 538,
      deductibleDebt: 360,
      offset: 200,
    })
  })

  it('clamps the final repayment and clears both components', () => {
    // $50 gross debt incurs $0.50 interest, so the final cash repayment is
    // $50.50 rather than the scheduled $110.
    const result = calculateDebtMortgageMonth(mortgage(), {
      privateDebt: 30,
      deductibleDebt: 20,
      offset: 0,
    })

    expect(result.cashRepaymentExcludingFees).toBe(50.5)
    expect(result.principalPaid).toBe(50)
    expect(result.closingDebtState.privateDebt).toBe(0)
    expect(result.closingDebtState.deductibleDebt).toBe(0)
    expect(result.closingGrossDebt).toBe(0)
    expect(result.isRepaid).toBe(true)
  })
})

describe('debt recycling transitions', () => {
  const recycledDebtState = { privateDebt: 10_000, deductibleDebt: 40_000, offset: 0 }

  it('converts deductible debt back to private debt without changing gross debt', () => {
    expect(reverseDebtRecycling(recycledDebtState, 25_000)).toEqual({
      privateDebt: 35_000,
      deductibleDebt: 15_000,
      offset: 0,
    })
  })

  it.each([40_000.01, -1, NaN, Infinity])(
    'rejects an invalid reverse amount of %s',
    (amount) => {
      expect(() => reverseDebtRecycling(recycledDebtState, amount)).toThrow(RangeError)
    },
  )

  it('normalizes deductible debt residue after reversing a recycle', () => {
    expect(reverseDebtRecycling({
      ...recycledDebtState, deductibleDebt: 25_000 + 5e-8,
    }, 25_000).deductibleDebt).toBe(0)
  })

  it('normalizes a floating-point final residual without changing meaningful gross debt', () => {
    const privateDebtBefore = 116_780.53056677306
    const recyclingAmount = 116_780.53056677288
    const deductibleDebtBefore = 631_922.1715764812
    const rawResidual = privateDebtBefore - recyclingAmount
    const openingGrossDebt = privateDebtBefore + deductibleDebtBefore
    const result = recycleDebt(
      {
        privateDebt: privateDebtBefore,
        deductibleDebt: deductibleDebtBefore,
        offset: recyclingAmount,
      },
      recyclingAmount,
    )
    const closingGrossDebt =
      result.debtState.privateDebt + result.debtState.deductibleDebt

    expect(rawResidual).toBeGreaterThan(0)
    expect(rawResidual).toBeLessThanOrEqual(DEBT_BALANCE_EPSILON)
    expect(result.debtState.privateDebt).toBe(0)
    expect(Math.abs(closingGrossDebt - openingGrossDebt)).toBeLessThanOrEqual(
      DEBT_BALANCE_EPSILON,
    )
  })

  it('preserves genuinely positive small private-debt balances', () => {
    for (const privateDebt of [0.01, 1, 10]) {
      expect(hasMeaningfulDebt(privateDebt)).toBe(true)
      expect(
        recycleDebt(
          { privateDebt, deductibleDebt: 1_000, offset: 0 },
          0,
        ).debtState.privateDebt,
      ).toBe(privateDebt)
    }
  })

  it('converts private debt to deductible debt without changing gross debt', () => {
    const result = recycleDebt(
      { privateDebt: 700, deductibleDebt: 300, offset: 250 },
      200,
    )

    expect(result.debtState).toEqual({
      privateDebt: 500,
      deductibleDebt: 500,
      offset: 250,
    })
    expect(result.investmentAmount).toBe(200)
    expect(result.debtState.privateDebt + result.debtState.deductibleDebt).toBe(1_000)
  })

  it('also consumes the standalone recycling pool when requested', () => {
    const result = recycleDebtFromPool(
      { privateDebt: 700, deductibleDebt: 300, offset: 250 },
      200,
      200,
    )

    expect(result.debtState).toEqual({
      privateDebt: 500,
      deductibleDebt: 500,
      offset: 50,
    })
    expect(result.investmentAmount).toBe(200)
  })

  it('rejects recycling above remaining private debt', () => {
    expect(() =>
      recycleDebt(
        { privateDebt: 100, deductibleDebt: 900, offset: 200 },
        101,
      ),
    ).toThrow('recyclingAmount must not exceed private debt')
  })

  it('rejects negative amounts and invalid negative debt state', () => {
    expect(() =>
      recycleDebt(
        { privateDebt: 100, deductibleDebt: 900, offset: 200 },
        -1,
      ),
    ).toThrow(RangeError)
    expect(() =>
      recycleDebt(
        { privateDebt: -1, deductibleDebt: 901, offset: 200 },
        0,
      ),
    ).toThrow(RangeError)
  })

  it('rejects recycling more cash than the standalone offset pool holds', () => {
    expect(() =>
      recycleDebtFromPool(
        { privateDebt: 500, deductibleDebt: 500, offset: 99 },
        99,
        100,
      ),
    ).toThrow('recyclingAmount must not exceed recycling pool')
  })

  it('does not make offset cash outside the recycling pool recyclable', () => {
    expect(() =>
      recycleDebtFromPool(
        { privateDebt: 500, deductibleDebt: 500, offset: 300 },
        100,
        101,
      ),
    ).toThrow('recyclingAmount must not exceed recycling pool')
  })
})
