# Debt Recycling Model

**Status:** Authoritative model specification for the standalone Debt Recycling calculator and its integration into the FIRE calculator. Changes are recorded in [§32 Change log](#32-change-log).

**Purpose.** This file defines the standalone Debt Recycling calculator's modelling assumptions and comparison rules, and the contract by which the FIRE calculator uses the same debt-recycling mechanics. §1 states the questions the calculator answers.

**Covers.** Inputs and validation; the common comparison rules and monthly simulation order; mortgage state, interest and amortisation; the Offset, Invest directly and Debt recycle strategies; loan-split strategies, including Stepped; investment ownership, realisation and tax; the comparison metric, headline result, scenario matrix and breakeven return; results to expose; FIRE integration (§22) and the implementation shared with FIRE (§23); acceptance and invariant tests (§26); rounding and performance.

**Doesn't cover.** Whether a user's actual loan arrangement produces deductible interest, reconstructing historical loan use, preparing a tax return, or providing audit records. The FIRE model itself (`MODEL.md`). Screens and wording for this calculator (`UI_DESIGN.md` §3A). Visual style (`STYLE.md`).

**Precedence.** `MODEL.md` wins where the two differ; this file is corrected to match. Section numbers are stable because code and tests cite them; new sections are added at the end.

**Requirement words.** *Must* and *must not* state requirements. *May* marks something permitted but optional. *Can* states what is possible. Quoted user-facing copy keeps its own wording.

**Terms.** Debt-recycling terms such as Stepped, carry, final residual split, comparison date and NDD are defined in the `MODEL.md` §30 Glossary.

**Contents**

- [1. Purpose](#1-purpose)
- [2. V1 decisions](#2-v1-decisions)
- [3. Tax-law modelling boundary](#3-tax-law-modelling-boundary)
- [4. Standalone calculator scope](#4-standalone-calculator-scope)
- [5. Standalone inputs](#5-standalone-inputs)
- [6. Common comparison rules](#6-common-comparison-rules)
- [7. Monthly simulation order](#7-monthly-simulation-order)
- [8. Mortgage state](#8-mortgage-state)
- [9. Mortgage interest](#9-mortgage-interest)
- [10. Scheduled principal amortisation](#10-scheduled-principal-amortisation)
- [11. Strategy A — Offset](#11-strategy-a--offset)
- [12. Strategy B — Invest directly](#12-strategy-b--invest-directly)
- [13. Strategy C — Debt recycle](#13-strategy-c--debt-recycle)
- [14. Loan-split strategies](#14-loan-split-strategies)
- [15. Investment ownership, realisation and tax](#15-investment-ownership-realisation-and-tax)
- [16. Strategy-generated cashflows](#16-strategy-generated-cashflows)
- [17. Primary comparison metric](#17-primary-comparison-metric)
- [18. Headline result](#18-headline-result)
- [19. Scenario matrix](#19-scenario-matrix)
- [20. Breakeven investment return](#20-breakeven-investment-return)
- [21. Results to expose](#21-results-to-expose)
- [22. FIRE integration](#22-fire-integration)
- [23. Shared implementation boundary](#23-shared-implementation-boundary)
- [24. Core types](#24-core-types)
- [25. Explicit V1 exclusions](#25-explicit-v1-exclusions)
- [26. Acceptance and invariant tests](#26-acceptance-and-invariant-tests)
- [27. Validation rules](#27-validation-rules)
- [28. Rounding](#28-rounding)
- [29. Performance](#29-performance)
- [30. Implementation order](#30-implementation-order)
- [31. Design principle](#31-design-principle)
- [32. Change log](#32-change-log)

---

## 1. Purpose

The standalone calculator answers:

> **I have cash available in my offset and $X per month of excess cash. What is the projected difference between keeping it in offset, investing directly, or debt recycling?**

It also answers two secondary questions:

1. How does the projected result change with who owns the direct (non-borrowed) investments and who owns the debt-recycled investments?
2. If debt recycling, what is the projected impact of different loan-split structures, including a Stepped structure that uses one split per standard rung and normally progresses with each additional $25k of fresh cash?

The three core strategies are:

1. **Offset**
2. **Invest directly**
3. **Debt recycle**

All strategies must:

- start from the same household position and the same opening offset cash available to allocate;
- receive the same external monthly excess cash;
- use the same mortgage, investment and tax assumptions;
- be simulated to the same fixed comparison date; and
- be compared on the same after-tax basis.

The calculator is a deterministic planning model. It is not a recommendation engine and does not model investment volatility in V1.

The standalone calculator follows the FIRE model's privacy rules (`MODEL.md` §25; browser persistence in `UI_DESIGN.md` §23): household financial inputs and calculated state stay in the browser and are never sent to a server, analytics, telemetry, session replay, an error report or an AI/API request.

---

## 2. V1 decisions

The following are deliberately frozen for V1.

### 2.1 Loan structure

- Principal-and-interest loans only.
- All modelled loan splits use the same mortgage interest rate.
- All modelled loan splits share the same contractual loan end date.
- Debt recycling is assumed to use **separate purpose-specific loan splits/sub-accounts**.
- Private/home debt is non-deductible.
- Recycled investment debt is deductible in the model.
- The offset is attached to private/home debt only.
- Interest-only loans are not modelled.
- Different rates for different loan splits are not modelled.

### 2.2 Investment ownership

V1 supports the same three public ownership choices for both ownership controls:

- Person A — 100%;
- Person B — 100%; and
- Joint — 50% Person A / 50% Person B.

The two controls have different meanings and are independent:

- **Direct-investment ownership** applies to every investment purchase funded without recycled borrowing, including the Direct Invest strategy, Offset investments after mortgage payoff, residual/direct investing after private debt reaches zero, and any other non-borrowed investment contribution inside the standalone comparison.
- **Debt-recycled investment ownership** applies only to investment purchases funded by recycled borrowing and to the deductible-interest attribution generated by that recycled debt.

A household can therefore model ordinary/direct investing in one person's name and recycled investments in the other person's name without adding a third ownership field.

Changing Direct-investment ownership must be capable of changing the Debt Recycle outcome whenever that Debt Recycle path contains non-borrowed/direct investments. Changing Debt-recycled investment ownership must not re-attribute those direct investments.

For FIRE integration, MODEL §5.3 defines ownership: the opening ordinary/direct pool uses the current split, future ordinary/direct additions use the future-additions owner, and the current and future debt-recycled pools and deductible-interest attribution use the debt-recycling owner. The FIRE engine keeps person-attributed non-super balances internally and reports one combined accessible non-super balance.

This is a modelling simplification. The calculator does not determine whether a user's actual borrower, security, title or account structure supports that tax allocation.

### 2.3 Tax scope

- Reuse the existing income-tax engine, dated tax rules, Medicare treatment, investment-return decomposition, franking treatment, and assumed future CGT rules.
- Do not create a second debt-recycling-specific income-tax engine.
- Fixed-split and ordinary direct-investment holdings use aggregate future market value and aggregate future cost-base state, because they are buy-and-hold in V1 (§15.1).
- The Stepped strategy also keeps a narrowly scoped set of operational holdings (§15.2) with split target, acquisition month, market value, future cost base and linked deductible principal. This state exists only to model which planned Stepped rungs are currently deductible, their linked investments, strict >12-month carry eligibility, and the debt/tax effects of binary carries.
- Because Stepped targets double, the operational holding set remains small. These holdings are not general brokerage tax-lot accounting. The core FIRE engine has no arbitrary parcel selection, historical purchase reconstruction or general parcel-level tax accounting.
- Internal identifiers containing `ladder` (the `{ type: 'ladder' }` strategy, the saved draft value `ladder` and the holding state) mean Stepped. The user-facing name is **Stepped**, and `ladder` must not appear in the UI.
- The core FIRE projection uses its continuous future-CGT return-drag approximation (`MODEL.md` §7.9.4).
- Do not reconstruct transaction-level historical loan tracing.
- Do not prepare tax-return schedules.
- Do not implement mixed-purpose-account audit apportionment.
- Do not calculate daily deductible percentages for tax substantiation.

### 2.4 Investment strategy

V1 has no generic **Annual Sell/Rebuy** strategy.

The supported standalone approaches are:

1. **Prioritise offset** — keep cash in offset only up to the useful offset cap; immediately invest any excess under Direct-investment ownership.
2. **Invest directly** — invest available opening offset cash and future excess cash directly under Direct-investment ownership.
3. **Debt recycle — fixed loan splits** — partition the opening loan into repeated `$25k`, `$50k`, `$100k` or `$200k` physical/modelled splits plus one final residual split if required; recycled investments are buy-and-hold.
4. **Debt recycle — Stepped** — partition the opening loan into at most one standard split of each size `$25k,$50k,$100k,$200k,$400k,...` plus at most one final residual split. Standard rungs are reused through private/deductible purpose changes. Normal progression uses each additional `$25k` of fresh recycling cash to carry recycled debt upward through the existing split structure where required lower-rung holdings are eligible.

The more-than-12-month Stepped eligibility rule is an operational sale rule. It does **not** apply the individual 50% CGT discount. Every projected realised or terminal gain continues to use the project's assumed future CGT treatment.

Stepped does not sell merely because a financial year ends or because a holding becomes old enough. A sale occurs only as part of a required binary carry into a higher planned standard split. The final residual split is never a carry target, so it causes no sale (§14.5).

V1 also assumes:

- no leverage other than the recycled home-loan debt;
- no brokerage, lender split fees, refinance fees or other transaction costs;
- no discretionary tax-driven partial-sale optimisation;
- no sales outside the Stepped carry/consolidation rules;
- no sequence-of-returns or Monte Carlo modelling.

## 3. Tax-law modelling boundary

The model is informed by ATO Taxation Ruling TR 2000/2:

https://www.ato.gov.au/law/view/view.htm?docid=TXR/TR20002/NAT/ATO/00001

Relevant principles include:

- paragraph 12: separate sub-accounts used exclusively for specific purposes can be treated according to those purposes;
- paragraphs 19–20: the ATO provides an accepted monthly apportionment method for interest on a mixed-purpose account;
- paragraphs 22–25: deductibility of redraw interest depends on the use of the redrawn funds;
- paragraphs 39–43: a redraw is treated as a new borrowing and its use is relevant to interest deductibility; and
- paragraph 44: repayments to a mixed-purpose single debt generally cannot simply be notionally directed to the private component.

### 3.1 V1 implication

The calculator does **not** model a single mixed-purpose debt.

It assumes debt recycling is implemented using separate investment-purpose loan splits/sub-accounts and that recycled borrowed funds are used solely to acquire the modelled income-producing investments.

Therefore the paragraph 20 mixed-purpose apportionment formula is **not required by the projection model**.

For a modelled deductible split:

```text
deductible interest = interest actually accrued on deductible debt
```

For private debt:

```text
deductible interest = 0
```

### 3.2 User-facing boundary

The UI must make clear that:

> The calculator assumes recycled borrowing is kept separate and used only for the modelled investments. It does not determine whether interest on your actual loan is tax deductible.

Do not present the model as tax advice, an audit calculation, or a record-keeping tool.

These are permanent methodology disclosures, not scenario-generated model warnings.

---

## 4. Standalone calculator scope

The standalone calculator compares the immediate use of allocatable offset cash plus the future use of monthly excess cash from today.

V1 assumes the user is beginning the comparison with **no existing debt-recycled investment debt inside the standalone scenario**.

This keeps the standalone comparison focused on the new decision:

```text
opening offset cash available to allocate
+ future monthly excess cash
    ↓
offset vs direct investment vs debt recycling
```

Existing debt recycling is modelled only by the FIRE integration (§22), where the FIRE model has the broader household investment state.

---

## 5. Standalone inputs

Keep inputs intentionally small.

### 5.1 Mortgage

Required:

- current home-loan balance;
- current mortgage interest rate;
- current required/scheduled monthly mortgage repayment.

Opening strategy cash:

- **offset cash available to allocate**, which can be 0. A blank field is an input error.

The standalone offset input means cash currently sitting in the mortgage offset that the user is willing to allocate to this comparison immediately. The user must exclude any emergency/protected cash they intend to keep outside the strategy comparison.

At model start that amount is treated according to the selected strategy:

```text
Offset
→ remains in offset only up to outstanding mortgage principal
→ any excess is invested immediately using Direct-investment ownership

Invest directly
→ invested immediately using Direct-investment ownership

Debt recycle
→ enters the recycling pool immediately
→ fixed: recycle each planned fixed split that opening cash can fully fund
→ Stepped: directly recycle each next private planned split in deterministic ladder order while the pool can fully fund it
→ do not manufacture Stepped carry sales at model start
→ residual cash remains in the recycling pool / offset when no further permitted planned split can be directly funded
```

The same dollar amount is available to every strategy; only its allocation differs.

Rules:

- scheduled monthly repayment must exceed first-month interest;
- loan is treated as P&I;
- the baseline scheduled payoff month count is derived from the current balance, rate and scheduled repayment;
- no remaining-term or loan-end-date input is required;
- internally derive the continuous amortisation term from the current balance, rate and scheduled repayment for interest-rate sensitivity;
- when the user changes only the mortgage interest rate in the standalone UI, automatically recalculate the scheduled repayment using that same internal amortisation term so the scheduled payoff month stays unchanged;
- when the user manually changes the mortgage balance or scheduled repayment, derive a new internal amortisation-term anchor from those current mortgage facts, and use that for later interest-rate-only changes.

The interest-rate sensitivity repayment uses the same mortgage convention as the model (`annualInterestRate / 12`). From the current opening balance `P`, scheduled repayment `A` and monthly mortgage rate `r = annualInterestRate / 12`, the internal remaining term in months is:

```text
if r = 0:
  baselineAmortisationTermMonths = P / A
else:
  baselineAmortisationTermMonths =
    -ln(1 - (P × r / A)) / ln(1 + r)
```

This requires `A > P × r`, the standalone amortising-loan rule above. When the user changes only the interest rate, `baselineAmortisationTermMonths` stays fixed and the scheduled repayment is recalculated:

```text
newMonthlyRate = newAnnualInterestRate / 12

if newMonthlyRate = 0:
  repayment = P / baselineAmortisationTermMonths
else:
  repayment =
    P × newMonthlyRate
    / (1 - (1 + newMonthlyRate)^(-baselineAmortisationTermMonths))
```

The shared model helpers in `src/model/debt.ts` own the term and repayment calculations; React must not duplicate the mortgage formula. The repayment helper raises the calculated repayment by one floating-point step (a factor of `1 + Number.EPSILON`) so that month-by-month amortisation of an exact payment cannot leave a microscopic balance and move the payoff into the next month. An interest-rate round trip restores the original repayment up to floating-point precision and keeps the same scheduled payoff month. The scenario calculation uses full precision; display rounding must not move the derived payoff month.

If a manual edit leaves loan facts from which no term can be derived (for example, while the user is typing a repayment), there is no anchor. On a later interest-rate-only change with no anchor, derive the anchor from the balance, the previous interest rate and the repayment as they were just before that change. If a term can be derived from them, recalculate the repayment from it; otherwise leave the repayment unchanged.

The term anchor is an interaction convenience, not an engine input. The calculation engine is deterministic from the balance, rate and repayment it receives. Changing the interest rate does not automatically change `monthly excess cash`; that remains the user's independent after-repayment strategy-cash assumption.

### 5.2 Excess cash

Required:

- monthly excess cash available after normal household spending and the scheduled mortgage repayment.

Definition:

> Monthly cash the household can consistently allocate to the strategy after meeting its normal expenses and required mortgage repayment.

This is the **same external cashflow in every scenario**.

### 5.3 People and tax

For each applicable person:

- baseline taxable income from sources other than the modelled investment strategy.

The standalone calculator must use the same tax-year and tax-rule conventions as the existing FIRE model, including its full-financial-year scenario convention.

Do not introduce a separate assumption for future tax brackets or income indexation.

### 5.4 Investment assumptions

The standalone calculator uses the same investment assumptions as FIRE:

- expected total return;
- income/distribution yield;
- capital-growth component;
- franking assumptions;
- inflation assumptions; and
- the project's assumed future CGT treatment.

It must not create a second investment-return model.

Investment returns use the FIRE model's effective annual-to-monthly convention. Mortgage interest uses the separate `annualInterestRate / 12` convention.

The calculator must **not** apply the individual 50% CGT discount. Fixed/direct buy-and-hold holdings and any Stepped consolidation sale use the same assumed future CGT rules.

Ordinary/direct and fixed-split holdings use aggregate market value and aggregate future cost base. Stepped additionally tracks one operational holding for each currently deductible planned split (§15.2), including acquisition month and linked deductible principal; several can be held at once. This is not general parcel/tax-lot accounting.

### 5.5 Ownership

The standalone comparison has two independent ownership selections:

```text
Direct-investment ownership
  Person A / Person B / Joint 50/50

Debt-recycled investment ownership
  Person A / Person B / Joint 50/50
```

For a single-person household only that person is available.

Use Direct-investment ownership for all non-borrowed investment purchases, including:

- the Invest Directly strategy;
- opening offset cash invested immediately under Invest Directly;
- Offset strategy investments after mortgage payoff;
- Debt Recycle cash invested after private debt reaches zero; and
- any other direct/non-borrowed investment contribution.

Use Debt-recycled investment ownership only for:

- investments purchased with recycled borrowing;
- gains/distributions/franking attached to those recycled investments; and
- deductible-interest allocation from the associated recycled debt.

Joint ownership always means exactly 50/50 in V1.

The selected ownerships drive the headline comparison. The engine also calculates every other ownership case in the scenario matrix (§19).

### 5.6 Investment holding / realisation rule

There is no standalone Buy & Hold / Annual Sell-Rebuy control in V1.

The rules are strategy-defined:

- Invest directly — buy and hold.
- Fixed `$25k/$50k/$100k/$200k` Debt Recycle — buy and hold.
- Stepped Debt Recycle — recycled investments linked to lower standard rungs are sold only when required for a documented carry into a higher planned split and every required holding is strictly more than 12 months old.
- Prioritise offset — holds useful cash in offset; any excess/direct investments are buy and hold.

All realised and embedded projected gains use the same assumed future CGT methodology, but their taxable-income context differs as specified in §15.4: an actual Stepped carry sale uses the entered baseline taxable-income context, while embedded CGT for buy-and-hold wealth reporting assumes employment/baseline labour income is zero at eventual disposal.

### 5.7 Loan-split structures

V1 supports these user-facing strategies:

```text
$25k splits
$50k splits
$100k splits
$200k splits
Stepped
```

For a fixed strategy, the opening loan is partitioned into repeated splits of the selected size plus one final residual split if necessary.

For Stepped, the opening loan is partitioned into at most one standard split of each size:

```text
$25k
$50k
$100k
$200k
$400k
$800k
...
```

plus at most one final residual split.

Do not create duplicate standard Stepped split sizes and do not add artificial `$1` debt.

Internal `ladder` identifiers follow §2.3. User-facing labels are specified in `UI_DESIGN.md` section 3A.

## 6. Common comparison rules

These rules are critical.

### 6.1 Same external cashflow

Every scenario starts with exactly the same:

```text
offset cash available to allocate
```

and receives exactly the same:

```text
monthly excess cash
```

Only the strategy allocation differs. No strategy is permitted to assume a higher opening cash amount or savings rate.

Tax and investment cashflows generated **by the strategy itself** can differ and form part of the scenario outcome.

### 6.2 Same fixed comparison date

All scenarios are measured on the same date.

First derive the baseline scheduled mortgage payoff month count implied by the starting loan balance, mortgage rate and scheduled monthly repayment, ignoring future strategy cash and offset benefits.

Then round the common comparison horizon **up to the first 12-month anniversary of the model start that is on or after that baseline payoff month**:

```text
comparisonMonths = 12 × ceil(baselinePayoffMonths / 12)
comparisonDate = modelStartDate + comparisonMonths
```

If the baseline payoff already lands exactly on a 12-month anniversary, use that date; do not add another year.

This comparison date is calculated once before the scenario comparison and does not change by strategy.

The purpose of the rounding is to keep the projection and annual wealth chart on complete 12-month intervals instead of adding a shorter final chart interval solely because the scheduled mortgage payoff falls between anniversaries.

If any strategy repays the mortgage before the comparison date, that scenario continues running until the same comparison date under the post-payoff investment rules (§6.3). Rounding the horizon up must not change mortgage amortisation before payoff or create mortgage payments after payoff.

`baselinePayoffMonths` counts the monthly repayment boundaries until the scheduled balance reaches zero, with no offset and no strategy cash. A repayment that does not reduce principal in some month stops the calculation with an error.

The annual wealth chart uses the model start and each 12-month anniversary through `comparisonDate`, with no partial-year final point. Its final point reconciles to the terminal scenario result.

### 6.3 What happens after early mortgage repayment

If a scenario repays its mortgage before the fixed comparison date:

```text
former scheduled mortgage repayment
+ monthly excess cash
+ other eligible strategy cashflows
    ↓
direct investment
```

Those post-payoff investments are non-borrowed and therefore use **Direct-investment ownership**, including inside the Debt Recycle scenario.

In the payoff month, the unused part of the final scheduled repayment is invested before that month's investment return (§7 step 10), so it earns that month's return, like the other cash the strategy receives during the month. This applies in every scenario.

This prevents the offset strategy being unfairly truncated at its earlier mortgage payoff date and preserves the ownership distinction between direct and recycled investments.

### 6.4 Opening offset cash is allocated immediately

The user-entered offset amount is the same opening household cash in every scenario, but it must immediately follow the relevant strategy rather than remain unchanged in all scenarios.

```text
Offset
→ fills offset only up to outstanding mortgage principal
→ any excess is invested immediately using Direct-investment ownership

Invest directly
→ invested at model start using Direct-investment ownership

Debt recycle
→ becomes opening recycling-pool cash
→ fixed: recycle each planned fixed split that can be fully funded
→ Stepped: directly recycle each next private planned split in deterministic ladder order while the pool can fully fund it
→ do not create artificial Stepped sale/carry events at model start
→ leave any residual in the recycling pool only when no further permitted direct planned-split recycle can be funded
```

It is not new external cash and must not be counted twice.

The standalone input excludes emergency/protected cash the user does not want allocated. For interest calculations, any residual offset/recycling-pool cash offsets private debt only. This input is distinct from FIRE's `currentOffsetBalance`, which includes the Emergency fund (`MODEL.md` §5.5, §12.2); the standalone calculator has no Emergency fund.

## 7. Monthly simulation order

Use a single consistent monthly ordering across all strategies and the FIRE model's month-boundary conventions.

At model start, allocate opening offset cash according to §6.4 before the first month's normal strategy flow.

The conceptual monthly order is:

1. Start with opening loan, planned split-purpose state, offset/recycling-pool and investment balances.
2. Credit that month's external excess cash to the strategy.
3. For fixed Debt Recycle, recycle the next planned fixed split whenever pool cash can fully fund its remaining private balance.
4. For Stepped Debt Recycle:
   - first follow deterministic ladder order and directly recycle the next private planned split when pool cash can fully fund it; a direct cash-funded action requires no investment sale or holding-age test;
   - do not skip ahead to a larger private split merely because it also fits the pool;
   - if the next progression step requires a binary carry rather than a direct recycle, execute the carry only when every required lower-rung holding is strictly more than 12 months old and actual after-tax sale proceeds plus pool cash can fully fund the target;
   - if age/funding fails, make no sale and leave pool cash waiting;
   - the final residual follows §14.5.
5. Repeat immediately permitted same-boundary DR actions while sufficient pool cash remains, but never create duplicate standard Stepped splits or artificial sale events.
6. For Offset, cap offset cash at the outstanding mortgage principal and invest any excess immediately using Direct-investment ownership.
7. Calculate mortgage interest using post-transaction debt and offset balances.
8. Apply the scheduled mortgage repayment.
9. If P&I has reduced a fully offset loan, release any newly excess offset cash to direct investment rather than leaving offset above the new mortgage balance.
10. Apply investment returns using the shared investment model.
11. Accumulate owner-attributed taxable investment income, franking credits, deductible interest and CGT state.
12. For ordinary investment income and deductible interest, update the standalone owner-level financial-year accumulators and apply the change in progressive YTD tax liability using the shared annual tax engine; actual Stepped sale CGT remains a separate sale-proceeds calculation.
13. Route resulting strategy cash according to the scenario and ownership source (§16). In Debt Recycle, while private debt remains, that cash joins the pool and the planned-split/carry rules of steps 3–5 run again at this month-end boundary; a holding recycled here has the same acquisition month as one recycled at step 3. It earns its first return, and its debt its first interest, in the next month. Once private debt is zero, the cash and any remaining pool are invested directly.
14. Store closing balances.

The strict >12-month test (§14.4) compares calendar months: a holding acquired in month `m` is eligible from month `m + 13`. A holding recycled at the end of month `m` has therefore been held for more than 12 months by the start of month `m + 13`.

When private debt is zero at step 2, that month's excess cash is invested directly; once the whole mortgage is repaid, the former scheduled repayment is invested directly as well (§6.3). As a guard, the fixed and Stepped recycling loops stop the calculation with an error after 100,000 recycling events at one boundary. Supported inputs never reach this limit; it is not a cap on the result.

A Stepped holding is not sold merely because a tax year ends or because it has become old enough. A sale occurs only when that holding is part of the lower-rung set required for a permitted carry and the full carry funding test passes.

For ordinary investment income and deductible interest, the standalone calculator uses the progressive YTD accrual convention in §15.3A. This is an internal long-range modelling convention rather than an attempt to reproduce ATO assessment/payment timing. Actual Stepped CGT continues to be paid from sale proceeds at the sale boundary.

## 8. Mortgage state

At minimum the engine tracks:

```ts
interface DebtState {
  privateDebtNominal: number
  deductibleDebtNominal: number
  offsetNominal: number
}
```

Invariant:

```text
gross mortgage debt
= private debt
+ deductible debt
```

Debt Recycle, and every FIRE mortgage month (`MODEL.md` §12.1), treat a private, deductible or gross debt balance at or below $0.0000001 as zero, so floating-point residue cannot keep a repaid component alive. Offset, Invest directly and the baseline payoff count (§6.2) use exact zero.

The standalone calculator starts with:

```text
deductible debt = 0
private debt = current home-loan balance
```

The FIRE integration can start with non-zero deductible debt (`MODEL.md` §5.5).

---

## 9. Mortgage interest

Let:

```text
r = monthly mortgage interest rate
P = private debt
D = deductible debt
O = eligible offset balance
```

Private interest is based only on private debt after offset:

```text
private interest
= max(P - O, 0) × r
```

Deductible investment interest:

```text
deductible interest
= D × r
```

Total interest:

```text
total interest
= private interest
+ deductible interest
```

In the standalone calculator the offset never reduces the modelled interest on deductible investment debt. FIRE differs: once private debt is fully offset, remaining offset reduces deductible interest (`MODEL.md` §12.1).

---

## 10. Scheduled principal amortisation

All modelled splits are assumed to have:

- the same interest rate; and
- the same contractual maturity date.

This allows the engine to avoid modelling lender-specific repayment schedules for every physical split. For the planned splits of §14, each month's private principal paid is shared across the currently private splits, and the deductible principal paid across the currently deductible splits, in proportion to their remaining balances. A Stepped holding's linked deductible principal is its split's remaining balance.

Conceptually:

1. calculate the scheduled principal reduction that would occur without an offset;
2. allocate that baseline principal reduction proportionally across private and deductible debt; and
3. apply any additional principal reduction created by offset interest savings to private debt. (In FIRE, a saving on deductible debt accelerates deductible principal instead; `MODEL.md` §12.1.)

This means:

- deductible P&I debt genuinely amortises;
- the model does not hold deductible principal artificially constant;
- offset benefits accelerate repayment of private debt; and
- no mixed-purpose-account repayment fiction is required.

All balances are floored at zero.

The final repayment is reduced to the amount that clears the remaining principal plus that month's interest, so no balance goes negative. The standalone mortgage has no annual fees and no Emergency fund (§6.4): the engine takes the shared mortgage input type, sets the Emergency fund to zero and leaves fees out of strategy cashflows, and the input mapping sets both to zero.

`MODEL.md` §12.1 gives the formulas, which `src/model/debt.ts` implements once for both calculators.

---

## 11. Strategy A — Offset

The Offset strategy keeps cash in offset only up to the outstanding principal, the most that can reduce mortgage interest. The cap applies at any interest rate, including zero.

Define:

```text
useful offset cap = outstanding gross mortgage principal
```

At model start:

```text
offset cash available to allocate
    ↓
fill offset up to useful offset cap
    ↓
any excess → direct investment using Direct-investment ownership
```

Each month:

```text
monthly excess cash
+ eligible strategy cash
    ↓
fill any remaining useful offset capacity
    ↓
any excess → direct investment using Direct-investment ownership
```

The offset reduces interest on private debt. The scheduled repayment remains unchanged, so lower interest causes faster principal reduction.

If the loan is fully offset before it is legally repaid, direct investing starts immediately. The model must not keep accumulating economically useless offset cash above the outstanding principal.

When scheduled P&I reduces a fully offset loan, the lower principal also lowers the useful offset cap. Any offset cash newly above that cap is released to direct investment using Direct-investment ownership.

When the mortgage reaches zero before the comparison date:

```text
all remaining offset cash
+ unused part of the final scheduled repayment, if any
+ later former scheduled mortgage repayments
+ monthly excess cash
+ subsequent strategy cash
    ↓
direct investment using Direct-investment ownership
```

The scenario continues to the common comparison date.

---

## 12. Strategy B — Invest directly

At model start:

```text
offset cash available to allocate
    ↓
non-super investment using Direct-investment ownership
```

Each month before mortgage payoff:

```text
monthly excess cash
    ↓
non-super investment using Direct-investment ownership
```

The mortgage continues under its normal scheduled repayment. No new deductible mortgage debt is created.

Investment income, franking and capital gains are taxed using Direct-investment ownership and the existing tax engine.

When the mortgage reaches zero, any unused part of the final scheduled repayment and all later former scheduled repayments are also invested using Direct-investment ownership.

---

## 13. Strategy C — Debt recycle

### 13.1 Opening and ongoing recycling pool

At model start:

```text
offset cash available to allocate
    ↓
recycling pool / offset
```

Opening pool cash is applied under §6.4: fixed strategies under §14.2, Stepped under §14.6. Monthly Stepped progression, including the `$25k` binary carry and its >12-month and funding tests, is defined in §14.4, and the final residual split in §14.5.

Eligible future external excess cash and strategy-generated cash (§16) enter the same recycling pool.

Residual cash reduces private mortgage interest while waiting. It is distinct from protected cash, which is excluded from the standalone input.

### 13.2 Ordinary recycling event

For a fixed strategy, when:

```text
recycling pool >= target tranche
```

and sufficient private debt remains:

1. withdraw the tranche amount from the recycling pool;
2. pay the same amount against private debt;
3. redraw/borrow the same amount into a separate investment-purpose split;
4. invest the redrawn amount using Debt-recycled investment ownership.

Accounting identity:

```text
private debt      - X
deductible debt   + X
offset/cash       - X
recycled investment + X
gross debt        unchanged
```

The transaction converts debt character; it does not create additional gross mortgage debt.

### 13.3 Final partial / residual split

For fixed strategies, the opening loan structure contains one final residual split when the loan is not an exact multiple of the selected fixed split size. That planned residual recycles when its remaining private balance can be fully funded.

For Stepped, the final residual split, when there is one, is defined when the opening loan structure is built under §14.3. It is not another standard binary rung. It recycles only when its remaining private balance can be fully funded under §14.5 and can require more than `$25k` of fresh pool cash.

Neither strategy creates artificial debt merely to avoid a final residual.

### 13.4 After all private debt is recycled

Once:

```text
private debt = 0
```

there is no further debt to recycle. Any recycling-pool cash left at that same point is immediately treated as non-borrowed investable cash rather than being stranded in offset.

That residual cash and all subsequent non-borrowed investable cash use **Direct-investment ownership**. Existing recycled holdings remain attributed to Debt-recycled investment ownership and deductible debt continues to amortise under the normal P&I model.

---

## 14. Loan-split strategies

This section is the home of the fixed and Stepped loan-split rules. Their tests are §26.9, §26.10 and §26.17. The matching invariants are 80–89 in `MODEL.md` §22. User-facing names and helper copy are in `UI_DESIGN.md` §3A (Loan split strategy, Compare loan split strategies).

### 14.1 Structural split count

The operational lender-complexity metric is:

```text
loanSplitsRequired
```

It means:

> the number of modelled physical/purpose-specific loan splits implied by the selected strategy for the opening home-loan balance.

It is determined from the opening loan structure and does not change through the simulation.

It is **not**:

```text
maximum simultaneously deductible splits
current recycled holdings
recycling-event count
number of consolidation sales
```

Actual lender limits, minimum split sizes, fees, account setup/closure rules and administration remain outside the model.

### 14.2 Fixed split strategies — Buy & Hold

For opening loan `L` and selected fixed split size `F`, construct:

```text
floor(L / F) splits of size F
+
one final residual split if L mod F > 0
```

Therefore:

```text
loanSplitsRequired = ceil(L / F)
```

Examples:

```text
$460k / $50k
→ 9 × $50k + $10k final
→ 10 splits required

$900k / $200k
→ 4 × $200k + $100k final
→ 5 splits required
```

Whenever pool cash can fully fund the next unrecycled fixed split balance, recycle that planned split.

Fixed strategies do not voluntarily sell completed recycled investments to accelerate another split.

### 14.3 Stepped planned split structure

The user-facing name is **Stepped**.

The standard rung sizes are:

```text
$25k
$50k
$100k
$200k
$400k
$800k
...
```

There is at most one planned physical/modelled split of each standard size.

There is no repeated set of duplicate `$25k` or `$50k` lender splits.

Internal code identifiers named `ladder` implement this contract and are not shown to users.

#### Exact loan-balance partition

Let:

```text
R = opening loan balance still unallocated
S = current standard rung, initially $25k
planned = []
```

Repeat:

1. If `R <= S`, append `R` as the final split and stop. When `R` equals `S`, that final split is the standard rung `S` (it can be a carry target), not a residual split.
2. Let `remainderAfterS = R - S`.
3. If `remainderAfterS` equals a standard split size already in `planned`, or equals `S`, do not append `S`; append the full current `R` as the final residual split and stop.
4. Otherwise append `S`, set `R = remainderAfterS`, double `S`, and continue.

Do not add `$1` or any other artificial loan amount.

Required structures:

```text
$200k → $25k + $50k + $125k final
$400k → $25k + $50k + $100k + $225k final
$423k → $25k + $50k + $100k + $200k + $48k final
$900k → $25k + $50k + $100k + $200k + $400k + $125k final
$929k → $25k + $50k + $100k + $200k + $400k + $154k final
```

The final residual can be non-standard and smaller than an earlier rung.

For Stepped:

```text
loanSplitsRequired = planned.length
```

### 14.4 Stepped normal progression — $25k binary carry

At every supported Stepped boundary, direct cash-funded actions follow deterministic ladder order.

If the next private planned split can be fully funded from pool cash, recycle it directly without selling investments and without applying the >12-month rule. Do not skip ahead to a larger split merely because it also fits the pool.

Example where the planned standard structure contains `$25k,$50k,$100k,...`:

```text
pool = $75k
→ directly recycle $25k
→ directly recycle $50k
```

After immediately permitted direct cash-funded actions, the Stepped strategy normally progresses with another:

```text
$25k
```

of fresh recycling cash.

Ignoring investment gain/loss and tax solely to illustrate the debt-purpose pattern:

```text
total normal recycled increments    deductible standard rungs

$25k                                $25k
$50k                                $50k
$75k                                $50k + $25k
$100k                               $100k
$125k                               $100k + $25k
$150k                               $100k + $50k
$175k                               $100k + $50k + $25k
$200k                               $200k
```

This is a binary-counter-like carry over the **existing planned loan splits**.

The physical split structure does not change. A standard split can move between private and deductible purpose over time, but there is still only one physical split of that size.

#### Directly recycling the $25k rung

If the planned `$25k` split is currently private and pool cash can fully fund it:

```text
private debt       -= target
deductible debt    += target
pool               -= target
new DR investment  += target
```

No sale is required.

#### Carry into a higher rung

If the `$25k` split is already deductible, another normal `$25k` increment requires a carry.

Find the first higher planned **standard** rung that is private. Every lower standard rung beneath it required by the binary carry will be deductible.

Example:

```text
deductible:
$50k + $25k

new pool cash:
$25k

target planned split:
$100k
```

The carry requires selling the recycled investments linked to `$50k` and `$25k`, returning their linked deductible principal to private character, and recycling the existing `$100k` split.

No duplicate `$25k` or `$50k` split is created.

#### Strict >12-month eligibility

Every lower-rung holding required by the carry must have been invested for **more than 12 months**.

If any required holding is not eligible:

```text
no sale
no duplicate split
no debt reclassification
pool cash waits
```

The model must not create a second `$25k` split merely because another `$25k` of fresh cash is available.

#### Funding test

Before selling, establish:

```text
pool
+ actual after-tax proceeds from all required lower-rung holdings
>= amount required to recycle the target planned split
```

If not:

```text
no sale
no realised CGT
no debt reclassification
pool cash waits
```

Do not select arbitrary parcels or a tax-optimal subset. The carry set is dictated by the occupied lower standard rungs.

#### Carry accounting

Let:

```text
L = sum remaining linked deductible principal of sold lower rungs
P = private debt before reclassification
T = amount recycled into the target planned split
```

Then:

```text
private after sold linked debt returns to private = P + L
private after establishing target                 = P + L - T
deductible debt net change                        = T - L
gross mortgage debt                               = unchanged
```

User-facing newly recycled private debt for that event is:

```text
T - L
```

not `T`.

`T` is the target split's remaining private balance, which scheduled P&I can have reduced below its opening size. Under the ideal principal-only illustration `T - L` is the next `$25k` increment; scheduled P&I and investment returns make the actual amount differ. The funding test uses actual after-tax proceeds, and any proceeds and pool cash left after the target is recycled stay in the pool.

Realised CGT is paid once from sale proceeds, using the actual-sale tax context in §15.4.

The >12-month condition does not invoke the historical individual 50% CGT discount.

### 14.5 Final residual split

The final residual split, when there is one, is not another standard binary rung.

The final residual split is next in ladder order only once every standard rung is deductible. It is then recycled directly from pool cash when the pool can fully fund its remaining private balance. It is never a carry target, so no lower-rung holding is sold to fund it; until the pool is large enough, pool cash waits.

Do not create a duplicate standard split to avoid waiting.

Because the final residual exists to keep the physical split structure exact and unique without artificial `$1` debt, the terminal step can require more than `$25k` of fresh pool cash.

This is an intentional edge-case exception to the normal `$25k` cadence.

### 14.6 Opening cash

Opening allocatable cash follows the same deterministic Stepped ladder order across currently private planned splits.

Do not manufacture a sale/CGT event at model start merely to mimic later carries.

If opening allocatable cash equals the full opening loan balance, recycle the entire planned structure immediately.

For a `$900k` Stepped loan:

```text
planned structure:
$25k + $50k + $100k + $200k + $400k + $125k final

loanSplitsRequired = 6
```

With `$900k` opening allocatable cash, all six planned splits become deductible immediately.

Absent fees/sales and with identical ownership, all fixed and Stepped approaches must still have the same wealth path when the full loan is recycled immediately.

### 14.7 Split-strategy outputs

For each DR strategy expose:

- projected after-tax strategy wealth; and
- **loan splits required**.

For fixed strategies:

```text
loanSplitsRequired = ceil(openingLoan / fixedSplitSize)
```

For Stepped:

```text
loanSplitsRequired = number of planned Stepped splits
```

This comparison is intended to show:

```text
recycling frequency / projected wealth
versus
physical lender split complexity
```

Do not use generic recycling-event count or maximum simultaneously deductible split count as a substitute.

Internal diagnostics also keep recycling and carry events, sale dates, active deductible rungs and other state needed to validate mechanics.

## 15. Investment ownership, realisation and tax

### 15.1 Aggregate buy-and-hold state

Ordinary direct investments and fixed-split recycled investments use aggregate per-owner state sufficient for projected future CGT:

```ts
interface AggregateInvestmentState {
  marketValueNominal: number
  aggregateCostBaseNominal: number
}
```

New contributions increase market value and future cost base. Capital growth increases market value but not cost base. Joint 50/50 ownership uses equal person-attributed amounts.

These holdings are buy-and-hold during the projection. At the fixed comparison date, embedded projected gains receive the project's assumed future CGT treatment so the headline remains comparable on an after-tax basis.

### 15.2 Operational Stepped holdings

Stepped has a fixed planned loan-split structure plus a small operational set of recycled investments linked to whichever planned splits are currently deductible.

Conceptually:

```ts
interface LadderHoldingState { // internal name
  splitId: string
  splitNominal: number
  acquisitionMonth: YearMonth
  marketValueNominal: number
  aggregateCostBaseNominal: number
  linkedDeductiblePrincipalNominal: number
  ownership: InvestmentOwnership
}
```

This state is permitted only to support:

- strict >12-month carry-sale eligibility;
- linked-deductible-principal accounting;
- deterministic binary carries between planned standard rungs;
- final residual handling.

When private debt reaches zero, every remaining Stepped holding moves to the aggregate buy-and-hold state of §15.1 under Debt-recycled investment ownership. No further carry is possible then, and the move does not change `loanSplitsRequired`.

It is not a general tax-lot system and must not introduce discretionary parcel optimisation.

A successful standard-rung carry:

- sells every lower-rung recycled holding required by the carry;
- occurs only when all such holdings are more than 12 months old;
- occurs only when their after-tax proceeds plus pool cash can fully recycle the higher planned split;
- pays realised tax from strategy proceeds (§15.4);
- returns sold holdings' remaining linked deductible principal to private/NDD character before the higher split is recycled; and
- creates one replacement recycled investment linked to that existing higher planned loan split.

The underlying planned lender split structure does not change during a carry.

Do not apply the historical individual 50% CGT discount.

### 15.3 Ownership allocation

Direct-investment ownership applies to non-borrowed holdings and their:

- contributions;
- taxable distributions;
- franking credits;
- realised gains, where any direct sale is ever introduced later; and
- terminal embedded projected gains.

Debt-recycled investment ownership applies to recycled holdings and their:

- recycled contributions;
- taxable distributions;
- franking credits;
- Stepped consolidation gains;
- terminal embedded projected gains; and
- deductible-interest allocation.

For Joint:

```text
Person A = 50%
Person B = 50%
```

The calculator does not validate who is legally a borrower, who owns the security property, how a lender documents the split, whether funds passed through contaminating accounts, or whether an actual interest deduction is supportable.

### 15.3A Progressive ordinary investment tax and deductible-interest benefit

The standalone calculator must use the shared progressive annual tax engine for ordinary investment income and deductible-interest effects. It must not apply one balance-independent marginal investment-tax rate (the `MODEL.md` §7.9.2 approximation) to every dollar of distributions. This applies only to the standalone calculator; FIRE keeps its own treatment in `MODEL.md` §7.9 and §7.10.

For each owner and financial year, maintain internal cumulative:

```text
grossed-up taxable investment income
franking credits
deductible interest
```

These are internal projection accumulators only; no user-facing YTD tax fields are required. The person's entered annual taxable income is the baseline non-investment income context for each financial year. The standalone form does not split that amount into labour and other income, so the whole baseline is also treated as net labour income for WATO (`MODEL.md` §7.5). For a partial first or final financial year, only the investment income, franking and deductible interest of the modelled months enter the accumulators; no pre-projection activity is invented.

For owner `p`, after each month's investment income and deductible interest have been accumulated:

```text
baselineTax_p =
  supportedAnnualTax(baselineTaxableIncome_p)

taxWithInvestmentIncome_p =
  supportedAnnualTax(
    baselineTaxableIncome_p
    + grossedUpInvestmentIncomeYtd_p
  )

investmentIncomeTaxYtd_p =
  taxWithInvestmentIncome_p
  - baselineTax_p
  - frankingCreditsYtd_p

taxWithIncomeAndDeduction_p =
  supportedAnnualTax(
    baselineTaxableIncome_p
    + grossedUpInvestmentIncomeYtd_p
    - deductibleInterestYtd_p
  )

deductibleInterestTaxBenefitYtd_p =
  taxWithInvestmentIncome_p
  - taxWithIncomeAndDeduction_p

netOrdinaryStrategyTaxYtd_p =
  investmentIncomeTaxYtd_p
  - deductibleInterestTaxBenefitYtd_p
```

`supportedAnnualTax` is the shared resident tax engine with its supported offsets and Medicare levy, through the same progressive helper the FIRE retirement simulation uses (`MODEL.md` §7.9.6). Taxable-income floors and other tax-engine details follow that shared implementation rather than being recreated in Debt Recycling code. `investmentIncomeTaxYtd_p` can be negative where refundable franking credits exceed the incremental tax on investment income; a valid refund is not clamped to zero.

The month's cash tax effect is the change in the cumulative YTD amount since the previous modelled month in the same financial year:

```text
monthlyNetOrdinaryStrategyTax_p =
  netOrdinaryStrategyTaxYtd_p
  - priorNetOrdinaryStrategyTaxYtd_p
```

A positive amount is tax paid from strategy cash; a negative amount is a refund or benefit added to strategy cash. The accumulators reset at the Australian financial-year boundary. This is a smooth accrual convention for long-range modelling, not a prediction of ATO assessment or payment dates.

This must allow sufficiently large investment income to move an owner through supported progressive tax and Medicare thresholds. It also ensures the model captures the interaction between investment income and the value of the interest deduction instead of calculating both from unrelated fixed marginal rates.

For reporting, retain separate cumulative:

- tax/refund attributable to ordinary investment income and franking; and
- estimated tax benefit attributable to deductible interest.

Their monthly amounts are the changes in the corresponding cumulative YTD values, and they reconcile exactly to the net ordinary strategy-tax cashflow. The deduction benefit is never calculated separately from a fixed marginal rate.

For Joint 50/50 ownership, investment income, franking credits and deductible interest are attributed to each owner before tax is calculated, and the resulting household cash effects are summed.

Actual Stepped consolidation gains are excluded from this ordinary accumulator and remain governed by §15.4.

The investment-distribution model remains intentionally generic. The user supplies **Income share of investment return** and **Franking credits relative to distributions** (the FIRE labels, roadmap D33 (21)). V1 does not separately model foreign-income tax offsets, fund-distributed capital gains, or AMIT tax-statement cost-base adjustments. These omissions are accepted simplifications, not additional hidden inputs, and are not approximated as extra tax credits or parcel events. Because ownership results can be sensitive to the income/franking assumptions, the calculator must not present the selected owner as universally tax-optimal for a specific ETF or fund.

### 15.4 CGT tax context: actual Stepped sales vs embedded buy-and-hold liability

The standalone calculator must not assume that today's employment income continues when a buy-and-hold investment is eventually realised for the purpose of reporting embedded CGT.

Use two distinct tax contexts.

#### Actual Stepped sale during the projection

A conditional Stepped consolidation sale is an actual modelled disposal during the accumulation projection.

For that sale:

```text
entered baseline taxable income
+
modelled realised gain
→ project's assumed future CGT methodology
```

The resulting tax is paid from the sale proceeds and therefore reduces actual strategy capital.

#### Embedded CGT for buy-and-hold reporting

For Direct Invest, Offset-mode direct investments, fixed DR holdings, unsold Stepped holdings, and any other unrealised buy-and-hold state, embedded CGT is a reporting assumption about eventual disposal, not a prediction that today's income continues:

```text
employment / baseline labour income = $0
+
modelled taxable capital gain
→ project's assumed future CGT methodology
```

Use this retirement-disposal context whenever embedded CGT is calculated for:

- the fixed comparison-date after-tax wealth result; and
- intermediate after-tax wealth snapshots used by the wealth-over-time chart.

The projected gain itself remains taxable. Setting baseline income to zero does not make terminal CGT zero.

In both contexts the gain is taxed progressively on top of the context income: the tax on the gain is the shared annual tax on context income plus the gain, less the tax on context income alone. This is the progressive treatment FIRE uses for opening-gain sales (`MODEL.md` §7.9.4A). Both contexts apply the future-CGT rules in `MODEL.md` §7.9.4, including the modelled 30% minimum income-tax component and the supported Medicare treatment. The historical 50% discount is not applied.

Embedded CGT is a **memo liability only**. Calculating it must not:

- reduce gross market value;
- change the next month's investment-return or distribution base;
- reset aggregate cost base;
- create or remove strategy cash; or
- realise a gain.

For Joint 50/50 ownership, split the unrealised gain 50/50 and calculate each person's income tax on their share under the same zero-employment-income disposal context; Medicare uses household income.

Both contexts tax the household in one calculation, so in a couple one person's gain can raise the other's Medicare levy. Embedded CGT includes that increase. For a Stepped carry, the tax of a person with no gain in the carry is paid from the carry's proceeds, shared across the sold holdings in proportion to their gain (§16, Q21). Each person's own tax is shared across their sold holdings in proportion to their gain.

Do not add a user input for retirement income or future sale income in V1.

## 16. Strategy-generated cashflows

To keep scenarios economically comparable, investment and tax cashflows generated by a strategy remain inside that strategy.

Examples include:

- cash distributions;
- tax payable on investment income;
- franking-credit effects;
- tax savings attributable to deductible interest;
- after-tax Stepped sale proceeds; and
- post-payoff freed mortgage repayments.

Use the shared investment/tax engine to determine these cashflows.

Conceptually:

### Offset

Strategy cash fills the offset up to the useful offset cap and the rest is invested directly, as §11 defines.

### Direct investment

```text
strategy cash
→ direct investment using Direct-investment ownership
```

After-tax distributions from direct holdings, in any strategy, are reinvested in those direct holdings. When one owner holds both direct and recycled holdings in Debt Recycle, that owner's monthly investment-income tax change (§15.3A) is split between them in proportion to that month's grossed-up income from each. In the Offset strategy direct holdings exist only once the offset is full, so this is the same as the §11 rule.

### Debt recycling

```text
while private debt remains:
  eligible strategy cash → recycling pool

recycled borrowing → recycled investment using DR ownership

once private debt = 0:
  non-borrowed strategy cash → direct investment using Direct-investment ownership
```

Eligible strategy cash in Debt Recycle is the after-tax distributions from recycled holdings plus the deductible-interest tax benefit (§15.3A). It joins the pool at the month-end boundary in §7 step 13.

This allows deductible-interest tax benefits and investment cashflows to accelerate future recycling without adding external household cash.

A Stepped consolidation sale is not an external cash contribution. Its after-tax proceeds remain within the strategy and are governed by the Stepped consolidation rule.

### Tax on a person with no holding, and negative strategy cash

In a couple, one owner's investment income can change the other person's tax, for example through the family Medicare levy threshold (`MODEL.md` §7.6). Each person's monthly tax change (`DEBT_RECYCLING.md` §15.3A) is paid from, or added to, that person's own holdings in the strategy. When the person has no holding there, it is paid from the household strategy cash of the same month: in Offset and Invest directly, from the direct holdings, in proportion to each owner's market value; in Debt recycle, from the eligible strategy cash above.

When a month's eligible strategy cash in Debt recycle is negative, it is taken from recycling-pool cash first. Any remainder reduces the strategy's holdings as a capital withdrawal: market value and aggregate cost base fall by the same amount, no gain is realised and debt character does not change. The withdrawal comes from direct holdings first, then from debt-recycled holdings (aggregate and Stepped) in proportion to their market value. Within each, owners share it in proportion to their market value. Offset and Invest directly already treat tax above a holding's distributions the same way.

## 17. Primary comparison metric

Do **not** use raw portfolio value as the headline and do not describe the result as total household net worth.

The primary comparison metric is `afterTaxStrategyWealthReal`:

> **Projected after-tax strategy wealth at the fixed comparison date**

Conceptually:

```text
after-tax strategy wealth
=
  cash / offset (in Debt Recycle, the recycling pool)
+ investment market value
- remaining mortgage debt
- estimated tax liability embedded in investments
```

The house value is excluded because it is common to all strategies.

Use the project's assumed future CGT methodology consistently, with the tax-context distinction in §15.4. Fixed/direct buy-and-hold holdings include terminal embedded projected CGT using the zero-employment-income eventual-disposal context. A Ladder holding actually sold during consolidation uses the entered baseline taxable-income context and pays its modelled realised tax from strategy proceeds. Any holding still unrealised at the comparison date uses the embedded-CGT retirement-disposal context.

### 17.1 Display units

The standalone UI shows no nominal values, except the yearly CSV export, which is in future dollars with a today's-dollar factor (§21.3). Primary results are shown in **today's dollars**, converted with the same as-of-date convention as the FIRE model (`MODEL.md` §4.4).

---

## 18. Headline result

The headline result is the projected after-tax strategy wealth of the three selected scenarios at the comparison date, in today's dollars:

- **Prioritise offset** (the Offset strategy);
- **Invest directly**, with its signed difference from the matched Offset;
- **Debt recycle**, with its signed difference from the matched Offset.

Every value shown is identified with the configuration that produced it: the Direct-investment owner, and for Debt recycle also the debt-recycled investment owner and the loan-split strategy. A value is never shown without its configuration. The highest of the three selected scenarios is marked **Highest estimate**; hidden ownership or loan-split configurations never decide it, and ties within $0.005 are all marked. The marker describes a result and is not a recommendation (`MODEL.md` §2.7, §26): the marked card has the accent border and top bar (`UI_DESIGN.md` §3A; roadmap D32 (1)), the badge's words are the non-colour cue, it never uses "best", "winner", "recommended" or "optimal", and the cards are followed by one caveat sentence saying that which strategy is highest depends on the assumptions and isn't a recommendation. The cards keep a fixed order and are never reordered. The loan-split comparison (`DEBT_RECYCLING.md` §21.2) never marks its highest row.

`UI_DESIGN.md` §3A defines the layout, labels and wording.

---

## 19. Scenario matrix

There is no realisation-strategy dimension in the standalone matrix.

For a couple, Direct Invest runs:

```text
3 ownership cases
```

Debt Recycle runs:

```text
3 Direct-investment ownership cases
× 3 Debt-recycled investment ownership cases
× 5 DR approaches
= 45 couple DR cases
```

where DR approaches are:

```text
$25k fixed
$50k fixed
$100k fixed
$200k fixed
Stepped
```

For a single person, only the single valid owner is run, producing 1 Direct Invest case and 5 Debt Recycle cases.

Direct-investment ownership and Debt-recycled investment ownership remain independent. A selected Debt Recycle scenario must therefore also carry the selected Direct-investment ownership because non-borrowed investments within that DR path use it.

Matched comparisons must use the same relevant ownership assumptions:

- Direct vs Offset — Direct-investment ownership;
- DR vs Offset — Direct-investment ownership for non-borrowed Offset/post-payoff investments and DR ownership only where recycled holdings exist in the DR scenario;
- DR vs Direct — same Direct-investment ownership, with the selected DR ownership added only to recycled holdings.

The matrix (`src/model/debtRecyclingScenarioMatrix.ts`) also returns, for each family, the highest case and its differences from the highest cases of the other families. Those cross-family differences can compare different Direct-investment owners, so they are diagnostics only; the UI uses the matched differences of the selected scenarios.

The standalone UI shows the selected scenarios and the five-approach comparison for the selected owners. It shows no ownership-sensitivity matrix: users change the owner controls instead (`UI_DESIGN.md` §3A).

---

## 20. Breakeven investment return

Breakeven is an engine sensitivity metric. The standalone UI does not show it (`UI_DESIGN.md` §3A). Solver convergence alone does not show that a breakeven is correct.

Definition:

> **Investment return at which a specified investment strategy and its matched Offset comparator produce the same projected after-tax strategy wealth.**

For V1:

- preserve the configured income-versus-growth proportions;
- vary total expected return;
- rerun both the specified strategy and matched Offset at each trial;
- keep Direct ownership, DR ownership and DR approach fixed throughout the search; and
- solve only when a valid bracket/sign change and supported monotonicity check exist.

Solver contract (`src/model/debtRecyclingBreakeven.ts`): the default bracket is −20% to +20% nominal annual return; the wealth tolerance is $0.01 real; bisection runs until the residual is within the wealth tolerance, for at most 100 iterations (enough to exhaust floating-point precision on the bracket). Before bisecting, the solver evaluates the wealth difference at five evenly spaced returns across the bracket. The result is one of:

- `found` — a return, with its iteration count and real wealth residual, where the residual is within the wealth tolerance;
- `no_crossing` — the wealth differences at both ends of the bracket have the same sign;
- `non_monotonic` — the sampled differences reverse direction by more than the wealth tolerance.

The checks run in this order: all five samples (any non-finite sample is an error), then monotonicity, then an endpoint within the wealth tolerance (`found` at that endpoint), then the sign check, then bisection. If bisection reaches the iteration limit, or can no longer narrow the interval, without the residual within the wealth tolerance, the result is `non_monotonic`: the crossing is a step change, not a root. A smooth crossing always reaches the wealth tolerance first.

Invalid bounds or a non-finite wealth difference are errors.

The Stepped strategy's conditional sale timing creates step changes. Where the supported interval is materially non-monotonic, the solver returns `non_monotonic` rather than a misleading single root.

The test suite must validate representative breakeven outputs against a hand-worked economic decomposition of:

```text
gross deductible interest
- modelled tax benefit
= net borrowing cost

investment return
- investment tax / CGT
+ franking
= net investment benefit
```

A surprisingly low breakeven must be explainable from that trace; solver convergence alone is not sufficient validation.

---

## 21. Results to expose

### 21.1 Primary

The primary results are:

- common comparison date;
- selected Prioritise offset projected after-tax wealth;
- selected Invest directly projected after-tax wealth and signed difference vs Prioritise offset;
- selected Debt recycle projected after-tax wealth and signed difference vs Prioritise offset;
- selected Direct ownership where relevant;
- selected DR ownership where relevant;
- selected loan-split strategy;
- today's-dollar basis.

The marked highest result, **Highest estimate**, is the highest of these three selected scenarios (§18), shown with the accent border and top bar and followed by the caveat in `UI_DESIGN.md` §3A.

### 21.2 Loan-split strategy comparison

For:

```text
$25k fixed
$50k fixed
$100k fixed
$200k fixed
Stepped
```

the model exposes at least:

- projected after-tax strategy wealth; and
- loan splits required.

This comparison exists to expose the trade-off between recycling smaller amounts sooner and the practical number of lender splits implied by the strategy.

The UI marks the selected strategy. Generic recycling-event counts are not shown.

### 21.3 Detail on demand

The selected Debt recycle details are:

- gross projected investment balance (`investmentMarketValueReal`);
- total newly recycled private debt (`totalRecycledReal`);
- total deductible interest (`cumulativeDeductibleInterestReal`);
- total modelled deductible-interest tax benefit (`cumulativeDeductibleInterestTaxBenefitReal`);
- estimated embedded CGT (`terminalEmbeddedCgtTaxReal`); and
- loan splits required (`loanSplitsRequired`).

Stepped sale counts and dates are engine event diagnostics and are not shown.

Do not show a structurally zero mortgage balance in this detail list merely because the baseline scheduled mortgage payoff occurs on or before the fixed comparison date. The **Year by year** table below does show a zero mortgage after payoff.

The result type (`src/types/debtRecycling.ts`) also returns diagnostics (payoff dates, nominal values, debt components, tax and income totals, split and event records, wealth snapshots). They are not shown with the prominence of the outcomes above.

**Year by year.** For each strategy shown (the selected Prioritise offset, Invest directly and Debt recycle), the engine returns one row per 12-month period from the model start to `comparisonDate`, on the same anniversaries as the wealth chart (§6.2). There is no partial row, and the rows deliberately follow model-start anniversaries, not financial years as FIRE's do (`MODEL.md` §17.2), so that each row matches a chart point. `periodEnd` is the anniversary as in the wealth snapshot (the first day after the period's last simulated month); the UI labels the row by the month before it.

Each row gives, at `periodEnd`: cash in offset (the recycling pool for Debt recycle), investment market value, embedded CGT, mortgage debt (for Prioritise offset and Invest directly, all of it is private debt) and after-tax wealth (§17). Opening wealth is taken after the §6.4 opening allocation, which is in no row's flows; at the model start it is `currentOffsetBalance − currentPrincipalBalance` for every strategy, because embedded CGT is 0 at cost.

The period's flows, each a sum over the period's months:

- `cashPutIn`: scheduled mortgage repayments (excluding fees) plus external excess cash, `12 × (monthlyExcessCash + scheduledMonthlyRepayment)`. The §6.3 payoff-month remainder is part of it;
- `investmentReturnBeforeTax`: cash investment income plus capital growth, excluding franking credits;
- `investmentIncomeTax`: tax on grossed-up investment income less franking credits, as settled (§15.3A); it can be negative;
- `deductibleInterestTaxBenefit` (§15.3A);
- `interestCharged`: all mortgage interest;
- `realisedCgt`: the CGT on Stepped carry sales (§14.4). A row with realised CGT shows that a sale happened in that year; that is intended, though sale counts and dates are still not shown;
- `changeInEmbeddedCgt`: opening embedded CGT less closing embedded CGT (opening is the previous row's closing; 0 for the first row).

Shown for context and not part of the identity: `investmentPurchases` (the period's change in `totalInvestmentContributionsNominal`: cash contributions, offset releases, recycles and the full Stepped carry rebuy, not netted against sale proceeds; it excludes reinvested after-tax distributions, except Debt recycle's strategy cash invested directly once private debt is zero, §13 step 13), `deductibleInterest` (the deductible part of `interestCharged`) and `frankingCredits`. The standalone mortgage has no fees (§10), so there is no fee line.

Each flow is returned signed by its effect on wealth: positive increases wealth. So `interestCharged`, `realisedCgt` are negative or 0, `investmentIncomeTax` is negative when tax is payable and positive when franking exceeds it, and `changeInEmbeddedCgt` is minus the increase in embedded CGT. For every row, in nominal dollars and within $0.01:

```text
closingAfterTaxWealth - openingAfterTaxWealth
  = cashPutIn
  + investmentReturnBeforeTax
  + investmentIncomeTax
  + deductibleInterestTaxBenefit
  + interestCharged
  + realisedCgt
  + changeInEmbeddedCgt
```

The last row's closing wealth equals the terminal `afterTaxStrategyWealth`. A failure of the identity is an engine defect, not a reason to change the line list.

Today's dollars: the engine accumulates each flow twice, nominal and real, converting each month's amount at that projection month (`MODEL.md` §4.4, as `cumulativeDeductibleInterestReal` already does), and records real closing balances at each anniversary. `changeInEmbeddedCgt` is the same difference of the real embedded CGT balances. The row's `inflationAdjustment = (closingAfterTaxWealthReal − openingAfterTaxWealthReal) − (the real right-hand side)`, so each row adds up within $0.01 on both bases, and it is 0 in nominal dollars.

**Government values and version.** The result carries `modelVersion` (`MODEL.md` §18.1), `asOfDate`, and a `ruleSetSummary` for tax and Medicare in the same shape as FIRE's (`MODEL.md` §18), covering every version the engine resolves, including those used for embedded CGT at each anniversary. It also carries `ruleCurrency: RuleCurrency`, from the same `assessRuleCurrency(asOfDate)` and `RULE_REFRESH` as FIRE (`MODEL.md` §20, Rule refresh), so both calculators show the same rule date and become overdue on the same day. This result has no warnings list, so there is no `RULES_REFRESH_OVERDUE` code here; the UI reads `ruleCurrency.overdue`.

**Assumptions shown.** Every assumption the comparison applies is listed with its value in **Assumptions and limitations**, including the fixed ones that can't be changed in the calculator: investments still held at the comparison date are taxed as if sold after employment income has stopped (§15.4); the loan-split sizes ($25k, $50k, $100k and $200k fixed splits, and Stepped rungs of $25k, $50k, $100k, $200k, $400k and so on, §14); all splits share one interest rate and one maturity date (§10); no lender, split, brokerage, refinance or account fees (§2.4, §10); no borrowing other than the recycled home loan (§2.4); each person's baseline taxable income is the same every year and is treated wholly as labour income for WATO (§5.3, §15.3A); the same return, income share, franking and interest rate every month; and the comparison date (§6.2). The list is shown in `UI_DESIGN.md` §3A. A new fixed assumption is not added without listing it there (`MODEL.md` §2.7).

**Export.** The calculator exports the selected strategies' yearly rows as a CSV in future dollars, and a JSON scenario summary (`UI_DESIGN.md` §3A). The CSV's today's-dollar factor is the one at `periodEnd`; it converts the closing balances, while today's-dollar flows are converted month by month and so are not exactly the future flows times that factor. Both files are made in the browser (`MODEL.md` §25).


### 21.4 Economics validation before freeze

The test suite must include at least one large-loan, long-horizon trace that reconciles the result by year or at selected checkpoints, explaining both the absolute Debt Recycle advantage and material differences between loan-split strategies, not only confirming that unit tests pass.

## 22. FIRE integration

The standalone engine remains the operational split/timing comparison tool. FIRE integration reuses the shared mortgage/debt mechanics but deliberately models debt recycling continuously so the long-range FIRE result does not depend on tranche size or lender split timing.

`MODEL.md` is the home of every FIRE debt-recycling rule. This section lists where each rule lives, so a reader can find it from here; it does not restate them. The headings keep their numbers because tests and other documents cite them.

### 22.1 FIRE inputs

The engine inputs are the `debtRecycling` block of each mortgage and the non-super ownership maps (`MODEL.md` §5.3, §5.5). Ordinary/direct non-super has a current split and a separate owner for future additions (`MODEL.md` §5.3); debt-recycled investments have their own owner, Person A, Person B or Joint 50/50. The screens and labels are in `UI_DESIGN.md` §9 and §10A. The optional **Current unrealised capital gain** is one household input for the whole non-super portfolio, not a debt-recycling input (`MODEL.md` §5.3, §7.9.4A).

FIRE has no input for:

- physical split count;
- recycling trigger;
- tranche size;
- redraw history;
- deductible percentage;
- interest-only status;
- acquisition dates or tax parcels; or
- historical transaction tracing.

### 22.2 FIRE starting state

`MODEL.md` §5.5 defines the opening private and deductible debt, and §5.3 the opening ordinary/direct and debt-recycled pools. Validation is in `MODEL.md` §5.5 and §19. When debt recycling is off, the calculation uses zero deductible debt and zero debt-recycled investments (`MODEL.md` §5.5); the UI keeps the draft values (`UI_DESIGN.md` §10A).

### 22.3 Working-strategy compatibility

`MODEL.md` §5.5 and §12.3 define the rules: Prioritise offset and debt recycling are mutually exclusive across the whole household, and debt recycling works with either mortgage choice at retirement. `UI_DESIGN.md` §10A defines how the screen prevents the combination.

### 22.4 Opening offset allocation

`MODEL.md` §12.2 defines how current excess offset is recycled, retained or invested at model start. The Emergency fund is never recycled.

### 22.5 FIRE future recycling rule

`MODEL.md` §13.1 defines continuous recycling of working-period additions through private debt, and §13.4 where that cash comes from.

### 22.6 Offset ordering and mortgage amortisation

`MODEL.md` §12.1 defines the private-first offset ordering, deductible interest and the amortisation of both debt components.

### 22.7 FIRE tax treatment

`MODEL.md` §7.10 defines the deductible-interest tax effect in working accumulation and retirement, and the **Estimated tax benefit from deductible interest** result.

### 22.8 Drawdown deductibility linkage

`MODEL.md` §13.5 defines the unit-equivalent linkage, the reclassification on withdrawal and the `pay_off` transition. `MODEL.md` §7.9.4A says that reclassification uses the gross value sold, including any sale that pays opening-gain CGT. `MODEL.md` §14.8 applies the same linkage in capital-solver trials.

### 22.9 Current embedded gain interaction

`MODEL.md` §5.3 and §7.9.4A define how the optional opening gain is split across the ordinary/direct and debt-recycled pools and realised on sale. There are no debt-recycling-specific cost-base, acquisition-date or embedded-gain inputs.

### 22.10 Scope boundary

FIRE continuous recycling is an idealised long-range planning assumption. It does not prove that the user's lender structure, redraw history, title/beneficial ownership or use-of-funds tracing makes interest legally deductible.

The standalone calculator remains the place to compare practical fixed/Stepped loan-split strategies. FIRE does not expose those operational split choices.

## 23. Shared implementation boundary

There is one implementation of each core debt-recycling mechanic, and both calculators use it. The standalone and FIRE calculators must not implement competing versions of shared mortgage, tax-rule, return or money-conversion mechanics. The modules below sit in the existing `src/model` and `src/rules` structure; there is no parallel `src/calculators/...` architecture.

### 23.1 Responsibilities

Shared by both calculators:

- `src/model/debt.ts`: mortgage interest with the `annualInterestRate / 12` convention, offset against private and deductible debt, P&I amortisation and its split between the two debt characters, and the amortisation-term and repayment helpers for the standalone interest-rate anchor (§5.1). Two options select the offset rule: the standalone calculator applies offset to private debt only and sends all offset-driven principal to private debt (§9–10); FIRE applies remaining offset to deductible debt and matches the principal to the debt character that saved the interest (`MODEL.md` §12.1).
- `src/model/debtRecycling.ts`: the recycling transition (private debt down, deductible debt up by the same amount, gross debt unchanged) and the tolerance below which a debt balance is treated as zero.
- `src/model/progressiveInvestmentTax.ts`: the progressive YTD tax on investment income and the deductible-interest benefit, through the shared resident tax and Medicare rules. FIRE's retirement simulation and the standalone settlement in §15.3A both call it.
- The shared rules and model helpers: investment-return decomposition, inflation, income tax, Medicare levy, franking, the future-CGT rules, and nominal/as-of-real conversion.

Standalone only:

- `src/model/debtRecyclingComparison.ts`: the Offset, Invest directly and Debt recycle scenarios, Direct and DR ownership, fixed and Stepped recycling and carries, the comparison horizon and result aggregation.
- `src/model/debtRecyclingLoanSplits.ts`: the planned fixed and Stepped split structures and `loanSplitsRequired` (§14).
- `src/model/standaloneStrategyTax.ts`: the owner-level YTD settlement (§15.3A).
- `src/model/aggregateInvestmentCostBase.ts`: aggregate market value and cost base, Stepped sale tax and embedded CGT (§15.1, §15.4).
- `src/model/debtRecyclingScenarioMatrix.ts` and `src/model/debtRecyclingBreakeven.ts`: the scenario matrix and breakeven return.

FIRE only:

- `src/model/fireInfrastructureState.ts`: per-mortgage private, deductible and linked deductible principal, the ordinary/direct and debt-recycled sub-ledgers, and the unit-equivalent linkage (`MODEL.md` §13.5).
- `src/model/accumulate.ts` and `src/model/retirementSimulation.ts`: when recycling, offset and payoff happen in the working and retirement months.

The core FIRE investment-tax logic keeps the continuous future-CGT drag used by the FIRE PV/solver and does not gain parcel-level tax-lot state.

The standalone comparison uses aggregate future cost-base state for buy-and-hold holdings and a narrowly scoped set of operational Stepped holdings (§15.2). That set tracks target split, acquisition month and linked deductible principal only because Stepped eligibility, debt conservation and split-count accounting require them. It reuses the same tax rules and future-CGT treatment and is not imported into the core FIRE PV/solver.

---

## 24. Core types

The standalone types live in `src/types/debtRecycling.ts`; the Stepped holding and split state are internal to `src/model/debtRecyclingComparison.ts`. Internal `ladder` names follow §2.3. The core types are:

```ts
export type InvestmentOwnership =
  | { type: 'person'; personId: string }
  | { type: 'joint50'; personAId: string; personBId: string }

export type RecyclingTrancheStrategy =
  | { type: 'fixed'; trancheNominal: 25_000 | 50_000 | 100_000 | 200_000 }
  | { type: 'ladder' } // Stepped

export interface PlannedLoanSplit {
  splitId: string
  openingNominal: number
  standardRungNominal?: number
  isFinalResidual: boolean
}

export interface MortgageDebtState {
  privateDebt: number
  deductibleDebt: number
  offset: number
}

export interface AggregateInvestmentState {
  marketValueNominal: number
  aggregateCostBaseNominal: number
}

// internal: one operational holding per deductible Stepped split (§15.2)
interface LadderHoldingState {
  splitId: string
  rungNominal: number
  acquisitionMonth: ISODate
  investmentState: AttributedInvestmentState // per-owner market value and cost base
  linkedDeductiblePrincipalNominal: number
}
```

The Stepped carry constants (the $25k increment and the more-than-12-month holding test) are fixed rules in §14.4, not fields. The structural split count is `loanSplitsRequired` on each result (§14.1, §14.7). FIRE's debt-recycling inputs are `MortgageInput.debtRecycling` in `src/types/inputs.ts` (`MODEL.md` §5.5).

The planned-split and holding state must not be generalised into arbitrary parcel or lender-account modelling.

`DebtRecyclingScenarioMatrixResult` also carries `ruleCurrency: RuleCurrency` (`MODEL.md` §18, §20; added in M7), alongside the M5 fields below.


### M5 additions

Added in M5 for §21.3:

```ts
// Each identity flow is signed by its effect on wealth (§21.3).
export interface DebtRecyclingYearFlows {
  cashPutIn: number;
  investmentReturnBeforeTax: number;
  investmentIncomeTax: number;
  deductibleInterestTaxBenefit: number;
  interestCharged: number;
  realisedCgt: number;
  changeInEmbeddedCgt: number;
  // Context only, not in the identity:
  investmentPurchases: number;
  deductibleInterest: number;
  frankingCredits: number;
}

// One per 12-month period, per strategy series.
export interface DebtRecyclingYearRow {
  periodStart: ISODate;
  periodEnd: ISODate;                // the anniversary (first day after the period)
  basis: 'today' | 'future';
  openingAfterTaxWealth: number;
  flows: DebtRecyclingYearFlows;
  inflationAdjustment: number;       // 0 in future dollars
  closing: {
    cashOffset: number;              // the recycling pool for Debt recycle
    investmentMarketValue: number;
    embeddedCgt: number;
    privateDebt: number;             // all mortgage debt for the two baselines
    deductibleDebt: number;          // 0 for the two baselines
    afterTaxWealth: number;
  };
  todayDollarFactorAtPeriodEnd: number;
}
```

`DebtRecyclingWealthSnapshot` gains `flowsNominal` and `flowsReal` (the period ending at the snapshot; absent on the model-start snapshot) and the real closing components. `DebtRecyclingScenarioMatrixResult` gains `modelVersion: string`, `asOfDate: ISODate` and `ruleSetSummary: RuleSetSummary` (tax and Medicare only). The engine exports `buildDebtRecyclingYears(series: DebtRecyclingStrategyWealthSeries, basis: 'today' | 'future'): DebtRecyclingYearRow[]`, which only selects and subtracts snapshot fields.

## 25. Explicit V1 exclusions

V1 does **not** do the following. Where FIRE differs, the item says so.

V1 does **not**:

- determine legal deductibility of the user's actual interest;
- provide personal tax advice;
- prepare a tax return;
- reconstruct historical redraws;
- trace bank transactions;
- audit mixed-purpose loans;
- implement TR 2000/2 paragraph 20 apportionment for an actual mixed account;
- support deliberate use of one mixed-purpose loan account;
- in the standalone calculator, model combined or blended facilities where one offset reduces interest across both private and deductible investment debt (FIRE applies remaining offset to deductible debt once private debt is fully offset, `MODEL.md` §12.1);
- model interest-only loans;
- model multiple mortgage rates across splits;
- model refinancing costs;
- model lender fees or split fees;
- model brokerage or transaction costs;
- expose a generic annual sell/rebuy strategy;
- sell fixed-split buy-and-hold investments to accelerate recycling;
- optimise partial Stepped sales or select arbitrary parcels;
- model trusts or companies;
- model ownership percentages other than 100/0, 0/100 and 50/50, except FIRE's current non-super split, which can be any percentage (`MODEL.md` §5.3);
- change the owner of an existing holding after purchase;
- model variable monthly excess cash;
- model stochastic investment returns;
- model sequence-of-returns risk;
- model lender serviceability or borrowing-capacity rules;
- model LVR restrictions;
- model margin calls;
- maintain general-purpose asset-specific tax lots; the limited operational Stepped holding set is the narrow exception required for its conditional >12-month sale rule; or
- provide record-keeping evidence for the ATO.

Add complexity only where it materially improves the planning decision.

## 26. Acceptance and invariant tests

The implementation must include deterministic tests for at least the following. Each test names the section that defines the rule it checks. `MODEL.md` §23.1 lists the matching FIRE-side tests.

### 26.1 Conservation at recycling event

Defined in §13.2.

For a recycle amount `X`:

```text
private debt decreases by X
deductible debt increases by X
investment balance/contribution increases by X
recycling pool decreases by X
gross debt is unchanged by the recycling transaction itself
```

### 26.2 No excess cash

Defined in §6.1, §16.

If monthly excess cash is zero:

- no strategy receives invented external cash;
- the only cash invested or recycled is the opening offset cash available to allocate (§6.4), the repayment freed after mortgage payoff (§6.3), and strategy-generated cash: after-tax distributions and the deductible-interest tax benefit (§16);
- with zero opening offset cash as well, no investment or recycling occurs before the mortgage is repaid.

### 26.3 Zero investment return

Defined in §15, §17.

With zero investment return and a positive mortgage rate, the model must not manufacture an investment advantage from portfolio growth.

Tax effects and financing effects must remain internally consistent.

### 26.4 Zero mortgage rate

Defined in §9, §15.3A.

At a zero mortgage rate:

- offset interest savings are zero;
- deductible-interest tax benefits are zero.

### 26.5 Ownership symmetry

Defined in §15.3.

If Person A and Person B have identical tax inputs:

```text
Person A ownership outcome
=
Person B ownership outcome
```

within rounding tolerance.

### 26.6 Joint ownership allocation

Defined in §15.3.

Joint ownership must allocate all relevant investment tax items 50/50.

The two allocations must sum to the household total.

### 26.6A Standalone dual-ownership matrix

Defined in §19.

For couples, the standalone matrix must support all 3 Direct-investment ownership choices independently of all 3 DR ownership choices for each of the 5 DR approaches:

```text
3 × 3 × 5 = 45 DR configurations
```

Changing Direct ownership must alter a DR result in a fixture where that DR path contains non-borrowed investments, without re-attributing recycled holdings.

### 26.7 Fixed comparison horizon

Defined in §6.2.

All strategy results must end on the exact same comparison month.

A strategy paying off the mortgage early must not stop simulation early.

### 26.8 Fully offset and early payoff

Defined in §6.3, §11.

Before legal mortgage payoff, verify:

- offset cash never exceeds outstanding mortgage principal;
- once the loan is fully offset, additional monthly/strategy cash is invested directly under Direct ownership;
- when scheduled P&I reduces a fully offset loan, offset cash above the new lower principal is released to direct investment.

If the mortgage later reaches zero before the fixed comparison date:

- the mortgage repayment does not disappear from the model;
- the freed repayment becomes investable cash;
- simulation continues to the common comparison date.

### 26.8A Opening offset allocation

Defined in §6.4.

With a positive opening offset-available amount, verify:

```text
Offset        → remains offset
Direct Invest → invested immediately using Direct ownership
Debt Recycle  → enters recycling pool and recycles each planned split it can fully fund
```

The same opening cash must not remain in offset and be invested/recycled simultaneously.

### 26.9 Tranche timing

Defined in §14.2.

For identical inputs, a smaller fixed tranche must never trigger its **first** recycling event later than a larger fixed tranche.

### 26.10 Final residual / partial recycle

Defined in §13.3, §14.5.

For fixed strategies and the Stepped final residual:

- no over-recycling is permitted;
- the recycled amount cannot exceed the remaining private balance of the planned split;
- private debt cannot become negative;
- no artificial `$1` debt is introduced; and
- Stepped must not create a duplicate standard rung to avoid the final residual.

### 26.11 No recycling after private debt reaches zero

Defined in §13.4.

Once private debt is zero:

- no further recycling events occur;
- subsequent investable cash is treated as direct investment.

### 26.12 Deductible debt amortises

Defined in §10.

Under P&I modelling, deductible debt must reduce through scheduled principal repayments.

It must not remain artificially fixed until the end of the loan.

### 26.13 Offset only affects private debt interest (standalone)

Defined in §2.1, §9.

In the standalone calculator an offset balance must not reduce interest on deductible debt. This test is standalone only: FIRE applies remaining offset to deductible debt once private debt is fully offset, tested under `MODEL.md` §23.1.

### 26.14 Tax-engine reuse

Defined in §15.3A, §23.

Debt-recycling results must use the shared tax calculation.

There must be no separate fixed-MTR shortcut in production calculations. Standalone ordinary investment income must be tested through the progressive YTD method in §15.3A, including bracket-crossing cases where the effective incremental rate changes as the investment balance grows.

The core FIRE return-drag approximation remains separate and must not be changed merely to support this standalone calculation.

### 26.15 Future CGT treatment

Defined in §15.4.

Fixed/direct buy-and-hold terminal gains and Stepped realised gains must use the project's assumed future CGT treatment.

A regression test must fail if the individual 50% CGT discount is applied.

### 26.16 Direct versus DR ownership inside one DR scenario

Defined in §15.3.

A Debt Recycle scenario must support:

```text
Direct-investment ownership = Person B
Debt-recycled ownership     = Person A
```

and demonstrate that:

- recycled purchases/tax effects remain Person A;
- non-borrowed purchases remain Person B; and
- changing Direct ownership can change the DR outcome when direct investments occur.

### 26.16AA Standalone progressive ownership-tax settlement

Defined in §15.3A.

Tests must cover:

- an owner whose investment income remains within the baseline bracket;
- an owner whose modelled investment income crosses at least one supported progressive threshold;
- increasing the investment balance changing standalone incremental investment tax where a threshold is crossed;
- deductible interest being valued against the same cumulative investment-income context rather than an unrelated fixed marginal rate;
- refundable franking producing a valid negative investment-income tax amount where supported;
- Joint 50/50 attribution being calculated independently by person;
- financial-year accumulator reset without user-entered YTD fields;
- reported investment-income tax plus deductible-interest benefit reconciling to net ordinary strategy-tax cashflow; and
- the controlled ownership comparison's expected highest case derived from the progressive settlement, not hard-coded from an earlier result.

### 26.16A Embedded-CGT tax context and side-effect isolation

Defined in §15.4.

Tests must cover:

- actual Stepped realised CGT using the entered baseline taxable-income context;
- terminal embedded CGT using zero employment/baseline labour income while still taxing the projected gain under the future-CGT methodology;
- intermediate wealth snapshots using the same embedded-CGT retirement-disposal context;
- high- and low-current-income owners receiving the same embedded-CGT treatment where their ownership share and unrealised gain are otherwise identical;
- Joint 50/50 gains being attributed and taxed independently under the zero-employment-income disposal context; and
- calculating an intermediate embedded-CGT snapshot not changing gross market value, aggregate cost base, subsequent investment income, capital growth or terminal state.

### 26.17 Stepped loan structure, $25k carry, final residual and conservation

Defined in §14.1, §14.3–14.6.

Tests must cover:

- no duplicate standard Stepped split sizes;
- no artificial `$1` loan adjustment;
- exact split structures:
  - `$200k → $25k + $50k + $125k`;
  - `$400k → $25k + $50k + $100k + $225k`;
  - `$423k → $25k + $50k + $100k + $200k + $48k`;
  - `$900k → $25k + $50k + $100k + $200k + $400k + $125k`;
  - `$929k → $25k + $50k + $100k + $200k + $400k + $154k`;
- structural fixed split counts using `ceil(openingLoan / fixedSplitSize)`;
- structural Stepped `loanSplitsRequired = planned.length`;
- direct cash-funded ladder-order allocation:
  - `$75k` pool with `$25k/$50k/$100k...` private → `$25k` then `$50k`;
  - no skipping ahead to `$100k` merely because a larger pool could fund it;
  - no holding-age test for a directly cash-funded next private planned split;
- `$25k` normal progression:
  - `$25k`;
  - `$50k`;
  - `$50k + $25k`;
  - `$100k`;
  - `$100k + $25k`;
  - `$100k + $50k`;
  - `$100k + $50k + $25k`;
  - `$200k`;
- no creation of a second `$25k` split when a carry is blocked;
- strict more-than-12-month eligibility for every lower-rung holding required by a carry;
- pool cash waiting when a required carry holding is too young;
- funding test using actual after-tax proceeds from all required lower-rung holdings;
- insufficient funding causing no sale, CGT, debt-character change or duplicate split;
- successful `$50k + $25k + fresh cash → $100k` carry;
- every sold lower-rung holding's linked deductible principal returning to private/NDD character before the higher planned split is recycled;
- user-facing newly recycled amount using net `T − L`;
- gross mortgage debt conserved across a carry;
- final residual split can require more than `$25k` fresh pool and never creates a duplicate standard split;
- opening cash can recycle multiple planned splits directly without artificial sales;
- opening allocatable cash equal to private debt causing all planned splits to recycle immediately;
- the `$900k` full-opening fixture preserving economic equivalence across all fixed/Stepped approaches;
- `loanSplitsRequired` remaining unchanged through carries, sales, purpose changes and investment aggregation; and
- actual carry-sale CGT continuing to use the entered accumulation-period taxable-income context.

### 26.18 FIRE continuous recycling

Defined in §22.5 and `MODEL.md` §13.1.

In FIRE mode, with sufficient private debt, an eligible non-super contribution `X` must:

```text
private debt -X
deductible debt +X
non-super investment +X
```

without changing gross debt at the recycling transaction.

The investment contribution must use the debt-recycling ownership choice. Once private debt reaches zero, subsequent direct non-super contributions must use the future-additions owner (`MODEL.md` §5.3).

### 26.19 Independent FIRE ownership streams

Defined in §22 and `MODEL.md` §5.3.

A couple must be able to model different owners for future ordinary/direct additions and for debt-recycled additions.

At minimum, cover:

```text
future-additions owner   = Person B
debt-recycled ownership  = Person A
```

and confirm tax attribution differs while household accessible non-super and Age Pension asset values use the combined balance.

### 26.20 Pay-off compatibility

Defined in §22.3 and `MODEL.md` §5.5.

FIRE debt recycling with `mortgageAtRetirement = 'pay_off'` must be accepted (`MODEL.md` §5.5). At the retirement transition the payoff clears both private and deductible debt, and remaining debt-recycled investments continue as unleveraged non-super under the debt-recycling owner (`MODEL.md` §13.5). The calculation must not silently disable debt recycling or change the mortgage strategy.

### 26.21 Breakeven bracketing

Defined in §20.

The breakeven solver must return a root only when the specified strategy has a valid bracket/sign change (or, per §20, an endpoint already within the wealth tolerance), report no breakeven in range when no crossing exists, and fail safely if materially non-monotonic behaviour is detected over the supported search interval.

### 26.22 Local-only processing

Defined in §1 and `MODEL.md` §25.

Browser/integration tests must confirm that entering financial inputs and running the standalone debt-recycling calculation causes no financial-data network request.

---

### 26.23 Yearly wealth identity

For Prioritise offset with the offset filling and then releasing, Invest directly, a fixed tranche, Stepped with at least one carry (non-zero `realisedCgt`), a payoff month with a §6.3 remainder, a couple where one person's tax changes while they hold nothing, and a month with negative strategy cash, assert: the row count is `comparisonMonths / 12`; the first row's opening wealth is the model-start wealth of §21.3; the last row's closing wealth equals `afterTaxStrategyWealthNominal` and `afterTaxStrategyWealthReal`; and every row satisfies the §21.3 identity within $0.01 on both bases.

## 27. Validation rules

This section covers the standalone calculator. FIRE debt-recycling validation is in `MODEL.md` §19: there, deductible debt must be between 0 and the mortgage's current principal, the opening ordinary/direct pool has any current split, future additions and debt-recycled investments each have one of three owners, and debt recycling is allowed with either `mortgageAtRetirement` choice (`MODEL.md` §5.3, §5.5).

The standalone inputs must satisfy:

```text
loan balance > 0
interest rate >= 0
scheduled monthly repayment > first-month interest   (P&I amortisation)
monthly excess cash >= 0
offset balance >= 0
each person's taxable income >= 0
expected return > -100%; return paid as income and franking credits in 0–100%
inflation > -100%
```

and:

- the household has one person (single) or two (couple), with distinct non-empty person IDs;
- for a couple, Direct-investment ownership and debt-recycled investment ownership are each one of 100% Person A, 100% Person B or 50% / 50%; for a single person both are 100% that person;
- a fixed loan-split size is one of $25k, $50k, $100k or $200k.

If the model cannot calculate a finite baseline payoff month count from the loan inputs, calculation is blocked with an error that the entered repayment does not repay the loan at the entered rate. This includes a month in which the stored principal does not fall, and a count above 1,200 months (100 years). A closing principal at or below the shared zero-debt tolerance (§23.1) counts as repaid.

The engine throws an error on the first rule an input breaks. The draft adapter (`src/features/debt-recycling/debtRecyclingDraft.ts`) checks the same rules first and returns `{ field, message }` errors, which the page shows at the matching input. The draft rejects return and inflation inputs below −99.999%.

---

## 28. Rounding

- Internal calculations use full numeric precision.
- Currency is rounded only for display, at the precision in `MODEL.md` §4.8.
- Dates and months follow the FIRE engine's conventions (`MODEL.md` §4.1).
- Debt balances are never rounded during the projection. A residual balance within the shared zero-debt tolerance (§23.1) is treated as repaid.
- The shared tax engine applies statutory rounding where the rules require it.
- The comparison horizon is rounded up to whole 12-month anniversaries (§6.2), and the fixed-split count counts whole splits plus any final residual (§14.1).

---

## 29. Performance

One comparison runs every case in the scenario matrix (§19): for a couple, 3 Offset, 3 Direct and 45 Debt Recycle cases, each a full projection to the comparison date, plus the breakeven solves (§20), each of which reruns a strategy at several return values.

The standalone engine must be deterministic and testable through unit tests. Correctness and the shared rules (§23) come before optimisation. Reusing common baseline data across scenarios is optional. No wall-clock time budget is set.

## 30. Implementation order

The standalone calculator was completed and checked before FIRE integration; that order is recorded in §32. The current rule is:

The historical spreadsheet's tax, CGT, ownership and after-tax wealth outputs must not be used as golden references. It can be used only for mechanics and timing sanity checks where its assumptions match this specification.

## 31. Design principle

The calculator models enough detail to answer the planning decision correctly, and no more.

The key question is:

> **What is the projected financial difference between using my monthly excess cash in the offset, investing it directly, or debt recycling it?**

Tax-law mechanics are included only where they materially affect that comparison.

Tax-return reconstruction, audit tracing and lender-specific implementation detail are intentionally outside scope.

---

## 32. Change log

This log records how the specification changed. The body describes only current behaviour; history belongs here. Newest entries first.

- **1 December 2026 (M8a, user decisions D32 and D33).** §18 and §21.1: the **Highest estimate** card has its accent border and top bar back (D32 (1)); the caveat sentence and fixed order stay. §15.3A: the distribution inputs use FIRE's labels. The example's expected return becomes 8.0% from share index history (`MODEL.md` §6; D33 (7)).
- **30 November 2026 (M7a, user decisions D28 and D29).** §18 and §21.1: the highest of the three selected strategies is marked **Highest estimate** (was **Highest projected**, D29 B), with neutral styling and a caveat sentence after the cards; the loan-split comparison never marks its highest row. §21.3: the result carries `ruleCurrency` from the shared `assessRuleCurrency` (`MODEL.md` §20); every assumption is listed with its value, including the fixed ones (self-assessment requirement 4). §24: `ruleCurrency` on `DebtRecyclingScenarioMatrixResult`.
- **27 November 2026 (M5 T5, user decision).** §21.3: `investmentPurchases` counts Debt recycle's strategy cash invested directly once private debt is zero (§13 step 13); wording only, matching the engine.
- **27 November 2026 (M5 T0, user decisions D24).** §21.3: a yearly breakdown for each strategy shown, on the wealth-chart anniversaries, with closing balances, period flows and a wealth identity; the result carries `modelVersion`, `asOfDate` and a tax and Medicare `ruleSetSummary`; a local CSV and JSON summary export. §24: `DebtRecyclingYearRow`, the matrix result additions and `buildDebtRecyclingYears`. §17.1: the yearly CSV is the one nominal output. §26.23: yearly wealth identity tests.
- **25 November 2026 (M2b, user decision).** §6.3: the unused part of the final scheduled repayment is invested before the payoff month's investment return and earns that month's return.
- **25 November 2026 (M2a, defect 101).** §8: the zero-debt tolerance also applies to the FIRE mortgage month (`MODEL.md` §12.1).
- **25 November 2026 (M2a G4).** §15.4 says both CGT contexts tax the household in one calculation, embedded CGT includes a partner's Medicare increase, and a carry pays the tax of a person with no gain from its proceeds pro rata to gain (applies Q21).
- **25 November 2026 (M2a G3).** §16 says who pays a tax change that falls on a person with no holding in the strategy (household strategy cash) and how negative Debt recycle strategy cash is paid (pool, then a capital withdrawal from direct then debt-recycled holdings). Decisions Q21 and Q22.
- **24 November 2026 (M1 D13 review).** §26.2 counts strategy-generated cash (§16) among the cash a no-excess-cash scenario can invest or recycle.
- **24 November 2026 (M1 G7: whole file).** Added the requirement-words convention and a pointer to the glossary for debt-recycling terms. §14 now lists its tests, the matching invariants and where the user-facing wording is. The final residual split is described as present only when needed rather than optional (§13.3, §14.5). The glossary rows for the standalone strategies, monthly excess cash, the fixed and Stepped approaches, the baseline payoff, NDD and DD are in `MODEL.md` §30.
- **24 November 2026 (M1 G6: §1–5, §24–26, §29–31).** §1 asks how results change with ownership rather than who should own. §2.3 states the aggregate and Stepped holding state as current design and that internal `ladder` names mean Stepped and never appear in the UI. §24 lists the actual core types. §25 says which exclusions are standalone only (offset against deductible debt, ownership percentages). §26 tests name their defining section; §26.2 allows the opening cash and freed repayment; §26.13 is standalone only; §26.18–26.19 use the future-additions owner. §29 states the scenario count and sets no time budget. §30's completed implementation plan was removed; its rule on the historical spreadsheet stays. §5.1 says offset cash can be 0 but not blank, and is the only home of the interest-rate anchor rule. History and permissive wording removed from §1–5, §24–26 and §29–31. §1 points to `MODEL.md` §25 for privacy, and `UI_DESIGN.md` §3A now points to this file for the anchor.
- **24 November 2026 (M1 G5: §17–21, §27–28).** The pre-freeze economics checks in §20 and §21.4 are now test requirements. §26.20 now requires FIRE debt recycling to be accepted with `pay_off`, and §27 covers the standalone calculator only, pointing to `MODEL.md` §19 for FIRE (any current ordinary split; three owner choices for future additions and debt-recycled investments; either retirement mortgage choice). §18 and §19 state what the result must contain; the "Person A · $50k fixed" example and the ownership-sensitivity presentation were removed. Clarified, matching the code: the metric's cash term (§17), the tie tolerance (§18), the matrix's cross-family diagnostics (§19), the breakeven solver bracket, tolerances, sampling and result states (§20), the detail fields and returned diagnostics (§21), the standalone validation list and error delivery (§27), and the zero-debt tolerance and horizon rounding (§28). History and permissive wording removed from §17–21, §27–28. Layout for §18–19 now points to `UI_DESIGN.md` §3A, where the highest card's badge reads **Highest projected** (Q17).
- **24 November 2026 (M1 G3: §6–16, §22–23).** This file is now the single home of the standalone mechanics: the amortisation-term formulas (§5.1), horizon details (§6.2), recycling-event guard (§7), equal-final-split rule (§14.3) and progressive settlement formulas (§15.3A) moved here. §23 describes the actual module split. Clarified, matching the code: month-end strategy cash recycles in the same month (§7), split-level amortisation (§10), carry targets and leftover proceeds (§14.4), the final residual split is recycled only from pool cash and is never a carry target (§2.4, §14.5), Stepped holdings move to aggregate state when private debt reaches zero (§15.2), and progressive CGT in both tax contexts (§15.4, decision Q9). §5.4 now allows several Stepped holdings at once. §16 Offset points to §11. Standalone-versus-FIRE offset differences are stated in §9–10. Permissive "may" removed from §6–16 and §22–23. §22 now lists where each FIRE debt-recycling rule lives instead of restating them, and its ownership text follows the current split plus future-additions owner; the standalone rules that `MODEL.md` §7.11 restated now live here.
- **24 November 2026 (M1 G2).** §2.2 FIRE ownership now points to `MODEL.md` §5.3: current split, future-additions owner and debt-recycling owner.
- **24 November 2026 (M1 G0).** Added the navigation header and this change log. Moved the dated status history from the top of the file to this log.
- **1 September 2026.** Aligned the simplified FIRE integration contract with `MODEL.md`.
- **31 August 2026.** Revised the unique Stepped loan-split structure, $25k binary-carry progression, structural lender split count, opening-offset allocation, progressive ordinary investment taxation, annual-anniversary comparison horizon and interest-rate sensitivity repayment anchoring.
