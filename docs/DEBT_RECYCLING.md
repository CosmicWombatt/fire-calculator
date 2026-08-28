# Debt Recycling Model

Status: **Standalone V1 model specification — ready for implementation; FIRE integration contract updated and subject to validation against `MODEL.md` during integration**

This document is the source of truth for the standalone debt recycling calculator and the later simplified integration into the FIRE calculator.

It defines the modelling assumptions and comparison rules. It is **not** intended to determine whether a user's actual loan arrangement produces deductible interest, reconstruct historical loan use, prepare a tax return, or provide audit records.

---

## 1. Purpose

The standalone calculator answers:

> **I have $X per month of excess cash. Should I put it in my offset, invest it directly, or debt recycle it?**

It also answers two secondary questions:

1. If investing or debt recycling, should investments be held by Person A, Person B, or jointly 50/50?
2. If debt recycling, what is the projected impact of different recycling split sizes?

The three core strategies are:

1. **Offset**
2. **Invest directly**
3. **Debt recycle**

All strategies must:

- start from the same household position;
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

V1 supports the same three ownership choices for both ordinary/direct non-super investing and debt-recycled investing:

- Person A — 100%;
- Person B — 100%; and
- Joint — 50% Person A / 50% Person B.

The two ownership choices are independent. A household may, for example, model ordinary/direct investing in the lower-income earner's name and debt-recycled investing in the higher-income earner's name.

For modelling purposes, deductible investment interest is allocated in the **same proportions as the debt-recycled investment ownership**.

For FIRE integration, the opening non-super pool and future ordinary/direct additions use the normal non-super ownership choice, while future debt-recycled additions and deductible-interest attribution use the debt-recycling ownership choice. The FIRE engine may retain person-attributed non-super balances internally while continuing to report one combined accessible non-super balance.

This is a modelling simplification. The calculator does not determine whether a user's actual borrower, security, title or account structure supports that tax allocation.

### 2.3 Tax scope

- Reuse the existing income-tax engine, dated tax rules, Medicare treatment, investment-return decomposition, franking treatment, and assumed future CGT rules.
- Do not create a second debt-recycling-specific income-tax engine.
- The standalone comparison may maintain an **aggregate investment cost base** because buy-and-hold and annual sell/rebuy require explicit gain-realisation timing.
- Aggregate cost-base state is scoped to the standalone strategy comparison and must not introduce parcel-level tax-lot accounting into the core FIRE PV/solver.
- The core FIRE projection continues to use its existing continuous future-CGT return-drag approximation.
- Do not reconstruct transaction-level historical loan tracing.
- Do not prepare tax-return schedules.
- Do not implement mixed-purpose-account audit apportionment.
- Do not calculate daily deductible percentages for tax substantiation.

### 2.4 Investment strategy

V1 models two investment realisation strategies:

1. **Buy and hold**
2. **Annual sell and rebuy**

Both strategies use the same underlying investment-return assumptions.

For CGT, the model must use the project's **assumed future CGT treatment**, not the historical 50% CGT discount method.

The purpose of the annual sell/rebuy scenario is to quantify the cost or benefit of progressively realising gains rather than deferring them until the comparison date.

V1 also assumes:

- no leverage other than the recycled home-loan debt;
- no brokerage, lender split fees, refinance fees or other transaction costs;
- annual sell/rebuy occurs once per model year using the shared tax-year convention;
- sale proceeds are immediately reinvested after tax;
- no discretionary partial-sale optimisation;
- no forced asset sales other than the annual sell/rebuy scenario; and
- no sequence-of-returns or Monte Carlo modelling.

---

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

It compares future use of monthly excess cash from today.

V1 assumes the user is beginning the comparison with **no existing debt-recycled investment debt inside the standalone scenario**.

This keeps the standalone comparison focused on the new decision:

