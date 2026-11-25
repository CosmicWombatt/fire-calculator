// Hand reference for staggered standalone Debt Recycling (defect 73, DEBT_RECYCLING §21.4).
// Written from DEBT_RECYCLING §6–§16 and MODEL §12.1 without reading the engine.
//
// It supports only the simplified F73S context, where every tax effect is linear:
// one owner (Direct and DR ownership the same person), entered income high
// enough that every deduction and realised gain is taxed at 45% + 2% Medicare,
// no income return, no franking and no inflation (so the future-CGT real gain
// equals the nominal gain). The 45% marginal rate is above the 30% CGT floor,
// so the floor never binds. Embedded CGT is
// left to the caller because the zero-income disposal context is progressive.

export interface StaggeredReferenceInput {
  loan: number
  annualRate: number
  scheduledRepayment: number
  monthlyExcessCash: number
  openingPool: number
  annualReturn: number
  months: number
  marginalRate: number
  strategy: { type: 'fixed'; tranche: number } | { type: 'stepped' }
}

export interface StaggeredReferenceEvent {
  month: number
  boundary: 'start' | 'end'
  kind: 'direct' | 'carry'
  splitOpening: number
  recycledAmount: number
  soldSplitOpenings: number[]
  saleMarketValue: number
  saleCostBase: number
  realisedCgt: number
  linkedPrincipalReturned: number
}

export interface StaggeredReferenceAnniversary {
  month: number
  privateDebt: number
  deductibleDebt: number
  pool: number
  marketValue: number
  costBase: number
  cumulativeInterest: number
  cumulativeDeductibleInterest: number
  cumulativeBenefit: number
  cumulativeGrowth: number
  cumulativeRealisedCgt: number
  preCgtWealth: number
}

interface Split {
  opening: number
  standard: boolean
  balance: number
  deductible: boolean
  holding?: { marketValue: number; costBase: number; acquisitionMonth: number }
}

