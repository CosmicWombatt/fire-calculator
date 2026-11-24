# Debt Recycling Model

**Status:** Authoritative model specification for the standalone Debt Recycling calculator and its integration into the FIRE calculator. Changes are recorded in [§32 Change log](#32-change-log).

**Purpose.** This file defines the standalone Debt Recycling calculator's modelling assumptions and comparison rules, and the contract by which the FIRE calculator uses the same debt-recycling mechanics. §1 states the questions the calculator answers.

**Covers.** Inputs and validation; the common comparison rules and monthly simulation order; mortgage state, interest and amortisation; the Offset, Invest directly and Debt recycle strategies; loan-split strategies, including Stepped; investment ownership, realisation and tax; the comparison metric, headline result, scenario matrix and breakeven return; results to expose; FIRE integration (§22) and the implementation shared with FIRE (§23); acceptance and invariant tests (§26); rounding and performance.

**Doesn't cover.** Whether a user's actual loan arrangement produces deductible interest, reconstructing historical loan use, preparing a tax return, or providing audit records. The FIRE model itself (`MODEL.md`). Screens and wording for this calculator (`UI_DESIGN.md` §3A). Visual style (`STYLE.md`).

**Precedence.** `MODEL.md` wins where the two differ; this file is corrected to match. Section numbers are stable because code and tests cite them; new sections are added at the end.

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
- [24. Suggested core types](#24-suggested-core-types)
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

1. Who should own direct/non-borrowed investments, and who should own debt-recycled investments?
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

The standalone calculator inherits the FIRE model's local-only privacy requirement: household financial inputs and calculated state remain in-browser and are not transmitted to servers, analytics, telemetry, session replay, error-report payloads, or AI/API requests.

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

A household may therefore model ordinary/direct investing in one person's name and recycled investments in the other person's name without adding a third ownership field.

Changing Direct-investment ownership must be capable of changing the Debt Recycle outcome whenever that Debt Recycle path contains non-borrowed/direct investments. Changing Debt-recycled investment ownership must not re-attribute those direct investments.

For FIRE integration, MODEL §5.3 defines ownership: the opening ordinary/direct pool uses the current split, future ordinary/direct additions use the future-additions owner, and the current and future debt-recycled pools and deductible-interest attribution use the debt-recycling owner. The FIRE engine keeps person-attributed non-super balances internally and reports one combined accessible non-super balance.

This is a modelling simplification. The calculator does not determine whether a user's actual borrower, security, title or account structure supports that tax allocation.

### 2.3 Tax scope

- Reuse the existing income-tax engine, dated tax rules, Medicare treatment, investment-return decomposition, franking treatment, and assumed future CGT rules.
- Do not create a second debt-recycling-specific income-tax engine.
- Fixed-split and ordinary direct-investment holdings may use aggregate future market value and aggregate future cost-base state because they are buy-and-hold in V1.
- The Stepped strategy may additionally keep a narrowly scoped set of operational holdings with split target, acquisition month, market value, future cost base and linked deductible principal. This state exists only to model which planned Stepped rungs are currently deductible, their linked investments, strict >12-month carry eligibility, and the debt/tax effects of binary carries.
- Because Stepped targets double, the operational holding set remains small. These holdings are not general brokerage tax-lot accounting. Do not introduce arbitrary parcel selection, historical purchase reconstruction or general parcel-level tax accounting into the core FIRE engine.
- Existing internal implementation identifiers containing `ladder` may remain for compatibility, but the user-facing strategy name is **Stepped**.
- The core FIRE projection continues to use its existing continuous future-CGT return-drag approximation.
- Do not reconstruct transaction-level historical loan tracing.
- Do not prepare tax-return schedules.
- Do not implement mixed-purpose-account audit apportionment.
- Do not calculate daily deductible percentages for tax substantiation.

### 2.4 Investment strategy

V1 no longer exposes a generic **Annual Sell/Rebuy** strategy.

The supported standalone approaches are:

1. **Prioritise offset** — keep cash in offset only up to the useful offset cap; immediately invest any excess under Direct-investment ownership.
2. **Invest directly** — invest available opening offset cash and future excess cash directly under Direct-investment ownership.
3. **Debt recycle — fixed loan splits** — partition the opening loan into repeated `$25k`, `$50k`, `$100k` or `$200k` physical/modelled splits plus one final residual split if required; recycled investments are buy-and-hold.
4. **Debt recycle — Stepped** — partition the opening loan into at most one standard split of each size `$25k,$50k,$100k,$200k,$400k,...` plus at most one final residual split. Standard rungs are reused through private/deductible purpose changes. Normal progression uses each additional `$25k` of fresh recycling cash to carry recycled debt upward through the existing split structure where required lower-rung holdings are eligible.

The more-than-12-month Stepped eligibility rule is an operational sale rule. It does **not** reintroduce the historical individual 50% CGT discount. Every projected realised or terminal gain continues to use the project's assumed future CGT treatment.

Stepped does not sell merely because a financial year ends or because a holding becomes old enough. A sale occurs only as part of a required binary carry into a higher planned standard split, or another explicitly documented terminal residual transition.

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

The standalone calculator is built first.

It compares the immediate use of allocatable offset cash plus the future use of monthly excess cash from today.

V1 assumes the user is beginning the comparison with **no existing debt-recycled investment debt inside the standalone scenario**.

This keeps the standalone comparison focused on the new decision:

```text
opening offset cash available to allocate
+ future monthly excess cash
    ↓
offset vs direct investment vs debt recycling
```

Existing debt recycling is handled later by the FIRE integration, where the FIRE model already has the broader household investment state.

---

## 5. Standalone inputs

Keep inputs intentionally small.

### 5.1 Mortgage

Required:

- current home-loan balance;
- current mortgage interest rate;
- current required/scheduled monthly mortgage repayment.

Optional opening strategy cash:

- **offset cash available to allocate**.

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

The interest-rate sensitivity repayment must use the same mortgage convention as the model (`annualInterestRate / 12`) and the shared model term/repayment helpers defined in `MODEL.md`. React must not duplicate the mortgage formula. An interest-rate round trip should restore the original repayment up to normal floating-point precision. Changing the interest rate does not automatically change `monthly excess cash`; that remains the user's independent after-repayment strategy-cash assumption.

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

Reuse the existing shared investment assumptions wherever possible, including:

- expected total return;
- income/distribution yield;
- capital-growth component;
- franking assumptions;
- inflation assumptions; and
- the project's assumed future CGT treatment.

The debt recycling tool must not create a second incompatible investment-return model.

Investment returns use the FIRE model's effective annual-to-monthly convention. Mortgage interest uses the separate `annualInterestRate / 12` convention.

The calculator must **not** apply the historical 50% CGT discount method. Fixed/direct buy-and-hold holdings and any Stepped consolidation sale use the same assumed future CGT rules.

Ordinary/direct and fixed-split holdings use aggregate market value and aggregate future cost base. The Ladder may additionally track the single active cohort state required by §§14–15, including acquisition month and linked deductible principal. This is not general parcel/tax-lot accounting.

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

The selected ownerships drive the headline comparison. The engine should also calculate available alternative ownership cases so results can show ownership sensitivity.

### 5.6 Investment holding / realisation rule

There is no standalone Buy & Hold / Annual Sell-Rebuy control in V1.

The rules are strategy-defined:

- Invest directly — buy and hold.
- Fixed `$25k/$50k/$100k/$200k` Debt Recycle — buy and hold.
- Stepped Debt Recycle — recycled investments linked to lower standard rungs may be sold only when required for a documented carry into a higher planned split and every required holding is strictly more than 12 months old.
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

User-facing UI labels are specified in `UI_DESIGN.md`. Existing internal identifiers named `ladder` may remain implementation details.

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

Tax and investment cashflows generated **by the strategy itself** may differ and form part of the scenario outcome.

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

If any strategy repays the mortgage before the comparison date, that scenario continues running until the same comparison date under the post-payoff investment rules.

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

The standalone input excludes emergency/protected cash the user does not want allocated. For interest calculations, any residual offset/recycling-pool cash offsets private debt only.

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
13. Route resulting strategy cash according to the scenario and ownership source; any DR pool cash created at this point is eligible for the same planned-split/carry rules at the next supported strategy boundary.
14. Store closing balances.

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

The standalone calculator starts with:

```text
deductible debt = 0
private debt = current home-loan balance
```

The FIRE integration may start with non-zero deductible debt.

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

The offset never reduces the modelled interest on deductible investment debt.

---

## 10. Scheduled principal amortisation

All modelled splits are assumed to have:

- the same interest rate; and
- the same contractual maturity date.

This allows the engine to avoid modelling lender-specific repayment schedules for every physical split.

Conceptually:

1. calculate the scheduled principal reduction that would occur without an offset;
2. allocate that baseline principal reduction proportionally across private and deductible debt; and
3. apply any additional principal reduction created by offset interest savings to private debt.

This means:

- deductible P&I debt genuinely amortises;
- the model does not hold deductible principal artificially constant;
- offset benefits accelerate repayment of private debt; and
- no mixed-purpose-account repayment fiction is required.

All balances are floored at zero.

The final repayment may be reduced to avoid creating a negative loan balance.

---

## 11. Strategy A — Offset

The Offset strategy keeps cash in offset only while that cash can reduce mortgage interest.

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

Apply opening pool cash under §6.4 and §14.

For fixed strategies, directly recycle planned fixed splits in order while each can be fully funded.

For Stepped, opening cash directly recycles each next private planned split in deterministic ladder order while it can fully fund that split. Do not manufacture a sale/CGT event at model start merely to imitate the later binary-carry process.

During normal monthly progression, Stepped is different:

- the normal fresh-cash increment is `$25k`;
- the active deductible standard rungs behave like a binary counter;
- when a carry is required, the exact lower-rung investments dictated by that carry must all satisfy the >12-month condition;
- if the carry cannot be completed, pool cash waits rather than creating a duplicate standard split; and
- the optional final residual split is handled separately under §14.5.

Eligible future external excess cash and strategy-generated cash enters the same recycling pool.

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

For Stepped, the optional final residual split is defined when the opening loan structure is built under §14.3. It is not another standard binary rung. It recycles only when its remaining private balance can be fully funded under §14.5 and may require more than `$25k` of fresh pool cash.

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

There may be at most one planned physical/modelled split of each standard size.

There is no repeated set of duplicate `$25k` or `$50k` lender splits.

Existing internal code identifiers named `ladder` may remain for compatibility but must implement this contract.

#### Exact loan-balance partition

Let:

```text
R = opening loan balance still unallocated
S = current standard rung, initially $25k
planned = []
```

Repeat:

1. If `R <= S`, append `R` as the final split and stop.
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

The final residual may be non-standard and may be smaller than an earlier rung.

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

The physical split structure does not change. A standard split may move between private and deductible purpose over time, but there is still only one physical split of that size.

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

Realised CGT is paid once from sale proceeds using the entered accumulation-period taxable-income context and the project's future-CGT methodology.

The >12-month condition does not invoke the historical individual 50% CGT discount.

### 14.5 Final residual split

The optional final residual split is not another standard binary rung.

Once no further standard rung in the planned structure can accept the normal `$25k` carry, recycle the final residual split only when its remaining private balance can be fully funded under the normal cash/debt rules.

Do not create a duplicate standard split to avoid waiting.

Because the final residual exists to keep the physical split structure exact and unique without artificial `$1` debt, the terminal step may require more than `$25k` of fresh pool cash.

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

Internal diagnostics may still retain carry events, sale dates, active deductible rungs and other state needed to validate mechanics.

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
interface LadderHoldingState { // internal legacy name may remain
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
- final residual handling; and
- transfer to aggregate buy-and-hold state where safe after private debt reaches zero.

It is not a general tax-lot system and must not introduce discretionary parcel optimisation.

A successful standard-rung carry:

- sells every lower-rung recycled holding required by the carry;
- occurs only when all such holdings are more than 12 months old;
- occurs only when their after-tax proceeds plus pool cash can fully recycle the higher planned split;
- pays realised tax from strategy proceeds;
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

The standalone calculator must use the shared progressive annual tax engine for ordinary investment income and deductible-interest effects. It must not apply one balance-independent marginal investment-tax rate to every dollar of distributions.

For each owner and financial year, maintain internal cumulative:

```text
grossed-up taxable investment income
franking credits
deductible interest
```

The person's entered annual taxable income is the baseline non-investment income context. No user-facing YTD tax fields are required.

After each month, calculate the cumulative tax effect using the shared annual tax engine:

```text
baseline tax
→ tax on baseline + cumulative grossed-up investment income
→ subtract cumulative franking credits
→ calculate the deduction benefit by comparing tax before and after cumulative deductible interest
```

Apply only the change since the previous month as the current month's strategy tax cashflow. Reset these internal accumulators at the Australian financial-year boundary.

This must allow sufficiently large investment income to move an owner through supported progressive tax and Medicare thresholds. It also ensures the model captures the interaction between investment income and the value of the interest deduction instead of calculating both from unrelated fixed marginal rates.

For reporting, retain separate cumulative:

- tax/refund attributable to ordinary investment income and franking; and
- estimated tax benefit attributable to deductible interest.

Those two reported components must reconcile to the net ordinary strategy-tax cashflow.

Joint 50/50 ownership is calculated person-by-person before household aggregation.

Actual Stepped consolidation gains are excluded from this ordinary accumulator and remain governed by §15.4.

The investment-distribution model remains intentionally generic. The user supplies **Return paid as income** and **Franking credits as a percentage of distributions**. V1 does not separately model foreign-income tax offsets, fund-distributed capital gains, or AMIT tax-statement cost-base adjustments. These omissions are accepted simplifications, not additional hidden inputs. Because ownership results can be sensitive to the income/franking assumptions, the calculator must not present the selected owner as universally tax-optimal for a specific ETF or fund.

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

For Direct Invest, Offset-mode direct investments, fixed DR holdings, unsold Stepped holdings, and any other unrealised buy-and-hold state:

```text
employment / baseline labour income = $0
+
modelled taxable capital gain
→ project's assumed future CGT methodology
```

Use this retirement-disposal context whenever embedded CGT is calculated for:

- the fixed comparison-date after-tax wealth result; and
- intermediate after-tax wealth snapshots used by the wealth-over-time chart.

The projected gain itself remains taxable. Continue to apply the future-CGT assumptions, including the modelled 30% minimum income-tax component and supported Medicare treatment where applicable.

Embedded CGT is a **memo liability only**. Calculating it must not:

- reduce gross market value;
- change the next month's investment-return or distribution base;
- reset aggregate cost base;
- create or remove strategy cash; or
- realise a gain.

For Joint 50/50 ownership, split the unrealised gain 50/50 and calculate each person's embedded liability independently under the same zero-employment-income disposal context.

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

```text
strategy cash
→ offset only until outstanding mortgage principal is fully offset
→ any cash above the useful offset cap is invested directly using Direct-investment ownership
```

As scheduled P&I reduces a fully offset loan, newly excess offset cash is also released to direct investment. Direct investing therefore begins as soon as the offset is full; it does not wait for legal mortgage payoff.

### Direct investment

```text
strategy cash
→ direct investment using Direct-investment ownership
```

### Debt recycling

```text
while private debt remains:
  eligible strategy cash → recycling pool

recycled borrowing → recycled investment using DR ownership

once private debt = 0:
  non-borrowed strategy cash → direct investment using Direct-investment ownership
```

This allows deductible-interest tax benefits and investment cashflows to accelerate future recycling without adding external household cash.

A Stepped consolidation sale is not an external cash contribution. Its after-tax proceeds remain within the strategy and are governed by the Stepped consolidation rule.

## 17. Primary comparison metric

Do **not** use raw portfolio value as the headline and do not describe the result as total household net worth.

The primary measure is:

> **Projected after-tax strategy wealth at the fixed comparison date**

Conceptually:

```text
after-tax strategy wealth
=
  cash / offset
+ investment market value
- remaining mortgage debt
- estimated tax liability embedded in investments
```

The house value is excluded because it is common to all strategies.

Use the project's assumed future CGT methodology consistently, with the tax-context distinction in §15.4. Fixed/direct buy-and-hold holdings include terminal embedded projected CGT using the zero-employment-income eventual-disposal context. A Ladder holding actually sold during consolidation uses the entered baseline taxable-income context and pays its modelled realised tax from strategy proceeds. Any holding still unrealised at the comparison date uses the embedded-CGT retirement-disposal context.

### 17.1 Display units

Primary results must be shown in **today's dollars**, using the same nominal/as-of-real helpers as the FIRE model. Nominal values may be secondary detail only when explicitly labelled nominal.

---

## 18. Headline result

Keep the result hierarchy deliberately small.

Primary presentation:

```text
Projected after-tax wealth
Today's dollars

Offset             $X
Invest directly    $Y
Debt recycle       $Z
```

The selected Debt Recycle configuration must be named immediately with the result, for example:

```text
Debt recycle       $1,284,000
+$74,000 vs Offset

Person A · $50k fixed
```

or:

```text
Person A · Stepped
```

If a **Highest projected outcome** is shown, it must explicitly identify the strategy family and configuration. Do not show a value without saying which configuration produced it.

The UI should not give equal visual weight to every diagnostic value.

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

Recommended result presentation:

1. selected Offset / Direct Invest / Debt Recycle outcomes;
2. selected DR configuration and signed differences;
3. concise comparison of the five DR approaches;
4. ownership sensitivity on demand;
5. highest projected outcome only when its full configuration is identified;
6. detailed diagnostics behind disclosure.

---

## 20. Breakeven investment return

Keep breakeven as a secondary sensitivity metric, but do not assume the existing numerical result is correct merely because the solver converges.

Definition:

> **Investment return at which a specified investment strategy and its matched Offset comparator produce the same projected after-tax strategy wealth.**

For V1:

- preserve the configured income-versus-growth proportions;
- vary total expected return;
- rerun both the specified strategy and matched Offset at each trial;
- keep Direct ownership, DR ownership and DR approach fixed throughout the search; and
- solve only when a valid bracket/sign change and supported monotonicity check exist.

The Stepped strategy's conditional sale timing may create step changes. The solver must continue to fail safely rather than returning a misleading single root where the supported interval is materially non-monotonic.

Before the standalone calculator is frozen after this revision, validate representative breakeven outputs using a hand-worked economic decomposition of:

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

Expose only the values needed for the immediate decision:

- common comparison date;
- selected Prioritise offset projected after-tax wealth;
- selected Invest directly projected after-tax wealth and signed difference vs Prioritise offset;
- selected Debt recycle projected after-tax wealth and signed difference vs Prioritise offset;
- selected Direct ownership where relevant;
- selected DR ownership where relevant;
- selected loan-split strategy;
- today's-dollar basis.

The UI winner is the highest of these three currently selected visible scenarios. Do not substitute a hidden ownership/split-strategy matrix winner.

### 21.2 Loan-split strategy comparison

For:

```text
$25k fixed
$50k fixed
$100k fixed
$200k fixed
Stepped
```

the model must expose at least:

- projected after-tax strategy wealth; and
- loan splits required.

This comparison exists to expose the trade-off between recycling smaller amounts sooner and the practical number of lender splits implied by the strategy.

The UI may identify the selected strategy and/or highest projected wealth, but generic recycling-event counts are not the primary operational metric.

### 21.3 Detail on demand

Useful selected Debt recycle details include:

- gross projected investment balance;
- total newly recycled private debt;
- total deductible interest;
- total modelled deductible-interest tax benefit;
- estimated embedded CGT;
- loan splits required; and
- modelled Stepped sale count/date diagnostics only where genuinely useful.

Do not show a structurally zero mortgage balance merely because the baseline scheduled mortgage payoff occurs on or before the fixed comparison date.

Do not present internal event counts or engine state with equal prominence to user-facing outcomes.

### 21.4 Economics validation before freeze

Before committing a revised standalone implementation, run at least one large-loan, long-horizon trace and reconcile by year or selected checkpoints.

The purpose is to explain both the absolute DR advantage and material split-strategy differences, not merely confirm that unit tests pass.

## 22. FIRE integration

The standalone engine remains the operational split/timing comparison tool. FIRE integration reuses the shared mortgage/debt mechanics but deliberately models debt recycling continuously so the long-range FIRE result does not depend on tranche size or lender split timing.

`MODEL.md` is authoritative if a shared FIRE rule is described in both documents. This section summarises the approved FIRE-specific contract.

### 22.1 FIRE inputs

Ordinary/direct non-super retains its normal ownership choice:

```text
Investments outside super ownership
  Person A / Person B / Joint 50/50
```

The FIRE mortgage area adds:

```text
Prioritise offset                      Yes / No
Debt recycling                         Yes / No

[when Debt recycling = Yes]
Current deductible debt                $ amount
Current debt-recycled investments      $ amount
Debt-recycled investments owner        Person A / Person B / Joint 50/50
```

The FIRE Investments area may also contain the separate optional accuracy input:

```text
Current unrealised capital gain        $ amount / blank
```

That gain input applies to the household's existing non-super portfolio as a whole; it is not a DR-specific gain input. FIRE allocates it internally across the opening ordinary/direct and debt-recycled pools by market value under `MODEL.md` §7.9.4A.

For a single-person household both ownership choices are implicitly that person. Joint ownership is exactly 50/50 in V1.

No FIRE input for:

- physical split count;
- recycling trigger;
- tranche size;
- redraw history;
- deductible percentage;
- interest-only status;
- acquisition dates or tax parcels; or
- historical transaction tracing.

### 22.2 FIRE starting state

When debt recycling is enabled, deductible debt is a component of the existing gross mortgage, not an additional liability:

```text
private / non-deductible debt
= total mortgage debt - current deductible debt

deductible debt
= current deductible debt

private debt + deductible debt
= total mortgage debt
```

Validation:

```text
0 <= current deductible debt <= total mortgage debt
0 <= current debt-recycled investments <= total non-super investments
```

`Current debt-recycled investments` is a subset of the existing non-super market value, not an additional asset. It is required to initialise the simplified unit-equivalent debt/investment linkage used during later drawdown.

The remaining opening non-super balance is the ordinary/direct pool:

```text
opening ordinary/direct investments
= total non-super - current debt-recycled investments
```

All existing deductible debt and current debt-recycled investments are assumed to use the selected forward **Debt-recycled investments owner**. V1 does not ask for separate historical DR owners.

When Debt recycling is **No**, FIRE calculates with:

```text
current deductible debt = 0
current debt-recycled investments = 0
future recycling = off
```

The UI may retain the user's draft values while the toggle is off, but those retained drafts do not enter calculation.

### 22.3 Working-strategy compatibility

`Prioritise offset` and `Debt recycling` are alternative uses of the same working-period cash and are mutually exclusive.

Invalid:

```text
Prioritise offset = Yes
Debt recycling = Yes
```

The UI must prevent/flag the combination without silently changing another user choice. Domain validation must reject stale or direct-engine invalid state independently.

`Mortgage when you retire` is a separate decision. Debt recycling is compatible with both:

```text
Continue repayments + DR off/on
Pay off when you retire + DR off/on
```

`Pay off when you retire` therefore does **not** disable DR during accumulation.

### 22.4 Opening offset allocation

The ring-fenced Emergency fund is never recycled.

At model start:

```text
current excess offset
= current offset - Emergency fund
```

If `Prioritise offset = Yes`, retain useful current excess offset against the mortgage under the FIRE offset rules and do not enable DR.

If `Debt recycling = Yes`, recycle the current excess offset through remaining private debt before the first projected investment return:

```text
opening recycled amount
= min(current excess offset, opening private debt)

private debt             -= opening recycled amount
deductible debt          += opening recycled amount
debt-recycled investments += opening recycled amount
```

Any current excess offset above remaining private debt is direct-invested using ordinary/direct ownership. After this opening allocation only the Emergency fund remains in offset unless another approved strategy rule says otherwise.

If neither strategy is enabled, current excess offset is direct-invested at model start.

No dollar may remain simultaneously in offset and in non-super investments.

### 22.5 FIRE future recycling rule

FIRE does not ask for operational split sizes.

During **working accumulation only**, cash that the existing FIRE allocation logic would otherwise invest in accessible non-super is continuously recycled through private mortgage debt first:

```text
eligible non-super addition = X
recycled amount = min(X, remaining private debt)

direct remainder = X - recycled amount

private debt             -= recycled amount
deductible debt          += recycled amount
debt-recycled investments += recycled amount
gross mortgage debt        unchanged

ordinary/direct investments += direct remainder
```

The recycled amount uses DR ownership. The direct remainder uses ordinary/direct ownership.

Once private debt reaches zero, all later additions are ordinary/direct investments. No new recycling transaction is initiated after retirement begins.

Debt recycling must not change the household's external savings rate, super contribution logic, expense assumptions or Emergency-fund ringfencing.

### 22.6 Offset ordering and mortgage amortisation

Offset cash reduces private/NDD first and deductible/DD only after NDD is fully offset:

```text
offset → NDD first → DD second
```

Only deductible interest actually incurred after this ordering enters the tax calculation.

Scheduled P&I continues to reduce gross debt. Baseline scheduled principal is allocated across NDD/DD under the FIRE mortgage rule, while offset-driven interest savings accelerate the corresponding debt character rather than being sent wholly to NDD.

When private debt is zero, the protected Emergency fund may therefore reduce deductible-debt interest even though the Emergency fund itself is never recycled.

### 22.7 FIRE tax treatment

Deductible interest is attributed using the selected DR owner:

```text
Person A → 100%
Person B → 100%
Joint    → 50% / 50%
```

During working accumulation, FIRE retains its balance-independent investment-return architecture. The deductible-interest tax benefit uses the shared person-specific annual tax/Medicare engine against that person's working non-investment taxable-income context.

During normal retirement, deductible interest enters the same person-level progressive FY tax state as actual ordinary non-super investment income. It is not calculated using a separate fixed marginal-rate shortcut.

The ordinary **Expected total deductions** input must exclude mortgage interest calculated separately by FIRE DR.

Tax benefits are household cash and follow the normal phase-specific cash allocation. During working accumulation that benefit may itself contribute to later continuous recycling while private debt remains.

For simple user-facing confirmation, FIRE reports:

```text
Estimated tax benefit from deductible interest
```

as the cumulative modelled tax reduction from the as-of date through final `fireDate`, in today's dollars. It is a planning estimate, not an interest refund or tax-return forecast.

### 22.8 Drawdown deductibility linkage

FIRE must preserve deductibility when debt-recycled investments are sold down. It does not compare sale proceeds with original borrowing dollars.

Maintain aggregate unit-equivalent linkage:

```text
linked DR market value
remaining linked deductible principal
```

For a gross sale `W` from DR investments with pre-sale market value `V`:

```text
fraction of linked units sold = min(1, W / V)
DD reclassified to NDD = remaining linked DD × fraction sold
```

Then:

```text
DD  -= reclassified amount
NDD += reclassified amount
gross debt unchanged
```

Retirement withdrawals remain pro rata across current positive owners and, within each owner, pro rata across ordinary/direct and DR sub-balances. FIRE does not preferentially sell direct holdings to preserve deductibility.

If the optional opening unrealised-capital-gain input causes embedded CGT on a DR sale, deductibility reclassification uses the **gross DR market value sold**, including any additional gross sale required to pay that embedded CGT. It does not use after-tax proceeds.

Under `Pay off when you retire`, the opening retirement transition clears both NDD and DD. Surviving DR investments become unleveraged non-super investments with the same owner; no intermediate DD→NDD reclassification is required solely for the payoff event.

### 22.9 Current embedded gain interaction

The optional FIRE **Current unrealised capital gain** is one aggregate household input, not a DR-specific tax-history field.

At model start FIRE allocates it across the existing ordinary/direct and DR investment pools by opening market value, then by each pool's owner. When opening holdings are later sold, the corresponding opening gain is realised proportionally under the FIRE future-CGT methodology. Future capital growth remains handled by the existing continuous future-CGT drag.

Do not add DR-specific cost-base, acquisition-date or embedded-gain inputs.

### 22.10 Scope boundary

FIRE continuous recycling is an idealised long-range planning assumption. It does not prove that the user's lender structure, redraw history, title/beneficial ownership or use-of-funds tracing makes interest legally deductible.

The standalone calculator remains the place to compare practical fixed/Stepped loan-split strategies. FIRE does not expose those operational split choices.

## 23. Shared implementation boundary

There must be only one implementation of the core debt-recycling mechanics.

Suggested fit with the existing repository:

```text
src/
  features/
    calculator/                 # existing FIRE UI
    debt-recycling/             # standalone DR UI

  model/
    debtRecycling.ts
    debtRecyclingComparison.ts

  types/
    debtRecycling.ts

  rules/
    tax/
    ...
```

Keep this consistent with the existing repository rather than introducing a parallel `src/calculators/...` architecture.

### 23.1 Responsibilities

Existing `model/debt.ts`

- shared mortgage interest and P&I amortisation;
- current-principal / offset mechanics;
- private/deductible debt decomposition when debt recycling is enabled;
- the `annualInterestRate / 12` mortgage convention.

`model/debtRecycling.ts`

- recycling state transitions;
- recycling events;
- tranche strategies;
- conversion between private and deductible debt;
- deductible-interest attribution.

`model/debtRecyclingComparison.ts`

- offset scenario;
- direct-invest scenario;
- debt-recycling scenario;
- independent Direct/DR ownership permutations;
- fixed-split and Stepped permutations;
- Stepped doubling-target/cascade/consolidation orchestration;
- structural loan-splits-required aggregation;
- comparison horizon;
- result aggregation;
- breakeven calculation.

Existing shared model/rules:

- investment-return decomposition;
- inflation;
- income tax;
- Medicare levy where applicable;
- franking;
- assumed future CGT rules;
- nominal/as-of-real conversion;
- other common financial mechanics.

The core FIRE investment-tax logic continues to own the continuous future-CGT drag used by the FIRE PV/solver and does not gain parcel-level tax-lot state.

The standalone comparison may use aggregate future cost-base state for buy-and-hold holdings and a narrowly scoped set of operational Stepped holdings for the conditional consolidation rule. The set may track target amount, acquisition month and linked deductible principal only because those fields are required for Stepped eligibility, debt conservation and split-count accounting. This state must reuse the same tax rules and future-CGT treatment and must not be imported into the core FIRE PV/solver.

The standalone and FIRE calculators must not implement competing versions of shared mortgage, tax-rule, return, or money-conversion mechanics.

---

## 24. Suggested core types

Illustrative only; names should follow existing project conventions.

User-facing terminology is **Stepped**. Existing internal identifiers named `ladder` may remain to avoid unnecessary persisted-state/API churn, provided their behaviour follows this specification and the legacy term is not shown to users.

```ts
export type InvestmentOwnership =
  | { type: 'person'; personId: PersonId }
  | { type: 'joint50'; personAId: PersonId; personBId: PersonId }

export type RecyclingTrancheStrategy =
  | {
      type: 'fixed'
      trancheNominal: 25_000 | 50_000 | 100_000 | 200_000
    }
  | {
      type: 'ladder' // internal legacy identifier; user-facing label is Stepped
      baseIncrementNominal: 25_000
      minimumHoldingMonthsBeforeCarry: 12
      requireStrictlyMoreThanMinimum: true
    }

export interface PlannedLoanSplit {
  splitId: string
  openingNominal: number
  standardRungNominal?: number
  isFinalResidual: boolean
}

export interface DebtRecyclingState {
  privateDebtNominal: number
  deductibleDebtNominal: number
  offsetNominal: number
}

export interface AggregateInvestmentState {
  marketValueNominal: number
  aggregateCostBaseNominal: number
}

export interface LadderHoldingState { // internal legacy name may remain
  splitId: string
  splitNominal: number
  acquisitionMonth: YearMonth
  marketValueNominal: number
  aggregateCostBaseNominal: number
  linkedDeductiblePrincipalNominal: number
  ownership: InvestmentOwnership
}

export interface DebtRecyclingSplitDiagnostics {
  loanSplitsRequired: number
}

export interface FireDebtRecyclingConfig {
  enabled: boolean
  deductibleDebtNominal: number
  ownership: InvestmentOwnership
}
```

Do not generalise the planned-split/holding state into arbitrary parcel or lender-account modelling.

## 25. Explicit V1 exclusions

V1 does **not**:

- determine legal deductibility of the user's actual interest;
- provide personal tax advice;
- prepare a tax return;
- reconstruct historical redraws;
- trace bank transactions;
- audit mixed-purpose loans;
- implement TR 2000/2 paragraph 20 apportionment for an actual mixed account;
- support deliberate use of one mixed-purpose loan account;
- model combined/blended facilities where one offset reduces interest across both private and deductible investment debt;
- model interest-only loans;
- model multiple mortgage rates across splits;
- model refinancing costs;
- model lender fees or split fees;
- model brokerage or transaction costs;
- expose a generic annual sell/rebuy strategy;
- sell fixed-split buy-and-hold investments to accelerate recycling;
- optimise partial Stepped sales or select arbitrary parcels;
- model trusts or companies;
- model ownership percentages other than 100/0, 0/100 and 50/50;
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

The implementation should include deterministic tests for at least the following.

### 26.1 Conservation at recycling event

For a recycle amount `X`:

```text
private debt decreases by X
deductible debt increases by X
investment balance/contribution increases by X
recycling pool decreases by X
gross debt is unchanged by the recycling transaction itself
```

### 26.2 No excess cash

If monthly excess cash is zero:

- no new direct investments are made;
- no future recycling events occur;
- no strategy receives invented external cash.

### 26.3 Zero investment return

With zero investment return and a positive mortgage rate, the model must not manufacture an investment advantage from portfolio growth.

Tax effects and financing effects must remain internally consistent.

### 26.4 Zero mortgage rate

At a zero mortgage rate:

- offset interest savings are zero;
- deductible-interest tax benefits are zero.

### 26.5 Ownership symmetry

If Person A and Person B have identical tax inputs:

```text
Person A ownership outcome
=
Person B ownership outcome
```

within rounding tolerance.

### 26.6 Joint ownership allocation

Joint ownership must allocate all relevant investment tax items 50/50.

The two allocations must sum to the household total.

### 26.6A Standalone dual-ownership matrix

For couples, the standalone matrix must support all 3 Direct-investment ownership choices independently of all 3 DR ownership choices for each of the 5 DR approaches:

```text
3 × 3 × 5 = 45 DR configurations
```

Changing Direct ownership must alter a DR result in a fixture where that DR path contains non-borrowed investments, without re-attributing recycled holdings.

### 26.7 Fixed comparison horizon

All strategy results must end on the exact same comparison month.

A strategy paying off the mortgage early must not stop simulation early.

### 26.8 Fully offset and early payoff

Before legal mortgage payoff, verify:

- offset cash never exceeds outstanding mortgage principal;
- once the loan is fully offset, additional monthly/strategy cash is invested directly under Direct ownership;
- when scheduled P&I reduces a fully offset loan, offset cash above the new lower principal is released to direct investment.

If the mortgage later reaches zero before the fixed comparison date:

- the mortgage repayment no longer disappears from the model;
- the freed repayment becomes investable cash;
- simulation continues to the common comparison date.

### 26.8A Opening offset allocation

With a positive opening offset-available amount, verify:

```text
Offset        → remains offset
Direct Invest → invested immediately using Direct ownership
Debt Recycle  → enters recycling pool and may recycle immediately
```

The same opening cash must not remain in offset and be invested/recycled simultaneously.

### 26.9 Tranche timing

For identical inputs, a smaller fixed tranche must never trigger its **first** recycling event later than a larger fixed tranche.

### 26.10 Final residual / partial recycle

For fixed strategies and the Stepped final residual:

- no over-recycling is permitted;
- the recycled amount cannot exceed the remaining private balance of the planned split;
- private debt cannot become negative;
- no artificial `$1` debt may be introduced; and
- Stepped must not create a duplicate standard rung to avoid the final residual.

### 26.11 No recycling after private debt reaches zero

Once private debt is zero:

- no further recycling events occur;
- subsequent investable cash is treated as direct investment.

### 26.12 Deductible debt amortises

Under P&I modelling, deductible debt must reduce through scheduled principal repayments.

It must not remain artificially fixed until the end of the loan.

### 26.13 Offset only affects private debt interest

An offset balance must not reduce interest on deductible debt.

### 26.14 Tax-engine reuse

Debt-recycling results must use the shared tax calculation.

There must be no separate fixed-MTR shortcut in production calculations. Standalone ordinary investment income must be tested through the progressive YTD method in §15.3A, including bracket-crossing cases where the effective incremental rate changes as the investment balance grows.

The core FIRE return-drag approximation remains separate and must not be changed merely to support this standalone calculation.

### 26.15 Future CGT treatment

Fixed/direct buy-and-hold terminal gains and Stepped realised gains must use the project's assumed future CGT treatment.

A regression test must fail if the historical 50% CGT discount method is accidentally introduced.

### 26.16 Direct versus DR ownership inside one DR scenario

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

Tests must cover:

- an owner whose investment income remains within the baseline bracket;
- an owner whose modelled investment income crosses at least one supported progressive threshold;
- increasing the investment balance changing standalone incremental investment tax where a threshold is crossed;
- deductible interest being valued against the same cumulative investment-income context rather than an unrelated fixed marginal rate;
- refundable franking producing a valid negative investment-income tax amount where supported;
- Joint 50/50 attribution being calculated independently by person;
- financial-year accumulator reset without user-entered YTD fields;
- reported investment-income tax plus deductible-interest benefit reconciling to net ordinary strategy-tax cashflow; and
- the controlled ownership comparison being rerun after the progressive-tax change rather than preserving any prior winner as a hard-coded expectation.

### 26.16A Embedded-CGT tax context and side-effect isolation

Tests must cover:

- actual Ladder realised CGT using the entered baseline taxable-income context;
- terminal embedded CGT using zero employment/baseline labour income while still taxing the projected gain under the future-CGT methodology;
- intermediate wealth snapshots using the same embedded-CGT retirement-disposal context;
- high- and low-current-income owners receiving the same embedded-CGT treatment where their ownership share and unrealised gain are otherwise identical;
- Joint 50/50 gains being attributed and taxed independently under the zero-employment-income disposal context; and
- calculating an intermediate embedded-CGT snapshot not changing gross market value, aggregate cost base, subsequent investment income, capital growth or terminal state.

### 26.17 Stepped loan structure, $25k carry, final residual and conservation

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
- final residual split may require more than `$25k` fresh pool and never creates a duplicate standard split;
- opening cash may recycle multiple planned splits directly without artificial sales;
- opening allocatable cash equal to private debt causing all planned splits to recycle immediately;
- the `$900k` full-opening fixture preserving economic equivalence across all fixed/Stepped approaches;
- `loanSplitsRequired` remaining unchanged through carries, sales, purpose changes and investment aggregation; and
- actual carry-sale CGT continuing to use the entered accumulation-period taxable-income context.

### 26.18 FIRE continuous recycling

In FIRE mode, with sufficient private debt, an eligible non-super contribution `X` must:

```text
private debt -X
deductible debt +X
non-super investment +X
```

without changing gross debt at the recycling transaction.

The investment contribution must use the debt-recycling ownership choice. Once private debt reaches zero, subsequent direct non-super contributions must use the normal non-super ownership choice.

### 26.19 Independent FIRE ownership streams

A couple must be able to model different ownership for normal non-super additions and debt-recycled additions.

At minimum, cover:

```text
normal non-super ownership = Person B
debt-recycled ownership    = Person A
```

and confirm tax attribution differs while household accessible non-super and Age Pension asset values use the combined balance.

### 26.20 Pay-off incompatibility

The model must reject:

```text
debt recycling enabled
AND
mortgageAtRetirement = 'pay_off'
```

The calculation must not silently disable debt recycling or silently change the mortgage strategy.

### 26.21 Breakeven bracketing

The breakeven solver must return a root only when the specified strategy has a valid bracket/sign change, report no breakeven in range when no crossing exists, and fail safely if materially non-monotonic behaviour is detected over the supported search interval.

### 26.22 Local-only processing

Browser/integration tests must confirm that entering financial inputs and running the standalone debt-recycling calculation causes no financial-data network request.

---

## 27. Validation rules

At minimum:

```text
loan balance > 0
interest rate >= 0
scheduled monthly repayment > 0
monthly excess cash >= 0
offset balance >= 0
```

For amortising P&I:

```text
scheduled monthly repayment > first-month interest
```

For FIRE:

```text
0 <= deductible debt <= total mortgage debt

debt recycling enabled
→ mortgageAtRetirement = 'continue_repayments'
```

For couples, the normal non-super ownership and debt-recycled investment ownership must each be one of:

```text
100% Person A / 0% Person B
0% Person A / 100% Person B
50% Person A / 50% Person B
```

For a single-person household both are 100% that person.

Taxable income inputs must satisfy the existing tax model's validation rules.

If the model cannot calculate a finite baseline payoff month count from the loan inputs, block calculation and explain that the entered repayment does not amortise the loan.

---

## 28. Rounding

- Keep internal calculations at full numeric precision.
- Round currency only for display.
- Use the existing engine's date/month conventions.
- Never round debt balances to whole dollars during the projection if doing so changes future interest.
- Apply the existing tax engine's statutory rounding where required.

---

## 29. Performance

The comparison matrix can require multiple full projections:

```text
Direct ownership cases
× DR ownership cases where relevant
× direct/offset/DR strategies
× five DR approaches
× breakeven iterations
```

Avoid recomputing common baseline data unnecessarily.

However, correctness and shared rules take priority over premature optimisation.

The standalone engine should remain deterministic and suitable for unit/golden testing.

---

## 30. Implementation order

For the current revision:

1. Update and freeze this specification, `MODEL.md`, and `UI_DESIGN.md` together.
2. Change standalone opening-offset treatment so the entered allocatable offset cash is applied immediately by strategy.
3. Enforce Direct ownership for every non-borrowed investment and DR ownership only for recycled holdings/deductible interest.
4. Remove the generic Annual Sell/Rebuy strategy dimension.
5. Keep fixed $25k/$50k/$100k/$200k strategies as buy-and-hold.
6. Implement planned Stepped loan-split construction, $25k binary-carry mechanics, structural `loanSplitsRequired`, final residual handling and >12-month conditional consolidation.
7. Simplify the standalone result hierarchy and scenario matrix.
8. Re-run unit/browser tests and the full standalone read-only audit.
9. Run a dedicated economics audit of representative large-loan scenarios and breakeven outputs.
10. Only after those checks, freeze/commit the standalone calculator.
11. Only then begin FIRE integration.

Do **not** use the historical spreadsheet's tax, CGT, ownership, or after-tax wealth outputs as golden references. It remains useful only for mechanics/timing sanity checks where its assumptions match this specification.

## 31. Design principle

The calculator should model enough detail to answer the planning decision correctly, but no more.

The key question is:

> **What is the projected financial difference between using my monthly excess cash in the offset, investing it directly, or debt recycling it?**

Tax-law mechanics are included only where they materially affect that comparison.

Tax-return reconstruction, audit tracing and lender-specific implementation detail are intentionally outside scope.

---

## 32. Change log

This log records how the specification changed. The body describes only current behaviour; history belongs here. Newest entries first.

- **24 November 2026 (M1 G2).** §2.2 FIRE ownership now points to `MODEL.md` §5.3: current split, future-additions owner and debt-recycling owner.
- **24 November 2026 (M1 spec pass, in progress).** Added the navigation header and this change log. Moved the dated status history from the top of the file to this log.
- **1 September 2026.** Aligned the simplified FIRE integration contract with `MODEL.md`.
- **31 August 2026.** Revised the unique Stepped loan-split structure, $25k binary-carry progression, structural lender split count, opening-offset allocation, progressive ordinary investment taxation, annual-anniversary comparison horizon and interest-rate sensitivity repayment anchoring.