```text
future monthly excess cash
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

Optional/common starting state:

- existing offset balance.

Rules:

- scheduled monthly repayment must exceed first-month interest;
- loan is treated as P&I;
- the baseline loan end date is derived from the current balance, rate and scheduled repayment;
- no remaining-term or loan-end-date input is required.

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

The calculator must **not** apply the historical 50% CGT discount method. Both buy-and-hold and annual sell/rebuy scenarios use the same assumed future CGT rules so that the comparison differs only because of the timing of gain realisation.

Where explicit realisation timing is required, the standalone calculator tracks only aggregate market value and aggregate cost base. It does not track parcels, acquisition dates, or tax lots.

### 5.5 Ownership

The standalone comparison has two independent ownership selections:

```text
Direct-investment ownership
  Person A / Person B / Joint 50/50

Debt-recycled investment ownership
  Person A / Person B / Joint 50/50
```

For a single-person household only that person is available.

The selected ownerships drive the headline comparison. The engine should also calculate the available alternative ownership cases so the results can show the impact of changing ownership.

Joint ownership always means exactly 50/50 in V1.

### 5.6 Investment realisation strategy

Run investment scenarios under:

- Buy and hold
- Annual sell and rebuy

This dimension applies to both:

- direct investment; and
- debt recycling.

The offset scenario has no investment realisation strategy until it begins investing after an early mortgage payoff. Any post-payoff investment must then use the same realisation strategy being tested for comparison purposes.

### 5.7 Recycling split strategies

V1 supports:

```text
Fixed $25,000
Fixed $50,000
Fixed $100,000
Fixed $200,000
Ladder: $25,000 → $50,000 → $100,000 → $200,000 → repeat $200,000
```

A fixed strategy repeats the same target tranche while sufficient private debt remains.

The ladder repeats the final $200,000 target after reaching it.

A final partial recycle is allowed when the remaining private debt is less than the next target tranche.

---

## 6. Common comparison rules

These rules are critical.

### 6.1 Same external cashflow

Every scenario receives exactly the same:

```text
monthly excess cash
```

No strategy is permitted to assume a higher savings rate.

Tax and investment cashflows generated **by the strategy itself** may differ and form part of the scenario outcome.

### 6.2 Same fixed comparison date

All scenarios are measured on the same date.

The default comparison date is:

> **the baseline scheduled mortgage payoff date implied by the starting loan balance, mortgage rate and scheduled monthly repayment, ignoring future strategy cash and offset benefits.**

This date is calculated once before the scenario comparison.

It does not change by strategy.

If the offset strategy repays the mortgage early, the offset scenario continues running until the same comparison date.

### 6.3 What happens after early mortgage repayment

If a scenario repays its mortgage before the fixed comparison date:

```text
former scheduled mortgage repayment
+ monthly excess cash
+ other strategy cashflows
    ↓
direct investment
```

Those post-payoff investments use the ownership case being tested.

This prevents the offset strategy being unfairly truncated at its earlier mortgage payoff date.

### 6.4 Common starting offset

Any user-entered existing offset balance is common to every scenario.

It is treated as existing household cash, not as new monthly strategy cash.

It is not automatically recycled.

For interest calculations it offsets private debt only.

---

## 7. Monthly simulation order

Use a single consistent monthly ordering across all strategies.

Use the FIRE model's existing month-boundary and timing conventions rather than inventing a standalone-only timing model.

The V1 conceptual order is:

1. Start month with opening loan, offset/cash and investment balances.
2. Credit that month's external excess cash to the strategy according to the scenario.
3. For debt recycling, test whether a recycling event can occur.
4. Calculate mortgage interest using post-transaction debt and offset balances.
5. Apply the scheduled mortgage repayment.
6. Apply investment returns using the shared investment model.
7. Accumulate taxable investment income, franking, deductible interest and CGT state.
8. Apply tax effects using the existing tax engine/conventions.
9. Route resulting strategy cash according to the scenario.
10. Store closing balances.

Exact tax-settlement timing should follow the existing shared tax engine rather than introducing a debt-recycling-only convention.

All scenarios must use the same timing convention.

---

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

Each month:

```text
monthly excess cash
    ↓