export function staggeredDebtRecyclingReference(input: StaggeredReferenceInput) {
  const r = input.annualRate / 12
  const g = (1 + input.annualReturn) ** (1 / 12)
  const splits = plannedSplits(input)
  const events: StaggeredReferenceEvent[] = []
  const anniversaries: StaggeredReferenceAnniversary[] = []
  let pool = input.openingPool
  // Aggregate holdings: fixed DR holdings, Stepped holdings once private debt
  // is zero (§15.2), and direct holdings after private debt is zero (§13.4).
  let aggregateMarketValue = 0
  let aggregateCostBase = 0
  let cumulativeInterest = 0
  let cumulativeDeductibleInterest = 0
  let cumulativeBenefit = 0
  let cumulativeGrowth = 0
  let cumulativeRealisedCgt = 0
  let privateDebtZeroMonth: number | null = null
  let mortgagePayoffMonth: number | null = null

  const privateDebt = () => sum(splits.filter((s) => !s.deductible).map((s) => s.balance))
  const deductibleDebt = () => sum(splits.filter((s) => s.deductible).map((s) => s.balance))

  const recycleLoop = (month: number, boundary: 'start' | 'end') => {
    for (;;) {
      if (privateDebt() <= 1e-7) return
      const nextIndex = splits.findIndex((s) => !s.deductible)
      const next = splits[nextIndex]!
      if (pool >= next.balance) {
        pool -= next.balance
        next.deductible = true
        addHolding(next, month)
        events.push({
          month, boundary, kind: 'direct', splitOpening: next.opening, recycledAmount: next.balance,
          soldSplitOpenings: [], saleMarketValue: 0, saleCostBase: 0, realisedCgt: 0, linkedPrincipalReturned: 0,
        })
        continue
      }
      if (input.strategy.type !== 'stepped' || nextIndex === 0 || !next.standard) return
      // Binary carry: sell every lower standard rung (§14.4); all are deductible.
      const lower = splits.slice(0, nextIndex)
      if (lower.some((s) => month < s.holding!.acquisitionMonth + 13)) return
      const saleMarketValue = sum(lower.map((s) => s.holding!.marketValue))
      const saleCostBase = sum(lower.map((s) => s.holding!.costBase))
      const realisedCgt = input.marginalRate * Math.max(0, saleMarketValue - saleCostBase)
      if (pool + saleMarketValue - realisedCgt < next.balance) return
      const linkedPrincipalReturned = sum(lower.map((s) => s.balance))
      for (const s of lower) {
        s.deductible = false
        s.holding = undefined
      }
      cumulativeRealisedCgt += realisedCgt
      pool += saleMarketValue - realisedCgt - next.balance
      next.deductible = true
      addHolding(next, month)
      events.push({
        month, boundary, kind: 'carry', splitOpening: next.opening, recycledAmount: next.balance,
        soldSplitOpenings: lower.map((s) => s.opening), saleMarketValue, saleCostBase, realisedCgt,
        linkedPrincipalReturned,
      })
    }
  }

  const addHolding = (split: Split, month: number) => {
    if (input.strategy.type === 'fixed') {
      aggregateMarketValue += split.balance
      aggregateCostBase += split.balance
    } else {
      // A holding recycled at month end earns its first return next month (§7 step 13);
      // either way its acquisition month is this month.
      split.holding = { marketValue: split.balance, costBase: split.balance, acquisitionMonth: month }
    }
  }

  const afterPrivateDebtZero = (month: number) => {
    if (privateDebtZeroMonth !== null || privateDebt() > 1e-7) return
    privateDebtZeroMonth = month
    for (const s of splits) if (!s.deductible) s.balance = 0
    for (const s of splits) {
      if (s.holding) {
        aggregateMarketValue += s.holding.marketValue
        aggregateCostBase += s.holding.costBase
        s.holding = undefined
      }
    }
    aggregateMarketValue += pool
    aggregateCostBase += pool
    pool = 0
  }

  recycleLoop(0, 'start')
  afterPrivateDebtZero(0)

  for (let month = 1; month <= input.months; month += 1) {
    // Step 2: external cash. Once the mortgage is repaid, the former repayment too (§6.3).
    const directCash = input.monthlyExcessCash + (mortgagePayoffMonth !== null ? input.scheduledRepayment : 0)
    if (privateDebtZeroMonth === null) {
      pool += input.monthlyExcessCash
      recycleLoop(month, 'start')
      afterPrivateDebtZero(month)
    } else {
      aggregateMarketValue += directCash
      aggregateCostBase += directCash
    }

    // Steps 7–8: interest on post-transaction balances, then scheduled P&I (MODEL §12.1).
    let deductibleInterest = 0
    if (mortgagePayoffMonth === null) {
      const P = privateDebt()
      const D = deductibleDebt()
      const offsetAgainstPrivate = Math.min(P, pool)
      const privateInterest = (P - offsetAgainstPrivate) * r
      deductibleInterest = D * r
      const interest = privateInterest + deductibleInterest
      const repayment = Math.min(input.scheduledRepayment, P + D + interest)
      const principalPaid = repayment - interest
      const baseline = Math.min(Math.max(0, input.scheduledRepayment - (P + D) * r), principalPaid)
      let privateReduction = Math.min(P, (P + D > 0 ? baseline * P / (P + D) : 0) + offsetAgainstPrivate * r)
      let deductibleReduction = Math.min(D, P + D > 0 ? baseline * D / (P + D) : 0)
      const unallocated = principalPaid - privateReduction - deductibleReduction
      const extraPrivate = Math.min(P - privateReduction, Math.max(0, unallocated))
      privateReduction += extraPrivate
      deductibleReduction += Math.max(0, unallocated - extraPrivate)
      shareReduction(splits.filter((s) => !s.deductible), privateReduction)
      shareReduction(splits.filter((s) => s.deductible), deductibleReduction)
      cumulativeInterest += interest
      cumulativeDeductibleInterest += deductibleInterest
      if (privateDebt() <= 1e-7 && deductibleDebt() <= 1e-7) {
        mortgagePayoffMonth = month
        // Unused part of the final repayment is invested before this month's return (§6.3).
        const unused = input.scheduledRepayment - repayment
        afterPrivateDebtZero(month)
        aggregateMarketValue += unused
        aggregateCostBase += unused
      }
    }

    // Step 10: returns (all capital growth; no income share).
    const growthOf = (value: number) => value * (g - 1)
    cumulativeGrowth += growthOf(aggregateMarketValue)
    aggregateMarketValue *= g
    for (const s of splits) {
      if (!s.holding) continue
      // A Stepped holding recycled at this month's end boundary does not exist yet here.
      cumulativeGrowth += growthOf(s.holding.marketValue)
      s.holding.marketValue *= g
    }

    // Steps 11–13: deductible-interest benefit is strategy cash (§16).
    const benefit = input.marginalRate * deductibleInterest
    cumulativeBenefit += benefit
    if (privateDebtZeroMonth === null) {
      pool += benefit
      recycleLoop(month, 'end')
      afterPrivateDebtZero(month)
    } else {
      aggregateMarketValue += benefit
      aggregateCostBase += benefit
    }

    if (month % 12 === 0) {
      const holdings = splits.flatMap((s) => (s.holding ? [s.holding] : []))
      const marketValue = aggregateMarketValue + sum(holdings.map((h) => h.marketValue))
      const costBase = aggregateCostBase + sum(holdings.map((h) => h.costBase))
      anniversaries.push({
        month,
        privateDebt: privateDebt(),
        deductibleDebt: deductibleDebt(),
        pool,
        marketValue,
        costBase,
        cumulativeInterest,
        cumulativeDeductibleInterest,
        cumulativeBenefit,
        cumulativeGrowth,
        cumulativeRealisedCgt,
        preCgtWealth: pool + marketValue - privateDebt() - deductibleDebt(),
      })
    }
  }

  return {
    splits: splits.map(({ opening, standard }) => ({ opening, standard })),
    events,
    anniversaries,
    privateDebtZeroMonth,
    mortgagePayoffMonth,
  }
}

function plannedSplits(input: StaggeredReferenceInput): Split[] {
  const make = (opening: number, standard: boolean): Split => ({ opening, standard, balance: opening, deductible: false })
  if (input.strategy.type === 'fixed') {
    const tranche = input.strategy.tranche
    const count = Math.floor(input.loan / tranche)
    const splits = Array.from({ length: count }, () => make(tranche, true))
    const residual = input.loan - count * tranche
    if (residual > 0) splits.push(make(residual, false))
    return splits
  }
  // §14.3 exact partition.
  const planned: Split[] = []
  let remaining = input.loan
  let rung = 25_000
  for (;;) {
    if (remaining <= rung) {
      planned.push(make(remaining, remaining === rung))
      return planned
    }
    const after = remaining - rung
    if (after === rung || planned.some((s) => s.standard && s.opening === after)) {
      planned.push(make(remaining, false))
      return planned
    }
    planned.push(make(rung, true))
    remaining = after
    rung *= 2
  }
}

function shareReduction(splits: Split[], reduction: number) {
  const total = sum(splits.map((s) => s.balance))
  if (total <= 0 || reduction <= 0) return
  for (const s of splits) s.balance = Math.max(0, s.balance - reduction * s.balance / total)
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0)
}
