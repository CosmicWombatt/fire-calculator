// Checks the H1 hand reference (tests/helpers/mortgageOffsetReference.ts)
// against tiny hand-worked cases (MODEL §23.4). It never calls the engine.
//
// Every case uses a 12% annual rate, so monthlyLoanRate = 0.12 / 12 = 1%
// (MODEL §12.1), and a $4,100 scheduled repayment on $12,000 of principal.
import { describe, expect, it } from 'vitest'
import { mortgageOffsetReference, type MortgageOffsetReferenceInput } from '../helpers/mortgageOffsetReference'

const base: MortgageOffsetReferenceInput = {
  principal: 12_000,
  annualInterestRate: 0.12,
  scheduledMonthlyRepaymentExcludingFees: 4_100,
  annualFees: 120,
  currentOffsetBalance: 0,
  emergencyFund: 0,
  prioritiseOffsetDuringAccumulation: false,
  months: 4,
}

const pick = (r: ReturnType<typeof mortgageOffsetReference>, key: 'interest' | 'principalPaid' | 'closingPrincipal' | 'fee' | 'closingOffsetBalance' | 'releasedExcessOffset') =>
  r.months.map((m) => m[key])

describe('mortgageOffsetReference (H1) hand cases', () => {
  it('no offset: three months to payoff with a capped final repayment', () => {
    // M1: interest 12,000 x 1% = 120;   principal 4,100 - 120 = 3,980;     closing 8,020
    // M2: interest 8,020 x 1% = 80.2;   principal 4,019.8;                 closing 4,000.2
    // M3: interest 4,000.2 x 1% = 40.002; repayment min(4,100, 4,040.202) = 4,040.202;
    //     principal 4,000.2; closing 0 -> payoff month 3
    // M4: no interest, no repayment, no fee.
    // Fee 120 / 12 = 10 in each of months 1-3.
    const r = mortgageOffsetReference(base)
    const interest = pick(r, 'interest')
    ;[120, 80.2, 40.002, 0].forEach((v, i) => expect(interest[i]).toBeCloseTo(v, 9))
    ;[3_980, 4_019.8, 4_000.2, 0].forEach((v, i) => expect(r.months[i].principalPaid).toBeCloseTo(v, 9))
    ;[8_020, 4_000.2, 0, 0].forEach((v, i) => expect(r.months[i].closingPrincipal).toBeCloseTo(v, 9))
    expect(r.months[2].cashRepaymentExcludingFees).toBeCloseTo(4_040.202, 9)
    expect(r.months[3].scheduledRepayment).toBe(0)
    expect(pick(r, 'fee')).toEqual([10, 10, 10, 0])
    expect(r.payoffMonth).toBe(3)
    expect(r.payoffBy).toBe('scheduled_repayment')
    expect(r.totalInterest).toBeCloseTo(240.202, 9)
    expect(r.totalFees).toBe(30)
  })

  it('ring-fenced Emergency fund only (invest directly): earlier payoff, less interest', () => {
    // Opening: offset 5,000, Emergency fund 2,000, not prioritised, no DR (§12.2):
    //   openingOffset = 2,000; current excess 3,000 to ordinary non-super.
    // M1: interest (12,000 - 2,000) x 1% = 100;  principal 4,000;  closing 8,000
    // M2: interest (8,000 - 2,000) x 1% = 60;    principal 4,040;  closing 3,960
    // M3: interest (3,960 - 2,000) x 1% = 19.6;  repayment 3,979.6; closing 0
    // The Emergency fund stays at 2,000 throughout and is never released.
    const r = mortgageOffsetReference({ ...base, currentOffsetBalance: 5_000, emergencyFund: 2_000 })
    expect(r.opening.openingOffsetBalance).toBe(2_000)
    expect(r.opening.openingToOrdinaryNonSuper).toBe(3_000)
    ;[100, 60, 19.6, 0].forEach((v, i) => expect(r.months[i].interest).toBeCloseTo(v, 9))
    ;[8_000, 3_960, 0, 0].forEach((v, i) => expect(r.months[i].closingPrincipal).toBeCloseTo(v, 9))
    expect(r.months[2].cashRepaymentExcludingFees).toBeCloseTo(3_979.6, 9)
    expect(pick(r, 'closingOffsetBalance')).toEqual([2_000, 2_000, 2_000, 2_000])
    expect(r.payoffMonth).toBe(3)
    expect(r.totalInterest).toBeCloseTo(179.6, 9)
  })

  it('prioritise offset: release above useful capacity, then all excess at payoff', () => {
    // Opening: target max(2,000, 12,000) = 12,000, so offset stays 5,000.
    // M1: interest (12,000 - 5,000) x 1% = 70;   principal 4,030;    closing 7,970
    //     target 7,970 >= 5,000: no release.
    // M2: interest (7,970 - 5,000) x 1% = 29.7;  principal 4,070.3;  closing 3,899.7
    //     target 3,899.7: release 5,000 - 3,899.7 = 1,100.3; offset 3,899.7.
    // M3: interest 0 (fully offset); repayment min(4,100, 3,899.7) = 3,899.7; closing 0
    //     target = Emergency fund 2,000: release 1,899.7; offset 2,000.
    const r = mortgageOffsetReference({
      ...base,
      currentOffsetBalance: 5_000,
      emergencyFund: 2_000,
      prioritiseOffsetDuringAccumulation: true,
    })
    expect(r.opening.openingOffsetBalance).toBe(5_000)
    expect(r.opening.openingToOrdinaryNonSuper).toBe(0)
    ;[70, 29.7, 0, 0].forEach((v, i) => expect(r.months[i].interest).toBeCloseTo(v, 9))
    ;[7_970, 3_899.7, 0, 0].forEach((v, i) => expect(r.months[i].closingPrincipal).toBeCloseTo(v, 9))
    ;[0, 1_100.3, 1_899.7, 0].forEach((v, i) => expect(r.months[i].releasedExcessOffset).toBeCloseTo(v, 9))
    ;[5_000, 3_899.7, 2_000, 2_000].forEach((v, i) => expect(r.months[i].closingOffsetBalance).toBeCloseTo(v, 9))
    expect(r.months[3].closingExcessOffset).toBe(0)
    expect(r.payoffMonth).toBe(3)
  })

  it('prioritise offset: month-1 surplus fills capacity, remainder to non-super', () => {
    // M1 as above: closing 7,970, offset 5,000. Surplus 3,000; capacity
    //     7,970 - 5,000 = 2,970 to offset, 30 to non-super; offset 7,970.
    // M2: interest 0; principal 4,100; closing 3,870; release 7,970 - 3,870 = 4,100.
    // M3: interest 0; repayment 3,870; closing 0; release 1,870; offset 2,000.
    const r = mortgageOffsetReference({
      ...base,
      currentOffsetBalance: 5_000,
      emergencyFund: 2_000,
      prioritiseOffsetDuringAccumulation: true,
      monthlyPositiveWorkingSurplus: [3_000],
    })
    expect(r.months[0].surplusToOffset).toBeCloseTo(2_970, 9)
    expect(r.months[0].surplusToNonSuper).toBeCloseTo(30, 9)
    expect(r.months[0].closingOffsetBalance).toBeCloseTo(7_970, 9)
    ;[70, 0, 0].forEach((v, i) => expect(r.months[i].interest).toBeCloseTo(v, 9))
    ;[7_970, 3_870, 0].forEach((v, i) => expect(r.months[i].closingPrincipal).toBeCloseTo(v, 9))
    ;[0, 4_100, 1_870].forEach((v, i) => expect(r.months[i].releasedExcessOffset).toBeCloseTo(v, 9))
    expect(r.months[2].closingOffsetBalance).toBeCloseTo(2_000, 9)
    expect(r.payoffMonth).toBe(3)
  })

  it('pay_off at the opening of month 2 uses only offset above the Emergency fund', () => {
    // M1 as the prioritise case: closing 7,970, offset 5,000.
    // M2 opening: available 5,000 - 2,000 = 3,000; payoffFromOffset 3,000;
    //     remaining payoff 4,970 for accessible assets. No interest, repayment or fee.
    const r = mortgageOffsetReference({
      ...base,
      currentOffsetBalance: 5_000,
      emergencyFund: 2_000,
      prioritiseOffsetDuringAccumulation: true,
      payOffAtStartOfMonth: 2,
    })
    const m2 = r.months[1]
    expect(m2.payoffFromOffset).toBeCloseTo(3_000, 9)
    expect(m2.remainingMortgagePayoff).toBeCloseTo(4_970, 9)
    expect(m2.interest).toBe(0)
    expect(m2.scheduledRepayment).toBe(0)
    expect(m2.fee).toBe(0)
    expect(m2.closingOffsetBalance).toBe(2_000)
    expect(r.payoffMonth).toBe(2)
    expect(r.payoffBy).toBe('pay_off')
    expect(r.totalFees).toBe(10)
  })

  it('debt recycling: NDD-first offset and the private/deductible principal split', () => {
    // Private 8,000, deductible 4,000, offset = Emergency fund = 2,000, no fees.
    // offsetAgainstPrivate 2,000; privateInterest 6,000 x 1% = 60;
    // deductibleInterest 4,000 x 1% = 40; interest 100; principal 4,000.
    // baseline = 4,100 - 12,000 x 1% = 3,980; pro rata 2/3 and 1/3:
    //   private 2,653.333... + offset saving 20 = 2,673.333...
    //   deductible 1,326.666...
    // closing private 5,326.666..., deductible 2,673.333..., gross 8,000.
    const r = mortgageOffsetReference({
      ...base,
      annualFees: 0,
      currentOffsetBalance: 2_000,
      emergencyFund: 2_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 4_000 },
      months: 1,
    })
    const m1 = r.months[0]
    expect(m1.privateInterest).toBeCloseTo(60, 9)
    expect(m1.deductibleInterest).toBeCloseTo(40, 9)
    expect(m1.privatePrincipalReduction).toBeCloseTo(8_020 / 3, 9)
    expect(m1.deductiblePrincipalReduction).toBeCloseTo(3_980 / 3, 9)
    expect(m1.closingPrivateDebt).toBeCloseTo(15_980 / 3, 9)
    expect(m1.closingDeductibleDebt).toBeCloseTo(8_020 / 3, 9)
    expect(m1.closingPrincipal).toBeCloseTo(8_000, 9)
  })

  it('debt recycling: opening route recycles current excess offset through private debt', () => {
    // Offset 7,000, EF 2,000, private 8,000, deductible 4,000 (§12.2):
    //   excess 5,000; recycle min(5,000, 8,000) = 5,000; direct remainder 0;
    //   private 3,000, deductible 9,000, offset 2,000.
    // M1: offsetAgainstPrivate 2,000; privateInterest 1,000 x 1% = 10;
    //     deductibleInterest 9,000 x 1% = 90; interest 100; principal 4,000.
    //     baseline 4,100 - 120 = 3,980; private 3,980/4 + 20 = 1,015;
    //     deductible 3,980 x 3/4 = 2,985. Closing private 1,985, deductible 6,015.
    const r = mortgageOffsetReference({
      ...base,
      currentOffsetBalance: 7_000,
      emergencyFund: 2_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 4_000 },
      months: 1,
    })
    expect(r.opening.openingRecycledAmount).toBe(5_000)
    expect(r.opening.openingToOrdinaryNonSuper).toBe(0)
    expect(r.opening.openingPrivateDebt).toBe(3_000)
    expect(r.opening.openingDeductibleDebt).toBe(9_000)
    expect(r.opening.openingOffsetBalance).toBe(2_000)
    expect(r.months[0].privateInterest).toBeCloseTo(10, 9)
    expect(r.months[0].deductibleInterest).toBeCloseTo(90, 9)
    expect(r.months[0].closingPrivateDebt).toBeCloseTo(1_985, 9)
    expect(r.months[0].closingDeductibleDebt).toBeCloseTo(6_015, 9)
  })

  it('debt recycling: excess offset above private debt goes direct to non-super', () => {
    // Offset 12,000, EF 2,000, private 8,000: excess 10,000; recycle 8,000;
    // direct remainder 2,000; private 0, deductible 12,000.
    const r = mortgageOffsetReference({
      ...base,
      currentOffsetBalance: 12_000,
      emergencyFund: 2_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 4_000 },
      months: 1,
    })
    expect(r.opening.openingRecycledAmount).toBe(8_000)
    expect(r.opening.openingToOrdinaryNonSuper).toBe(2_000)
    expect(r.opening.openingPrivateDebt).toBe(0)
    expect(r.opening.openingDeductibleDebt).toBe(12_000)
  })

  it('debt recycling to payoff: final-month baseline cap, exact zero closings, no later fee', () => {
    // Start as the opening-route case: private 3,000, deductible 9,000, offset 2,000.
    // M1: closing private 1,985, deductible 6,015 (above); gross 8,000.
    // M2: offsetAgainstPrivate 1,985; 15 against deductible; privateInterest 0;
    //     deductibleInterest (6,015 - 15) x 1% = 60; principal 4,040.
    //     baseline 4,100 - 80 = 4,020; private 4,020 x 1,985/8,000 = 997.4625
    //     + saving 19.85 = 1,017.3125; deductible 4,020 x 6,015/8,000 = 3,022.5375
    //     + saving 0.15 = 3,022.6875. Closing private 967.6875, deductible 2,992.3125.
    // M3: offsetAgainstPrivate 967.6875; 1,032.3125 against deductible;
    //     deductibleInterest (2,992.3125 - 1,032.3125) x 1% = 19.6;
    //     repayment min(4,100, 3,979.6) = 3,979.6; principal 3,960.
    //     baseline max(0, 4,100 - 39.6) = 4,060.4, capped at 3,960; each
    //     component's reduction capped at its balance -> closings exactly 0.
    // Fees 10 in months 1-3 only.
    const r = mortgageOffsetReference({
      ...base,
      currentOffsetBalance: 7_000,
      emergencyFund: 2_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 4_000 },
      months: 4,
    })
    const [, m2, m3, m4] = r.months
    expect(m2.deductibleInterest).toBeCloseTo(60, 9)
    expect(m2.baselinePrincipalPaid).toBeCloseTo(4_020, 9)
    expect(m2.closingPrivateDebt).toBeCloseTo(967.6875, 9)
    expect(m2.closingDeductibleDebt).toBeCloseTo(2_992.3125, 9)
    expect(m3.deductibleInterest).toBeCloseTo(19.6, 9)
    expect(m3.cashRepaymentExcludingFees).toBeCloseTo(3_979.6, 9)
    expect(m3.baselinePrincipalPaid).toBeCloseTo(3_960, 9)
    expect(m3.closingPrivateDebt).toBe(0)
    expect(m3.closingDeductibleDebt).toBe(0)
    expect(m3.closingPrincipal).toBe(0)
    expect(r.payoffMonth).toBe(3)
    expect(r.payoffBy).toBe('scheduled_repayment')
    expect(m4.fee).toBe(0)
    expect(m4.interest).toBe(0)
    expect(r.totalFees).toBe(30)
    expect(r.totalDeductibleInterest).toBeCloseTo(90 + 60 + 19.6, 9)
  })

  it('debt recycling: offset left after fully offsetting private debt reduces deductible interest', () => {
    // Private 1,000, deductible 11,000, offset = EF = 2,000, no fees.
    // M1: 1,000 against private, 1,000 against deductible; privateInterest 0;
    //     deductibleInterest 10,000 x 1% = 100; principal 4,000.
    //     baseline 3,980: private 3,980/12 + 10 = 341.666..., deductible
    //     3,980 x 11/12 + 10 = 3,658.333... Closing private 658.333...,
    //     deductible 7,341.666...
    // M2: 658.333... against private, 1,341.666... against deductible;
    //     deductibleInterest (7,341.666... - 1,341.666...) x 1% = 60.
    // totalDeductibleInterest = 160.
    const r = mortgageOffsetReference({
      ...base,
      annualFees: 0,
      currentOffsetBalance: 2_000,
      emergencyFund: 2_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 11_000 },
      months: 2,
    })
    const [m1, m2] = r.months
    expect(m1.offsetAgainstPrivate).toBe(1_000)
    expect(m1.offsetAgainstDeductible).toBe(1_000)
    expect(m1.privateInterest).toBe(0)
    expect(m1.deductibleInterest).toBeCloseTo(100, 9)
    expect(m1.closingPrivateDebt).toBeCloseTo(1_975 / 3, 9)
    expect(m1.closingDeductibleDebt).toBeCloseTo(22_025 / 3, 9)
    expect(m2.offsetAgainstDeductible).toBeCloseTo(4_025 / 3, 9)
    expect(m2.deductibleInterest).toBeCloseTo(60, 9)
    expect(r.totalDeductibleInterest).toBeCloseTo(160, 9)
  })

  it('debt recycling: repayment between modelled and gross interest caps the offset savings', () => {
    // Private 6,000, deductible 6,000, offset = EF = 6,000, repayment 80, no fees.
    // Offset fully covers private debt: privateInterest 0; deductibleInterest
    // 6,000 x 1% = 60; interest 60 < 80 so §5.5 accepts it; principal paid 20.
    // grossInterestWithoutOffset 120 > 80 -> baseline 0. Private saving 60 is
    // capped at the 20 not yet allocated; deductible saving 0 gets nothing.
    // Closing private 5,980, deductible 6,000.
    const r = mortgageOffsetReference({
      ...base,
      annualFees: 0,
      scheduledMonthlyRepaymentExcludingFees: 80,
      currentOffsetBalance: 6_000,
      emergencyFund: 6_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 6_000 },
      months: 1,
    })
    const m1 = r.months[0]
    expect(m1.interest).toBeCloseTo(60, 9)
    expect(m1.principalPaid).toBeCloseTo(20, 9)
    expect(m1.baselinePrincipalPaid).toBe(0)
    expect(m1.privatePrincipalReduction).toBeCloseTo(20, 9)
    expect(m1.deductiblePrincipalReduction).toBe(0)
    expect(m1.closingPrivateDebt).toBeCloseTo(5_980, 9)
    expect(m1.closingDeductibleDebt).toBe(6_000)
  })

  it('debt recycling: baseline 0 with both savings positive applies the private saving first', () => {
    // Private 4,000, deductible 8,000, offset = EF = 6,000, repayment 80, no fees.
    // 4,000 against private, 2,000 against deductible; privateInterest 0;
    // deductibleInterest 6,000 x 1% = 60; principal paid 20.
    // grossInterestWithoutOffset 120 > 80 -> baseline 0.
    // Savings: private 4,000 x 1% = 40, deductible 2,000 x 1% = 20.
    // Private first: min(40, 20 unallocated) = 20; deductible min(20, 0) = 0.
    // Closing private 3,980, deductible 8,000.
    const r = mortgageOffsetReference({
      ...base,
      annualFees: 0,
      scheduledMonthlyRepaymentExcludingFees: 80,
      currentOffsetBalance: 6_000,
      emergencyFund: 6_000,
      debtRecycling: { enabled: true, currentDeductibleDebt: 8_000 },
      months: 1,
    })
    const m1 = r.months[0]
    expect(m1.offsetAgainstPrivate).toBe(4_000)
    expect(m1.offsetAgainstDeductible).toBe(2_000)
    expect(m1.privateInterest).toBe(0)
    expect(m1.deductibleInterest).toBeCloseTo(60, 9)
    expect(m1.interest).toBeCloseTo(60, 9)
    expect(m1.baselinePrincipalPaid).toBe(0)
    expect(m1.principalPaid).toBeCloseTo(20, 9)
    expect(m1.privatePrincipalReduction).toBeCloseTo(20, 9)
    expect(m1.deductiblePrincipalReduction).toBe(0)
    expect(m1.closingPrivateDebt).toBeCloseTo(3_980, 9)
    expect(m1.closingDeductibleDebt).toBe(8_000)
  })

  it('§12.5 identities: opening allocation and offset outflows each count once', () => {
    const cases: MortgageOffsetReferenceInput[] = [
      { ...base, currentOffsetBalance: 5_000, emergencyFund: 2_000 },
      { ...base, currentOffsetBalance: 5_000, emergencyFund: 2_000, prioritiseOffsetDuringAccumulation: true },
      { ...base, currentOffsetBalance: 20_000, emergencyFund: 2_000, prioritiseOffsetDuringAccumulation: true },
      {
        ...base,
        currentOffsetBalance: 5_000,
        emergencyFund: 2_000,
        prioritiseOffsetDuringAccumulation: true,
        monthlyPositiveWorkingSurplus: [3_000, 500],
      },
      {
        ...base,
        currentOffsetBalance: 5_000,
        emergencyFund: 2_000,
        prioritiseOffsetDuringAccumulation: true,
        payOffAtStartOfMonth: 2,
      },
      { ...base, currentOffsetBalance: 7_000, emergencyFund: 2_000, debtRecycling: { enabled: true, currentDeductibleDebt: 4_000 } },
      { ...base, currentOffsetBalance: 12_000, emergencyFund: 2_000, debtRecycling: { enabled: true, currentDeductibleDebt: 4_000 } },
    ]
    for (const input of cases) {
      const r = mortgageOffsetReference(input)
      const o = r.opening
      expect(o.openingOffsetBalance + o.openingToOrdinaryNonSuper + o.openingRecycledAmount).toBeCloseTo(
        input.currentOffsetBalance,
        9,
      )
      const outflow = r.months.reduce((t, m) => t + m.releasedExcessOffset + m.payoffFromOffset, 0)
      const inflow = r.months.reduce((t, m) => t + m.surplusToOffset, 0)
      const finalOffset = r.months[r.months.length - 1].closingOffsetBalance
      expect(outflow).toBeCloseTo(o.openingOffsetBalance + inflow - finalOffset, 9)
      expect(finalOffset).toBe(input.emergencyFund)
    }
  })

  it('rejects invalid inputs with the section that requires them', () => {
    const dr = { enabled: true, currentDeductibleDebt: 4_000 }
    expect(() => mortgageOffsetReference({ ...base, scheduledMonthlyRepaymentExcludingFees: 120 })).toThrow(
      /§5\.5: repayment does not exceed first month interest/,
    )
    expect(() => mortgageOffsetReference({ ...base, prioritiseOffsetDuringAccumulation: true, debtRecycling: dr })).toThrow(
      /§5\.5: debt recycling is incompatible with prioritise offset/,
    )
    expect(() => mortgageOffsetReference({ ...base, principal: 0 })).toThrow(/§5\.5: currentPrincipalBalance > 0/)
    expect(() => mortgageOffsetReference({ ...base, scheduledMonthlyRepaymentExcludingFees: 0 })).toThrow(
      /§5\.5: scheduledMonthlyRepaymentExcludingFees > 0/,
    )
    expect(() => mortgageOffsetReference({ ...base, debtRecycling: { enabled: true, currentDeductibleDebt: -1 } })).toThrow(
      /§5\.5: 0 <= currentDeductibleDebt <= currentPrincipalBalance/,
    )
    expect(() =>
      mortgageOffsetReference({ ...base, debtRecycling: { enabled: true, currentDeductibleDebt: 12_001 } }),
    ).toThrow(/§5\.5: 0 <= currentDeductibleDebt <= currentPrincipalBalance/)
    expect(() => mortgageOffsetReference({ ...base, debtRecycling: { enabled: false, currentDeductibleDebt: 1 } })).toThrow(
      /§5\.5: currentDeductibleDebt = 0 when debt recycling is disabled/,
    )
    expect(() => mortgageOffsetReference({ ...base, currentOffsetBalance: 1_000, emergencyFund: 2_000 })).toThrow(
      /§5\.5: currentOffsetBalance >= minimumRingfencedOffsetBalance >= 0/,
    )
    // The later-month "interest exceeds the repayment" error (§12.1) is
    // unreachable here: principal strictly falls after month 1 and offset only
    // falls through a §12.2 release that leaves the loan fully offset. Untested.
  })
})