offset
```

The offset reduces interest on private debt.

The scheduled repayment remains unchanged, so lower interest causes faster principal reduction.

When the mortgage reaches zero before the comparison date:

```text
scheduled mortgage repayment
+ monthly excess cash
+ subsequent strategy cash
    ↓
direct investment
```

The post-payoff investment ownership is the ownership case being tested.

The engine may suppress ownership from the simple offset UI, but it must handle post-payoff ownership consistently for comparison purposes.

---

## 12. Strategy B — Invest directly

Each month before mortgage payoff:

```text
monthly excess cash
    ↓
non-super investment
```

The mortgage continues under its normal scheduled repayment.

No new deductible mortgage debt is created.

Investment income, franking and capital gains are taxed using the selected ownership case and the existing tax engine.

When the mortgage reaches zero, the former scheduled repayment is also invested.

---

## 13. Strategy C — Debt recycle

### 13.1 Recycling pool

Future excess cash initially accumulates in the offset as a **recycling pool**:

```text
monthly excess cash
    ↓
offset / recycling pool
```

While waiting for the target tranche, the recycling pool reduces private mortgage interest.

### 13.2 Recycling event

When:

```text
recycling pool >= target tranche
```

and sufficient private debt remains:

1. withdraw the tranche amount from the recycling pool;
2. pay the same amount against private debt;
3. redraw/borrow the same amount into a separate investment-purpose split;
4. invest the redrawn amount.

Accounting identity at the instant of recycling:

```text
private debt      - X
deductible debt   + X
offset/cash       - X
investments       + X
gross debt        unchanged
```

The transaction converts debt character; it does not create additional gross mortgage debt.

### 13.3 Final partial tranche

If:

```text
remaining private debt < next target tranche
```

the final target becomes the remaining private debt.

The final recycle occurs when the recycling pool is sufficient to eliminate that remaining private debt.

Any cash remaining after private debt reaches zero is no longer held waiting for another recycling event.

### 13.4 After all private debt is recycled

Once:

```text
private debt = 0
```

there is no further debt to recycle.

Subsequent investable cash is invested directly.

The deductible debt continues to amortise under the normal P&I model.

---

## 14. Recycling split strategies

Split size primarily changes **timing**, not the tax character of the investment.

Example with $4,000 monthly excess cash:

```text
$25k target
→ recycling occurs relatively quickly

$100k target
→ cash spends longer in offset before entering the market
```

While waiting, cash earns an effective return through mortgage interest saved.

After recycling, the funds receive investment-market exposure and the debt begins generating deductible interest.

Therefore the financial effect of split size is driven mainly by the trade-off between:

```text
time in offset
vs
time invested
```

The model should not assume smaller tranches are automatically better.

The result depends on:

- mortgage rate;
- investment return;
- tax position;
- investment ownership; and
- timing.

### 14.1 Split-strategy outputs

For each split strategy report at least:

- projected after-tax strategy wealth;
- difference from the best split strategy;
- number of recycling events;
- total amount recycled; and
- average or median waiting time to recycling, if useful.

Do not label the event count as the exact number of bank loan accounts because real lender implementation may differ.

---

## 15. Investment ownership, realisation and tax

For the standalone calculator, each modelled owner has aggregate investment state sufficient to model realisation timing:

```ts
interface AggregateInvestmentState {
  marketValueNominal: number
  aggregateCostBaseNominal: number
}
```

New contributions increase both market value and aggregate cost base. Capital growth increases market value but not cost base. Joint 50/50 ownership is represented by equal person-attributed investment amounts and aggregate cost bases. No parcel-level tax lots, acquisition dates, or holding-period records are created.

Ownership cases:

```text
Person A = 100 / 0
Person B = 0 / 100
Joint    = 50 / 50
```

Allocate by ownership share:

- taxable distributions;
- franking credits;
- capital gains;
- terminal latent CGT; and
- deductible investment interest.

Example:

```text
Joint 50/50
$12,000 deductible interest

Person A deduction = $6,000
Person B deduction = $6,000
```

Run the actual tax calculation for each person.

Do **not** approximate:

```text
tax benefit = deductible interest × entered marginal tax rate
```

The tax engine must determine the incremental tax effect from the person's income and applicable rules.

### 15.1 Buy and hold

Under buy and hold:

- investment income and franking are taxed as they arise;
- capital growth remains unrealised during the projection;
- no annual voluntary sale is assumed; and
- at the fixed comparison date, embedded gains are adjusted using the project's assumed future CGT treatment so the result is shown on a comparable after-tax basis.

Do not apply the historical 50% CGT discount method.

### 15.2 Annual sell and rebuy

Under annual sell and rebuy:

1. at the modelled annual tax point, sell the modelled investment holding;
2. calculate realised capital gains using the standalone aggregate cost-base state;
3. apply the project's assumed future CGT treatment;
4. calculate the resulting tax through the shared tax engine; and
5. immediately reinvest the after-tax proceeds.

The rebought investment receives a new cost base equal to the amount reinvested.

This scenario deliberately brings tax forward. It should not be given any assumed tax advantage merely because gains are realised annually.

Do not apply the historical 50% CGT discount method.

### 15.3 Ownership and actual deductibility

For modelling, investment ownership and deductible-interest allocation are assumed to match.

The calculator does not validate:

- who is legally a borrower;
- who owns the security property;
- how a lender documents the split;
- whether funds were transferred through contaminating accounts; or
- whether the user's actual interest deduction is supportable.

---

## 16. Strategy-generated cashflows

To keep scenarios economically comparable, investment and tax cashflows generated by a strategy remain inside that strategy.

Examples include:

- cash distributions;
- tax payable on investment income;
- franking-credit effects;
- tax savings attributable to deductible interest; and
- post-payoff freed mortgage repayments.

Use the shared investment/tax engine to determine these cashflows.

Conceptually, investable strategy cash follows the selected strategy:

### Offset

```text
strategy cash
→ offset until mortgage repaid
→ direct investment afterwards
```

### Direct investment

```text
strategy cash
→ direct investment
```

### Debt recycling

```text
strategy cash
→ recycling pool while private debt remains
→ direct investment after private debt reaches zero
```

This allows the tax benefit of deductible interest to accelerate future recycling without adding external household cash.

---

## 17. Primary comparison metric

Do **not** use raw portfolio value as the headline.

Do **not** describe the result as total household net worth because the model does not include every household asset and liability.

The primary financial measure is:

> **Projected after-tax strategy wealth at the fixed comparison date**

Conceptually:

```text
after-tax strategy wealth
=
  cash / offset
+ investment market value
- remaining mortgage debt
- estimated tax liability embedded in the investments
```

The house value is excluded because it is common to all strategies and does not affect the comparison.

Use the project's assumed **future CGT treatment** consistently.

For buy and hold, include the tax effect of unrealised gains at the comparison date.

For annual sell/rebuy, most gains will already have been realised and taxed progressively, but any gain arising since the most recent annual rebuy must still receive the same terminal future-CGT adjustment.

Do not use the historical 50% CGT discount method in either strategy.

### 17.1 Display units

Primary results must be shown in **today's dollars**, using the same nominal/as-of-real conversion helpers and money-basis conventions as the FIRE model.

Nominal values may be available as secondary detail only when explicitly labelled nominal.

---

## 18. Headline result

The most useful headline is the **incremental advantage relative to the offset strategy**, not the absolute portfolio balance.

Example presentation:

```text
Best projected strategy

Debt recycle — Person A — $25k splits

+$84,000 vs Offset
+$22,000 vs investing directly

Comparison date: June 2048
Values in today's dollars
```

The calculator should also show the absolute projected after-tax strategy wealth for transparency.

---

## 19. Scenario matrix

The engine should be capable of running the investment strategies across both realisation methods:

```text
ownership:
  Person A
  Person B
  Joint 50/50

realisation:
  Buy and hold
  Annual sell and rebuy
```

For direct investment, run every ownership × realisation combination.

For debt recycling, run every:

```text
ownership
× realisation
× split strategy
```

combination for:

- $25k fixed;
- $50k fixed;
- $100k fixed;
- $200k fixed; and
- ladder.

The offset strategy is the common baseline. If it repays the mortgage early and begins investing, post-payoff investments must be tested consistently under the ownership and realisation case used for the comparison.

The UI does not need to expose every matrix cell equally.

Recommended presentation:

1. best overall projected strategy;
2. offset vs best direct-invest option vs best debt-recycle option;
3. buy-and-hold vs annual sell/rebuy comparison;
4. investment ownership comparison;
5. debt-recycling split comparison;
6. assumptions and sensitivity.

---

## 20. Breakeven investment return

Include a secondary metric:

> **Investment return at which the investment strategy and offset strategy produce the same projected after-tax strategy wealth.**

For V1, vary the expected total investment return while keeping the configured tax character of that return consistent.

Preferred implementation:

- preserve the configured income-versus-growth proportions;
- vary the total expected return;
- rerun the relevant scenarios; and
- solve for the return where:

```text
after-tax strategy wealth(strategy)
=
after-tax strategy wealth(offset)
```

Use a bounded numerical search for a **specified strategy configuration**. Do not re-optimise ownership, split size, or realisation strategy independently at every trial return.

Before solving:

1. evaluate the wealth difference at the lower and upper bounds;
2. require a valid sign change before returning a root;
3. test representative supported cases for monotonicity over the search interval; and
4. if no crossing exists within the supported interval, report that no breakeven was found in range rather than inventing one.

If materially non-monotonic behaviour is detected for the specified strategy within the supported search interval, fail the breakeven calculation safely and do not return a misleading root.

Report this as a planning sensitivity, not a guaranteed threshold.

Example:

```text
Assumed investment return:       7.5% p.a.
Breakeven vs offset:              5.9% p.a.
Return margin above breakeven:    1.6% p.a.
```

---

## 21. Results to expose

### 21.1 Summary

- best projected strategy;
- best investment ownership;
- best debt-recycling split strategy;
- after-tax advantage vs offset;
- after-tax advantage vs direct investment;
- fixed comparison date;
- today's-dollar basis.

### 21.2 Strategy table

At minimum:

| Metric | Offset | Direct invest | Debt recycle |
|---|---:|---:|---:|
| After-tax strategy wealth | | | |
| Difference vs offset | | | |
| Investment market value | | | |
| Estimated latent CGT/tax | | | |
| Remaining private debt | | | |
| Remaining deductible debt | | | |
| Cash / offset | | | |
| Cumulative mortgage interest | | | |
| Cumulative deductible interest | — | — | |
| Cumulative modelled tax benefit from interest | — | — | |
| Mortgage payoff date | | | |

### 21.3 Debt-recycling detail

- ownership comparison;
- buy-and-hold vs annual sell/rebuy comparison;
- split-strategy comparison;
- recycling events;
- amount recycled by date;
- time spent waiting in offset;
- breakeven return.

Avoid presenting excessive tax-return detail.

---

## 22. FIRE integration

The standalone engine is implemented and validated first.

FIRE integration then reuses the same core mechanics with a deliberately simpler UI.

### 22.1 FIRE inputs

FIRE exposes two independent ownership choices.

Under ordinary non-super investments:

```text
Non-super investment ownership
  Person A / Person B / Joint 50/50
```

Under the home mortgage area:

```text
Debt recycling                        Yes / No
Current deductible debt               $ amount
Debt-recycled investment ownership    Person A / Person B / Joint 50/50
```

For a single-person household both ownership choices are implicitly that person.

Joint ownership is fixed at 50/50 in V1.

No FIRE input for:

- physical split count;
- recycling trigger;
- tranche size;
- redraw history;
- deductible percentage;
- interest-only status; or
- historical transaction tracing.

### 22.2 FIRE starting state

When debt recycling is enabled, deductible debt is a component of the existing gross mortgage, not an additional liability:

```text
private debt
= total home mortgage
- current deductible debt

private debt
+ current deductible debt
= total home mortgage
```

Validation:

```text
0 <= current deductible debt <= total mortgage debt
```

The model assumes the entered deductible debt is separately identifiable investment-purpose borrowing.

The opening non-super balance is attributed using the normal non-super ownership choice. V1 does not reconstruct the market value or ownership of historical debt-recycled investment parcels from the entered deductible-debt balance. The debt-recycling ownership choice governs deductible-interest attribution and future debt-recycled additions.

It does not verify historical deductibility.

### 22.3 FIRE future recycling rule

FIRE should not ask the user to choose operational split sizes.

Instead use an idealised **continuous recycling** assumption:

> Cash that the existing FIRE allocation logic would otherwise invest in non-super assets is recycled through private home-loan debt first, up to the remaining private debt.

Conceptually each eligible month:

```text
eligible non-super investment contribution = X

private debt      - X
deductible debt   + X
non-super assets  + X
gross debt        unchanged
```

subject to:

```text
X <= remaining private debt
```

Debt-recycled additions are attributed using the debt-recycling ownership choice.

Any amount above the remaining private debt is invested directly using the normal non-super ownership choice. Once private debt reaches zero, all later ordinary non-super additions use the normal non-super ownership choice.

This avoids making the long-term FIRE result depend on an operational loan-split-size input.

The standalone calculator exists to show how real-world tranche timing can differ from this simplified FIRE assumption.

### 22.4 FIRE cash allocation boundary

Debt recycling must **not** change the user's external savings rate.

It must not override:

- emergency-fund ringfencing;
- minimum offset/cash requirements;
- super contribution logic; or
- other existing FIRE allocation rules.

Only money the existing FIRE model would otherwise direct to accessible non-super investment is eligible for recycling.

The ring-fenced Emergency fund is never recycled.

Under `continue_repayments`, current excess offset moved to non-super at model start is an ordinary/direct non-super investment and uses the normal non-super ownership choice.

### 22.5 FIRE tax treatment

Deductible interest is allocated using the **debt-recycled investment ownership** choice:

```text
Person A → 100%
Person B → 100%
Joint    → 50% / 50%
```

The FIRE engine models the tax effect using its existing person-specific tax rules rather than a fixed marginal-tax-rate input. The deductible-interest tax effect must remain deterministic and consistent with the FIRE model's simplified investment-tax architecture.

Ordinary non-super and debt-recycled additions may therefore create different person-attributed non-super balances while household accessibility and Age Pension asset assessment continue to use the combined balance.

### 22.6 FIRE retirement-strategy compatibility

Debt recycling and `mortgageAtRetirement: 'pay_off'` are mutually exclusive in V1.

Valid combinations are:

```text
continue_repayments + DR off
continue_repayments + DR on
pay_off             + DR off
```

This combination is invalid:

```text
pay_off + DR on
```

The UI must prevent the invalid combination without silently changing the user's selected strategy. Domain validation must independently reject it so stale persisted state or direct engine calls cannot calculate it.

---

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
- ownership permutations;
- investment realisation permutations;
- tranche permutations;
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

The standalone comparison may use a narrowly scoped aggregate-cost-base helper for explicit sale timing. That helper must reuse the same tax rules and future-CGT treatment and must not be imported into the core FIRE PV/solver merely to support annual sell/rebuy.

The standalone and FIRE calculators must not implement competing versions of shared mortgage, tax-rule, return, or money-conversion mechanics.

---

## 24. Suggested core types

Illustrative only; names should follow existing project conventions.

```ts
export type InvestmentOwnership =
  | { type: 'person'; personId: PersonId }
  | { type: 'joint50'; personAId: PersonId; personBId: PersonId }

export type InvestmentRealisationStrategy =
  | 'buy_and_hold'
  | 'annual_sell_rebuy'

export type RecyclingTrancheStrategy =
  | {
      type: 'fixed'
      trancheNominal: 25_000 | 50_000 | 100_000 | 200_000
    }
  | {
      type: 'ladder'
      tranchesNominal: [25_000, 50_000, 100_000, 200_000]
      repeatLastTranche: true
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

export interface FireDebtRecyclingConfig {
  enabled: boolean
  deductibleDebtNominal: number
  ownership: InvestmentOwnership
}
```

Do not create types that expose tax-audit concepts which the model does not use.

---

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
- model sale/rebuy frequencies other than annual;
- model trusts or companies;
- model ownership percentages other than 100/0, 0/100 and 50/50;
- model changes in investment ownership after purchase;
- model variable monthly excess cash;
- model stochastic investment returns;
- model sequence-of-returns risk;
- model lender serviceability or borrowing-capacity rules;
- model LVR restrictions;
- model margin calls;
- model asset-specific tax lots solely for debt-recycling purposes; or
- provide record-keeping evidence for the ATO.

Add complexity only where it materially improves the planning decision.

---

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

### 26.7 Fixed comparison horizon

All strategy results must end on the exact same comparison month.

A strategy paying off the mortgage early must not stop simulation early.

### 26.8 Early offset payoff

If offset pays the mortgage off before the fixed comparison date:

- the mortgage repayment no longer disappears from the model;
- the freed repayment becomes investable cash;
- simulation continues to the common comparison date.

### 26.9 Tranche timing

For identical inputs, a smaller fixed tranche must never trigger its **first** recycling event later than a larger fixed tranche.

### 26.10 Final partial recycle

If remaining private debt is below the next target tranche:

- no over-recycling is permitted;
- the final recycle amount cannot exceed private debt;
- private debt cannot become negative.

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

There must be no separate fixed-MTR shortcut in production calculations.

### 26.15 Future CGT treatment

Both buy-and-hold and annual sell/rebuy tests must use the project's assumed future CGT treatment.

A regression test must fail if the historical 50% CGT discount method is accidentally introduced.

### 26.16 Annual sell/rebuy cost base

After an annual sell/rebuy event:

- the realised gain must flow through the shared tax engine;
- tax must reduce the amount available for reinvestment; and
- the replacement holding's cost base must reset to the amount reinvested.

### 26.17 Buy-and-hold terminal tax

At the common comparison date, buy-and-hold results must include the modelled future-CGT liability embedded in unrealised gains.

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

If the model cannot calculate a finite baseline payoff date from the loan inputs, block calculation and explain that the entered repayment does not amortise the loan.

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
ownership cases
× direct/offset/DR strategies
× investment realisation strategies
× DR split strategies
× breakeven iterations
```

Avoid recomputing common baseline data unnecessarily.

However, correctness and shared rules take priority over premature optimisation.

The standalone engine should remain deterministic and suitable for unit/golden testing.

---

## 30. Implementation order

Implement in this order:

1. Finalise and commit this specification.
2. Create debt-recycling types.
3. Implement core debt state/recycling mechanics.
4. Add deterministic unit tests for invariants.
5. Implement offset and direct-invest comparison scenarios.
6. Implement debt-recycling scenario.
7. Add ownership permutations.
8. Add buy-and-hold and annual sell/rebuy investment realisation strategies.
9. Add fixed and ladder tranche strategies.
10. Add common-horizon after-tax comparison using the assumed future CGT treatment.
11. Add breakeven-return calculation.
12. Add standalone `/debt-recycling` UI.
13. Validate loan/recycling mechanics and tranche timing against hand-worked scenarios and useful cases from the existing spreadsheet. Do **not** use the spreadsheet's tax, CGT, ownership, or after-tax wealth outputs as golden references because those assumptions are deliberately superseded by this specification.
14. Only after standalone validation, integrate simplified debt recycling into FIRE.
15. Add FIRE regression/golden tests confirming existing FIRE behaviour is unchanged when debt recycling is disabled.

---

## 31. Design principle

The calculator should model enough detail to answer the planning decision correctly, but no more.

The key question is:

> **What is the projected financial difference between using my monthly excess cash in the offset, investing it directly, or debt recycling it?**

Tax-law mechanics are included only where they materially affect that comparison.

Tax-return reconstruction, audit tracing and lender-specific implementation detail are intentionally outside scope.
