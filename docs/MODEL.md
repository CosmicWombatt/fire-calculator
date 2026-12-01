# Australian FIRE Calculator — Model Specification

**Status:** Authoritative calculation contract for the FIRE calculator. Changes are recorded in [§31 Change log](#31-change-log).
**Rule reference date:** 18 August 2026
**Base jurisdiction:** Australia
**Primary implementation:** Pure TypeScript calculation engine running entirely in the browser

**Purpose.** This file defines the financial model of the FIRE calculator: its inputs, rules, calculations, results, invariants and tests. §1 states the question the model answers.

**Covers.** Time, money and numeric conventions; inputs and assumptions; tax, Medicare and superannuation; mortgages and offset; the monthly accumulation simulation; the FIRE capital requirement and FIRE date; retirement spending and withdrawal order; Age Pension; projection state and results; warnings and validation; rule and calculation architecture; invariants (§22) and required tests (§23); performance; privacy (§25); user-facing interpretation and wording (§26); the current rule values and their sources (§27–28). Engine terms are defined in the [§30 Glossary](#30-glossary).

**Doesn't cover.** The standalone Debt Recycling calculator and the debt-recycling mechanics FIRE shares with it (`DEBT_RECYCLING.md`, with the FIRE integration contract in its §22–23). Screens, interaction, wording and browser persistence (`UI_DESIGN.md`). Visual style (`STYLE.md`). What to build next (`ROADMAP.md`).

**Precedence.** Where the specs differ, this file wins, then `DEBT_RECYCLING.md`, then `UI_DESIGN.md`, then `STYLE.md`. Section numbers are stable because code and tests cite them; new sections are added at the end.

**Requirement words.** *Must* and *must not* state requirements. *May* marks something permitted but optional. *Can* states what is possible. Quoted user-facing copy keeps its own wording.

**Contents**

- [1. Purpose](#1-purpose)
- [2. Design principles](#2-design-principles)
- [3. Scope for v1](#3-scope-for-v1)
- [4. Time, money, annualisation, and numeric conventions](#4-time-money-annualisation-and-numeric-conventions)
- [5. Input model](#5-input-model)
- [6. Model assumptions](#6-model-assumptions)
- [7. Tax model](#7-tax-model)
- [8. Employment cash flow](#8-employment-cash-flow)
- [9. Superannuation contributions](#9-superannuation-contributions)
- [10. Super preservation and access](#10-super-preservation-and-access)
- [11. Super retirement phase and transfer balance cap](#11-super-retirement-phase-and-transfer-balance-cap)
- [12. Mortgage/debt model](#12-mortgagedebt-model)
- [13. Monthly accumulation simulation](#13-monthly-accumulation-simulation)
- [14. FIRE capital requirement and FIRE date](#14-fire-capital-requirement-and-fire-date)
- [15. Retirement spending and withdrawal order](#15-retirement-spending-and-withdrawal-order)
- [16. Age Pension](#16-age-pension)
- [17. Projection state](#17-projection-state)
- [18. Result model](#18-result-model)
- [19. Warnings and validation](#19-warnings-and-validation)
- [20. Rule architecture](#20-rule-architecture)
- [21. Calculation architecture](#21-calculation-architecture)
- [22. Core invariants](#22-core-invariants)
- [23. Testing requirements](#23-testing-requirements)
- [24. Performance](#24-performance)
- [25. Privacy requirements](#25-privacy-requirements)
- [26. User-facing interpretation](#26-user-facing-interpretation)
- [27. Current rule snapshot used to bootstrap implementation](#27-current-rule-snapshot-used-to-bootstrap-implementation)
- [28. Authoritative sources](#28-authoritative-sources)
- [29. Definition of a working v1 engine](#29-definition-of-a-working-v1-engine)
- [30. Glossary](#30-glossary)
- [31. Change log](#31-change-log)

---

## 1. Purpose

The Australian FIRE Calculator estimates the earliest date at which a household can stop employment and fund its planned real spending through a combination of:

- non-super investments,
- superannuation once legally accessible,
- Age Pension when eligible,
- and any other explicitly modelled cash flows.

The model is a **scenario modeller**, not a prediction of investment returns or future government policy. It answers:

> If these assumptions and the modelled Australian tax/superannuation rules hold, when can this household retire without its accessible assets being exhausted before the target age?

After a valid planned retirement date is found, the model also runs deterministic **sequence-of-returns stress tests**. These tests keep the household plan and long-run return benchmark fixed while moving poor returns to the start of retirement. They are scenario tests, not probabilities.

The spreadsheet from which this project originated is **not** the source of truth. This document is.

---

## 2. Design principles

### 2.1 Calculation engine first

The financial model must be independent of React, browser storage, charts, routing, analytics, or any server API.

```ts
const result = calculateFirePlan(inputs);
```

The same call with the same inputs and rule set must always produce the same result.

### 2.2 Local-only financial data

User financial inputs must not be sent to a server.

The application is served as static HTML, JavaScript, CSS and rule metadata from a host. All household modelling occurs locally in the browser.

No calculator state is to be placed in:

- query strings,
- URL fragments intended for sharing,
- analytics events,
- error-report payloads,
- session replay,
- server logs,
- or AI/API requests.

Calculator drafts are saved automatically and must remain local to the device. `UI_DESIGN.md` §23 defines draft persistence.

Usage analytics may send only the events in §25.1. They count feature use and carry no calculator state.

### 2.3 Legislation is data, not algorithm

Tax rates, super caps, Age Pension thresholds, deeming rates, preservation ages, and similar government parameters must live in versioned rule modules.

Do not scatter government constants through projection code.

### 2.4 No silent corrections or caps

If a user's **current-year input** exceeds the supported concessional-contribution boundary, or if inputs create an invalid mortgage structure, impossible date, or unsupported situation, the engine must expose a validation error or applicable warning. It must not silently alter the user's inputs to make them fit.

A hypothetical future concessional-cap excess arising only from deterministic projections is treated separately under §9.3: it does not create a public warning or invalidate a currently valid input.

### 2.5 Nominal engine, real-dollar reporting

All projection state and cash flows are calculated internally in **nominal dollars at the date of the cash flow**.

User-entered current balances, salaries, expenses, and other present-day amounts are expressed in dollars at the `asOfDate`. Future nominal amounts are derived from those inputs using the model assumptions and applicable rule/indexation logic.

Headline results, charts, and normal user-facing forecast values are expressed in **real dollars at the as-of date**, unless explicitly labelled nominal.

The engine must provide explicit conversion helpers such as:

```ts
toNominalAtDate(asOfRealAmount, amountDate, assumptions)
toAsOfReal(nominalAmount, amountDate, assumptions)
```

Do not mix nominal and real values implicitly. Every internal balance/cash-flow field and every returned money value must have an unambiguous money basis.

### 2.6 Forward retirement simulation defines FIRE feasibility

The primary FIRE result is an **accessibility-aware forward retirement feasibility test**, not a withdrawal-rate multiple and not an analytical present-value threshold by itself.

At each candidate FIRE month, the model asks:

> Starting from this household's actual candidate-date balances and accessibility state, can the normal retirement plan fund every required month through the projection end and meet the target ending balance?

The authoritative candidate test is the full monthly retirement simulation under the normal return assumptions, including person-attributed non-super balances and progressive ordinary investment taxation after retirement.

Present-value calculations are explanatory only:

- no analytical estimate rejects a candidate: every candidate receives the full simulation (§14.2, §14.9);
- the living/mortgage/post-super decomposition is an explanatory analytical estimate (§14.2–14.7);
- the headline accessible capital requirement is solved from the authoritative forward simulation and can differ from the analytical estimate;
- an analytical/simulation difference is therefore not itself a model inconsistency.

The calculation must still respect asset accessibility. Future super can fund obligations only once it becomes accessible and must never be used to satisfy earlier cash flows.

### 2.7 Regulatory posture

The legal position is set by `docs/LEGAL_SELF_ASSESSMENT.md` (30 November 2026, roadmap D9 and D29), which is not legal advice. This section records its result; the display requirements it lists are written chiefly into §26, `UI_DESIGN.md` §3, §3A, §14A and §23, and `DEBT_RECYCLING.md` §18 and §21.

- **Advice.** Both calculators are treated as possibly giving financial product advice, possibly personal advice, in the course of a business (Corporations Act s766B, s911A, s18). Every output stays a number and a description of that number, with no recommendation (§26).
- **Debt Recycling** relates to investments and a home loan, not super, so it is a financial calculator under ASIC Corporations (Generic Calculators) Instrument 2026/41. It is designed to meet s8(1) except (b), which is mostly met: no product promoted, reasonable defaults with the reason shown, purpose, limits, assumptions and present values shown clearly, the not-for-reliance statement, printing and storing, and a copy kept for 7 years. Under (b), every non-statutory assumption is editable except the eventual-sale CGT context, the loan-split sizes, no fees and the others listed in `DEBT_RECYCLING.md` §21.3, which are fixed and shown with their values. That gap is part of accepted risk 3 below.
- **FIRE Planner** relates to super, so 2026/41 excludes it. It does not claim relief under Instrument 2022/603 (D29 A): it uses CPI today's dollars and keeps the national wage-growth proxy, the Sequence risk paths and the condition-of-release assumption fixed. It is still designed to meet every disclosure, printing and record-keeping condition it can.
- **Product-neutral.** No financial product, fund, investment platform, lender or adviser is named or linked in the interface, methodology, exports or the Ko-fi page, other than government sources and Moneysmart. The **Support Ocker Calcs** link to Ko-fi and the service providers named on the Privacy page (GoatCounter and Ko-fi) are not financial products and are exempt. No ads, affiliate links, sponsorship, referral fees or commissions. The publisher of the index history behind the default returns (§6, §28) is named only in the rule file and spec metadata (roadmap D33 (6)).
- **No credit assistance.** No lender or loan product is named or linked, and nothing suggests applying for, increasing or keeping a loan or split with any provider (National Consumer Credit Protection Act s8).
- **No tax agent service.** Tax figures are estimates inside a projection, not a tax-return estimate, and the site never offers tax help (Tax Agent Services Act s90-5, s50-10).
- **No compliance claims.** Nothing on the site, in the Terms or in the README claims ASIC approval, legal compliance or reliance on any relief instrument.

**Accepted risk.** On 30 November 2026 the person who runs the site accepted the remaining risks listed at the end of the self-assessment (D29 C): unlicensed advice; FIRE not covered by relief; Debt Recycling's relief depending on every s8 condition being kept, including the fixed assumptions under s8(1)(b); misleading conduct; consumer guarantees; personal liability; third parties (Ko-fi, GoatCounter, Gmail); and that the assessment may be wrong. No CS 74 submission is made. On 1 December 2026 they also accepted the accent on Debt Recycling's **Highest estimate** card (roadmap D32 (1)), which makes the marker look more like a recommendation and weakens the case for Instrument 2026/41, and an 8.0% default return in both calculators, based on 30 years of share index history (D33 (4), (7)).

**Recheck at each rule refresh (R).** Instrument 2022/603's repeal on 1 July 2027 and the outcome of CS 74 (closes 23 December 2026; proposed new end 1 July 2032); Instrument 2026/41's repeal on 1 April 2031 and any change to its s6 or s8; any reissue of RG 276, RG 36, RG 244 or RG 175; and the other dates in the self-assessment's "Dates to recheck". A change updates the self-assessment and this section in the same pull request.

### 2.8 Core financial independence, retirement strategy readiness and sequence risk

The model distinguishes the core financial-independence threshold from the date at which the household's selected retirement strategy is ready.

`financialIndependenceDate` is the earliest chronological candidate month whose **authoritative normal forward retirement simulation is feasible**. It is independent of:

- `retirementCashReserveMonths`,
- `additionalWorkAfterFireMonths`,
- and all SOR stressed-return paths.

Every candidate is tested by the authoritative forward simulation. No analytical estimate rejects a candidate (§14.2).

A selected retirement cash reserve is an additional strategy requirement. It can delay actual retirement because the full reserve must be fundable from accessible non-super wealth at retirement while the remaining invested state still supports the ordinary/base retirement plan under the same authoritative normal simulation.

The household does not progressively move working assets into a zero-return retirement reserve before retirement. Working accumulation remains unchanged. The reserve is split only when testing a candidate retirement month.

The SOR stressed-return paths are downstream stress tests. Their pass/fail outcomes must not move `financialIndependenceDate`, `strategyReadyDate` or `fireDate`, alter `fireNumberTodayReal`, or redefine the core FIRE capital requirement.

## 3. Scope for v1

### Included

- one or two adults,
- Australian resident individual income tax,
- Low Income Tax Offset where applicable,
- Working Australians Tax Offset from its enacted commencement date,
- the statutory standard work-expense deduction using the v1 single-deductions-input simplification,
- Medicare levy including low-income reduction logic supported by available v1 household data,
- employment income and bonuses,
- salary sacrifice,
- employer superannuation guarantee,
- concessional contributions tax,
- Division 293 tax,
- Division 296 large-balance detection and warning only (no separate Division 296 tax calculation),
- concessional-cap headroom and current-year contribution validation,
- non-super investment accumulation and retirement using person-attributed balances for couples,
- optional simplified debt recycling for mortgages, including separate private/deductible debt state, linked debt-recycled investments, owner attribution, and progressive retirement deduction treatment,
- simplified tax treatment of investment income, franking credits and future capital gains,
- super accumulation with investment tax derived from pre-tax-after-fee return assumptions,
- one or more principal-and-interest mortgages/splits including a ring-fenced minimum offset balance,
- simulation-authoritative FIRE feasibility (§2.6, §14.9), with an explanatory analytical capital decomposition,
- monthly retirement simulation as the authoritative normal-return feasibility and detailed-projection engine,
- person-specific super access timing for couples,
- signed post-super-access funding-gap calculation,
- optional additional months of work after core financial independence,
- a dedicated retirement cash reserve required in full before a reserve-aware retirement date can qualify,
- a separate `strategyReadyDate` that preserves the earlier core `financialIndependenceDate`,
- deterministic sequence-of-returns stress testing at the final planned retirement date,
- preservation age / super condition-of-release assumption,
- retirement drawdown,
- Age Pension age, income test, assets test, and deeming,
- a configurable target age and target ending balance,
- current and legislated future rule changes known to the rule set,
- explicit deterministic projection of approved statutory CPI/AWOTE-linked rule values using the §4.7 proxies and statutory timing/rounding.

### Explicitly excluded from v1

Unless later added as a dedicated module, v1 does **not** model:

- HELP/HECS repayments,
- Medicare Levy Surcharge,
- private health insurance rebate,
- detailed itemised personal tax deductions beyond a user-entered deduction amount,
- Family Tax Benefit or childcare subsidy,
- defined-benefit super,
- transition-to-retirement strategies,
- one partner retiring, or reducing work, before the other — the household is modelled as stopping employment together on a single `fireDate` (§13.2); only *super access* and *Age Pension* timing are person-specific, not the retirement date itself,
- early release of super,
- non-concessional contribution strategies,
- downsizer contributions,
- carry-forward concessional contributions,
- a separate Division 296 tax/earnings calculation (v1 warning-only treatment applies),
- detailed CGT parcel accounting, exact tax-lot holding periods, or user-entered historical cost bases in the core FIRE engine; the standalone Debt Recycling calculator keeps only the aggregate future cost-base state and the limited Stepped holding and acquisition-month state in `DEBT_RECYCLING.md` §2.3 and §15, and FIRE has no parcel-level tax lots,
- tax on capital gains already embedded in the opening non-super balance, beyond the single optional household-aggregate approximation `currentUnrealisedCapitalGain` (§5.3),
- detailed AMIT/tax-statement component modelling, foreign tax offsets, or parcel-level franking entitlement testing,
- capital-loss carry-forward / tax-loss harvesting,
- investment property tax/depreciation,
- non-mortgage debt types/strategies,
- Rent Assistance,
- DVA pensions,
- Home Equity Access Scheme,
- Age Pension transitional-rate rules,
- overseas social-security agreements,
- detailed minimum pension drawdown rules,
- estate tax/legal outcomes,
- stochastic/Monte Carlo returns,
- success probabilities or randomised volatility,
- historical return bootstrap sampling,
- user-editable SOR crash paths or recovery periods,
- automatic replenishment of the retirement cash reserve,
- dynamic retirement-spending cuts triggered by market falls.

Excluded items must be visible in user-facing assumptions/limitations; they must not be silently implied to be included.

---

## 4. Time, money, annualisation, and numeric conventions

### 4.1 Projection frequency and month boundary

The projection runs monthly.

A projection month is identified by the first day of the month. The model intentionally uses a simplified month-end cash-flow convention rather than daily or partial-month modelling.

Every engine date that identifies a month, including `financialIndependenceDate`, `strategyReadyDate` and `fireDate`, is the first day of that month. §14.11 defines those three dates and how they are found.

`fireDate` is the first retired month. The month before `fireDate` is the final working month.

If `asOfDate` is not the first day of a month, the engine begins projection activity on the first day of the following month. The partial month between `asOfDate` and that date is ignored in v1.

### 4.2 Monthly event ordering

For every projection month, use this ordering consistently:

```text
opening balances/state
    ↓
start-of-month transition events that are defined to occur immediately
(e.g. `pay_off` at the start of the first retired month)
    ↓
investment return components and debt interest accrue on balances remaining after those transitions
    ↓
for a normal retired month: settle the change in each person's progressive FY ordinary-investment-tax liability/refund
    ↓
end-of-month employment cash flows and super contributions, where still working
    ↓
end-of-month non-employment income / Age Pension
    ↓
end-of-month living expenses and debt payments
    ↓
end-of-month retirement withdrawals / surplus investment
    ↓
closing balances/state
```

The progressive retirement-tax settlement occurs after the month's investment income/franking has been generated and after debt interest is known, so FIRE debt recycling values deductible interest in the same taxable-income context. It occurs before Age Pension assessment and withdrawals so the tax cashflow is reflected in the financial-asset state used later in the month.

Working accumulation uses the balance-independent effective investment-tax return (§7.9) and therefore has no separate progressive investment-tax settlement step. Stressed SOR paths use the effective-return exception in §6.1.2.

Recurring cash flows are otherwise treated as end-of-month cash flows. Present-value helpers for recurring monthly cash flows must use the same convention.

### 4.3 Events occurring during a month

The engine tracks exact DOBs and exact rule effective dates, but v1 does not prorate within a month. A person born on 29 February reaches each age on 28 February in a year that is not a leap year; this applies to every age in the model (preservation age, the unrestricted-access age, Age Pension age and `targetAge`).

For eligibility events that occur during a projection month, use the state applicable at the **end of that month** for that month's end-of-month transactions.

Examples:

- a person turning preservation age on 17 September can access super for the September end-of-month retirement cash flow if the modelled condition of release is otherwise satisfied,
- a person reaching Age Pension age during September is treated as age-eligible for the September end-of-month pension calculation,
- a rule change effective during a month applies to the end-of-month transaction if it is effective by that date.

Balance returns for the month use the account phase/status applicable after any start-of-month transitions. A super-access event that occurs later during the month can permit an end-of-month withdrawal, but it does not retrospectively change the return applied earlier in that month.

This is an intentional v1 simplification.

### 4.4 Nominal calculations and real reporting

All internal projection balances and cash flows are nominal at their transaction date.

Elapsed time for escalation and real/nominal conversion is counted in whole calendar months: every amount in a projection month is valued at `calendarMonthsBetween(first day of the asOfDate month, projection month) / 12` years from the as-of date. No partial-month adjustment is made (§4.1, §4.3).

For a nominal effective annual investment return `r`:

```text
nominalMonthlyReturn = (1 + r)^(1/12) - 1
```

For inflation `i`, the equivalent real return is available for reporting/PV reasoning as:

```text
realAnnualReturn = (1 + r) / (1 + i) - 1
realMonthlyReturn = (1 + realAnnualReturn)^(1/12) - 1
```

Do **not** approximate investment returns as `annualReturn / 12`.

Mortgage interest uses the separate loan convention in Section 12: `annualInterestRate / 12`.

All normal forecast outputs are converted to as-of-date real dollars before display. The exceptions are labelled nominal (§2.5): the **Future dollars** basis of **Projection by year** and the CSV exports (`UI_DESIGN.md` §16, §3A). This follows the useful presentation principle in ASIC RG 276 that future retirement estimates should be understandable in today's dollars; this specification uses RG 276 as a design benchmark and does not claim that the application falls within or complies with that relief framework.

### 4.5 Salary, bonus, deductions, and contribution annualisation

v1 deliberately does **not** collect financial-year-to-date figures.

The following inputs represent assumed **full-financial-year totals/run rates**
under the scenario:

- annual salary excluding super,
- annual bonus,
- annual salary sacrifice,
- annual tax deductions.

`annualTaxDeductions` remains one deliberately simple input. It means the
person's **expected total annual deductible amount for the modelled income
year**, rather than an itemised tax-return breakdown.

From the 2026–27 income year, the engine applies the enacted standard
work-expense deduction as a minimum. §7.1 defines `effectiveAnnualTaxDeductions`
and the single-input simplification, and §7.5 defines how the same deductions
reduce labour income for WATO. Both approximations must be documented in the
assumptions/methodology summary.

Use annual figures as annualised/end-of-year scenario assumptions. Derive
monthly employment cash flows by dividing by 12 and apply them only in projected
months in which the person is working. Current-year balances are not reconciled
back to YTD salary, tax, or contributions.

Annual tax used for monthly employment cash flow is therefore an annualised
withholding-style approximation: calculate tax from the assumed full-year
income/deduction figures and divide it by 12. The engine does not perform a
tax-return true-up when the projection begins part-way through a financial year
or when retirement occurs part-way through a future financial year.

Concessional-cap headroom shown to the user is calculated from the supplied
full-financial-year contribution assumptions, not from inferred YTD activity.

Conceptually:

```text
monthlySalary = annualSalary / 12
monthlyBonus = annualBonus / 12
monthlySalarySacrifice = annualSalarySacrifice / 12
monthlyTax = annualModelledTax / 12
monthlyNetSuperContribution = annualNetSuperContribution / 12
```

Future annual salary/expense values are escalated consistently with inflation
and any explicit real growth assumptions before annualised tax/contribution
calculations are performed.

Because no YTD data is collected, concessional contribution headroom is a
**projected full-financial-year headroom under the scenario assumptions**, not
an estimate of how much the person can still contribute from the current date.

### 4.6 Salary and spending growth

Salary and expenses are entered in as-of-date dollars.

Default behaviour:

- expenses maintain constant real purchasing power,
- salary maintains constant real purchasing power,
- an optional real salary growth rate can be supplied per person.

The engine therefore converts them into the appropriate future nominal amounts before applying them to nominal projection state.

For salary, v1 deliberately uses the simple additive relationship:

```text
nominal salary growth = inflation + real salary growth
```

The two rates are not compounded.

Bonus uses the same additive relationship as salary:

```text
nominal bonus growth = inflation + real salary growth
```

Annual salary sacrifice and annual tax deductions grow with inflation only. A person in **Max super** (§9.3) has no fixed salary sacrifice to grow: their contribution is recalculated each month from that month's salary, bonus and super rules (roadmap D33 (10), (11)).

### 4.7 Future government rule continuation

The application must distinguish known legislation from modelling assumptions.
Continuation policy is assigned **per rule value**, not through one global
assumption.

```ts
type FutureRulePolicy =
  | 'legislated_schedule'
  | 'statutory_indexation'
  | 'hold_nominal';
```

Priority:

1. if an explicit future value/effective date is already legislated, use
   `legislated_schedule`,
2. if the rule has a statutory indexation mechanism that v1 can project
   reasonably, use `statutory_indexation`,
3. otherwise hold the last known value nominally using `hold_nominal`.

Do not invent future tax brackets, statutory rates, or government policy.

### CPI-linked statutory values

Where a government parameter is statutorily CPI-indexed and future official CPI
observations are unknowable, v1 uses the user's `inflation` assumption as an
**explicit deterministic CPI projection proxy**.

The rule module must still preserve the applicable:

- statutory adjustment date/frequency,
- increment or rounding rule,
- non-decrease/freeze rule where applicable,
- source/provenance.

This CPI proxy is used for v1 government-rule projection where specified,
including relevant:

- Age Pension assets-test free areas,
- Age Pension income-test free areas,
- Age Pension deeming thresholds,
- general transfer balance cap,
- Division 296 thresholds used for warning detection.

The UI/methodology must state that actual future published indexed values can
differ.

### Wage/AWOTE-linked statutory values

Do **not** use an individual's personal salary-growth assumption as a proxy for
national AWOTE/wage indexation.

For v1, national nominal wage growth used only for statutory-rule projection is:

```text
national nominal wage growth =
  user inflation
  + 1.2% fixed real national wage-growth assumption
```

The 1.2% real component is an internal modelling assumption derived from the
current ASIC long-term benchmark relationship of approximately 3.7% nominal
wage inflation and 2.5% price inflation. It is **not** a user salary assumption
and is not a routine editable UI field in v1.

Use this national wage proxy only for rule families that require it, including:

- general concessional contributions cap,
- maximum contribution base.

Preserve each rule's statutory timing, index basis, and rounding/increment
mechanism.

### Rules that are not automatically indexed

Do not CPI-escalate or wage-escalate values merely because they are monetary
thresholds.

Examples that remain versioned/held unless legislation changes them include:

- resident income-tax brackets after the final enacted schedule,
- Medicare low-income thresholds after the final enacted income-year version,
- LITO amounts/thresholds,
- WATO maximum amount,
- SG rate,
- Division 293 threshold,
- deeming rates.

### Maximum Age Pension rate approximation

The combined maximum Age Pension rate is a deliberate v1 approximation.

Rather than reproducing every component's CPI/PBLCI/MTAWE benchmarking process,
project the current combined maximum rate using the user's inflation assumption
at the normal March/September pension adjustment points.

This is materially preferable to freezing the pension rate nominally while
avoiding a disproportionate Centrelink-indexation engine. The result must carry
an `AGE_PENSION_RATE_INDEXATION_APPROXIMATED` warning whenever the result
includes a positive Age Pension payment in any month whose maximum rate was
projected by this approximation rather than taken from a rule version.

The result must identify:

- the explicit rule horizon,
- continuation policy used by each material rule family,
- projected/indexed versus held values,
- any approximation warning.

If a statutory indexation mechanism cannot be supported adequately, fall back to
`hold_nominal` and emit `UNSUPPORTED_RULE_INDEXATION` rather than silently
inventing a value.

### Per-value continuation conventions (v1)

These conventions apply the policies above to each rule value (decision D18 in `ROADMAP.md`):

- **Explicit horizon.** A value is explicit while the date is on or before its own `metadata.effectiveTo` (always, if it has none). After that it is continued by its own `futurePolicy`. The version window still selects which version is in force.
- **Steps.** An annually indexed value takes one step for each 1 July after its `effectiveTo`, up to the date; the maximum Age Pension rate takes one half-year step for each 20 March and 20 September (§16.10). Steps count from the latest explicit value of that member, never from fixed dates.
- **No decrease.** Every indexed value is compounded at `max(0, proxy rate)`, so a negative inflation assumption never lowers a projected government value. This includes the maximum-rate approximation.
- **Statutory base.** A rule value may carry an unrounded statutory base amount; projection then compounds from it rather than from the rounded published figure. Where none is recorded, the published figure is the base, a known limitation recorded in `docs/CONFIDENCE.md`.
- **Held values.** `hold_nominal`, and `legislated_schedule` after its last scheduled value, hold the last explicit value. A value used past its horizon counts as projected for `RULES_PROJECTED_BEYOND_KNOWN_HORIZON`, whether indexed or held.
- **Unsupported.** A `statutory_indexation` value with no supported method in the continuation registry (`src/rules/continuation.ts`) is held and raises `UNSUPPORTED_RULE_INDEXATION`.

### 4.8 Numeric precision and rounding

Financial calculations use full JavaScript numeric precision. Do not round intermediate balances to cents, dollars, or displayed values unless the applicable government rule explicitly requires a statutory rounding step.

Comparisons and solvers must use unrounded internal values.

Required conventions (display precision applies only to what the UI shows):

```text
solver monetary tolerance              $1
headline projected monetary values     nearest 3 significant figures
detailed future projected values       nearest $100 for display
reconciliation tables                   nearest $1 for display (UI_DESIGN §16, §3A)
CSV exports                             nearest cent
current balances / user inputs          nearest $1 for display/input
statutory thresholds                    display exact rule value
percentage inputs                       up to 2 decimal places (e.g. 5.84%)
internal percentages                    unrounded supplied/stored value
```

The three-significant-figure headline convention is adopted as an anti-false-precision presentation principle consistent with ASIC RG 276's treatment of retirement estimates. It is a display rule only and must never feed back into the calculation engine.

Where legislation or an official calculation method sets a different rounding for a government value, its rule module must apply that rounding.

## 5. Input model

```ts
export interface FireInputs {
  asOfDate: ISODate;

  household: HouseholdInputs;
  assumptions: ModelAssumptions;
  people: PersonInputs[]; // length 1 or 2

  nonSuper: NonSuperInputs;
  expenses: ExpenseItem[];
  debts: DebtInput[];
}
```

### 5.1 Household

```ts
export interface HouseholdInputs {
  relationshipStatus: 'single' | 'couple';
  homeownership: 'homeowner' | 'nonHomeowner';

  // Simplifies Age Pension residence rules in v1.
  assumeAgePensionResidenceEligible: boolean;
}
```

`homeownership` is the Age Pension homeowner status (§16). v1 mortgages are debt on the household's own home, so a `nonHomeowner` household must have no mortgage, and a homeowner with no mortgage has an empty `debts` list (§5.5).

If `relationshipStatus === 'single'`, `people.length` must be 1.

If `relationshipStatus === 'couple'`, `people.length` must be 2.

### 5.2 Person

```ts
export interface PersonInputs {
  id: string;
  dateOfBirth: ISODate;

  superBalance: number;

  annualSalaryExcludingSuper: number;
  annualBonus: number;
  annualSalarySacrifice: number;

  // How the extra concessional contribution is set (§9.3). 'amount' (the
  // default when absent) uses annualSalarySacrifice. 'max_super' ignores
  // annualSalarySacrifice (the adapter sends 0) and contributes up to the
  // general concessional cap each month. The TypeScript type is the only
  // guard on its value, as for division293PaymentSource; §19 has no
  // validation code for it.
  extraContributionMode?: 'amount' | 'max_super';

  // Expected total annual deductions for the modelled income year. From
  // 2026–27 the engine applies at least the statutory standard work-expense
  // deduction where eligible. v1 does not split work-related and other
  // deductions into separate user inputs.
  annualTaxDeductions: number;

  employerSuperRate?: number; // defaults to rule-set SG rate

  // Whether this person's employer pays super on the entered annual bonus.
  // This is a supported per-person public input because employment arrangements
  // differ. When false, annualBonus is excluded from employer-SG qualifying
  // earnings. When true, it is included subject to the maximum contribution base.
  bonusQualifiesForSuper: boolean;

  // Engine-level representation of the Division 293 payment source.
  // The supported product UI exposes one household-level choice and maps the
  // same value to every person before calculation. The engine retains this
  // per-person field so the tax calculation remains person-specific. Defaults
  // to 'cash' if omitted.
  division293PaymentSource?: 'super' | 'cash';

  realSalaryGrowth?: number;
}
```

### 5.3 Non-super investments

```ts
export interface NonSuperInputs {
  balance: number;

  // Optional approximate unrealised capital gain already embedded in the
  // current non-super market value at the as-of date. Blank/omitted means 0.
  // This is an aggregate opening-gain input, not a tax-lot/cost-base history.
  currentUnrealisedCapitalGain?: number;

  // Ownership of the opening ordinary/direct non-super pool at the as-of date.
  // Any split; single-person households map that person's id to 1.0 and
  // couple shares must sum to 1.0.
  ownershipShareByPerson: Record<string, number>;

  // Ownership of future ordinary/direct non-super additions. For a couple one
  // of Person A (1/0), Person B (0/1) or Joint 50/50; for a single person
  // that person's id maps to 1.0.
  futureAdditionsOwnershipShareByPerson: Record<string, number>;
}
```

Ordinary/direct non-super ownership has two parts:

- `nonSuper.ownershipShareByPerson` is the **current split** of the opening ordinary/direct pool. For a couple it is any split from `0/100` to `100/0`; the UI collects it as one editable percentage for the first person, with the partner's share derived as the remainder (`UI_DESIGN.md` §7).
- `nonSuper.futureAdditionsOwnershipShareByPerson` is the owner of every future ordinary/direct addition to non-super, including excess offset invested at model start (§12.2) or released later, and the direct remainder after debt recycling. For a couple it is one of three choices: Person A, Person B or Joint 50/50 (`1/0`, `0/1`, `0.5/0.5`).

Debt-recycled investments use their own owner choice (§5.5), also limited to those three choices. For a single person every ownership map is 100% that person.

Once invested, each addition stays with its owner: the opening split is not rebalanced towards the future-additions choice.

When debt recycling is enabled, `debtRecycling.currentDebtRecycledInvestmentsBalance` in §5.5 identifies the current market value of debt-recycled investments that is already included inside `nonSuper.balance`. The remainder is the opening ordinary/direct pool:

```text
openingDebtRecycledNonSuper =
  currentDebtRecycledInvestmentsBalance

openingOrdinaryNonSuper =
  nonSuper.balance - openingDebtRecycledNonSuper
```

The opening ordinary/direct pool is attributed using `nonSuper.ownershipShareByPerson`, and later ordinary/direct additions using `nonSuper.futureAdditionsOwnershipShareByPerson`. The current debt-recycled pool, future debt-recycled additions and deductible-interest attribution use the debt-recycling ownership choice in §5.5. All existing deductible debt is assumed to belong to that same selected debt-recycling ownership setting. V1 does not ask for separate historical owners.

The engine therefore retains both person attribution and an internal ordinary/direct versus debt-recycled sub-ledger. Household accessibility, withdrawal capacity and Age Pension asset assessment continue to use the combined non-super balance.

The current debt-recycled market value is an aggregate linkage input, not tax-lot history. V1 does not ask for acquisition prices, purchase dates, parcel-level units or historical redraw tracing. The aggregate linked pool is used only for the simplified deductibility-preservation rule in §13.5.

Retirement withdrawals from non-super for spending and the retirement cash reserve are pro rata across current positive person-attributed balances. Sales that fund a person's progressive investment-tax liability draw first from that person's balance (§7.9.6). Within each person's non-super balance, an explicit withdrawal/transfer out of investments is allocated pro rata across that person's ordinary/direct and debt-recycled sub-balances. This is deterministic and not tax optimisation.

When more than one mortgage has debt recycling enabled, the sum of their `currentDebtRecycledInvestmentsBalance` values must not exceed `nonSuper.balance`; validation rejects a larger total.

`nonSuper.balance` must **exclude the entire `currentOffsetBalance`**. Offset cash and investable non-super wealth are separate asset states and must never be double-counted.

Non-super returns are entered **after investment fees but before personal investment tax**. Each person's attributed balance receives the applicable person-specific effective after-tax return from §7.9. Household non-super is the sum of those attributed balances. Detailed CGT parcel accounting is intentionally not required.

`currentUnrealisedCapitalGain` is an optional approximation of capital gain already embedded in the opening `nonSuper.balance`. If omitted or left blank in the UI, use `0`: only capital growth generated after projection start is taxed.

Validation requires:

```text
0 <= currentUnrealisedCapitalGain <= nonSuper.balance
```

The input is one household aggregate. At model start allocate it pro rata by opening market value across the ordinary/direct and, when present, debt-recycled opening investment pools; then attribute each pool using that pool's ownership rule above. Do not ask for separate gains by owner, fund, parcel or debt-recycled/direct pool.

The opening embedded gain is tracked only to approximate tax when the corresponding opening holdings are actually sold or transferred out of investments under §7.9.4A. It does not change the displayed/current market value, does not create an immediate tax bill, and does not replace the continuous future-CGT drag on capital growth generated after projection start.

### 5.4 Expenses

```ts
export interface ExpenseItem {
  id: string;
  name: string;
  category?: string;

  annualAmount: number;

  // 1.0 means the item maintains purchasing power with CPI.
  // 0.0 means nominally fixed. Values above/below are permitted.
  inflationMultiplier?: number;

  // Optional retirement-only adjustment, e.g. 0.8 means 20% lower after FIRE.
  retirementMultiplier?: number;

  startDate?: ISODate;
  endDate?: ISODate;
}
```

Expense inflation is applied as an effective annual growth rate, over the elapsed time defined in §4.4:

```text
expenseNominalGrowth = (1 + inflation)^(inflationMultiplier) - 1
```

If `inflationMultiplier` is omitted, default to `1.0`. If `retirementMultiplier` is omitted, default to `1.0`. `retirementMultiplier` applies in retired months only and scales the expense's own nominal trajectory, whatever its `inflationMultiplier`.

Under the month-end convention (§4.3), an expense applies in a projection month when `startDate`, if given, is on or before the last day of that month and `endDate`, if given, is on or after the last day of that month. A start date part-way through a month therefore includes that month; an end date before the last day of a month excludes it.

Expenses are **after-tax household spending**.

Do not gross-up retirement expenses using marginal tax brackets. The retirement simulation instead models cash available and explicit taxes/cash flows.

### 5.5 Debts

v1 supports principal-and-interest mortgages using the **current forward-looking loan state**, rather than attempting to reconstruct loan history from original principal and term.

```ts
export type DebtInput = MortgageInput;

export interface MortgageInput {
  id: string;
  name: string;
  type: 'mortgage';

  currentPrincipalBalance: number;
  scheduledMonthlyRepaymentExcludingFees: number;
  annualInterestRate: number;
  annualFees: number;

  repaymentType: 'principalAndInterest';

  // Actual cash currently held in the mortgage offset at the as-of date.
  // This amount must be excluded from nonSuper.balance.
  currentOffsetBalance: number;

  // Minimum portion of offset cash that must remain ring-fenced as the
  // household Emergency fund while the mortgage exists.
  minimumRingfencedOffsetBalance: number;

  // Working-period strategy. When true, positive cash that would otherwise
  // become ordinary non-super is retained in offset up to useful capacity.
  // Mutually exclusive with enabled debt recycling.
  prioritiseOffsetDuringAccumulation: boolean;

  mortgageAtRetirement:
    | 'continue_repayments'
    | 'pay_off';

  // Optional v1 debt-recycling state. Deductible debt is part of
  // currentPrincipalBalance, not an additional liability.
  debtRecycling?: {
    enabled: boolean;
    currentDeductibleDebt: number;

    // Current market value of debt-recycled investments. This amount is a
    // subset of nonSuper.balance, not an additional asset.
    currentDebtRecycledInvestmentsBalance: number;

    // Ownership used for the current debt-recycled investment pool, future
    // debt-recycled additions, and allocating deductible investment interest.
    // Couple UI supports Person A, Person B, or Joint 50/50.
    ownershipShareByPerson: Record<string, number>;
  };
}
```

`currentOffsetBalance` is the household's actual offset-account cash at the `asOfDate`.

`minimumRingfencedOffsetBalance` is the **Emergency fund floor**: the minimum amount that must remain ring-fenced from ordinary FIRE spending and from the retirement-date mortgage payoff while the mortgage exists.

Validation requires:

```text
currentOffsetBalance >= minimumRingfencedOffsetBalance >= 0
annualFees >= 0
scheduledMonthlyRepaymentExcludingFees > first projected month's modelled interest (§12.1)
```

A repayment equal to the interest would never reduce principal, so it is rejected as not principal-and-interest.

The entire `currentOffsetBalance` must be excluded from `nonSuper.balance`.

At the as-of date:

```text
Emergency fund =
  minimumRingfencedOffsetBalance

current excess offset =
  currentOffsetBalance - minimumRingfencedOffsetBalance
```

How the current excess offset is treated depends on the **working-period strategy**, not on `mortgageAtRetirement`:

- when `prioritiseOffsetDuringAccumulation === true`, retain current excess offset up to useful offset capacity and direct future positive working surplus to offset before ordinary investing;
- when debt recycling is enabled, recycle current excess offset through remaining private debt first under §13.1, then invest any amount above remaining private debt directly;
- otherwise, move current excess offset to ordinary/direct non-super at model start.

`mortgageAtRetirement` controls only the start-of-retirement mortgage treatment. `pay_off` does not imply that offset must be prioritised while working.

Cash above useful offset capacity is released to non-super investments while preserving the Emergency fund.

Historical interest rates, redraws, refinancing history, and past extra repayments remain outside v1. The current principal and current offset are the opening forward-looking mortgage state.

When debt recycling is enabled:

```text
privateDebt = currentPrincipalBalance - currentDeductibleDebt
deductibleDebt = currentDeductibleDebt
privateDebt + deductibleDebt = currentPrincipalBalance
```

`currentDeductibleDebt` does not sit alongside the mortgage as an additional loan balance.

Debt recycling is compatible with either `mortgageAtRetirement` choice. `pay_off` clears both private and deductible mortgage debt at the retirement transition; any debt-recycled investments that remain after the payoff continue as unleveraged non-super investments under the debt-recycling ownership choice.

Debt recycling is **not** compatible with `prioritiseOffsetDuringAccumulation === true`. Those are alternative working-period uses of the same household cash, so the exclusion is household-wide: if any mortgage has `prioritiseOffsetDuringAccumulation === true`, debt recycling must be off on every mortgage. The UI must prevent that combination and domain validation must reject it independently.

When debt recycling is disabled, the calculation state contains no opening deductible mortgage debt and no separately identified current debt-recycled investment pool. For calculation purposes:

```text
currentDeductibleDebt = 0
currentDebtRecycledInvestmentsBalance = 0
```

The ring-fenced Emergency fund is never recyclable. The offset applies to private/non-deductible debt first and, only when private debt is fully offset, to deductible debt as specified in §12.1. Deductible interest is the interest actually incurred after that offset ordering.

Multiple mortgage debts/splits are supported. Non-mortgage debt types are outside v1 (§3). `DebtInput` is a discriminated union so that any later debt type is a new member rather than extra mortgage fields.

## 6. Model assumptions

```ts
export interface ModelAssumptions {
  inflation: number;

  // Expected nominal total returns after investment/product fees but before
  // personal or super-fund investment tax. Franking credits are modelled
  // separately and are therefore not included in these return inputs.
  nonSuperNominalReturnAfterFeesBeforeTax: number;
  superNominalReturnAfterFeesBeforeTax: number;

  // Fraction of total return expected to arise as cash investment income /
  // distributions. Capital-growth share is derived as 1 - incomeReturnShare.
  // v1 applies the same return composition to non-super and super portfolios.
  incomeReturnShare: number;

  // Franking credits as a fraction of cash investment income, e.g. 0.17 means
  // estimated franking credits equal to 17% of cash distributions.
  frankingCreditRate: number;

  targetAge: number; // whole years, e.g. 100
  targetEndingBalanceReal: number; // 0 means no ending target

  // Minimum employment period after core financial independence is first reached.
  // Time spent waiting for reserve readiness counts toward this duration.
  additionalWorkAfterFireMonths: number; // whole months, >= 0; 0 means none

  // Dedicated retirement cash reserve, expressed as months of modelled
  // retirement living expenses. Zero means no dedicated reserve.
  retirementCashReserveMonths: number; // finite and >= 0
}
```

Government-rule projection also uses the non-user-facing CPI and national wage-growth proxies defined in §4.7. They are not `ModelAssumptions` fields. They must be included in `assumptionsSummary` / rule methodology so the projection remains inspectable without cluttering the normal input UI.

Return inputs are deliberately separated from investment tax.

The user supplies two **after-fee, before-investment-tax** nominal total-return assumptions:

- one for investments outside super,
- one for the underlying super portfolio.

The engine then derives the effective return for each tax environment:

- non-super — person-specific tax treatment applied to person-attributed non-super balances, with ordinary/direct and debt-recycled additions allowed to use different supported ownership choices,
- super accumulation — simplified fund investment tax including franking credits and the ordinary super CGT concession,
- retirement-phase super — zero ordinary earnings tax, with available franking credits added to the return.

`incomeReturnShare` and `frankingCreditRate` are shared portfolio-composition assumptions in v1 to keep the input set compact. If a user's non-super and super portfolios have materially different income/franking characteristics, the result is an approximation. Separate return profiles are outside v1.

The built-in default return values come from long-run share index history (roadmap D32 (2), D33 (4)–(8)). Every return/composition field remains user-editable, nothing in the engine depends on where a default came from, and defaults are presented as assumptions, not recommendations. Product defaults are versioned separately from government rule data, in `src/rules/returnAssumptions/<version>.ts`. That folder isn't part of the government rule repository, `ruleSetSummary`, **Government values used** or `RULE_REFRESH` (§20). Each version holds:

- the portfolio mix: 40% Australian shares and 60% international shares (unhedged), rebalanced each year;
- the financial-year total returns for each asset class, 1996–97 to 2025–26, from the 2026 Vanguard Index Chart (Andex Charts data, June 2026), with the source URL and retrieval date (§28);
- CPI over the same period, from RBA Table G1 (series GCPIAG): 46.31 at June 1996 and 102.31 at June 2026, 2.68% a year (§28);
- the method: the mix's yearly-rebalanced annualised nominal return over the period (8.93%), converted to a real return over the period with the CPI figure (6.09%), then the default Inflation (2.5%) added back multiplicatively and a 0.3% a year fee allowance subtracted (8.44%), rounded down to the nearest 0.5%;
- the resulting defaults: `nonSuperNominalReturnAfterFeesBeforeTax` and `superNominalReturnAfterFeesBeforeTax` both **0.08**, the standalone Debt Recycling example's expected return **0.08** (`UI_DESIGN.md` §3A; D33 (7)), `incomeReturnShare` **0.35** and `frankingCreditRate` **0.17**, the last two estimates for the same mix (about 4% yields on Australian shares and 2% on international shares, Australian dividends about 70% franked).

A unit test recomputes the return default from the stored yearly returns, CPI, mix, fee allowance and default Inflation with the stated rounding, so the default can't drift from its source (§23.1). The same figure applies in super and outside super because both inputs are before-tax returns on the same mix and the engine applies each environment's tax (D33 (5)). The rule file is rechecked when a new Index Chart is published each July (roadmap R).

The model's deterministic return path must use the derived effective return from §7.9 consistently in accumulation, present-value discounting/projection and retirement simulation. The engine has no after-tax return inputs.

Saved drafts that hold after-tax return assumptions from an earlier schema are migrated without inverting them, as `UI_DESIGN.md` §23 ("Schema v6 investment-return migration") defines.

`targetAge` uses the policy:

```text
projection ends when the youngest household member reaches targetAge
```

`projectionEndDate` is the first day of the month in which the youngest household member reaches `targetAge`. That month is the final projected month and is processed in full under the month-end convention (§4.3). The engine must return `projectionEndDate`, and it must fall on or after the first projection month (§4.1).

`targetEndingBalanceReal` applies to **ending investable assets**: non-super, super in every phase whether or not its owner could access it at the projection end, and any remaining retirement cash reserve. It excludes the ring-fenced offset/emergency cash. The Emergency fund is reported separately (`ringfencedOffsetEmergencyCashReal`, §17–18) and is not available to satisfy retirement spending or the investable legacy target in v1.

v1 does not model mortality, survivor spending changes, or widow/widower Age Pension transitions. Both household members remain in the scenario until the projection end date.

### 6.1 Deterministic sequence-of-returns stress testing

Once a valid reserve-aware `fireDate` has been established and the ordinary/base retirement result has been validated, report four deterministic return paths:

```ts
export type SequenceOfReturnsScenarioId =
  | 'expected'
  | 'early_downturn'
  | 'market_crash'
  | 'extended_downturn';
```

Scenario order is fixed:

1. `expected`
2. `early_downturn`
3. `market_crash`
4. `extended_downturn`

The fixed early annual effective return paths are:

```text
Expected
  use the authoritative normal retirement simulation

Early downturn
  retirement year 1 = -10%
  retirement year 2 =   0%

Market crash
  retirement year 1 = -40%

Extended downturn
  retirement year 1 = -13%
  retirement year 2 = -17%
  retirement year 3 = -20%
```

These are stylised global-equity stresses for an equity-heavy FIRE portfolio. They are not forecasts, probabilities, literal historical replicas, or statements about a specific index/currency exposure.

#### 6.1.1 Retirement-year convention

Stress years are measured from `fireDate`, not the calendar year:

```text
retirement year 1  = months 1–12 beginning at fireDate
retirement year 2  = months 13–24
...
retirement year 10 = months 109–120
```

Convert every annual scenario or recovery return to a monthly effective return using:

```text
monthlyReturn = (1 + annualReturn)^(1 / 12) - 1
```

Do not divide annual investment returns by 12.

#### 6.1.2 Tax-treatment boundary

The `expected` scenario is the same normal retirement path used by the authoritative FIRE simulation. It therefore uses the progressive retirement ordinary-investment-tax settlement in §7.9.

The three stressed SOR scenarios use the **effective-return override** tax contract. Their fixed stress-year returns, solved recovery returns and later normal returns are already effective nominal returns for the relevant account environment. Do not apply the progressive ordinary investment-income tax settlement on top of those effective SOR returns.

This avoids double taxation. It also means the stressed paths are not an exact tax-accounting counterpart of the `expected` path. This is an explicit v1 modelling limitation: v1 does not model SOR with before-tax stress returns and an explicit income/capital split.

#### 6.1.3 Same 10-year compound-return rule for stressed paths

For each stressed return environment, calculate the 120-month normal benchmark using the balance-independent analytical/effective return schedule from §7.9, not the progressive `expected` cash-tax path:

```text
normalTenYearFactor(environment) =
  product over retirement months 1..120 of
  (1 + analyticalNormalMonthlyReturn(environment, month))
```

For fixed stressed annual returns `s1 ... sk`, `n = 10 - k` whole recovery years, and analytical ten-year factor `G`:

```text
(1 + q)^n =
  G / product(1 + si)
```

so:

```text
q =
  [G / product(1 + si)]^(1 / n) - 1
```

Calculate `q` independently for non-super, super accumulation and super retirement phase. Use full numeric precision.

From retirement year 11 onward, stressed scenarios resume the same analytical/effective normal return schedule used to construct the benchmark. Progressive ordinary investment tax is not added separately to a stressed SOR path.

#### 6.1.4 Sequence invariant

With withdrawals, contributions, taxes/cash flows, debt cash flows, Age Pension and reserve movements disabled, each stressed environment must have the same invested balance at the end of retirement month 120 as its corresponding analytical normal reference path when both start from the same balance.

This invariant is about the stressed effective-return contract. It is not an assertion that a stressed SOR path must equal the progressive-tax `expected` scenario under otherwise identical balances.

#### 6.1.5 Relationship to retirement-date search

The selected retirement cash reserve participates in the retirement-date search under §14.11. The SOR stressed-return paths do not.

After `fireDate` is established:

- all four scenarios start from the same reserve-aware retirement state,
- `expected` reuses/reruns the authoritative normal progressive-tax retirement simulation,
- the three stress scenarios use the effective-return contract in §6.1.2,
- scenario outcomes do not feed back into any retirement date.

Because a valid reserve-aware `fireDate` requires the ordinary/base plan to remain feasible after the full reserve is split from non-super, the `expected` scenario passes by construction. A failure indicates a calculation-consistency defect that must be surfaced/tested, not accepted as an ordinary stress result.

#### 6.1.6 Scenario diagnostics

Each scenario reports diagnostics from money that can be reached at each date (roadmap M8 item 3, D33 (2)). Locked super is never counted: preserved super is large, keeps growing until access and is drawn down late, so a total that includes it always reaches its lowest point in the final month and says nothing about the stress years. And because unpaid spending stays unpaid (D24 (5)), the stress paths rejoin the expected 10-year return (§6.1.3), and super often has no flows before access, scenarios that run short can reach identical states, so ending assets alone can't tell them apart.

For each scenario, over its retired months (from `fireDate` to the projection end):

```text
accessibleAssetsNominal(month) =
    closing non-super balance
  + closing retirement cash reserve
  + closing super of each person whose super is accessible at that month end (§10)

minimumAccessibleAssetsReal  = min over months of real(accessibleAssetsNominal(month))
minimumAccessibleAssetsMonth = the earliest month with that minimum
unfundedSpendingReal         = sum over months of real(unfundedCashFlowNominal(month))
unfundedMonthCount           = number of months with unfundedCashFlowNominal > 0
```

`real(x)` deflates a month-end nominal amount to as-of-date dollars as the projection does (§4.4). The definition of accessible assets is the same as `ProjectionMonth.accessibleInvestableAssetsReal` (§17), so for `expected` the minimum equals the minimum of the base projection's retired-month `accessibleInvestableAssetsReal`. `unfundedCashFlowNominal(month)` is the nominal amount behind `ProjectionMonth.unfundedCashFlowReal` (§17, §14.10): every cash need of that month that no accessible money could fund, including spending, mortgage cash flow, the retirement-date payoff, the reserve split and progressive investment tax. Later balances assume it stays unpaid.

Rules:

- `unfundedMonthCount > 0` exactly when `failureReason === 'unfunded_month'`; then `minimumAccessibleAssetsReal` is 0 (within 1e-6) and its month is on or before `failureDate`.
- `projectedEndingAssetsReal` is unchanged (§6, ending investable assets). It assumes unpaid spending stays unpaid, so the UI shows it only when every month is funded (`UI_DESIGN.md` §15, Sequence risk).
- The diagnostics are reporting only: they don't change feasibility, the retirement-date search or any scenario's simulation.

### 6.2 Retirement cash reserve

The retirement cash reserve is a distinct accessible cash sleeve used by SOR stress scenarios.

It is not the mortgage Emergency fund. The two balances must never be merged.

```text
Emergency fund
  permanently ring-fenced
  never available for retirement spending
  never available for mortgage payoff
  never available to fund the retirement cash reserve

Retirement cash reserve
  separate accessible cash sleeve
  required in full before a reserve-aware retirement date can qualify
  created at the candidate retirement date
  held outside investment returns
  spent only under the SOR recovery trigger
```

#### 6.2.1 No pre-retirement cash drag

While the household remains employed, do not progressively build a separate zero-return retirement cash account.

The normal working accumulation path remains unchanged:

- opening non-super remains invested,
- working surplus follows the mortgage/investment allocation rules in §5.5 and §13,
- super contributions and returns continue normally,
- the Emergency fund remains separate.

At each candidate retirement month, test whether the household can split the full selected reserve from accessible non-super at that point while leaving the ordinary/base retirement plan feasible.

#### 6.2.2 Target reserve at a candidate retirement date

At each reserve-aware candidate month, first apply the start-of-retirement transitions (§4.2, §13), including the selected mortgage treatment.

Under `pay_off`, complete the candidate retirement-date mortgage payoff before testing/funding the retirement cash reserve. If the payoff cannot be fully funded under §12, the candidate fails, whatever the reserve test would give.

Calculate:

```text
annualisedRetirementLivingExpensesAtCandidateNominal =
  12 × modelled living expenses for the first retired month
```

This amount:

- uses expense values applicable at the candidate date,
- applies retirement multipliers and nominal escalation,
- excludes scheduled mortgage repayments and fees because mortgage cash flows are modelled separately.

Then:

```text
targetRetirementCashReserveAtCandidateNominal =
  annualisedRetirementLivingExpensesAtCandidateNominal
  × retirementCashReserveMonths
  / 12
```

Recalculate the target for every candidate month.

#### 6.2.3 Full funding and ordinary/base feasibility

A candidate cannot qualify as `strategyReadyDate` or a reserve-aware `fireDate` unless accessible non-super remaining after retirement-start transitions can fund the full target reserve.

```text
if accessibleNonSuperAfterRetirementTransitions < targetReserve:
    candidate fails
```

Otherwise split:

```text
openingRetirementCashReserve = targetReserve
openingInvestedNonSuper =
  accessibleNonSuperAfterRetirementTransitions
  - targetReserve
  - taxOnTheReserveSale
```

`taxOnTheReserveSale` is the tax on any opening embedded gain realised by the sale (§7.9.4A). It is zero when `currentUnrealisedCapitalGain` is zero. The reserve sale is grossed up so the reserve receives the full target after that tax, and the candidate fails if accessible non-super cannot fund target plus tax.

Then run the ordinary/base retirement feasibility logic using:

- normal derived return assumptions,
- the remaining invested assets,
- the reserve held outside investment returns,
- the reserve unavailable to ordinary/base withdrawals,
- the reserve still included in Age Pension financial-asset/deeming treatment and ending investable assets where applicable.

A candidate qualifies only if the full reserve is funded **and** the ordinary/base retirement plan remains feasible.

Do not partially fund the selected reserve, cap it to available surplus, borrow to fill it, access super early to fill it, or consume the Emergency fund to fill it.

At any valid reserve-aware `fireDate`:

```text
openingRetirementCashReserveAtFire =
  targetRetirementCashReserveAtFire

retirementCashReserveShortfallAtFire = 0
```

#### 6.2.4 Reserve return

The retirement cash reserve earns no portfolio return and no separately modelled cash yield in v1. Its balance changes only through SOR withdrawals.

#### 6.2.5 Underwater-market withdrawal trigger

The reserve protects the household while the stressed reference market remains below its retirement starting level.

For each SOR scenario maintain one synthetic household reference market index:

```text
referenceMarketIndexAtRetirement = 1.0
```

The reference index follows that scenario's **non-super SOR return path**, even if the actual non-super invested balance later reaches zero. It is independent of withdrawals and portfolio balances.

For each retirement month, after the month's scenario investment return and before retirement withdrawals:

```text
referenceMarketIndex =
  referenceMarketIndex
  × (1 + applicableNonSuperScenarioMonthlyReturn)
```

Before first recovery:

```text
reserveProtectionActive = referenceMarketIndex < 1.0
```

When the reference market index first reaches or exceeds `1.0`, mark recovery as reached and end reserve protection permanently for that scenario. Do not reactivate protection after a later fall. This is a retirement-start drawdown rule, not a rolling high-water-mark strategy.

While protection is active, fund the remaining retirement cash shortfall in this order:

```text
1. retirement cash reserve
2. non-super investments
3. retirement-phase super
4. accessible accumulation super
```

Protection stays active through zero-return and positive-return months until the cumulative reference market reaches `1.0`, so those months still draw on the reserve first.

Once recovery is reached, resume the ordinary withdrawal order and leave any remaining retirement reserve untouched.

If the reserve is exhausted before recovery, clamp it at zero and immediately fall back to the ordinary invested-asset withdrawal order even while the reference market remains underwater.

While protection is active, the retirement cash reserve funds ordinary living costs and scheduled mortgage cash obligations, because it is accessible cash. It must never create access to otherwise inaccessible super.

The Emergency fund is excluded in every case.

#### 6.2.6 No replenishment

Do not automatically replenish the retirement cash reserve during the underwater period or after recovery. Do not sell investments solely to restore its original target.

#### 6.2.7 Age Pension and ending wealth

The retirement cash reserve is an ordinary accessible financial asset for Age Pension assets/deeming treatment.

Any remaining reserve counts toward ending investable assets (§6) in both the base result and each SOR scenario. The Emergency fund stays separate (§5.5) and remains unavailable for retirement spending.

## 7. Tax model

### 7.1 Labour income, standard deduction, and taxable employment income

For the employee-only v1 model:

```text
assessableLabourIncome =
    salary
  + bonus
  - salarySacrifice
```

From 2026–27:

```text
statutoryStandardWorkDeduction =
  min(1_000, max(0, assessableLabourIncome))

effectiveAnnualTaxDeductions =
  max(
    annualTaxDeductions,
    statutoryStandardWorkDeduction
  )
```

Then:

```text
taxableEmploymentIncome =
  max(
    0,
    assessableLabourIncome
    - effectiveAnnualTaxDeductions
  )
```

`annualTaxDeductions` is the user's expected **total** deduction assumption.
This avoids asking the user to classify deductions into work-related versus
other tax-return categories.

The statutory standard deduction can interact differently with mixed deduction
types, for example covered work-related deductions alongside deductions that do
not reduce the standard-deduction top-up. v1 accepts that approximation. The
deductions input asks users with material non-work deductions to enter their
expected total annual deduction after considering the standard deduction.

Employer SG contributions are not included as ordinary taxable employment
income.

### 7.2 Individual income tax and offsets

Use date-versioned Australian resident tax rules.

The income-tax/offset calculation and Medicare calculation must both be pure,
date-versioned calculations.

Conceptually:

```ts
calculateResidentIncomeTax(
  taxableIncome,
  netLabourIncome,
  taxRules
): IncomeTaxComponents

calculateMedicareLevy(
  personTaxableIncome,
  householdTaxContext,
  medicareRules
): number
```

The employment-tax orchestration combines those components into `TaxBreakdown`.
Callers pass net labour income and the Medicare levy explicitly. In the
low-level income-tax helper, an omitted net labour income defaults to taxable
income, and an omitted Medicare levy or effective deduction defaults to zero;
production callers always supply them.

`TaxBreakdown` must expose at least:

```ts
interface TaxBreakdown {
  taxableIncome: number;
  effectiveAnnualTaxDeductions: number;

  grossIncomeTax: number;

  lowIncomeTaxOffset: number;
  workingAustraliansTaxOffset: number;

  incomeTaxAfterOffsets: number;
  medicareLevy: number;
  totalTax: number;
}
```

Tax offsets are non-refundable unless the relevant legislation explicitly says
otherwise. Do not allow the combination of LITO/WATO to reduce ordinary income
tax below zero.

### 7.3 Resident tax schedules

#### 2026–27

| Taxable income | Rate |
|---|---:|
| $0–$18,200 | Nil |
| $18,201–$45,000 | 15% of amount over $18,200 |
| $45,001–$135,000 | $4,020 + 30% over $45,000 |
| $135,001–$190,000 | $31,020 + 37% over $135,000 |
| Over $190,000 | $51,370 + 45% over $190,000 |

#### 2027–28

Encode a separate legislated rule version.

The first marginal rate applying from $18,201 to $45,000 is **14%** from
2027–28. Other thresholds/rates must be taken from the enacted schedule
applicable to that income year.

Do not achieve the change by mutating the 2026–27 module.

After the final enacted resident-tax schedule, hold thresholds/rates nominally
until another legislative version exists and expose the continuation provenance
in `ruleSetSummary`.

Do **not** CPI-index tax brackets.

### 7.4 Low Income Tax Offset (LITO)

LITO is in scope for v1.

The current statutory structure must be encoded as rule data and independently
tested. At the current rule baseline:

```text
taxable income <= 37,500:
  LITO = 700

37,500 < taxable income <= 45,000:
  LITO = 700 - 0.05 * (taxable income - 37,500)

45,000 < taxable income <= 66,667:
  LITO = 325 - 0.015 * (taxable income - 45,000)

taxable income > 66,667:
  LITO = 0
```

Clamp to the statutory valid range.

LITO is a non-refundable offset.

Its amounts/thresholds are not automatically escalated by the calculator's
inflation assumption. Use enacted rule versions and then `hold_nominal` unless
law changes.

### 7.5 Working Australians Tax Offset (WATO)

WATO applies from the **2027–28** income year under enacted law.

For the employment-only v1 model:

```text
netLabourIncome =
  max(
    0,
    assessableLabourIncome
    - effectiveAnnualTaxDeductions
  )
```

v1 intentionally treats the same `effectiveAnnualTaxDeductions` as labour
deductions for WATO. This avoids adding work-related versus other deduction
inputs. The result can differ from the exact statutory outcome where a material
part of the person's deductions is unrelated to labour income. Because WATO is
capped at a small amount, v1 accepts this approximation.

During working accumulation with FIRE debt recycling, the deductible interest
added to deductions under §7.10 also reduces net labour income for WATO. This
is the same approximation applied to an investment deduction.

The WATO amount is:

- non-refundable,
- capped at the statutory maximum in the rule file (§27),
- based on the statutory hypothetical basic income-tax liability on net labour
  income: `min(maximum, gross resident income tax on netLabourIncome)`, and
  limited to the income tax remaining after LITO.

Encode the exact enacted formula in date-versioned tax rules and test it
independently.

Do not create a WATO user input.

Do not project the WATO maximum with CPI unless legislation creates an
indexation mechanism.

### 7.6 Medicare levy

The ordinary Medicare levy is part of the production tax model and must never
default silently to zero.

Implement:

- the standard Medicare levy rate,
- ordinary low-income reduction/exemption,
- supported couple/family reduction using the household information actually
  available to v1.

The 2026–27 rule version must use the enacted/ATO values for that income year.

The levy for one person with taxable income `I` is:

```text
individualLevy =
  0                                               if I <= individualThreshold
  min(levyRate × I, phaseInRate × (I - individualThreshold))
                                                  otherwise
```

Above the statutory shade-out point the full levy is the smaller amount, so the formula needs no upper limit. `individualPhaseInLimit` is the ATO's published upper threshold (the shade-out point rounded down to a dollar); it is recorded in the rule file but does not enter the calculation, so income exactly at it still takes the shade-in amount, as the ATO and the Act do.

For a couple, with household taxable income `H` (the sum of both people's
taxable income, each floored at zero):

```text
levy_p =
  0                                               if H <= familyThreshold
  min(individualLevy_p,
      phaseInRate × (H - familyThreshold) × I_p / H)
                                                  otherwise
```

The family phase-in is shared between the two people in proportion to their
taxable income. The family threshold is not increased for dependants, because
v1 collects none. The levy rate, thresholds and phase-in rate are rule values
(§2.3).

v1 does not collect dependent-child counts or enough information to reproduce
every dependant/SAPTO/special-exemption case. Those cases remain outside the
ordinary supported path and must be identified in methodology/limitations where
material.

Medicare low-income thresholds are versioned by income year. After the final
enacted version, hold the last known thresholds nominally and emit rule-horizon
provenance/warnings rather than automatically escalating them with the user's
inflation assumption.

The public `calculateFirePlan` path must use the production Medicare
implementation. Dependency-injected test calculators must not be able to mask a
zero-production default.

### 7.7 Medicare Levy Surcharge

MLS is not modelled in v1.

Every result includes the `MLS_NOT_MODELLED` warning, whatever the household
income. v1 has no MLS income thresholds and no hospital-cover input.

### 7.8 Other tax items

HELP/HECS, private-health adjustments, foreign income, business income, rental
property tax, SAPTO/full retirement-income taxation, and most specialist
offsets are outside v1.

The engine must not describe `totalTax` as an exact tax-return estimate when
excluded items could apply.

### 7.9 Investment-return tax treatment

The FIRE engine deliberately uses **two ordinary non-super tax layers**:

```text
Working accumulation and analytical/PV calculations
→ balance-independent marginal-rate return approximation

Authoritative normal retirement simulation
→ person-attributed progressive financial-year tax settlement
```

The analytical layer is used for accumulation and PV estimation. It does not define retirement feasibility and never rejects a candidate (§14.2). The normal forward retirement simulation taxes the modelled investment income actually generated by each person's attributed balance.

The standalone Debt Recycling calculator maintains its own aggregate future cost-base and Stepped operational state under `DEBT_RECYCLING.md`. That state is outside the core FIRE capital-gains approximation.

#### 7.9.1 Return decomposition and negative returns

For a normal annual nominal return after fees but before investment tax `R`:

```text
ordinaryIncomeReturnRate = max(0, R * incomeReturnShare)
capitalReturnRate        = R - ordinaryIncomeReturnRate
frankingCreditRateOnBalance = ordinaryIncomeReturnRate * frankingCreditRate
```

For non-negative `R`, this is the familiar income/capital split. For a negative normal return, ordinary income and franking must not become negative; the loss is assigned to the capital-return component.

Examples:

```text
R = +8%, income share = 35%
→ ordinary income = +2.8%
→ capital return  = +5.2%

R = -10%, income share = 35%
→ ordinary income = 0%
→ capital return  = -10%
→ franking        = 0%
```

This is a deterministic modelling convention, not a claim that real funds stop distributing income in down markets. It prevents fictional negative distributions and negative franking, and the optimistic-estimate argument in §14.2 depends on it.

`incomeReturnShare` and `frankingCreditRate` must each be between `0` and `1`.

Franking credits are additional tax credits/value **outside** the entered after-fee return. The return input therefore excludes franking-credit value. A source return that already includes franking-credit value would count it twice unless `frankingCreditRate` is 0.

The effective monthly total gross return still uses the standard annual-to-monthly conversion. The ordinary-income and capital components applied to a month must sum to that month's gross non-super return before ordinary tax and future-CGT drag.

#### 7.9.2 Working-period and analytical marginal-rate approximation

During working accumulation, and anywhere the analytical/PV layer needs a balance-independent non-super return, derive a person-specific marginal tax rate from the person's modelled **non-investment taxable income** for the relevant period and the supported resident tax/Medicare rules.

Investment income itself does not push the person through additional brackets in this approximation. Investment income also does not alter LITO/WATO, Division 293 or other employment-tax calculations through this return-drag helper.

After retirement, the analytical/PV approximation uses zero employment/non-investment taxable income under the current supported scope. Age Pension and tax-free super withdrawals are not inserted as taxable income merely to choose an analytical investment-tax rate.

Conceptually expose a pure helper such as:

```ts
calculateMarginalInvestmentTaxRate(
  personTaxContext,
  date,
  taxRules,
): {
  incomeTaxRate: number;
  medicareRate: number;
}
```

This approximation must remain independent of the absolute portfolio balance.

The marginal rates are evaluated as follows:

- `incomeTaxRate` is the marginal rate of the resident-tax bracket containing the person's non-investment taxable income; at an exact bracket threshold the higher bracket's rate applies. LITO and WATO tapers are not included;
- `medicareRate` is the forward difference in the person's Medicare levy (§7.6) when both the person's and the household's taxable income rise by $1, floored at zero. Near a phase-in threshold this captures the phase-in rate rather than the full levy rate.

#### 7.9.3 Analytical non-super income and franking

For owner `p` with analytical marginal rate `T_p` including the supported Medicare component:

```text
cashIncomeRate      = ordinaryIncomeReturnRate
frankingRate        = frankingCreditRateOnBalance
grossedUpIncomeRate = cashIncomeRate + frankingRate

incomeTaxDragRate_p =
  grossedUpIncomeRate * T_p
  - frankingRate

afterTaxIncomeRate_p =
  cashIncomeRate - incomeTaxDragRate_p
```

`incomeTaxDragRate_p` can be negative where refundable franking credits exceed the analytical tax on grossed-up income. Do not clamp a valid franking benefit to zero.

For the retirement analytical estimate, zero non-investment income plus full refundable franking is intended to be optimistic relative to the authoritative progressive ordinary-tax calculation while the retirement tax context contains no other taxable non-investment income. §14.2 says why this is not a proven bound and is not used to reject candidates.

#### 7.9.4 Simplified future CGT — one methodology for all projected gains

To keep the long-range FIRE model simple and internally consistent, all capital growth generated by the projection uses the future individual CGT methodology, regardless of whether the projected gain accrues before or after the legislation's 1 July 2027 commencement date.

This is a deliberate modelling simplification. The calculator has no transitional calculation under the 50% individual discount that applies to gains accrued before 1 July 2027.

For the analytical return layer, approximate the taxable future real capital-growth rate as:

```text
realCapitalGainRate =
  max(0, capitalReturnRate - inflation)
```

For each owner:

```text
cgtIncomeTaxRate_p =
  max(personMarginalIncomeTaxRate_p, 30%)

estimatedCgtDragRate_p =
  realCapitalGainRate
  * (cgtIncomeTaxRate_p + personMedicareRate_p)
```

The 30% floor applies to the income-tax component; Medicare remains separate.

In the retirement simulation, `personMarginalIncomeTaxRate_p` and `personMedicareRate_p` are the marginal rates at zero non-investment taxable income (§7.9.6), not at year-to-date investment income. Under current rules these are 0% income tax, so the 30% floor applies, and 0% Medicare.

The authoritative retirement simulation uses the same **continuous future-CGT drag approximation** on projected capital return. Ordinary investment income becomes progressive; CGT does not become parcel/sale based. Do not add realised-withdrawal CGT to ordinary retirement withdrawals after reserving this continuous drag.

The model deliberately does not implement the statutory minimum-CGT-rate exemptions for Age Pension and other listed income-support recipients. The normal retirement simulation emits `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED` in any month that pays a positive Age Pension while the annual non-super capital-growth rate exceeds inflation (so the 30% floor can apply).

If modelled capital return does not exceed inflation, future-CGT drag for that period is zero. Do not create a tax credit or capital-loss carry-forward.

Capital gains already embedded before projection start are outside the **future-growth** drag itself. If the optional opening embedded-gain input is supplied, handle that separate opening gain under §7.9.4A.

#### 7.9.4A Optional opening embedded capital gain

When `nonSuper.currentUnrealisedCapitalGain > 0`, maintain a simple aggregate **opening-gain-linked cohort** for the opening non-super holdings. This exists only to approximate tax on gain already present at the `asOfDate`; it is not brokerage-unit or parcel accounting.

At model start:

```text
openingEmbeddedGain = currentUnrealisedCapitalGain
openingGainLinkedMarketValue = nonSuper.balance
```

Allocate both values pro rata across the opening ordinary/direct and debt-recycled pools by their opening market values, then by the ownership rule for each pool. Future contributions, tax refunds and other new cash additions do **not** acquire any of this opening embedded gain.

The gain-linked market-value cohort follows the same investment-market movement as the opening holdings and is reduced only when those holdings are explicitly sold/transferred out of investments. Future capital growth on those holdings remains subject to the normal continuous future-CGT drag in §7.9.4; do not add that future growth to `openingEmbeddedGain`.

When an explicit non-super sale/transfer removes value from a pool, allocate the gross investment sale pro rata between that pool's opening-gain-linked cohort and later/unlinked holdings. For the linked portion:

```text
fractionOfOpeningLinkedUnitsSold =
  linkedMarketValueBeforeSale > 0
    ? min(1, linkedGrossSale / linkedMarketValueBeforeSale)
    : 0

realisedOpeningEmbeddedGain =
  openingEmbeddedGainRemaining
  * fractionOfOpeningLinkedUnitsSold
```

Reduce the remaining linked market value and remaining opening embedded gain by those same unit-equivalent fractions.

Tax `realisedOpeningEmbeddedGain` for each owner with the future-CGT methodology of §7.9.4 (the 30% minimum income-tax component and supported Medicare), applied progressively to the gain in the owner's tax context rather than at a fixed marginal rate:

```text
openingGainTax_p =
  max(
    incomeTaxAfterOffsets(context_p + gain_p) - incomeTaxAfterOffsets(context_p),
    30% × gain_p
  )
  + max(0, medicareLevy(context_p + gain_p) - medicareLevy(context_p))
```

The owner's context is:

- while working: that year's annualised taxable employment income less annualised deductible interest (§7.10), floored at zero. Each sale is taxed on its own gain;
- in normal retirement: the person's §7.9.6 financial-year state (grossed-up investment income less deductible interest, year to date). Realised opening gains accumulate for the financial year, and each sale pays the increase in cumulative opening-gain tax.

This opening-gain tax is a separate CGT cashflow; do not add the realised opening gain to the progressive ordinary-investment-income accumulator and do not apply the future-CGT drag to the opening gain a second time.

The sale event must provide the required **after-tax** household cash. If embedded-CGT tax is due, gross up the investment sale as needed so the requested payoff, reserve transfer, spending withdrawal or other explicit cash use is fully funded. Tax on the additional gross sale must itself be included in that deterministic gross-up. Do not let a sale silently provide less after-tax cash than the requested transfer.

For debt-recycled holdings, deductibility reclassification under §13.5 is based on the total **gross market value of linked DR units sold**, including any additional sale required to fund embedded-CGT tax. Do not base debt reclassification on net sale proceeds after tax.

If opening gain-linked holdings remain invested at the projection end, no terminal liquidation is assumed and their remaining opening embedded gain is not deducted from the target ending balance. This keeps the FIRE target as a market-value target rather than an after-tax estate-liquidation target.

For authoritative capital-solver trials, scale remaining opening-gain-linked market value and remaining opening embedded gain proportionally with the trial non-super balance, so each trial keeps the candidate state's household embedded-gain ratio. §14.8 defines how the trial keeps or extends the owner and direct/debt-recycled composition; above the actual balance the added capital is ordinary holdings carrying the household-average linked-value and gain ratios. The solver must not create an unrelated fixed-dollar tax liability when scaling the portfolio.

This optional input distinguishes otherwise identical market-value portfolios with materially different existing gains. It deliberately does not request or reconstruct acquisition dates, original cost bases, parcels, historical losses or actual tax-lot selection.

#### 7.9.5 Person-attributed non-super ledger

Non-super state must be retained by person throughout accumulation and retirement:

```text
nonSuperByPerson[p]
```

Household non-super is always the derived sum:

```text
householdNonSuper = sum(nonSuperByPerson)
```

§5.3 defines attribution. At model start the opening ordinary/direct pool is attributed by `nonSuper.ownershipShareByPerson` and the opening debt-recycled pool by the debt-recycling owner. Later ordinary/direct additions use `nonSuper.futureAdditionsOwnershipShareByPerson`, and later debt-recycled additions use the debt-recycling owner. Each person's balance therefore holds that person's share of both sub-ledgers.

For Joint, the supported public choice is exactly 50/50.

Working accumulation compounds each person's attributed balance, including that person's debt-recycled holdings, using that person's working-period analytical effective return. A different debt-recycled owner therefore changes the household's working return when the owners' marginal rates differ.

Retirement withdrawals from non-super are pro rata across positive attributed balances. If one person's balance is zero, that person contributes zero to the withdrawal and the remaining positive attributed balances bear the available non-super withdrawal proportionally. This is a deterministic withdrawal rule, not tax optimisation.

A scalar household non-super return schedule used by the analytical/PV layer is allowed to depend on fixed ownership composition but must remain independent of absolute portfolio scale. The authoritative normal retirement simulation does not use that scale-independent scalar ordinary-tax approximation for pass/fail.

#### 7.9.6 Progressive ordinary investment tax in normal retirement

From the candidate retirement date onward, the **normal/expected retirement simulation** progressively settles ordinary non-super investment tax per person using actual modelled investment income and franking generated by that person's attributed balance.

Maintain internal Australian-financial-year state per person, conceptually:

```ts
interface RetirementOrdinaryTaxState {
  financialYearEnding: number;
  grossedUpInvestmentIncomeYtd: number;
  frankingCreditsYtd: number;
  deductibleInterestYtd: number; // FIRE debt recycling (§7.10); 0 otherwise
  investmentIncomeTaxYtd: number;
  deductibleInterestBenefitYtd: number;
  netOrdinaryStrategyTaxYtd: number;
}
```

Without FIRE debt recycling, `deductibleInterestYtd = 0`. The shared helper computes `investmentIncomeTaxYtd` and `deductibleInterestBenefitYtd` each month; the retirement state needs to retain only their net, `netOrdinaryStrategyTaxYtd`, plus the separate opening-gain CGT state (§7.9.4A).

The current supported retirement non-investment taxable-income context is zero. Do not treat household expenses, tax-free super withdrawals or Age Pension as ordinary taxable income merely to choose a tax bracket.

Conceptually, for person `p`:

```text
baselineTax =
  supportedAnnualTax(0)

investmentIncomeTaxYtd =
  supportedAnnualTax(grossedUpInvestmentIncomeYtd)
  - baselineTax
  - frankingCreditsYtd
```

With FIRE debt recycling, deductible interest is evaluated in the same cumulative taxable-income context (§7.10), not through a separate fixed marginal-rate shortcut.

The monthly ordinary tax/refund cashflow is the change in cumulative net YTD liability (`netOrdinaryStrategyTaxYtd`) since the previous modelled month of that financial year. Positive tax reduces that person's attributed non-super balance; a legitimate negative amount/refund is added to that person's ordinary/direct non-super. Do not clamp refundable franking to zero.

At the July boundary, reset only the retirement YTD tax accumulators. Do not reverse tax/refund cash already accrued in the previous financial year.

#### 7.9.7 Partial first retirement financial year

Retirement tax state starts at zero on the candidate retirement date.

For the partial first retirement financial year:

- include only ordinary investment income and franking generated from the candidate retirement date onward;
- do not reconstruct salary earned before retirement, tax withheld, pre-retirement investment YTD amounts or YTD deductions;
- do not ask the user for YTD tax inputs.

This is an explicit long-range transition approximation. The final working month continues to use the working-period balance-independent return-tax approximation; the first retired month uses progressive retirement settlement. No month's return or ordinary investment tax is counted twice.

#### 7.9.8 Super accumulation

For super accumulation, use `superNominalReturnAfterFeesBeforeTax` with the same positive-return income/capital composition convention and this super tax approximation:

```text
superIncomeRate = max(0, superReturn * incomeReturnShare)
superCapitalRate = superReturn - superIncomeRate
superFrankingRate = superIncomeRate * frankingCreditRate

superIncomeTaxDragRate =
  15% * (superIncomeRate + superFrankingRate)
  - superFrankingRate

superCgtDragRate =
  max(0, superCapitalRate) * 10%

superAccumulationEffectiveReturn =
  superReturn
  - superIncomeTaxDragRate
  - superCgtDragRate
```

The 10% capital-growth drag remains a deliberate fund-level approximation. A negative total return must not fabricate negative distributions/franking; the loss remains in the capital component and does not create a CGT credit.

The post-1 July 2027 individual CGT regime does not replace this super-fund treatment.

#### 7.9.9 Retirement-phase super

For assets supporting the modelled tax-free retirement phase, ordinary investment earnings tax is zero. Available franking credits are treated as additional return value where generated by a non-negative income component.

Any super remaining in accumulation phase continues to use §7.9.8.

Division 296 remains warning-only under §9.6.

#### 7.9.10 Monthly conversion and analytical consistency

Convert annual market-return assumptions to monthly effective total returns using:

```text
monthlyEffectiveReturn =
  (1 + annualReturn)^(1/12) - 1
```

Do not divide annual returns by 12.

Annual tax drag rates (§7.9.4 future-CGT drag and any income-tax drag net of franking) are subtracted from the annual return first, and the resulting annual effective return is converted: `(1 + annualReturn - annualDragRate)^(1/12) - 1`.

Working accumulation and analytical/PV helpers must use the same balance-independent derived return conventions. The authoritative normal retirement simulation must use the same gross market-return assumption, ownership attribution, franking assumption and continuous future-CGT approximation, but settles ordinary non-super tax progressively as specified above.

The analytical and authoritative paths are therefore intentionally not required to produce the same retirement balance. Their roles are different: analytical calculations estimate and explain, and supply the optional lower-bound estimate of §14.2; the authoritative normal simulation determines feasibility.

### 7.10 Debt-recycling deductible-interest tax effect

When FIRE debt recycling is enabled, interest actually accrued on the deductible debt component after offset ordering is an investment-purpose deduction in the model and is attributed using the approved debt-recycling ownership rule.

The tax treatment depends on phase.

#### Working accumulation

Working accumulation uses the balance-independent FIRE tax architecture. The deductible-interest cash-tax effect is therefore calculated as an incremental annualised tax difference using the person's working non-investment tax context for that projection month, without adding actual portfolio investment income to the bracket calculation.

Conceptually for owner `p`:

```text
annualisedDeductibleInterest_p =
  monthlyDeductibleInterest
  × 12
  × debtRecyclingOwnershipShare_p

workingTaxWithoutDeduction_p =
  supportedAnnualTax(workingPersonTaxContext_p)

workingTaxWithDeduction_p =
  supportedAnnualTax(
    workingPersonTaxContext_p
    with taxable deductions increased by annualisedDeductibleInterest_p
  )

monthlyWorkingDebtRecyclingTaxBenefit_p =
  max(0, workingTaxWithoutDeduction_p - workingTaxWithDeduction_p) / 12
```

Use the shared resident income-tax/offset/Medicare rules. Do not use an entered or hard-coded marginal-rate shortcut.

The user's ordinary **Expected total deductions** input must exclude mortgage interest that this debt-recycling model calculates separately. Otherwise the same deduction would be counted twice.

#### Normal retirement

In the authoritative normal retirement simulation, deductible interest must be included in the **same person-level progressive financial-year tax state** as actual modelled ordinary investment income under §7.9.6.

Conceptually:

```text
taxWithInvestmentIncomeYtd =
  supportedAnnualTax(grossedUpInvestmentIncomeYtd)

 taxWithIncomeAndDeductionYtd =
  supportedAnnualTax(
    max(0, grossedUpInvestmentIncomeYtd - deductibleInterestYtd)
  )

deductibleInterestBenefitYtd =
  taxWithInvestmentIncomeYtd
  - taxWithIncomeAndDeductionYtd
```

Franking credits are handled once through the ordinary investment-income settlement. The monthly deduction cash effect is the change in cumulative YTD benefit, consistent with the ordinary retirement tax accrual convention.

Do not calculate the retirement deduction using a separate fixed marginal rate or a tax context that ignores the investment income whose tax it is offsetting.

The resulting working or retirement tax benefit is strategy-generated household cash and follows the applicable phase-specific cash-allocation rules.

For user-facing FIRE reporting when debt recycling is enabled and a final `fireDate` exists, sum the modelled deductible-interest tax benefit over the projection months before `fireDate` (the working months), converting each monthly benefit to today's dollars using the normal model convention:

```text
estimatedDebtRecyclingTaxBenefitToFireReal =
  sum(real monthly deductible-interest tax benefit through fireDate)
```

This is labelled **Estimated tax benefit from deductible interest**. It is not interest refunded by the lender and it is not a tax-return forecast. Do not include ordinary investment-tax refunds or CGT effects in this metric. If debt recycling is disabled or no final `fireDate` exists, the public metric is `null` or omitted.

This is a planning approximation, not a legal deductibility or audit calculation. `DEBT_RECYCLING.md` §3 sets the tax-law modelling boundary; borrower, title and tracing mechanics are not modelled.

### 7.11 Standalone debt-recycling allocation and loan-split strategy contract

This subsection applies only to the standalone Debt Recycling calculator. It does not change the FIRE offset/Emergency-fund semantics in §§5.5, 12 and 13.

`DEBT_RECYCLING.md` is the single home for these standalone mechanics. The subsections below keep their numbers so that references still resolve, and each points to the rule's home.

#### 7.11.1 Opening offset cash available to allocate

The standalone offset input is distinct from FIRE's `currentOffsetBalance` (§5.5). It is allocatable strategy cash, defined in `DEBT_RECYCLING.md` §5.1. Its allocation at model start by strategy is in `DEBT_RECYCLING.md` §6.4, with Debt Recycle cash after private debt reaches zero in §13.4 and Stepped opening cash in §14.6.

#### 7.11.1A Standalone Offset useful-cap rule

`DEBT_RECYCLING.md` §11 defines the useful offset cap (outstanding gross principal) and the release of cash above it to direct investment.

#### 7.11.1B Standalone comparison horizon and interest-rate sensitivity anchor

`DEBT_RECYCLING.md` §6.2 defines the comparison horizon and the annual chart checkpoints. `DEBT_RECYCLING.md` §5.1 defines the amortisation-term anchor and repayment recalculation for interest-rate-only edits; `src/model/debt.ts` owns both calculations.

#### 7.11.2 Ownership source follows funding source

FIRE ownership is in §5.3. `DEBT_RECYCLING.md` §2.2, §5.5 and §15.3 define standalone ownership: non-borrowed purchases use Direct-investment ownership, and purchases funded by recycled borrowing, with their deductible interest, use Debt-recycled investment ownership.

#### 7.11.3 Fixed standalone DR approaches and loan-split structure

`DEBT_RECYCLING.md` §14.1–14.2 define the fixed split structure and `loanSplitsRequired`.

#### 7.11.4 Stepped loan structure and $25k carry/consolidation mechanics

`DEBT_RECYCLING.md` §14.3–14.7 define the Stepped split structure, the `$25k` binary carry, the final residual split and opening cash, and §15.2 the operational holdings. `DEBT_RECYCLING.md` §7 gives the monthly order and the recycling-event guard.

#### 7.11.4A Standalone progressive ordinary investment-tax settlement

FIRE's own treatment in §7.9 and §7.10 is unchanged by this subsection.

`DEBT_RECYCLING.md` §15.3A defines the standalone progressive YTD settlement of investment income, franking and deductible interest.

#### 7.11.5 Standalone embedded-CGT tax context

Both standalone CGT contexts use the future-CGT rules in §7.9.4. `DEBT_RECYCLING.md` §15.4 defines them: an actual Stepped sale is taxed progressively on top of the entered baseline taxable income, and embedded CGT for reporting on top of $0.

#### 7.11.6 No generic annual sell/rebuy dimension

`DEBT_RECYCLING.md` §2.4 and §5.6 define the holding rules: every approach is buy-and-hold except the conditional Stepped carry sale.

## 8. Employment cash flow

For each person while working:

```text
grossCashIncome = salary + bonus - salarySacrifice
netEmploymentCash = grossCashIncome - totalTax
```

If Division 293 is paid from cash, deduct the modelled payment from household cash flow in the relevant year/month.

Household employment cash is the sum across working people.

---

## 9. Superannuation contributions

### 9.1 Employer super

Whether employer super is paid on the entered annual bonus is a supported **per-person public input** because employment arrangements differ.

```text
qualifyingBonus =
  bonusQualifiesForSuper
    ? bonus
    : 0

qualifyingEarnings = salary + qualifyingBonus

employerContribution =
  min(qualifyingEarnings, maximumContributionBase)
  * employerSuperRate
```

The rule set provides the statutory SG rate and maximum contribution base. The maximum contribution base limits employer SG for high-income scenarios regardless of bonus treatment. Once salary alone reaches the applicable base, adding a bonus cannot increase employer SG even when `bonusQualifiesForSuper = true`.

The public UI must expose `bonusQualifiesForSuper` separately for each person and persist that choice as part of the local calculator draft. The draft-to-domain adapter must pass the selected value through unchanged.

The calculator does not attempt to infer bonus SG treatment from payroll law or bonus type. The user supplies whether their employer pays super on the modelled bonus. This input affects employer contributions, concessional-cap headroom, Division 293 low-tax contributions, super accumulation and employment cash-flow results wherever employer SG is relevant.

### 9.2 Concessional contributions

```text
grossConcessional = employerContribution + salarySacrifice
```

Do not apply contributions tax twice.

Normal contributions tax:

```text
standardContributionsTax = grossConcessional * 15%
```

Net contribution before Division 293:

```text
netConcessional = grossConcessional - standardContributionsTax
```

### 9.3 Concessional cap and contribution headroom

§27 gives the 2026–27 general concessional cap.

For future years, project the general cap using its statutory AWOTE-linked
indexation mechanism, the v1 national wage-growth proxy in §4.7, and the
statutory $2,500 increment/rounding rule. Once an official enacted/indexed value
is available for a year, that explicit value takes precedence over the proxy.

Carry-forward concessional contributions are **not modelled in v1**. The calculator uses only the general concessional cap applicable to the financial year.

For each person the engine must calculate both cap usage and the maximum additional concessional contribution that can be made under the model without exceeding the general cap:

```text
projectedConcessionalContributions = employerContribution + salarySacrifice
additionalConcessionalContributionHeadroom =
    max(0, generalCap - projectedConcessionalContributions)
maximumModelledExtraConcessionalContribution =
    max(0, generalCap - employerContribution)
capExcess = max(0, projectedConcessionalContributions - generalCap)
```

`additionalConcessionalContributionHeadroom` is the unused general-cap headroom **after** the currently modelled voluntary contribution.

`maximumModelledExtraConcessionalContribution` is the maximum voluntary concessional contribution included by the current full-financial-year scenario for that person after expected employer contributions. The employer contribution used here must use §9.1, including the person's `bonusQualifiesForSuper` choice and the maximum contribution base.

The engine/domain boundary must make `maximumModelledExtraConcessionalContribution` available to the UI without requiring a successful calculation using an over-limit salary-sacrifice draft. Reuse the same contribution/rule logic used by the engine; do not duplicate SG/cap formulas in React.

The UI shows this as **Maximum extra contribution included** (§26).

It is:

- a full-financial-year scenario value,
- based on the general concessional cap,
- reduced by expected employer super,
- independent for each person,
- not YTD-aware,
- not carry-forward-aware,
- not a recommendation,
- not a statement of the person's legal maximum contribution.

### Current-year user-input boundary

In the supported v1 UI, a current entered voluntary concessional contribution above the person's current-year modelled headroom is an unsupported draft.

The UI lets the user type the value while editing, but it remains invalid for calculation until:

```text
salarySacrifice <= maximumModelledExtraConcessionalContribution
```

The UI must:

- show the applicable maximum included amount immediately,
- explain that carry-forward cap amounts are not modelled,
- offer the convenience action **Use maximum included amount**, which sets the draft to the maximum without exceeding it,
- never silently clamp or rewrite the user's draft.

The UI retains a dormant salary-sacrifice value while the **Extra super contributions** strategy is Off. In that state the adapter must pass:

```text
salarySacrifice = 0
```

to the calculation engine. Switching the strategy back On restores the retained UI draft value.

This On/Off state is presentation/draft state, not an engine input. While Off, the adapter also sends `extraContributionMode` as `'amount'` (or leaves it out) for every person, whatever their saved choice, so a person in Max super contributes nothing (§9.3, Max super).

For couples, values and headroom remain person-specific even when the UI uses one household-level Extra super contributions toggle.

### Max super

A person whose `extraContributionMode` is `'max_super'` (roadmap D32 (4), D33 (10)) contributes, in each working month, at the annual rate:

```text
maxSuperSalarySacrifice(month) =
  min(
    max(0, generalCap(month) - employerContribution(month)),
    salary(month) + bonus(month)
  )
monthlySalarySacrifice = maxSuperSalarySacrifice(month) / 12
```

- `generalCap(month)` is the general concessional cap in the rules in force for that month (§9.3, §4.7), so it steps up when the projected cap does.
- `employerContribution(month)` is the annual-rate employer contribution for that month under §9.1, at that month's nominal salary and bonus, with the person's `bonusQualifiesForSuper` choice and the maximum contribution base.
- `salary(month) + bonus(month)` are that month's nominal annual amounts; the limit matches `SALARY_SACRIFICE_EXCEEDS_CASH_INCOME` (§19).
- Carry-forward is not modelled. Division 293 (§9.4) and every other treatment of salary sacrifice apply unchanged. Contributions stop when the person stops working, as for a fixed amount.
- `annualSalarySacrifice` is ignored, and the current-year input boundary above doesn't apply to that person: the amount never exceeds the general cap by construction.
- In the as-of-date month the amount equals `maxSuperContributionThisYear = min(maximumModelledExtraConcessionalContribution, salary + bonus)`. The engine/domain boundary exposes it for each person next to `maximumModelledExtraConcessionalContribution`, and the UI shows it as this year's amount without doing the maths.

The contribution is computed in one place, with the month's resolved super rules, and used by both the accumulation and the retirement-date search.

### Future projected concessional-cap treatment

Current-year input validation and future projection are deliberately separated.

A voluntary concessional contribution that is valid against the current-year full-financial-year `maximumModelledExtraConcessionalContribution` remains a valid public input. The UI must **not** later show a concessional-cap warning merely because deterministic projections of salary, bonus, employer SG, inflation, AWOTE-linked maximum contribution bases or indexed concessional caps produce a hypothetical future-year excess.

Future rule values and employer contributions must still be projected using the normal rule/indexation logic. However, v1 does not use those forecast values to create a future concessional-cap warning or to invalidate an otherwise valid current scenario.

The engine must not silently rewrite the user's current contribution input. Future projected contribution amounts also remain scenario cash-flow assumptions; v1 does not attempt to forecast future user decisions to resize salary sacrifice in response to changing cap headroom.

This is an explicit v1 simplification. The model does not reproduce the future excess concessional contributions assessment process, and projected future cap headroom must not be presented as a statement of what the person will legally be able to contribute in that future year.

### 9.4 Division 293

For v1, a person's **Division 293 income** is defined as:

```text
division293Income = taxableEmploymentIncome
```

This is a simplification: the statutory definition also includes reportable fringe benefits, net investment/rental losses, and certain other items, all of which are outside v1's scope (§3). `division293Income` will therefore understate the real figure for anyone with those excluded income types; this must be disclosed as an approximation wherever the `DIV293_APPLIES` warning is shown.

Division 293 must be modelled when:

```text
division293Income + lowTaxContributions > division293Threshold
```

where `lowTaxContributions` is the person's concessional contributions counted for Division 293 purposes (§9.2's `grossConcessional`, before contributions tax).

The additional tax is 15% of the lesser of:

- the concessional contributions subject to Division 293, and
- the amount above the Division 293 threshold.

§27 gives the 2026–27 threshold; §9.5 holds it nominally.

The liability is attributed according to `division293PaymentSource` (default `'cash'` — see §5.2):

- `super`: the liability reduces that person's super balance directly,
- `cash`: the liability reduces household surplus cash for the year it is incurred (funded like any other cash outflow, reducing the amount available to invest/save that year) — it does not reduce concessional-cap headroom or contribution capacity.

#### Supported product input semantics

The public calculator exposes **one household-level Division 293 payment-source choice**:

```text
household cash
each affected person's super
```

The product/UI draft stores one shared choice. Before calling the financial engine, the draft-to-domain adapter maps that choice to every household member:

```text
shared source = household cash
→ each person.division293PaymentSource = 'cash'

shared source = each affected person's super
→ each person.division293PaymentSource = 'super'
```

When `super` is selected, any Division 293 liability remains person-specific and reduces **that affected person's own super balance**. When `cash` is selected, applicable liabilities reduce household surplus cash as described above.

The engine keeps per-person `division293PaymentSource` for calculation modularity and low-level tests, but the supported public UI must not create a mixed-source couple scenario. This is a product-input constraint; the Division 293 tax formula itself is unchanged.

Per-person sources existed only in draft schemas before v6, which are not migrated (`UI_DESIGN.md` §23).

### 9.5 2026–27 reference values and future continuation

The 2026–27 super rule module includes at least the SG rate, general concessional cap, maximum contribution base (annual qualifying earnings), Division 293 threshold and general transfer balance cap. §27 lists their values.

This subsection is the one home for their future treatment:

- SG remains **12%** until legislation changes it,
- concessional cap uses statutory AWOTE indexation with its legislated increment,
- maximum contribution base is derived at each date as concessional cap × 100 ÷ SG rate (as a percentage), rounded down to the nearest $10, from the cap and SG rate in force at that date (ATO, checked 24 November 2026),
- Division 293 threshold is held nominally until legislation changes it,
- transfer balance cap uses statutory CPI indexation with its legislated
  increment.

These values and mechanisms belong in versioned rule files, not calculation
functions.

### 9.6 Division 296 — warning-only treatment in v1

Division 296 applies from 2026–27 to individuals with sufficiently large total
superannuation balances.

v1 does **not** implement a separate Division 296 earnings/tax engine.

Reason:

- the calculation requires substantially more super-tax state than the rest of
  the deterministic v1 model,
- it affects a minority of scenarios,
- and the super return input is intentionally **before** super investment tax,
  so Division 296 cannot be assumed to be hidden inside a user-supplied after-tax return.

Instead, the engine must project the applicable Division 296 balance thresholds
using their statutory CPI indexation/increment rules and emit
`DIV296_NOT_MODELLED` when a person's modelled super balance reaches the
applicable large-balance region.

The large-balance region starts at the lowest Division 296 threshold, so the
rule file holds that one threshold (`division296LargeBalanceThreshold`) and
continuation projects it under §4.7. The check uses each person's closing super
balance in each working month and the balance after returns, before
withdrawals, in each retirement month.

The warning must explain that Division 296 is not calculated and that projected
super balances can therefore be overstated for an affected person.

Do not reject high-balance scenarios solely because Division 296 is not
separately modelled.

Do not instruct users to manually bury Division 296 in the before-tax super
return assumption; that would distort the ordinary accumulation/retirement tax
treatment applied elsewhere in the model.

## 10. Super preservation and access

### 10.1 Preservation age

Preservation age is derived from DOB using ATO rules.

For anyone born after 30 June 1964, preservation age is 60.

Do not hard-code `60` globally because older DOBs have different preservation ages.

Preservation age and the unrestricted-access age (65 today) are rule values (§20). Each is read from the rule version in force at the end of the month in which the person reaches it, not from the version in force at `asOfDate`. For each of these ages, the access month is the first month whose month-end finds the person's age at least the age given by the rule version in force at that month-end. The access date is the exact date in that month on which the person reaches that age, or the first day of the month when they reached it earlier (because a later rule version lowered the age; super rule versions take effect on the first day of a month); if access was already reached before the first projection month, the access date is the date it was reached. An access date on the first day of a month makes super accessible from the start of that month (§14.1); any other access date takes effect at that month's end (§4.3). A 29 February birthday follows §4.3. Once reached, access is not withdrawn by a later version that raises the age. Beyond the known rule horizon the value follows its continuation policy (§4.7).

### 10.2 FIRE condition-of-release assumption

For v1, retiring means the person ceases gainful employment and is assumed to satisfy the ordinary retirement condition of release once preservation age is reached.

Therefore:

- retirement before preservation age → super remains inaccessible until preservation age,
- retirement at/after preservation age → super is available from retirement if the retirement condition of release is satisfied,
- age 65 → access is available regardless of employment status under ordinary rules.

The UI must describe this as an assumption, not legal advice.

### 10.3 Person-specific access for couples

Super accessibility is determined **independently for each person**. There is no household-level age at which all super becomes accessible.

For a couple with different dates of birth:

- when Person A satisfies the modelled condition of release, Person A's super becomes accessible,
- Person B's super remains inaccessible until Person B independently satisfies the condition of release,
- accessible super belonging to either person can fund household expenses,
- inaccessible super continues to compound and cannot be used to fund the household,
- retirement-phase commencement and transfer-balance-cap treatment are applied separately to each person.

The retirement simulation must therefore handle an intermediate period in which one person's super is accessible and the other person's is not.

### 10.4 Do not merge super and non-super state

Even after super becomes accessible, maintain separate balances.

Reasons:

- different assumed returns,
- future tax treatment,
- transfer balance cap,
- statutory CPI indexation timing/rounding for transfer balance cap and pension thresholds,
- AWOTE/wage-proxy indexation timing/rounding for concessional cap and maximum contribution base,
- combined Age Pension maximum-rate CPI approximation at March/September adjustment points,
- Division 296 warning threshold detection and projected threshold indexation,
- Centrelink assessment differences,
- person-specific access dates,
- future withdrawal-strategy features.

---

## 11. Super retirement phase and transfer balance cap

The engine must not assume an unlimited super balance can enter tax-free retirement phase.

For v1, retirement phase commences automatically at the first modelled opportunity after household retirement for each person:

```text
retirementPhaseCommencementDate(person) =
  max(householdRetirementDate, personSuperAccessDate)
```

At that date:

```text
retirementPhaseOpeningBalance = min(eligibleSuper, remainingPersonalTransferBalanceCap)
remainingAccumulationSuper = eligibleSuper - retirementPhaseOpeningBalance
```

For a person who has never used their cap, the projected general cap
applicable at the commencement date is used. §27 gives the 2026–27 general
transfer balance cap.

Future general transfer balance caps are projected using the statutory CPI
indexation mechanism, the user's inflation assumption as the deterministic CPI
proxy, and the statutory $100,000 increment. An explicit official future cap,
when known, overrides the proxy.

The engine must not hold the 2026–27 cap nominally.

v1 does not attempt to reconstruct historical personal-transfer-balance-cap usage. The public inputs have no prior-usage field, so every person is modelled as never having used their cap; the assumptions summary must say so. The low-level retirement-phase helper also accepts a known remaining personal cap, or an unknown-history status that marks the scenario unsupported, for future inputs and tests.

Balances remaining in accumulation phase use the derived super-accumulation effective return from §7.9.8. Retirement-phase balances use the derived retirement-phase effective return from §7.9.9.

There is no user-selectable retirement-phase commencement timing strategy in v1.

## 12. Mortgage/debt model

### 12.1 Forward mortgage projection

v1 begins from the current principal balance rather than reconstructing mortgage history.

`annualInterestRate`, `scheduledMonthlyRepaymentExcludingFees`, and `annualFees` are held fixed in nominal terms for the forward mortgage projection unless the user changes the scenario. v1 does not forecast lender rate changes, repayment resets, or fee changes.

Using the supplied loan rate:

```text
monthlyLoanRate = annualInterestRate / 12
```

This division by 12 is intentional for the modelled mortgage convention. Do not convert the mortgage rate using `(1 + annualRate)^(1/12) - 1`.

The modelled mortgage offset reduces the balance on which interest accrues.

```text
usefulOpeningOffset =
  min(openingPrincipalBalance, openingOffsetBalance)

interestBearingBalance =
  max(0, openingPrincipalBalance - usefulOpeningOffset)

interest = interestBearingBalance * monthlyLoanRate

cashRepaymentExcludingFees =
  min(
    scheduledMonthlyRepaymentExcludingFees,
    openingPrincipalBalance + interest
  )

principalPaid = cashRepaymentExcludingFees - interest
closingPrincipalBalance = openingPrincipalBalance - principalPaid
```

The formula above applies when debt recycling is disabled.

When debt recycling is enabled, decompose the same gross principal into private/non-deductible and deductible components. Offset cash is applied to private debt first, then to deductible debt only after private debt has been fully offset:

```text
openingGrossDebt = openingPrivateDebt + openingDeductibleDebt

offsetAgainstPrivate =
  min(openingPrivateDebt, openingOffsetBalance)

remainingOffset =
  max(0, openingOffsetBalance - offsetAgainstPrivate)

offsetAgainstDeductible =
  min(openingDeductibleDebt, remainingOffset)

privateInterest =
  max(0, openingPrivateDebt - offsetAgainstPrivate)
  * monthlyLoanRate

deductibleInterest =
  max(0, openingDeductibleDebt - offsetAgainstDeductible)
  * monthlyLoanRate

interest =
  privateInterest + deductibleInterest
```

Therefore the Emergency fund normally reduces private/non-deductible interest first. If private debt is fully offset while the mortgage continues, remaining offset cash reduces deductible-debt interest. Only deductible interest actually incurred after this ordering enters the tax calculation.

Scheduled P&I principal reduction must amortise both debt components. Split the month's principal movement into the principal that would arise without offset and the additional principal created by offset interest savings:

```text
grossInterestWithoutOffset =
  openingGrossDebt * monthlyLoanRate

baselinePrincipalPaid =
  max(
    0,
    scheduledMonthlyRepaymentExcludingFees
    - grossInterestWithoutOffset
  )

privateOffsetInterestSaving =
  offsetAgainstPrivate * monthlyLoanRate

deductibleOffsetInterestSaving =
  offsetAgainstDeductible * monthlyLoanRate
```

Cap `baselinePrincipalPaid` at the principal actually paid that month (this binds in the final repayment month), then allocate it pro rata across opening private and deductible debt. Apply the private-offset interest saving as additional private principal reduction, then the deductible-offset interest saving as additional deductible principal reduction, each capped at the principal paid not yet allocated. The savings can exceed what is left when the repayment covers interest after offset but not before it (`baselinePrincipalPaid = 0`), or in the final repayment month; the private saving then takes priority. Cap all reductions so neither component becomes negative and their sum equals the principal paid that month (so the closing components sum to closing gross principal): any principal paid that these caps leave unallocated goes to remaining private debt first, then to remaining deductible debt.

Events apply in the §4.2 order. Interest, `offsetAgainstPrivate`, `offsetAgainstDeductible` and both offset savings use the debt at the start of the month, after any start-of-month transition. A reclassification earlier in the same month (a retirement tax-funded sale, §13.5) acts on that start-of-month debt. The end-of-month repayment then splits `baselinePrincipalPaid` pro rata across the private and deductible debt as they stand after that reclassification, with the same caps (decided 25 November 2026).

A recycling transaction changes debt character but not gross debt:

```text
privateDebt     -= recycledAmount
deductibleDebt  += recycledAmount
grossDebt        unchanged
```

`openingOffsetBalance` is the Emergency fund plus any retained useful excess offset. §12.2 sets it from the working strategy; `mortgageAtRetirement` does not affect it.

Offset cash above principal produces no additional interest benefit.

Fees are cash expenses and do not reduce principal. Each month in which the mortgage opens with principal above zero, including the final repayment month, charges `annualFees / 12`; no fee is charged once principal is zero. Opening principal is measured after start-of-month transitions, so a month whose `pay_off` transition clears the principal charges no fee (§12.3).

The model never applies negative amortisation. Validation (§5.5) rejects a repayment that does not exceed the first projected month's interest, and if a later month's interest exceeds the repayment the calculation stops with an error. The final repayment is reduced to the amount required to clear remaining principal plus that month's interest; the loan is never overpaid.

The mortgage ends when principal reaches zero. A private, deductible or gross closing balance at or below the shared zero-debt tolerance ($0.0000001, `DEBT_RECYCLING.md` §23.1) is zero, so floating-point residue from splitting the final repayment never keeps the mortgage open or charges another month's fee. Because the ring-fenced offset lowers interest while the scheduled repayment remains unchanged, the mortgage can be repaid earlier than it would be without the offset.

The model uses monthly rather than daily interest in v1.

### 12.2 Current offset, Emergency fund, and excess offset

The mortgage offset has two economically distinct components:

```text
modelledOffsetBalance =
  Emergency fund
  + excess offset
```

The **Emergency fund** is:

```text
Emergency fund =
  minimumRingfencedOffsetBalance
```

It is fixed in nominal dollars in v1 and remains ring-fenced while the mortgage exists.

The Emergency fund:

- reduces mortgage interest,
- earns no separate investment return while held in the offset,
- cannot fund living expenses,
- cannot fund scheduled mortgage repayments,
- cannot satisfy accessible FIRE capital requirements,
- cannot satisfy a positive post-super funding gap,
- cannot be consumed by the retirement-date mortgage payoff,
- cannot fund or be transferred into the retirement cash reserve,
- is never recycled or released to investments,
- cannot be simultaneously counted as offset cash and as an accessible investment asset.

The **excess offset** is offset cash above the Emergency fund.

#### Initial strategy treatment

At the model start:

```text
currentExcessOffset =
  currentOffsetBalance - minimumRingfencedOffsetBalance
```

When `prioritiseOffsetDuringAccumulation === true`:

```text
targetOffsetBalance =
  max(Emergency fund, currentPrincipalBalance)

openingOffsetBalance =
  min(currentOffsetBalance, targetOffsetBalance)

openingOrdinaryNonSuper =
  openingOrdinaryNonSuper
  + max(0, currentOffsetBalance - targetOffsetBalance)
```

Debt recycling must be disabled in this mode.

When `prioritiseOffsetDuringAccumulation === false` and debt recycling is disabled:

```text
openingOffsetBalance = Emergency fund
openingOrdinaryNonSuper += currentExcessOffset
```

When `prioritiseOffsetDuringAccumulation === false` and debt recycling is enabled, route current excess offset through the opening continuous-recycling rule before the first projected return:

```text
openingRecycleAmount =
  min(currentExcessOffset, openingPrivateDebt)

openingPrivateDebt -= openingRecycleAmount
openingDeductibleDebt += openingRecycleAmount
openingDebtRecycledNonSuper += openingRecycleAmount

openingDirectRemainder =
  currentExcessOffset - openingRecycleAmount

openingOrdinaryNonSuper += openingDirectRemainder
openingOffsetBalance = Emergency fund
```

In every case above, excess offset added to `openingOrdinaryNonSuper` at model start is owned by the future-additions owner (§5.3), not the current ownership split.

This is one asset/debt-character reallocation. The same current excess-offset dollar must not remain in offset and also appear as an investment.

#### Useful offset capacity

Retained excess offset exists only for a mortgage with `prioritiseOffsetDuringAccumulation === true`. At every month-end while it exists, working or retired, after that month's scheduled principal movement:

```text
targetOffsetBalance =
  max(Emergency fund, closingPrincipalBalance)
```

If modelled offset exceeds this target because principal has fallen:

```text
releasedExcessOffset =
  modelledOffsetBalance - targetOffsetBalance
```

Move `releasedExcessOffset` to ordinary/direct non-super under the future-additions owner (§5.3). Released cash is not recycled. In retirement under `continue_repayments` the same release continues each month, so when principal reaches zero all remaining excess offset has moved to non-super, where it can fund retirement spending. Until it is released, retained excess offset is not accessible capital.

Never release the Emergency fund.

When principal is above the Emergency fund, total useful offset is capped at principal. When principal falls below the Emergency fund, the Emergency fund remains even though part of it no longer provides mortgage-interest benefit.

When the mortgage is fully repaid, the Emergency fund remains ring-fenced cash and excess offset is zero.

### 12.3 Mortgage strategy at retirement

Each mortgage has an explicit retirement strategy:

```ts
mortgageAtRetirement:
  | 'continue_repayments'
  | 'pay_off'
```

The retirement treatment is independent of the working-period `prioritiseOffsetDuringAccumulation` setting. Debt recycling is compatible with either retirement treatment.

The only invalid working-strategy combination is, across the whole household (§5.5):

```text
any mortgage: prioritiseOffsetDuringAccumulation === true
AND any mortgage: debtRecycling.enabled === true
```

#### `continue_repayments`

Scheduled repayments and fees continue until gross principal reaches zero. The offset balance at retirement is whatever the working-period strategy has produced. Retained excess offset keeps reducing interest and is released as principal falls under the useful-offset rule in §12.2; the Emergency fund stays ring-fenced.

If debt recycling remains present after retirement, deductible interest continues to be based on actual deductible interest after NDD-first offset ordering. Retirement drawdowns reclassify deductible debt under §13.5. No new debt-recycling transaction is initiated after retirement (§13.1).

#### `pay_off`

The mortgage is repaid as a **start-of-month transition at the opening of the first retired month** regardless of whether working-period cash had been prioritised to offset, invested directly, or debt recycled.

At that instant:

```text
offsetAvailableForPayoff =
  max(0, openingOffsetBalance - Emergency fund)

payoffFromOffset =
  min(offsetAvailableForPayoff, openingPrincipalBalance)

remainingMortgagePayoff =
  openingPrincipalBalance - payoffFromOffset
```

The Emergency fund is **never consumed**.

Only assets legally accessible at the opening of the retirement month can fund `remainingMortgagePayoff`.

After payoff, and before testing/funding any selected retirement cash reserve:

- mortgage principal becomes zero,
- excess offset becomes zero,
- no mortgage interest is accrued for that retirement month or later,
- no scheduled mortgage repayment is generated for that month or later,
- no mortgage fee is charged for that retirement month or later (the §12.1 fee test uses the principal after the start-of-month payoff),
- the Emergency fund remains ring-fenced cash.

No early-repayment, discharge, or break fee is modelled in v1.

### 12.4 Mortgage obligations and accessibility periods

Mortgage obligations must be classified by when they occur rather than permanently separated from the retirement funding solver.

At a candidate FIRE date:

```text
preSuperMortgageCashFlows =
  mortgage payments/payoff occurring before first accessible super

postSuperMortgageCashFlows =
  mortgage payments occurring from first accessible super onward
```

Under `pay_off`, first apply only the offset cash **above the Emergency fund** to opening principal. The Emergency fund remains untouched.

Only the remaining mortgage payoff is classified by accessibility:

- if no super is legally accessible at that opening instant, the remaining payoff is a pre-super accessible-capital requirement,
- if super is already accessible, the remaining payoff belongs to the post-access retirement funding problem and accessible super can contribute.

Under `continue_repayments`, each scheduled mortgage cash flow falls into the accessibility period in which it occurs.

This is the key rule:

> Future inaccessible super cannot reduce mortgage or living-cost capital required before super access, but once super is accessible it can fund both living costs and mortgage obligations.

### 12.5 No double counting

Current offset cash, the Emergency fund, excess offset, mortgage cash flows, and accessible investments must each appear exactly once.

Do not:

- include any `currentOffsetBalance` in user-entered `nonSuper.balance`,
- count the Emergency fund as accessible non-super FIRE capital,
- count retained excess offset under `pay_off` as accessible non-super FIRE capital,
- consume the Emergency fund in the retirement-date payoff,
- require accessible investments to fund principal already covered by excess offset,
- count the same excess-offset dollar both as an accessible investment asset and as a reduction in the mortgage payoff,
- include post-payoff repayments under `pay_off`.

At model start, the working strategy (§12.2), not `mortgageAtRetirement`, decides whether current excess offset stays in offset, is recycled or is invested directly. When it is recycled or invested, that is a single asset reallocation; the same cash must not remain in offset state.

## 13. Monthly accumulation simulation

The engine first constructs the household's path while employment continues, using the month convention in §4. Each working month follows the event order in §4.2. A working month has no start-of-month transition and no progressive investment-tax settlement; it accrues returns and mortgage interest, applies employment cash, super contributions, non-employment income, living expenses and mortgage payments, then releases excess offset (§12.2) and allocates the month's cash surplus (§13.4).

### 13.1 Non-super update

Conceptually:

```text
closingNonSuper = openingNonSuper
                + investmentReturnAndExplicitRetirementTaxCashflows
                + workingSurplusAllocatedToNonSuper
                + releasedExcessOffset
                - explicitTransfersOrWithdrawalsFromNonSuper
```

The engine retains ordinary/direct and debt-recycled sub-balances internally when FIRE debt recycling is enabled, while public accessibility and Age Pension calculations continue to use their combined total.

Neither the Emergency fund nor useful offset cash retained under `prioritiseOffsetDuringAccumulation` is part of `openingNonSuper` or `closingNonSuper`.

When `prioritiseOffsetDuringAccumulation === false` and debt recycling is disabled, current excess offset and later eligible positive working surplus are invested directly, owned by the future-additions owner (§5.3).

When debt recycling is enabled, the portion of each **working-period** positive surplus that the FIRE allocation (§13.4) would otherwise invest in non-super is continuously recycled while private debt remains. Current excess offset at model start goes through the same rule (§12.2):

```text
eligibleNonSuperAddition = X
recycledAmount = min(X, remainingPrivateDebt)

directRemainder = X - recycledAmount

private debt             -= recycledAmount
deductible debt          += recycledAmount
debt-recycled non-super  += recycledAmount
gross debt                unchanged

ordinary/direct non-super += directRemainder
```

The recycled addition uses the debt-recycling ownership choice. The direct remainder uses the future-additions owner (§5.3). Once private debt reaches zero, all later non-super additions are direct.

When more than one mortgage has debt recycling enabled, each mortgage's current excess offset is recycled only through that mortgage's private debt, and its remainder is invested directly. Each month's eligible working addition is recycled through the mortgages in input order, filling each one's remaining private debt before the next.

Debt recycling does not change the household's external savings, super contributions, expenses or the Emergency fund, which is never recycled (§12.2). It changes only where the eligible addition is invested and the character of the debt.

No new debt-recycling transaction is initiated after the household retires. Existing deductible debt and debt-recycled investments continue to be tracked through retirement, including deductibility reclassification on drawdown under §13.5.

When `prioritiseOffsetDuringAccumulation === true`, §13.4 determines how much positive working surplus remains in offset before any remainder is invested directly in non-super. Debt recycling must be disabled in that mode.

### 13.2 Super update

For each person/account phase:

```text
closingSuper = openingSuper
             + afterTaxInvestmentReturn
             + netConcessionalContributions
             - superPaidDivision293
             - withdrawals
```

Do not add employment super contributions after that person retires.

### 13.3 Full-year tax/contribution assumptions in monthly projection

Annual employment/tax/super figures are calculated as full-financial-year scenario values and allocated monthly as described in Section 4.5.

Do not infer or request YTD tax, YTD salary, YTD employer super, or YTD salary-sacrifice amounts.


### 13.4 Working-period surplus allocation

`prioritiseOffsetDuringAccumulation` controls the working-period use of cash that would otherwise become accessible non-super. `mortgageAtRetirement` does not control this allocation.

When `prioritiseOffsetDuringAccumulation === true`, first release any offset above `targetOffsetBalance` under §12.2. Then allocate positive remaining working cash surplus:

```text
remainingOffsetCapacity =
  targetOffsetBalance - currentModelledOffsetBalance

allocationToOffset =
  min(positiveWorkingCashSurplus, remainingOffsetCapacity)

allocationToNonSuper =
  positiveWorkingCashSurplus - allocationToOffset
```

Once the useful offset target is full, all further positive working surplus is invested directly in non-super. With more than one prioritised mortgage, surplus fills each mortgage's remaining capacity in input order. A negative working cash surplus is never taken from offset. It is funded by selling non-super: the sale is pro rata across person-attributed balances and their ordinary/direct and debt-recycled sub-balances, reclassifies deductible debt under §13.5, and pays any opening-gain CGT progressively on that month's working taxable income after the debt-recycling deduction (§7.9.4A). Any amount non-super cannot fund is left unfunded. In either case the month records `NEGATIVE_INVESTABLE_SURPLUS`, giving the unfunded amount when there is one.

When `prioritiseOffsetDuringAccumulation === false`, positive working surplus that the ordinary FIRE allocation would send to non-super is not retained in offset:

- with debt recycling disabled, invest it directly, owned by the future-additions owner (§5.3);
- with debt recycling enabled, route it through the continuous recycling rule in §13.1 while private debt remains, then invest any remainder directly.

The working-period deductible-interest tax benefit in §7.10 is household cash. When positive, it joins the normal working cash-surplus calculation and can therefore itself be recycled while private debt remains. Do not add it a second time as an investment contribution.

The working accumulation path is constructed without a retirement cash sleeve and without SOR stressed returns. `retirementCashReserveMonths` does not redirect working surplus or change working investment returns. SOR begins only after the final `fireDate` is established.

### 13.5 Debt-recycled investment linkage and drawdown deductibility

FIRE uses one aggregate **unit-equivalent** linkage between the debt-recycled non-super pool and remaining deductible mortgage debt. This is deliberately simpler than tax-lot or brokerage-unit accounting.

At model start when debt recycling is enabled:

```text
linkedDebtRecycledMarketValue =
  currentDebtRecycledInvestmentsBalance

linkedDeductiblePrincipal =
  currentDeductibleDebt
```

Opening/current recycled investments are attributed using the selected debt-recycling ownership setting. New working-period recycling increases both the debt-recycled market balance and deductible principal by the recycled amount. Scheduled P&I amortisation reduces deductible principal under §12.1 but does not dispose of investment units.

Market returns and franking change the debt-recycled investment market balance but do not by themselves reclassify deductible debt. A retirement tax refund goes to the owner's ordinary/direct non-super (§7.9.6), not to the debt-recycled pool; tax payable is funded by an explicit sale, which does reclassify. Reclassification occurs when the model explicitly removes value from the debt-recycled investment pool for spending, reserve creation or another non-investment use while the mortgage continues.

For an explicit withdrawal from the debt-recycled pool:

```text
debtRecycledBalanceBeforeWithdrawal = V
debtRecycledWithdrawal = W

fractionOfLinkedUnitsSold =
  V > 0 ? min(1, W / V) : 0

deductibleDebtReclassified =
  remainingDeductibleDebt
  * fractionOfLinkedUnitsSold

remainingDeductibleDebt -= deductibleDebtReclassified
privateDebt += deductibleDebtReclassified
grossDebt unchanged
```

This models the principle that deductibility follows the proportion of the linked investment position still held, not the dollar sale proceeds compared with original borrowing. The linkage is kept per owner: `V` and `remainingDeductibleDebt` are that owner's debt-recycled balance and linked deductible principal. With more than one debt-recycling mortgage, the reclassified amount is spread across the mortgages in proportion to that owner's linked principal on each. If the linked debt-recycled investment pool is fully withdrawn, all remaining linked deductible debt is reclassified to private/non-deductible debt.

The ordinary retirement withdrawal rule remains household/person pro-rata. Within each person's attributed non-super, the explicit reduction is pro rata across ordinary/direct and debt-recycled sub-balances. Therefore the model does not preferentially sell direct investments merely to preserve deductibility.

A retirement cash-reserve carve is also an explicit transfer out of invested non-super. If the mortgage continues, any pro-rata amount removed from debt-recycled investments triggers the same deductibility reclassification before the subsequent retirement simulation.

Under `mortgageAtRetirement === 'pay_off'`, the retirement-start transition clears both private and deductible debt. Asset sales needed to fund that payoff therefore do not require a separate intermediate deductibility reclassification. Any debt-recycled investments remaining after the mortgage is cleared retain their existing ownership but are unleveraged and have zero linked deductible principal.

This unit-equivalent rule is a planning approximation. It does not reconstruct actual security units, loan accounts, redraw tracing or legal deductibility records.

## 14. FIRE capital requirement and FIRE date

Core FIRE is the **earliest candidate month whose full normal retirement simulation is feasible** (§14.10) under the model's accessibility, tax, mortgage, super, Age Pension and ending-balance rules.

The analytical present-value (PV) calculations in §14.2–14.7 are explanatory only. They provide:

- the living, mortgage and post-super capital decomposition reported at `fireDate`;
- a signed post-super analytical gap for explanation and diagnostics;
- an optimistic pre-super estimate (§14.2), which the production search does not use.

They never decide `financialIndependenceDate`, `strategyReadyDate` or `fireDate`.

### 14.1 Accessibility periods

Retirement funding is organised around the dates on which each person's super becomes accessible (§10.2–10.3). Age Pension eligibility and rule changes are not accessibility periods; the simulation applies them month by month (§16, §4.7).

For a two-person household the timeline is:

```text
candidate retirement
    │
    ├── Period 1: no super accessible
    ├── Period 2: one person's super accessible
    ├── Period 3: both people's super accessible
    └── projection end
```

Any period can be empty. People whose access dates fall in the same calendar month become accessible at the same point.

Super access is a transaction instant, not only a calendar-month label:

```ts
type MonthInstant = 'start_of_month' | 'end_of_month';

interface FirstAccessibleSuperPoint {
  month: ISODate;
  instant: MonthInstant;
  returnPeriodsFromCandidateStart: number;
}
```

The first-access point for a candidate month is:

- `start_of_month`, with zero return periods, when any person's exact super-access date is on or before the first day of the candidate month;
- otherwise `end_of_month` in the calendar month that contains the earliest exact access date, with `returnPeriodsFromCandidateStart` equal to the whole months from the candidate month to that month plus one, so it includes that month's return.

Opening-of-month obligations, such as the `pay_off` payoff, cannot use super that becomes accessible only later in the same month (§4.3).

When the first-access point is after `projectionEndDate`, the whole horizon is one pre-super period: the analytical estimate in §14.2–14.7 treats every month through `projectionEndDate` as pre-super, and there is no post-access problem.

These accessibility boundaries apply both to the analytical estimate and to the authoritative simulation.

### 14.2 Analytical pre-super living-cost estimate and optimistic bound

Calculate the analytical PV at the candidate date of the non-mortgage living cash flows before first accessible super: one end-of-month cash flow for each month from the candidate month up to, but not including, the first-access month. There are none when the first-access point is `start_of_month`. When the first-access point is after `projectionEndDate`, the cash flows run through `projectionEndDate`, the last projected month (§14.1).

Discount them through the balance-independent analytical retirement non-super return schedule (§7.9). That schedule uses zero non-investment taxable income, full supported franking refunds and the continuous future-CGT approximation.

```text
analyticalPreSuperLivingCapitalAtFire =
  PV_nominal(
    living cash flows before first accessible super,
    analyticalRetirementMonthlyReturnSchedule
  )
```

Under the supported normal-return decomposition in §7.9, and while the retirement tax context contains no taxable non-investment income, this analytical ordinary-tax treatment is intended to be optimistic relative to the progressive normal simulation:

```text
analytical after-tax ordinary return
>= authoritative progressive after-tax ordinary return
```

so that the pre-super PV, with the mortgage component in §14.3, would be a lower bound on the capital the authoritative normal simulation requires. That bound is not proven for the shipped monthly conversion: the analytical schedule converts the annual effective return to a monthly rate, while the progressive simulation converts the gross return first and adds franking on the monthly income, so with franked income the analytical PV can be slightly above the capital the simulation needs.

The production search therefore does not use this estimate to reject candidates: every candidate in §14.9 receives a full simulation. A rejection filter, if one is added, must use only a bound that is proven for the shipped return conversion, only while that proof holds, and must come with a test showing that no feasible candidate is rejected. A feature that breaks the proof must disable the filter rather than keep it as a heuristic.

### 14.3 Analytical pre-super mortgage estimate

The mortgage component funded before first accessible super follows §12.4:

- **`continue_repayments`:** the PV, through the same return schedule, of the scheduled repayments and fees at each month end before the first-access month, or through `projectionEndDate` when first access is later (§14.1). They are projected from the candidate's actual mortgage state: gross principal, the Emergency fund and any retained excess offset. The useful-offset release in §12.2 applies each month, and a released amount is an inflow that reduces that month's mortgage cash flow.
- **`pay_off`:** apply retained excess offset once to the opening principal (§12.3). When no super is accessible at the opening instant, including when first access is after `projectionEndDate`, the remaining payoff is a pre-super amount at the candidate date, not discounted. When super is accessible at the opening instant, the remaining payoff belongs to the post-access problem (§14.4) and the pre-super mortgage component is zero.

The Emergency fund never funds the payoff or the repayments.

```text
optimisticPreSuperBound =
  analyticalPreSuperLivingCapitalAtFire
  + analyticalPreSuperMortgageCapitalAtFire
```

### 14.4 Analytical signed post-super-access funding gap

`postSuperFundingGapAtFirstAccessReal` is an **analytical explanatory measure** at `firstAccessibleSuperPointAtCandidate`.

It answers:

> Under the balance-independent analytical return approximation, how much additional accessible capital would be required, or could be removed, from the normalised first-access state while still satisfying the later retirement plan?

The **normalised first-access state** is:

- when the first-access point is `start_of_month`, the candidate's opening state with non-super set to zero;
- otherwise, the state reached by simulating from the candidate month to the first-access month with zero non-super and the analytical effective-return tax (§7.9), with no progressive tax settlement. Shortfalls in these months are treated as funded by the pre-super components (§14.2–14.3). The state is taken at the end of the first-access month, after that month's returns and the access transition and before its cash flows, with non-super set to zero.

The state carries each person's super balances, phase and transfer-balance basis, and each mortgage's full state at that point: gross principal (zero after a `pay_off` payoff), retained excess offset, and its private and deductible debt. Setting non-super to zero counts as disposing of the debt-recycled investments under §13.5, so in the simulated case the linked deductible debt is reclassified to private at the end of the candidate month and the state carries that converted split, as a zero-capital trial does in §14.8. The analytical effective-return tax does not use the split, so the gap does not change. The tax benefit of deductible interest is counted in the authoritative simulation (§7.9.6, §7.10), which sets the headline requirement; the analytical breakdown leaves it out, and the difference is part of `simulationAdjustmentReal` (§14.8).

For a signed capital `x`:

- `x >= 0`: add `x` as ordinary/direct non-super at the first-access point, owned by the future-additions owner (`nonSuper.futureAdditionsOwnershipShareByPerson`, §5.3);
- `x < 0`: remove `-x` from accessible assets in the withdrawal order of §15.2, all or nothing. If accessible assets are less than `-x`, the trial is infeasible.

Then simulate from the first-access point to `projectionEndDate`. The simulation includes later super access, mortgage obligations, Age Pension and the other retirement rules, but uses the analytical effective-return tax rather than the progressive owner-level retirement tax. A trial is feasible when every month is funded and ending investable assets meet the target ending balance (§6).

`postSuperFundingGapAtFirstAccess` is the minimum feasible `x`, from the solver in §14.5. When the first-access point is after `projectionEndDate` (§14.1), no normalised state is built, the solver is not run and `postSuperFundingGapAtFirstAccess` is 0. A negative analytical gap is informative only and never offsets pre-super accessibility requirements.

### 14.5 Analytical signed-gap solver

The analytical signed post-super gap uses deterministic bisection:

```text
method: bisection
monetary convergence tolerance: $1 internal value
maximum iterations: 100
bracket: test x = 0; if infeasible, test $1, $2, $4, ... until feasible;
         if feasible, test -$1, -$2, -$4, ... until infeasible
maximum bracket expansions: 256
result: the feasible end of the final bracket
failure to bracket or converge: explicit solver error
```

The analytical feasibility predicate must be monotonic in signed added accessible capital. This solver is used for decomposition, diagnostics and reference calculations only; it never decides a FIRE date.

The normalised first-access state discards the bridge's person ownership and financial-year tax history, so progressive retirement taxation must not be added to this solver. The authoritative calculation starts at the candidate date for that reason.

### 14.6 Analytical positive post-super capital at FIRE

For reporting, only the positive analytical post-super gap contributes to the analytical capital estimate:

```text
positivePostSuperGapAtFirstAccess =
  max(0, postSuperFundingGapAtFirstAccess)
```

Discount it to the candidate date through the same analytical return schedule and exact first-access timing convention:

```text
positivePostSuperGapCapitalAtFire =
  discountThroughReturnSchedule(
    positivePostSuperGapAtFirstAccess,
    candidateRetirementOpening,
    firstAccessibleSuperPointAtCandidate,
    analyticalRetirementMonthlyReturnSchedule,
  )
```

With a `start_of_month` first-access point there is no discounting. When first access is after `projectionEndDate`, the gap and this component are 0. A negative analytical post-super surplus contributes zero.

### 14.7 Analytical capital estimate

The explanatory analytical total is:

```text
analyticalTotalRequiredAccessibleCapitalAtFire =
    preSuperLivingCapitalAtFire
  + preSuperMortgageCapitalAtFire
  + positivePostSuperGapCapitalAtFire
```

All components use a consistent candidate-date nominal basis internally and are returned in as-of real dollars. `postSuperFundingGapAtFirstAccessReal` is deflated from the first-access month; the other components from the candidate month.

When first access is after `projectionEndDate` (§14.1), the total is the pre-super living and mortgage components through `projectionEndDate`. The ending-balance target and everything else the authoritative simulation needs beyond them fall into `simulationAdjustmentReal` (§14.8).

This total is **not** the FIRE threshold. The authoritative requirement is §14.8.

A failure in the analytical decomposition must not stop the authoritative solve in §14.8 or the calculation of `fireNumberTodayReal` (§14.12). When the decomposition fails for any other reason and the authoritative solve succeeds, `capitalRequirementAtFire` keeps the authoritative total: every analytical component and the analytical total are 0, `simulationAdjustmentReal` equals the authoritative total, and the result carries a `SOLVER_FAILED_TO_BRACKET` warning whose message says only the breakdown could not be calculated.

### 14.8 Authoritative capital requirement and simulation adjustment

For a candidate date used for headline capital reporting, solve the minimum candidate-start accessible non-super capital whose **full authoritative normal retirement simulation** (§14.10) is feasible.

When FIRE debt recycling is disabled, the solver varies total opening non-super along the candidate's actual person-attributed ownership ray:

```text
candidate ownership proportions
→ preserved while total non-super is varied
```

If that candidate has zero non-super, the trial capital is owned by the future-additions owner (`nonSuper.futureAdditionsOwnershipShareByPerson`, §5.3).

When FIRE debt recycling is enabled, solver trials must also preserve the direct-versus-debt-recycled linkage rather than scaling a linked asset away while leaving its debt fully deductible.

Let `A` be the candidate's actual total non-super and `x` the trial total.

For `0 <= x <= A`:

```text
scale = x / A

trial ordinary/direct sub-balances = actual ordinary/direct sub-balances × scale
trial debt-recycled sub-balances   = actual debt-recycled sub-balances × scale
```

The reduction in the debt-recycled sub-balance is treated as an immediate pro-rata disposal under §13.5. Reclassify the same fraction of remaining deductible debt to private/non-deductible debt before running the trial simulation. Gross mortgage debt is unchanged.

For `x > A`, keep the actual debt-recycled sub-balances and debt character unchanged and add `x - A` as hypothetical ordinary/direct non-super owned by the future-additions owner (§5.3): the extra stands for capital that more saving would have added. Do not fabricate additional deductible debt merely because the capital solver needs more accessible assets.

If `A === 0`, all positive trial capital is ordinary/direct non-super owned by the future-additions owner (§5.3), with or without debt recycling.

All other candidate facts remain unchanged, including:

- super balances/access dates,
- gross mortgage principal, the Emergency fund and retained excess offset,
- expenses,
- Age Pension rules,
- target ending balance,
- return assumptions,
- retirement tax convention.

The solver trials hold no retirement cash reserve: the requirement is the core capital, and the selected reserve is a separate strategy requirement (§6.2, §14.11).

Under debt recycling, the private/deductible character of the fixed gross mortgage changes across `x <= A` trials only as the direct consequence of the linked-investment disposal rule above. The solver's monotonicity and boundary tests must include this behaviour.

Define:

```text
authoritativeRequiredAccessibleCapitalAtFire =
  minimum opening non-super total
  whose full progressive normal retirement simulation is feasible
```

The solver:

```text
test x = 0; if feasible, the requirement is 0
otherwise start the upper bound at max($1, A) and double it until feasible,
  with at most 256 expansions
bisect with the §14.5 tolerance ($1) and iteration limit (100)
result: the feasible upper bound of the final bracket
failure to bracket or converge: explicit solver error
```

Bisection assumes the feasibility predicate is monotonic in added opening accessible capital across the supported domain. Dedicated property and boundary tests (§23) must cover tax thresholds, Medicare logic, Age Pension thresholds, ownership mixtures, withdrawal transitions, super-access transitions, mortgage states and ending-balance targets. If a supported feature breaks monotonicity, the solver must be redesigned rather than assumed correct.

When the solve fails at `fireDate`, `capitalRequirementAtFire` is `null` and the result carries a `SOLVER_FAILED_TO_BRACKET` warning with the solver message.

Return a signed reconciliation field:

```text
simulationAdjustmentReal =
  authoritativeRequiredAccessibleCapitalAtFireReal
  - analyticalTotalRequiredAccessibleCapitalAtFireReal
```

and:

```text
totalRequiredAccessibleCapitalAtFireReal =
  authoritativeRequiredAccessibleCapitalAtFireReal
```

The adjustment can be positive or negative. It is an expected modelling reconciliation, not a calculation-consistency warning (§14.9).

### 14.9 Finding `financialIndependenceDate`

The production search is **strictly sequential by month**. It examines every month from `projectionStartDate` through `projectionEndDate` in order; no month is skipped or sampled on a coarse grid.

Build the working accumulation path once. For each candidate chronologically:

1. read the actual candidate opening state from the working path (§13), including person-attributed non-super, super, mortgage and offset state;
2. run the full authoritative normal retirement simulation (§14.10) from the candidate through `projectionEndDate`, with a fresh retirement financial-year tax state (§7.9.7) and no retirement cash reserve;
3. the first candidate whose simulation is feasible is `financialIndependenceDate`.

Conceptually:

```ts
for (const candidate of candidateMonthsInChronologicalOrder) {
  const state = accumulationPath[candidate];

  const simulation = simulateRetirement({
    startingState: state,
    retirementStartDate: candidate,
    returns: 'normal',
    nonSuperTaxation: 'person_progressive_ytd',
    retirementTaxYtdStart: 'zero_at_candidate',
    retirementCashReserve: 0,
  });

  if (simulation.feasible) {
    financialIndependenceDate = candidate;
    break;
  }
}
```

A PV pass never proves feasibility, and no analytical estimate rejects a candidate (§14.2).

If no candidate is feasible, `financialIndependenceDate`, `strategyReadyDate`, `fireDate` and `capitalRequirementAtFire` are `null`; `fireNumberTodayReal` is still calculated (§14.12).

After `financialIndependenceDate` is found:

- rerun its authoritative simulation deterministically as a consistency check, as a fresh simulation rather than by reusing the search's result. If the rerun is not feasible, the result carries a calculation-consistency warning (§19) and `validation.authoritativeRetirementSimulationValidated` is `false`;
- find `strategyReadyDate` and `fireDate` (§14.11);
- at `fireDate`, calculate the analytical decomposition in §14.2–14.7 and solve the authoritative requirement in §14.8 for headline reporting.

### 14.10 Authoritative normal retirement simulation

The full monthly retirement simulation is the source of truth for core candidate feasibility and for the normal retirement projection.

It includes:

- person-attributed non-super balances;
- progressive ordinary non-super investment taxation by financial year (§7.9.6);
- living expenses;
- the selected mortgage strategy (§12.3);
- the Emergency fund and retained excess offset, including the useful-offset release (§12.2);
- each person's independent super access and retirement-phase commencement (§10, §11);
- withdrawal allocation (§15);
- Age Pension (§16);
- the continuous future-CGT drag (§7.9);
- the target ending balance (§6).

A candidate is feasible when:

```text
no month has an unfunded cash flow
  (living costs, mortgage payments, the opening payoff,
   the reserve split or progressive tax)
AND ending investable assets (§6) >= targetEndingBalance,
  in nominal dollars at projectionEndDate
AND, in a reserve-aware run, the full target reserve was funded (§6.2.3)
```

Re-running the same candidate with the same inputs must produce the same result (§14.9 describes the consistency check). Do not compare the analytical capital estimate with the authoritative total as though equality were required.

### 14.11 Financial independence, strategy readiness and FIRE date

The model distinguishes:

```text
financialIndependenceDate =
  earliest ordinary/core candidate whose authoritative normal simulation passes

strategyReadyDate =
  earliest candidate at or after core FI where the full selected retirement cash reserve can be split out and the remaining state still passes the authoritative normal simulation

fireDate =
  actual planned retirement month after reserve readiness and the minimum extra-work duration measured from core FI
```

`financialIndependenceDate` ignores `retirementCashReserveMonths` and `additionalWorkAfterFireMonths`.

When `retirementCashReserveMonths === 0`:

```text
strategyReadyDate = financialIndependenceDate
```

The extra-work minimum is measured from core FI:

```text
minimumRetirementDateFromExtraWork =
  financialIndependenceDate
  + additionalWorkAfterFireMonths
```

`fireDate` is the earliest candidate at or after both `strategyReadyDate` and `minimumRetirementDateFromExtraWork` that passes both the reserve-aware test and the ordinary/core authoritative normal simulation with no reserve. A month that passes only the reserve-aware test is not `fireDate`: with negative returns, cash held in the reserve can lose less than invested assets, so the reserve-aware plan can pass while the core plan fails. The search continues month by month until both pass, which keeps `capitalSurplusAtFireReal` non-negative at `fireDate`. Do not add the extra-work duration again after strategy readiness: time spent working while waiting for reserve readiness counts toward the selected extra-work period. With no selected reserve the same rule applies, with `strategyReadyDate = financialIndependenceDate` and no reserve in the test.

For each reserve-aware candidate, read the actual working state for that month, apply the reserve test in §6.2.2–6.2.3 (retirement-start transitions and any `pay_off` payoff first, then the full reserve split pro rata from person-attributed accessible non-super), and run the authoritative normal simulation (§14.10) with the reserve outside ordinary returns and withdrawals. The search runs month by month from `financialIndependenceDate`; the first passing candidate is `strategyReadyDate`.

For final `fireDate`, begin at the later of strategy readiness and the extra-work minimum, apply the complete reserve-aware test and the core test at that month's actual state, and continue sequentially if necessary. An earlier evaluation of the same month with the same inputs and reserve setting can be reused, because it gives the same result.

If no candidate passes by `projectionEndDate`, `strategyReadyDate` (or `fireDate`) and the fields that depend on it are `null`; `financialIndependenceDate` and `fireNumberTodayReal` are still reported.

At final `fireDate`, all at-FIRE fields and the authoritative capital requirement (§14.8) are recalculated for that date. The ordinary/base plan must remain feasible without using the retirement cash reserve for ordinary withdrawals.

SOR stressed-return paths are not used by this search.

### 14.12 FIRE number today

`fireNumberTodayReal` is the **authoritative simulation-solved** accessible investable capital required for retirement starting at `projectionStartDate`, the first projected month (§4.1).

It is not a current shortfall and is not the future FIRE requirement deflated to today.

Calculate it with the §14.8 solver, using the opening state of `projectionStartDate` from the working path as the candidate: the current scenario's super, mortgage, offset, expense, return, ownership, Age Pension and ending-balance state. Because retirement starts in the first projected month, no employment income or contributions are included.

The Emergency fund, retained excess offset and the selected retirement cash reserve are not part of `fireNumberTodayReal`; the solve holds no reserve.

It is calculated whether or not a FIRE date is found. If the solve cannot be completed, `fireNumberTodayReal` is `null` and the result carries a `SOLVER_FAILED_TO_BRACKET` warning.

## 15. Retirement spending and withdrawal order

### 15.1 Cash-flow order

Each retirement month follows the general month ordering in §4.2. For funding purposes:

1. in the first retired month, apply the start-of-month transitions: the `pay_off` payoff (§12.3) and, in a reserve-aware run, the reserve split (§6.2.3);
2. apply returns and interest, then settle progressive ordinary investment tax (§7.9.6);
3. add Age Pension for the month (§16). In retirement it is the only non-employment cash income: investment income stays in the balances that earn it (§7.9);
4. pay living expenses and the mortgage payments due that month;
5. fund a shortfall from assets legally accessible in that month, in the withdrawal order of §15.2 (§6.2.5 on stressed paths). Add a surplus to ordinary/direct non-super under the future-additions owner (§5.3).

A shortfall that accessible assets cannot fund is an unfunded cash flow, and the month is unfunded (§14.10).

The Emergency fund and retained excess offset are never withdrawn. Retained excess offset becomes spendable only when it is released to non-super (§12.2).

### 15.2 Withdrawal policy

The model uses one fixed withdrawal order. It does not optimise tax or Age Pension outcomes:

1. non-super investments, taken pro rata from each person's attributed non-super balance, and within each person pro rata across ordinary/direct and debt-recycled holdings (§13.5);
2. retirement-phase super of each person whose super is accessible, in the order the people are listed (Person A, then Person B), each exhausted before the next;
3. accessible accumulation super, in the same person order.

```ts
allocateRetirementWithdrawal(state, requiredCash)
```

A person's super is accessible from their exact access date, tested at the month's transaction date (§4.3, §10). Only accessible accounts are considered.

No separate gross-up is applied to each non-super retirement withdrawal for transaction-level CGT, except the tax on any opening embedded gain the sale realises (§7.9.4A). Expenses are after-tax household spending. In the authoritative normal retirement simulation, ordinary non-super investment income is progressively taxed as it is generated under §7.9, and future CGT is represented by the separate continuous return-drag approximation.

Therefore `retirementPortfolioWithdrawalsReal` equals the household cash shortfall in months with no other modelled non-portfolio income. Differences arise only from modelled cash-flow mechanics, such as Age Pension and progressive ordinary investment-tax cash, not from a sale-by-sale CGT gross-up other than §7.9.4A.

The different tax environments of non-super, super accumulation and retirement-phase super are derived from the before-tax-after-fee return assumptions (§6, §7.9), not supplied as three separate after-tax return inputs.

### 15.3 SOR withdrawal override

The ordinary/base retirement projection always uses the withdrawal order in §15.2.

SOR scenarios use the reserve-first order and the reference-market trigger defined in §6.2.5, which is the single home for that rule. The Emergency fund is excluded in all cases.

### 15.4 Minimum pension withdrawals

Statutory minimum account-based pension drawdowns are not modelled (§3). Retirement-phase super withdrawals are only the amounts needed to fund each month.

The results' assumptions and limitations must disclose that actual pension accounts can require withdrawals above modelled spending (§26).

## 16. Age Pension

The Age Pension values used here (Age Pension age, deeming rates and thresholds, free areas, tapers, asset thresholds and maximum rates) are listed in §27 and held in `src/rules`. This section defines how they are applied and does not restate them.

Tests: invariant 66 (§22), the deeming, income-test and assets-test unit tests (§23.1), the free-area, asset-threshold and rate-proxy boundary tests (§23.2), and golden cases 11, 34, 35 and 64 (§23.3). Sources: §28. User-facing wording: the Age Pension items in §26 "Results assumptions and limitations", and `UI_DESIGN.md` §14A and §15 (Estimated first Age Pension payment).

### 16.1 Eligibility age

A person is age-eligible in a month when their exact age at that month's transaction date is at least Age Pension age (§4.3).

Age Pension age is a versioned rule value (§27), not a constant in the projection loop.

### 16.2 Residence assumption

If `assumeAgePensionResidenceEligible` is false, Age Pension is zero.

If true, the model assumes residence requirements are satisfied and does not reconstruct residence history or social-security agreements. Each month with a positive payment adds an `AGE_PENSION_RESIDENCE_ASSUMED` warning.

### 16.3 Couple assessment

A couple is assessed under couple rules on combined assessable assets and combined income, even when only one partner has reached Age Pension age:

- the couple combined deeming threshold (§16.5), income free area (§16.6) and asset threshold (§16.7) apply;
- each age-eligible partner's maximum is the couple rate for each person (§16.8), and each age-eligible partner's pension is reduced by the per-person couple tapers;
- a partner below Age Pension age receives nothing.

### 16.4 Assessable assets

Age Pension assets are calculated by a dedicated function rather than by equating `investmentBalance` with `assessableAssets`.

```ts
calculateAssessableAssets(state, people, pensionRules)
```

Assessable assets are measured at each month's transaction date, after that month's returns and progressive tax settlement and before its withdrawals or surplus investment. They are the sum of:

- all non-super investments, ordinary/direct and debt-recycled;
- the Emergency fund, including after the mortgage is repaid;
- retained excess offset (§12.2), while it exists;
- the remaining retirement cash reserve (§6.2.7);
- each person's assessable super, below.

Mortgage offset cash is a financial asset under the social-security assessment framework. Ring-fencing is a household modelling constraint, not an Age Pension exemption. Mortgage debt, including deductible debt, does not reduce assessable assets.

The principal home is excluded from assessable assets, but homeownership selects the asset thresholds (§16.7).

Superannuation assessability is determined by **account phase and Age Pension age**, not by preservation/accessibility status:

```text
isSuperAssessable(person) =
  person.age >= agePensionAge
  OR person.superPhase === 'retirement'
```

- **Accumulation-phase** super is exempt from both the assets test and the income test while its owner is under Age Pension age, even if the person has met a condition of release and their super is accessible under §10. Accessibility and Age Pension assessability are independent concepts and must not be conflated.
- **Retirement-phase** super (an account-based pension, §11) is assessable **regardless of the owner's age**. Because §11 commences retirement phase as soon as a person's super becomes accessible and the household has retired, which in most FIRE scenarios is well before Age Pension age, much of the assessable assets in this model typically comes from retirement-phase super held by people in their 50s or early 60s.
- For a couple, each partner's super is assessed under this person-specific rule and then combined for the couple assets and income tests in §16.3.

### 16.5 Deemed income

```ts
calculateDeemedIncome(financialAssets, relationshipStatus, pensionRules)
```

`financialAssets` equals total assessable assets (§16.4): every assessable asset in the model is a financial asset. It therefore includes the Emergency fund, retained excess offset, any remaining retirement cash reserve and assessable super, even where the withdrawal policy cannot spend them.

Annual deemed income is the lower deeming rate on financial assets up to the deeming threshold plus the upper deeming rate on the rest. A single person uses the single threshold. Every couple uses the combined threshold for a couple where at least one partner receives a pension. The rates and thresholds are in §27.

### 16.6 Income test

Assessable income per fortnight is annual deemed income divided by 26. A FIRE calculation assesses no other income.

```text
incomeTestPension =
  clamp(maximumPension
        - incomeTaper × max(0, assessableIncome - incomeFreeArea),
        0, maximumPension)
```

The free area is the single amount for a single person and the couple combined amount for a couple. The taper is the single taper for a single person, and the per-person couple taper multiplied by the number of age-eligible partners for a couple (§16.3). Values are in §27.

### 16.7 Assets test

```text
assetsTestPension =
  clamp(maximumPension
        - assetTaper × max(0, assessableAssets - assetThreshold) / 1000,
        0, maximumPension)
```

The threshold is the full-pension asset threshold for the household's relationship status and homeownership. The taper is per $1,000 of assets above the threshold per fortnight: the single taper for a single person, and the per-person couple taper multiplied by the number of age-eligible partners for a couple. The excess is not rounded to whole thousands. Values are in §27.

### 16.8 Maximum pension

The maximum is the single maximum rate for a single person who is age-eligible, and the couple rate for each person multiplied by the number of age-eligible partners for a couple (§16.3). It is zero when no one is age-eligible. The maximum rates are in §27.

The fortnightly rate payable is the lower of the income-test and assets-test amounts when residence is assumed (§16.2) and at least one person is age-eligible; otherwise it is zero. The monthly amount is the fortnightly rate × 26 / 12. No amount is rounded.

### 16.9 Tax on Age Pension

Age Pension is taxable income, but retirement-income tax on it, including SAPTO, is not modelled (§3). The full payment is treated as available cash and does not enter the progressive retirement tax (§7.9.6).

Each month with a positive payment adds an `AGE_PENSION_TAX_APPROXIMATED` warning, which the results disclose as an approximation (§26).

---

### 16.10 Future Age Pension rule projection

The current Age Pension values are versioned normally (§20, §27). After each value's own explicit horizon (its `effectiveTo`), it is projected as below, following the per-value conventions in §4.7.

#### CPI-linked thresholds

The assets-test thresholds, income-test free areas and deeming thresholds use `statutory_indexation`, with the inflation assumption as the CPI proxy. They change on each 1 July after the value's `effectiveTo`, and never fall below the explicit value:

```text
projectedValue =
  max(explicitValue,
      roundToIncrement(explicitValue × (1 + max(0, inflation))^n, increment))

n = number of 1 July dates after effectiveTo, up to the transaction date
```

Each value is compounded from the explicit value and then rounded to its statutory increment (§27); the increments are held with the continuation rules in `src/rules`. The Act sets the single non-homeowner assets threshold from the other three (s1203) rather than indexing it; the model indexes all four directly, which can differ from the Act's figure by up to one increment.

Actual future published thresholds can differ.

#### Deeming rates

Deeming rates are set by the government, not by a CPI formula. Hold the latest known deeming rates until a new explicit rule version exists. Do not CPI-index them.

#### Maximum pension rate

The model does not reproduce the component-by-component CPI/PBLCI/MTAWE benchmarking process.

Instead, the maximum rates (§16.8) are multiplied by `(1 + max(0, inflation))^(n / 2)`, where `n` is the number of 20 March and 20 September adjustment dates after the explicit maximum-rate value's `effectiveTo`, up to the transaction date (§4.7 conventions). The projected rate is not rounded and never falls below the explicit rate.

This is a deliberate deterministic approximation. The `AGE_PENSION_RATE_INDEXATION_APPROXIMATED` warning follows the condition in §4.7: a positive Age Pension payment in any month whose maximum rate was projected rather than taken from a rule version.

#### Age Pension age and tapers

Age Pension age and the income and assets tapers are explicit statutory rules. Hold them at their latest explicit values; do not inflate them.

The rule summary must show which Age Pension values are:

- explicit current rules,
- CPI-projected,
- held nominal,
- approximated.

## 17. Projection state

Internally, non-super investment state must be person-attributed. Household non-super is derived, not maintained as a competing mutable source of truth.

Conceptually:

```ts
interface InternalNonSuperState {
  byPersonNominal: Record<string, number>;
}

interface InternalRetirementTaxStateByPerson {
  financialYearEnding: number;
  grossedUpInvestmentIncomeYtdNominal: number;
  frankingCreditsYtdNominal: number;
  deductibleInterestYtdNominal: number;
  investmentIncomeTaxYtdNominal: number;
  deductibleInterestBenefitYtdNominal: number;
  netOrdinaryStrategyTaxYtdNominal: number;
}
```

The retirement tax state is zeroed at the candidate retirement date and then reset at each July financial-year boundary as specified in §7.9.

`FireResult.projection` returns one `ProjectionMonth` per projected month, from `projectionStartDate` to `projectionEndDate`: working months before `fireDate` and then the months of the final authoritative retirement simulation. With no `fireDate` it holds the working projection only. Each month exposes the household total and the person-attributed balances:

```ts
export interface ProjectionMonth {
  date: ISODate;

  people: PersonProjection[];

  nonSuperBalanceReal: number;
  nonSuperBalanceRealByPerson: Record<string, number>;

  ringfencedOffsetEmergencyCashReal: number;
  mortgageExcessOffsetReal: number;
  retirementCashReserveReal: number;
  cashReservesReal: number;

  debtBalanceReal: number;

  // Net employment cash (§8), plus the month's
  // modelled deductible-interest tax benefit (§7.10). 0 once retired.
  householdEmploymentIncomeReal: number;

  // Ordinary household/employment tax cash flow. Normal-retirement progressive
  // investment tax is reported separately below.
  householdTaxReal: number;

  // Ordinary non-super investment tax/refund actually accrued in the normal
  // progressive retirement simulation for this month. 0 in working months,
  // where ordinary investment tax is embedded in the analytical effective
  // return.
  nonSuperOrdinaryInvestmentTaxReal: number;

  // Analytical/embedded return-drag diagnostics where applicable. Future CGT
  // remains an accrual estimate rather than necessarily tax paid in-month.
  nonSuperInvestmentTaxDragReal: number;
  superInvestmentTaxDragReal: number;
  estimatedFutureCgtDragReal: number;

  expensesReal: number;
  debtRepaymentsReal: number;
  agePensionReal: number;
  householdSpendingReal: number;

  // Regular withdrawals from non-super and accessible super that fund the
  // month's household cash shortfall after Age Pension. Excludes the
  // retirement-date payoff sale, the retirement cash reserve carve and sales
  // that fund progressive investment tax, and spending funded from the
  // retirement cash reserve. 0 in working months.
  retirementPortfolioWithdrawalsReal: number;

  accessibleInvestableAssetsReal: number;
  totalInvestableAssetsReal: number;

  hasRetired: boolean;

  // Retired months only: true when this month's cash needs were fully funded.
  // It does not look ahead to later months or the ending-balance target.
  retirementFeasibleFromHere?: boolean;

  // The month's cash need that no accessible asset could fund: the working
  // unfunded amount (§13.4), or in retirement any unfunded amount listed in
  // §14.10. 0 when fully funded, which every returned retired month is (§17.1).
  unfundedCashFlowReal: number;

  // Multiplier from this month's nominal dollars to as-of-date dollars (§4.4):
  // xReal = xNominal * todayDollarFactor. 1 when the projection month is
  // the asOfDate month.
  todayDollarFactor: number;

  // Per-account monthly ledger in nominal dollars (§17.1).
  ledger: ProjectionLedgerMonth;

  warnings: ModelWarning[];
}

export interface PersonProjection {
  id: string;
  exactAge: number;

  nonSuperBalanceReal?: number;
  retirementOrdinaryInvestmentTaxReal?: number;

  superAccumulationBalanceReal: number;
  superRetirementBalanceReal: number;
  canAccessSuper: boolean;

  grossConcessionalContributionsReal: number;
  // Full financial-year headroom (§9.3) under this month's rules, in real
  // dollars at this month; not a monthly amount.
  additionalConcessionalContributionHeadroomReal: number;
  contributionsTaxReal: number;
  division293TaxReal: number;

  // Working months: this person's employment figures for the month (§4.5, §8).
  // 0 once the person has retired.
  grossEmploymentIncomeReal: number;
  // Income tax after offsets, excluding the Medicare levy.
  incomeTaxReal: number;
  medicareLevyReal: number;
  netEmploymentIncomeReal: number;
  // This person's share of the working deductible-interest tax benefit (§7.10).
  deductibleInterestTaxBenefitReal: number;
  // Division 293 paid from household cash; division293TaxReal is the total.
  division293PaidFromCashReal: number;
}
```

Internal calculations remain nominal. Every returned `...Real` field is the nominal value converted to as-of-date dollars at its own month (§4.4); no field carries both nominal and real meaning. Balances in a `ProjectionMonth` are closing balances for that month. The ledger (§17.1) is the one exception: it is nominal, named `...Nominal`, and the month's `todayDollarFactor` converts it.

### 17.1 Projection ledger

Each `ProjectionMonth` carries a ledger that shows how every balance moved during the month. It exists so a user can reconcile the projection (`UI_DESIGN.md` §16) and so a test can assert that nothing is created or lost.

```ts
export type LedgerFlow =
  // Non-super (each person)
  | 'investmentReturn'        // return credited to the balance (§7.9, §13.1)
  | 'surplusInvested'         // working surplus invested, directly or recycled (§13.1, §13.4); retirement surplus (§15.1)
  | 'excessOffsetReleased'    // released excess offset (§12.2)
  | 'investmentTax'           // progressive investment tax refund (+) or the sale that pays it (−), and the opening-gain CGT on any sale (−) (§7.9.4A, §7.9.6, §6.2.3)
  | 'soldForSpending'         // (−) working shortfall sale (§13.4) and retirement withdrawals (§15.2), net of their CGT
  | 'soldForMortgagePayoff'   // (−) retirement-date payoff from assets (§12.3), net of its CGT
  | 'soldForReserve'          // (−) retirement cash reserve carve, net of its CGT (§6.2.3)
  // Super (each person, each phase)
  //   also uses 'investmentReturn', after its investment-tax drag
  | 'contributions'           // gross concessional contributions (§9)
  | 'contributionsTax'        // (−) standard contributions tax
  | 'division293'             // (−) Division 293 paid from super (§9.4)
  | 'withdrawnForSpending'    // (−) retirement withdrawals (§15.2)
  | 'withdrawnForMortgagePayoff' // (−) (§12.3)
  | 'withdrawnForTax'         // (−) fallback that pays progressive investment tax, the CGT on a sale, or the tax on the reserve sale (§7.9.6, §6.2.3)
  | 'phaseTransfer'           // accumulation (−) to retirement phase (+) (§11)
  // Excess offset (household)
  | 'surplusRetained'         // working surplus kept in offset (§13.4)
  | 'released'                // (−) released to non-super (§12.2)
  | 'usedForMortgagePayoff'   // (−) (§12.3)
  // Retirement cash reserve (household)
  | 'carved'                  // (+) (§6.2.3)
  // Mortgage debt (household, by character)
  | 'interest'                // (+) this character's interest (§12.1)
  | 'repayment'               // (−) this character's interest plus its principal paid, excluding fees
  | 'recycled'                // private (−), deductible (+) (§13.1)
  | 'reclassified'            // deductible (−), private (+) (§13.5)
  | 'paidOffFromOffset'       // (−) (§12.3)
  | 'paidOffFromAssets';      // (−) (§12.3)

export interface LedgerAccountMonth {
  openingNominal: number;
  // Signed: positive increases the balance. A line that is exactly 0 this
  // month is omitted and counts as 0.
  flowsNominal: Partial<Record<LedgerFlow, number>>;
  closingNominal: number;
}

export interface ProjectionLedgerMonth {
  nonSuperByPerson: Record<string, LedgerAccountMonth>;
  superAccumulationByPerson: Record<string, LedgerAccountMonth>;
  superRetirementByPerson: Record<string, LedgerAccountMonth>;
  emergencyFund: LedgerAccountMonth;
  mortgageExcessOffset: LedgerAccountMonth;
  retirementCashReserve: LedgerAccountMonth;
  // With debt recycling disabled, all mortgage debt is private.
  privateDebt: LedgerAccountMonth;
  deductibleDebt: LedgerAccountMonth;
}
```

Each account uses only the lines listed against it above. The Emergency fund has no lines in v1, because it is held at its entered amount (§12.2); a change in it would be a defect. The retirement cash reserve has only `carved`, because it is spent only on SOR paths (§6.2.4, §6.2.5), which are never in `projection`. Mortgage fees are a cash outflow, not a change in principal, so they appear in `debtRepaymentsReal` and not in the ledger.

**Sale purposes are net.** A sale's purpose line (`soldFor…`, `withdrawnFor…`) holds the cash it delivers to that purpose. The tax on any opening embedded gain the sale realises is in `investmentTax` for non-super, and in `withdrawnForTax` when accessible super paid it. `retirementPortfolioWithdrawalsReal` keeps its meaning (§15.2): it is the gross amount, including that tax, so it is not the sum of the spending lines.

When one sale is made from several people's holdings, the tax it pays is attributed by person as the engine settles it from the sale's pooled proceeds: each person's `investmentTax` is their own incremental tax on the sale, up to their own gross proceeds; any tax above that (for example a household Medicare change that raises tax for a person who sold nothing) is charged to the other people's remaining proceeds in proportion to them. The purpose line is each person's gross proceeds less their attributed tax, so it is never positive. The engine records this split where it settles the tax; the ledger only reads it.

**Debt by character.** `interest` is the character's own interest (§12.1). `repayment` is the character's interest plus the principal paid on it that month (the baseline share, offset acceleration and any final residual), so summed over both characters it equals the scheduled repayment excluding fees. Under `pay_off`, `paidOffFromOffset` reduces private debt first and then deductible debt, and `paidOffFromAssets` pays the rest of each; together they clear both characters (§12.3).

**First month.** The first month's openings are the state after the model-start allocation of current excess offset (§12.2, §12.5): non-super includes the excess offset invested or recycled, excess offset holds only the retained amount, and private and deductible debt are after any opening recycling. They can therefore differ from the entered balances, and the UI says so (`UI_DESIGN.md` §16).

The ledger is built only for the returned `projection` (the working path and the final authoritative retirement simulation), never for candidate, solver or SOR runs (§24).

The ledger must satisfy, for every month and every account, each to the tolerance of invariant 92:

- **Balance identity:** `openingNominal + Σ flowsNominal = closingNominal` (§22 invariant 92).
- **Continuity:** each month's `openingNominal` equals the previous month's `closingNominal`, including across `fireDate` (invariant 93).
- **Transfers match:** within a month, summed across people and debt characters: `excessOffsetReleased` equals minus `released`; `soldForReserve` equals minus `carved`; the `phaseTransfer` lines sum to zero for each person; the `recycled` lines sum to zero, and so do the `reclassified` lines; `usedForMortgagePayoff` equals `paidOffFromOffset`; and `soldForMortgagePayoff + withdrawnForMortgagePayoff` equals `paidOffFromAssets` (invariant 93).
- **Tie-back:** `closingNominal × todayDollarFactor` equals the month's `...Real` field: `nonSuperByPerson` ↔ `nonSuperBalanceRealByPerson` (their sum ↔ `nonSuperBalanceReal`); super by phase ↔ `PersonProjection.superAccumulationBalanceReal` and `superRetirementBalanceReal`; `emergencyFund` ↔ `ringfencedOffsetEmergencyCashReal`; `mortgageExcessOffset` ↔ `mortgageExcessOffsetReal`; `retirementCashReserve` ↔ `retirementCashReserveReal`; private plus deductible debt ↔ `debtBalanceReal`.

**Unfunded months.** The returned retirement months come only from a feasible `fireDate` simulation, which funds every month (§14.10), so `firstUnfundedMonthInProjection` (§18) is always a working month or null. It is the first month whose `unfundedCashFlowReal` is above zero. Later months continue on the assumption that the shortfall stays unpaid: nothing is borrowed, and no balance goes below zero to fund it.

### 17.2 Financial-year rows

The engine exports `buildProjectionYears(result: FireResult, basis: 'today' | 'future'): ProjectionYear[]`. The UI calls it to display the projection by year (`UI_DESIGN.md` §16), and does no arithmetic of its own (`UI_DESIGN.md` §25).

```ts
export interface LedgerAccountYear {
  opening: number;
  flows: Partial<Record<LedgerFlow, number>>;
  // Today's dollars only: closing - opening - Σ flows. Set to 0 in future dollars.
  inflationAdjustment: number;
  closing: number;
}

export interface ProjectionYear {
  financialYearEnding: number;   // 2027 for July 2026 – June 2027
  firstMonth: ISODate;
  lastMonth: ISODate;
  partial: boolean;              // fewer than 12 projection months
  basis: 'today' | 'future';
  exactAgeAtEndByPerson: Record<string, number>;
  retiredFromMonth: ISODate | null; // fireDate, set only on the row that holds it
  firstUnfundedMonth: ISODate | null; // set only on the row holding firstUnfundedMonthInProjection

  accounts: {
    nonSuperByPerson: Record<string, LedgerAccountYear>;
    superAccumulationByPerson: Record<string, LedgerAccountYear>;
    superRetirementByPerson: Record<string, LedgerAccountYear>;
    emergencyFund: LedgerAccountYear;
    mortgageExcessOffset: LedgerAccountYear;
    retirementCashReserve: LedgerAccountYear;
    privateDebt: LedgerAccountYear;
    deductibleDebt: LedgerAccountYear;
  };

  people: Record<string, {
    grossEmploymentIncome: number;
    incomeTax: number;
    medicareLevy: number;
    netEmploymentIncome: number;
    grossConcessionalContributions: number;
    contributionsTax: number;
    division293Tax: number;
    division293PaidFromCash: number;
    deductibleInterestTaxBenefit: number;
    retirementOrdinaryInvestmentTax: number;
  }>;

  household: {
    employmentIncome: number;          // householdEmploymentIncomeReal
    tax: number;                       // householdTaxReal
    nonSuperOrdinaryInvestmentTax: number;
    expenses: number;
    mortgagePayments: number;          // debtRepaymentsReal, including fees
    agePension: number;
    householdSpending: number;
    retirementPortfolioWithdrawals: number;
    unfundedCashFlow: number;
  };

  // Household closing balances for the summary table (UI_DESIGN §16).
  closingTotals: {
    outsideSuper: number;   // Σ nonSuperByPerson closing
    super: number;          // Σ superAccumulationByPerson + superRetirementByPerson closing
    cash: number;           // emergencyFund + mortgageExcessOffset + retirementCashReserve closing
    mortgageDebt: number;   // privateDebt + deductibleDebt closing, as a positive balance
  };
}
```

Rows follow the Australian financial year, July to June. The first and last rows are partial when the projection starts or ends inside a year. A row's flows and cash fields are the sums of its months. Its opening is its first month's opening and its closing is its last month's closing. A line absent from every month of the row is absent from the row.

In future dollars every amount is the nominal amount and `inflationAdjustment` is set to 0. In today's dollars each monthly amount is converted at its own month's `todayDollarFactor` before summing; a row's closing is the last month's closing at that month's factor; a row's opening is the previous row's closing, and the first row's opening is the first month's opening at factor 1, because the model-start balances are as-of-date amounts. The `inflationAdjustment` line takes up the difference, so every row satisfies `opening + Σ flows + inflationAdjustment = closing` on both bases, to the tolerance of invariant 92.

In every row, the sum over people of `netEmploymentIncome + deductibleInterestTaxBenefit` equals `household.employmentIncome`.

Each `closingTotals` field is the sum of the named accounts' `closing` on the row's basis, so the UI shows household totals without adding anything itself. Debt account balances are amounts owed, so `mortgageDebt` is positive while debt remains.

`ProjectionYear` is not part of `FireResult`. Its amounts are nominal or real according to its `basis` field, the one place a field's meaning follows a tag (§17).

The engine also exports `buildProjectionExport(result: FireResult): ProjectionExportRow[]`, one row per projection month in nominal dollars. `ProjectionExportRow` mirrors one `ProjectionMonth` with every `...Real` amount replaced by its nominal value and the ledger copied as it is. Each row holds the month, `hasRetired`, each person's exact age, `todayDollarFactor`, every ledger account's opening, lines and closing, each person's employment and super fields, and the household cash fields of §17.2, converted to nominal by dividing by `todayDollarFactor`. The column order and headings are in `UI_DESIGN.md` §16.

## 18. Result model

```ts
export interface FireCapitalRequirement {
  // Analytical PV at FIRE of living expenses before first accessible super.
  preSuperLivingCapitalAtFireReal: number;

  // Analytical PV/value at FIRE of mortgage obligations before first accessible super.
  preSuperMortgageCapitalAtFireReal: number;

  // Analytical signed funding gap at first super access. Can be negative.
  // 0 when first super access is after projectionEndDate (§14.4).
  postSuperFundingGapAtFirstAccessReal: number;

  // Analytical PV at FIRE of max(0, postSuperFundingGapAtFirstAccessReal).
  positivePostSuperGapCapitalAtFireReal: number;

  // Sum of the three analytical components above.
  analyticalTotalRequiredAccessibleCapitalAtFireReal: number;

  // Signed reconciliation from analytical estimate to the simulation-solved total.
  simulationAdjustmentReal: number;

  // Authoritative simulation-solved accessible capital requirement.
  totalRequiredAccessibleCapitalAtFireReal: number;
}

export type SequenceOfReturnsScenarioId =
  | 'expected'
  | 'early_downturn'
  | 'market_crash'
  | 'extended_downturn';

export interface SequenceOfReturnsScenarioResult {
  id: SequenceOfReturnsScenarioId;
  passed: boolean;

  failureReason:
    | 'unfunded_month'
    | 'target_ending_balance'
    | null;

  failureDate: ISODate | null;
  failureAgeByPerson: Record<string, number> | null;

  retirementCashUsedReal: number;
  retirementCashRemainingReal: number;
  retirementCashExhausted: boolean;

  // §6.1.6: lowest month-end accessible assets over the retired months, in
  // as-of-date dollars, and the earliest month it occurs. Excludes super
  // that can't yet be accessed. Replaces minimumInvestedAssetsReal (M8).
  minimumAccessibleAssetsReal: number;
  minimumAccessibleAssetsMonth: ISODate;

  // §6.1.6: unfunded cash flow over the scenario, each month deflated to
  // as-of-date dollars, and the number of months with any. 0 when every
  // month is funded.
  unfundedSpendingReal: number;
  unfundedMonthCount: number;

  projectedEndingAssetsReal: number;
}

export interface SequenceOfReturnsResult {
  retirementCashReserveMonths: number;
  targetRetirementCashReserveAtFireReal: number;
  openingRetirementCashReserveAtFireReal: number;
  retirementCashReserveShortfallAtFireReal: number;
  scenarios: SequenceOfReturnsScenarioResult[];
}

export interface FireResult {
  // MODEL_VERSION of the engine that produced this result (§18.1).
  modelVersion: string;
  asOfDate: ISODate;
  projectionStartDate: ISODate;
  projectionEndDate: ISODate;

  financialIndependenceDate: ISODate | null;
  strategyReadyDate: ISODate | null;
  fireDate: ISODate | null;
  fireAgeByPerson: Record<string, number> | null;
  yearsToFire: number | null;

  // Authoritative simulation-solved immediate-retirement requirement.
  fireNumberTodayReal: number | null;

  // At-fire authoritative total plus analytical explanatory decomposition.
  capitalRequirementAtFire: FireCapitalRequirement | null;

  accessibleNonSuperAtFireReal: number | null;
  ringfencedOffsetEmergencyCashAtFireReal: number;
  mortgageExcessOffsetAtFireReal: number;
  mortgageOffsetBalanceAtFireReal: number;
  capitalSurplusAtFireReal: number | null;

  // Cumulative modelled reduction in household tax from deductible mortgage
  // interest from asOfDate through final fireDate, in today's dollars.
  // Null/omitted when DR is disabled or no final fireDate exists.
  estimatedDebtRecyclingTaxBenefitToFireReal: number | null;

  additionalWorkAfterFireMonths: number;
  targetAge: number;
  targetEndingBalanceReal: number;
  projectedEndingBalanceAtFireReal: number | null;
  additionalProjectedLegacyFromAdditionalWorkReal: number | null;

  // Current-year additionalConcessionalContributionHeadroom (§9.3): the
  // maximum modelled extra contribution less the entered salary sacrifice.
  // The maximum itself comes from the engine's
  // getMaximumModelledExtraContribution export, not from this result.
  concessionalCapHeadroomRealByPerson: Record<string, number>;

  // accessDate: the person's first modelled super access (§10.2–10.3) with
  // retirement at fireDate, or at projectionStartDate when fireDate is null.
  // It is before that date when the person reached the unrestricted-access
  // age earlier, and can be before projectionStartDate.
  // projectedBalanceAtAccessReal: accumulation plus retirement-phase super
  // at the close of the access month in `projection` (the final retirement
  // simulation, or the working projection when fireDate is null), after that
  // month's withdrawals. When the access month is before projectionStartDate,
  // the close of the first projection month is used. null when the access
  // month is after projectionEndDate.
  superAccessByPerson: Record<string, {
    accessDate: ISODate;
    projectedBalanceAtAccessReal: number | null;
  }>;

  // Opening balances of the fireDate month, before the retirement transition.
  // Present when fireDate is not null.
  balancesAtFire?: {
    nonSuperReal: number;
    nonSuperRealByPerson: Record<string, number>;
    ringfencedOffsetEmergencyCashReal: number;
    mortgageExcessOffsetReal: number;
    mortgageOffsetBalanceReal: number;
    superRealByPerson: Record<string, number>;
    debtReal: number;
  };

  // Diagnostic only: per mortgage at fireDate, opening balances and the
  // payoff split under pay_off (§12.3). Present when fireDate is not null.
  // Not shown as a Results section (`UI_DESIGN.md` §15).
  mortgagesAtFire?: Array<{
    id: string;
    treatment: 'continue_repayments' | 'pay_off';
    projectedBalanceReal: number;
    mortgageOffsetBalanceReal: number;
    ringfencedOffsetEmergencyCashReal: number;
    offsetAvailableForPayoffReal: number;
    remainingPayoffFromAccessibleAssetsReal: number;
  }>;

  sequenceOfReturns: SequenceOfReturnsResult | null;

  validation: {
    authoritativeRetirementSimulationValidated: boolean | null;
    firstUnfundedMonth?: ISODate;
    solverError?: string;
  };

  // First month of `projection` with unfundedCashFlowReal > 0, working or
  // retired (§17.1). null when every month is funded. Separate from
  // validation.firstUnfundedMonth, which keeps its meaning.
  firstUnfundedMonthInProjection: ISODate | null;

  ruleSetSummary: RuleSetSummary;
  // Whether the rule files may be out of date at asOfDate (§20, Rule refresh).
  ruleCurrency: RuleCurrency;
  assumptionsSummary: AssumptionsSummary;

  warnings: ModelWarning[];
  projection: ProjectionMonth[];
}
```

`ruleCurrency` is the result of `assessRuleCurrency(asOfDate)` (§20, Rule refresh). The Debt Recycling result carries the same field (`DEBT_RECYCLING.md` §21.3):

```ts
type RuleCurrencyReason =
  | 'refresh_older_than_six_months' // asOfDate is later than staleAfter
  | 'known_change_date_passed';     // asOfDate is on or after a knownChangeDates entry

interface RuleCurrency {
  lastConfirmedRefresh: ISODate;    // RULE_REFRESH.lastConfirmedRefresh
  staleAfter: ISODate;              // the six-month date (§20)
  knownChangeDates: ISODate[];      // ascending, no duplicates, all after lastConfirmedRefresh
  overdue: boolean;                 // overdueReasons.length > 0
  overdueReasons: RuleCurrencyReason[]; // in the order listed in RuleCurrencyReason
}
```

When `fireDate` is null, `ringfencedOffsetEmergencyCashAtFireReal` and `mortgageOffsetBalanceAtFireReal` hold the as-of Emergency fund, `mortgageExcessOffsetAtFireReal` is 0, and `balancesAtFire` and `mortgagesAtFire` are absent.

`projectedEndingBalanceAtFireReal` is the ending investable assets of the final `fireDate` simulation at `projectionEndDate`, including any unused retirement cash reserve, in as-of-date dollars. `additionalProjectedLegacyFromAdditionalWorkReal` is that amount less the ending investable assets of the `financialIndependenceDate` simulation. It therefore includes the effect of waiting for strategy readiness as well as the selected extra work. Both are `null` when `fireDate` is null.

`ruleSetSummary` gives, for each rule family (tax, Medicare, super, Age Pension), the resolved rule version and continuation policy at `asOfDate` and at `projectionEndDate`, with source metadata, plus the CPI and wage-growth proxies (§4.7). For each value it also gives its provenance: status (explicit, indexed, held or approximated), whether its indexation is unsupported, the source metadata of the explicit value, the configured and applied policy, its explicit horizon (`explicitHorizonEnd`), the number of adjustments applied, the proxy used and the rounding method. Each value entry also carries `value`: the resolved value at that date in the units stored in its rule file (per fortnight stays per fortnight; a schedule such as tax brackets is the stored structure). The families are keyed `tax`, `medicare`, `super` and `pension`. Each family also has `versionsUsed`: every rule version (explicit rule file) the returned `projection` resolves in any month, in date order, each with its `effectiveFrom`, `effectiveTo`, `sourceName`, `sourceUrl`, `retrievedAt`, the first and last projection months that use it, and its own explicit `values` (name and stored value). A value projected beyond its explicit horizon gives, in `projectedFromEffectiveFrom`, the `effectiveFrom` of the version it is projected from. `RuleSetSummary` is a typed interface, not an open record:

```ts
type RuleFamily = 'tax' | 'medicare' | 'super' | 'pension';
type StoredRuleValue =
  | number | string | boolean
  | readonly StoredRuleValue[]
  | { readonly [key: string]: StoredRuleValue };

interface RuleValueSummary extends RuleValueProvenance { // repository.ts
  value: StoredRuleValue;
  projectedFromEffectiveFrom?: ISODate; // present when status is not 'explicit'
}

type RuleResolutionSummary =
  | {
      status: 'resolved';
      requestedDate: ISODate;
      metadata: RuleMetadata; // the family version resolved, or projected from
      configuredFuturePolicy: FutureRulePolicy;
      appliedFuturePolicy: FutureRulePolicy | null;
      explicitKnownHorizonEnd?: ISODate;
      projectedBeyondKnownHorizon: boolean;
      unsupportedStatutoryIndexation: boolean;
      values: Record<string, RuleValueSummary>;
    }
  | MissingRuleCoverage; // repository.ts

interface RuleVersionUsed {
  effectiveFrom: ISODate;
  effectiveTo?: ISODate;
  sourceName: string;
  sourceUrl: string;
  retrievedAt: ISODate;
  firstMonth: ISODate; // first projection month (YYYY-MM-01) that resolves this version
  lastMonth: ISODate;  // last such month
  values: Record<string, StoredRuleValue>; // every value in the version's rule file, as stored
}

interface RuleSetSummary<F extends RuleFamily = RuleFamily> {
  asOf: Record<F, RuleResolutionSummary>;
  projectionEnd: Record<F, RuleResolutionSummary>;
  versionsUsed: Record<F, RuleVersionUsed[]>;
  methodology?: {
    cpiProxy: number;
    nationalRealWageGrowthProxy: number;
    nationalNominalWageGrowthProxy: number;
    deductions: string;
    agePensionRate: string;
  }; // FIRE only
}
```

A family version is identified by the family-level metadata the repository resolves; a month beyond the last version's horizon resolves, and so uses, the version it is projected from. FIRE resolves each projection month at the later of its `date` and `asOfDate`. The Debt Recycling result (`DEBT_RECYCLING.md` §21.3) is a `RuleSetSummary<'tax' | 'medicare'>` with no `methodology`; its months run from the model-start month through the month of `comparisonDate`, where the terminal embedded CGT is resolved, each resolved at its last day as the engine does, and its `projectionEnd` is resolved at the last day of `comparisonDate`'s month. `assumptionsSummary` echoes the model assumptions and ownership inputs and names the investment-tax method. It also holds `searchDiagnostics` and `performanceDiagnostics` (candidate months examined and simulation and solver counts, §24), which are diagnostic and never user copy.

If no candidate passes the authoritative normal retirement simulation before `projectionEndDate`, `financialIndependenceDate`, `strategyReadyDate` and `fireDate` are all `null`.

If core FI exists but the selected reserve is never fully strategy-ready before the horizon, preserve `financialIndependenceDate` while returning `strategyReadyDate = null` and `fireDate = null`.

If strategy readiness exists but no final planned retirement candidate qualifies before the horizon, preserve both earlier dates and return `fireDate = null`.

If `fireDate` is null, `sequenceOfReturns` is null.

An analytical capital estimate differing from the authoritative total is expected and is represented by `simulationAdjustmentReal`. A deterministic rerun failure of the authoritative candidate is a genuine consistency error and must be surfaced.

### 18.1 Calculator version and reproducibility

`MODEL_VERSION` is a single string constant in the engine, in the form `YYYY.MM.N` (for example `2026.12.0`). It is returned as `modelVersion` on `FireResult` and on the Debt Recycling result (`DEBT_RECYCLING.md` §21), and the UI shows it as **Calculator version** (`UI_DESIGN.md` §3).

It is bumped in the same pull request as any change that can alter a result for the same inputs and `asOfDate`, including a rule-file refresh, a model correction and a changed default that feeds the engine. A wording, layout or performance change that cannot alter a result does not bump it. Updating `RULE_REFRESH` (§20) bumps it, because `ruleCurrency` can change.

The same inputs, `MODEL_VERSION` and `asOfDate` give an identical result in the same browser (§22 invariant 94). Results across browsers can differ in the last binary digit, because `Math.pow` and `Math.exp` are approximated by each JavaScript engine. Such a difference is expected to be far below display precision, but a result exactly on a feasibility boundary can differ. A test stores a fingerprint of the example scenario's result next to `MODEL_VERSION` and fails when the result changes without a version bump (§23.1). The fingerprint leaves out `assumptionsSummary.searchDiagnostics` and `performanceDiagnostics`, which change with performance work.

## 19. Warnings and validation

Warnings are part of the model contract, not UI-only text. This section is the home of the warning codes and the list of input-validation errors; the sections cited define each underlying rule.

### Warnings

```ts
type ModelWarningCode =
  | 'DIV293_APPLIES'
  | 'DIV296_NOT_MODELLED'
  | 'MLS_NOT_MODELLED'
  | 'HELP_NOT_MODELLED'
  | 'AGE_PENSION_TAX_APPROXIMATED'
  | 'AGE_PENSION_RATE_INDEXATION_APPROXIMATED'
  | 'AGE_PENSION_RESIDENCE_ASSUMED'
  | 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON'
  | 'NEGATIVE_INVESTABLE_SURPLUS'
  | 'AUTHORITATIVE_SIMULATION_INCONSISTENCY'
  | 'SOLVER_FAILED_TO_BRACKET'
  | 'UNSUPPORTED_RULE_INDEXATION'
  | 'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED'
  | 'RULES_REFRESH_OVERDUE';

interface ModelWarning {
  code: ModelWarningCode;
  message: string; // diagnostic text; never the primary user copy (§26)
}
```

A warning has no severity field. The UI assigns each code to one of the three result levels in `UI_DESIGN.md` §14A. `FireResult.warnings` holds each code at most once per distinct message, collected from the working projection, the final retirement simulation and the solvers. From the immediate-retirement simulation behind `fireNumberTodayReal` (§14.12), only the four Age Pension-triggered codes are collected (`AGE_PENSION_TAX_APPROXIMATED`, `AGE_PENSION_RATE_INDEXATION_APPROXIMATED`, `AGE_PENSION_RESIDENCE_ASSUMED`, `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED`), because that number can rely on Age Pension even when there is no FIRE date; its other warnings describe a hypothetical retirement and are not reported. The UI shows each code once, however many messages it has. A `ProjectionMonth.warnings` entry holds the warnings raised in that month.

| Code | Emitted when | Defined in |
| --- | --- | --- |
| `DIV293_APPLIES` | A working month's Division 293 tax for a person is above 0. | §9.4 |
| `DIV296_NOT_MODELLED` | A person's total super balance reaches the Division 296 threshold in any projected month. | §9.6 |
| `MLS_NOT_MODELLED` | On every result. | §7.7 |
| `HELP_NOT_MODELLED` | On every result. | §3, §7.8 |
| `AGE_PENSION_TAX_APPROXIMATED` | Any month pays a positive Age Pension. | §16.9 |
| `AGE_PENSION_RATE_INDEXATION_APPROXIMATED` | Any month pays a positive Age Pension using a projected maximum rate. | §4.7, §16.10 |
| `AGE_PENSION_RESIDENCE_ASSUMED` | Any month pays a positive Age Pension. | §16.2 |
| `RULES_PROJECTED_BEYOND_KNOWN_HORIZON` | A month uses a rule value past its own explicit horizon, whether indexed, approximated or held. | §4.7 |
| `NEGATIVE_INVESTABLE_SURPLUS` | A working month's cash surplus is negative; the message gives any amount non-super cannot fund. | §13.4 |
| `AUTHORITATIVE_SIMULATION_INCONSISTENCY` | The fresh deterministic rerun of the selected candidate, or the `expected` SOR scenario, fails. | §6.1.5, §14.9 |
| `SOLVER_FAILED_TO_BRACKET` | The authoritative capital solver for `fireDate` or for `fireNumberTodayReal` fails; the result value is then `null`. Also raised when only the analytical decomposition fails; `capitalRequirementAtFire` then keeps the authoritative total with zero analytical components (§14.7). | §14.5, §14.7, §14.8, §14.12 |
| `UNSUPPORTED_RULE_INDEXATION` | A rule value needs statutory indexation the engine does not support, so its last value is held. | §4.7 |
| `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED` | A month pays a positive Age Pension while the non-super capital-growth rate is above inflation. | §7.9.4 |
| `RULES_REFRESH_OVERDUE` | `ruleCurrency.overdue` is true at `asOfDate`. Added once to `FireResult.warnings` from `ruleCurrency` after the projection, never from a simulation or a `ProjectionMonth`. | §20 |

Current-year concessional-cap overages are input-validation errors, not warnings (§9.3). Projected future cap excesses produce no warning.

A failed stressed SOR scenario (`early_downturn`, `market_crash`, `extended_downturn`) is a scenario result, not a warning and not a validation error. A failed `expected` scenario is reported as its scenario result and also raises `AUTHORITATIVE_SIMULATION_INCONSISTENCY` (§6.1.5).

### Input validation

`validateInputs(inputs)` returns `{ valid, errors }`; each error is `{ code, path, message }`, where `path` is the input path, such as `debts[0].scheduledMonthlyRepaymentExcludingFees`. `calculateFirePlan` runs the same validation and throws a `FireInputValidationError` carrying the errors when any exist; it never calculates from invalid inputs. Validation errors are distinct from warnings: an error blocks the calculation, a warning accompanies a result.

The validation errors are:

- any numeric input that is not finite (`NON_FINITE_NUMBER`), or a date that is not a valid ISO calendar date (`INVALID_DATE`);
- `relationshipStatus` and the number of people disagree (§5.1), or two people or two mortgages share an ID;
- a mortgage in a `nonHomeowner` household (`NON_HOMEOWNER_MORTGAGE` at `debts[i]` for each mortgage, message "A household that is not a homeowner can't have a mortgage."; §5.1);
- a date of birth after `asOfDate`;
- `targetAge` not a whole number, not above the current age of the youngest person, or reached before the first projection month (§6);
- a negative super or non-super balance;
- a negative salary, bonus, tax deduction, salary sacrifice or employer super rate (§5.2);
- salary sacrifice above gross salary plus bonus;
- current entered salary sacrifice above the current-year full-financial-year `maximumModelledExtraConcessionalContribution` (§9.3);
- a negative expense amount or `retirementMultiplier`, or an expense start date after its end date (§5.4);
- non-super ownership shares outside 0–100%, a missing household member, couple shares that do not sum to 100%, or a future-additions owner that is not Person A, Person B or Joint 50/50 (§5.3);
- `currentUnrealisedCapitalGain` below 0 or above `nonSuper.balance` (§5.3);
- `incomeReturnShare` or `frankingCreditRate` outside 0–100% (§6);
- an annual return assumption or `inflation` at or below −100% (§6);
- `retirementCashReserveMonths` below 0 (§6.2);
- `additionalWorkAfterFireMonths` negative or not a whole number (§6);
- for each mortgage (§5.5): current principal <= 0, scheduled monthly repayment <= 0, `currentOffsetBalance` < 0, `minimumRingfencedOffsetBalance` < 0, `currentOffsetBalance` below `minimumRingfencedOffsetBalance`, `annualFees` < 0, interest rate <= −100%, or a scheduled repayment that does not exceed the first projected month's modelled interest (§12.1);
- for each mortgage with debt recycling (§5.5): deductible debt below 0 or above current principal, debt-recycled investments below 0 or above `nonSuper.balance`, positive deductible debt with no positive debt-recycled investments, or ownership missing a household member, outside Person A / Person B / Joint 50/50, or not summing to 100%;
- the sum of `currentDebtRecycledInvestmentsBalance` across mortgages with debt recycling above `nonSuper.balance` (§5.3);
- debt recycling disabled on a mortgage whose inputs hold non-zero deductible debt or debt-recycled investments (§5.5);
- debt recycling on any mortgage while any mortgage has `prioritiseOffsetDuringAccumulation: true` (§5.5).

A missing rule version for a month the calculation needs, including `asOfDate`, is a configuration error, not an input-validation error: the calculation throws a rule-gap error naming the rule family and date.

---

## 20. Rule architecture

Every government value the engine uses lives in a dated rule file under `src/rules`, with its source and effective date (§2.3). The rule files are:

```text
src/
  rules/
    tax/
      2026-27.ts
      2027-28.ts
    medicare/
      2026-27.ts
    super/
      2026-27.ts
    pension/
      2026-07.ts
      2026-09.ts
    repository.ts
    continuation.ts
    indexation.ts
    refresh.ts
```

`repository.ts` defines the rule types and resolves the version in force at a date. `continuation.ts` and `indexation.ts` project values after the latest version (§4.7). Preservation-age cohorts, the age-65 condition of release, the minimum CGT rate, the super investment-tax rates and the Medicare phase-in rate are government values too, and must live in rule files on the same terms. The national wage proxy and the CPI proxy are internal modelling assumptions (§4.7), not government values: the wage proxy lives in `indexation.ts` as a single named constant, needs no source URL, and is reported in `ruleSetSummary` methodology.

Each rule value carries its source and effective-date metadata:

```ts
interface RuleMetadata {
  sourceName: string;
  sourceUrl: string;
  effectiveFrom: ISODate;
  effectiveTo?: ISODate;
  retrievedAt: ISODate;
}
```

and its continuation policy (§4.7):

```ts
interface VersionedRuleValue<T> {
  value: T;
  metadata: RuleMetadata;

  futurePolicy:
    | 'legislated_schedule'
    | 'statutory_indexation'
    | 'hold_nominal';

  indexation?: {
    basis: 'cpi' | 'wage' | 'other';
    statutoryMethod: string;
    effectiveTiming?: string;
    roundingMethod?: string;
  };
}
```

A value whose `futurePolicy` is `statutory_indexation` must carry `indexation`, and the engine must implement its timing and rounding; otherwise §4.7 applies (hold the value and emit `UNSUPPORTED_RULE_INDEXATION`). The CPI and national wage proxies are defined in §4.7. Current values are listed in §27 and their sources in §28.

Continuation operates **per value**, not by freezing or escalating a whole tax, super or pension family as one block (conventions in §4.7). Increments, timing, rounding direction and the non-decrease rule for each indexed value are held in a typed registry in `continuation.ts`; the rule files keep the descriptive `indexation` text. `indexation` may also carry `unroundedIndexedValue`, the unrounded statutory base amount.

For every projected value, the engine retains enough provenance for `ruleSetSummary` (§18) to give:

```text
rule family
source and effective date
explicit versus projected value
continuation policy
projection proxy, if any
statutory rounding or increment method
```

A known enacted schedule always overrides a forecast proxy.

A rule change must need only edits to rule data, continuation policy and tests, not to the FIRE projection algorithms.

The SOR scenario constants (§6.1) are product methodology, not government rule data. They live in `src/model/sequenceOfReturns.ts` and its tests, not in the rule files.

### Rule refresh

`src/rules/refresh.ts` records when the rule files were last confirmed against their sources (roadmap R; `docs/CONFIDENCE.md`, "Rule checks"). It is maintenance metadata, not a government value, so it carries no source URL:

```ts
interface RuleRefreshMetadata {
  // The date every rule file was last confirmed against its official sources.
  lastConfirmedRefresh: ISODate;
  // Rule changes already dated at that refresh that the rule files do not yet
  // hold, beyond the yearly cycle below. Usually empty.
  datedKnownChanges: ISODate[];
}

export const RULE_REFRESH: RuleRefreshMetadata = {
  lastConfirmedRefresh: '2026-11-25',
  datedKnownChanges: [],
};
```

Every rule refresh updates `RULE_REFRESH` in the same pull request as the rule files and the confidence record, and bumps `MODEL_VERSION` (§18.1). `lastConfirmedRefresh` is never earlier than any rule file's `retrievedAt`.

The engine exports `assessRuleCurrency(asOfDate: ISODate, refresh: RuleRefreshMetadata = RULE_REFRESH): RuleCurrency` (§18). It is pure date arithmetic on calendar dates, with no time of day or time zone:

- `staleAfter` is the same calendar day six months after `lastConfirmedRefresh`, or the last day of that month when it has no such day (31 August gives the last day of February).
- `knownChangeDates` are the first 20 March, the first 1 July and the first 20 September strictly after `lastConfirmedRefresh` (the yearly Age Pension and 1 July changes, roadmap R), plus each `datedKnownChanges` date strictly after `lastConfirmedRefresh`, sorted, with duplicates removed. A date on or before the refresh is ignored.
- `refresh_older_than_six_months` applies when `asOfDate` is later than `staleAfter`.
- `known_change_date_passed` applies when `asOfDate` is on or after any entry of `knownChangeDates`. There is no grace period.
- `overdue` is true when either applies. An `asOfDate` before `lastConfirmedRefresh` is never overdue.

Because the first of the yearly dates after any refresh is never more than six months after it (at most exactly six months, for a refresh on 20 September), `refresh_older_than_six_months` only ever appears together with `known_change_date_passed`. The six-month rule is kept as a backstop and is tested, but it never makes a result overdue on its own.

For the current refresh (25 November 2026): `staleAfter` is 25 May 2027, `knownChangeDates` are 20 March, 1 July and 20 September 2027, and results are overdue from 20 March 2027. Both calculators use the same function and metadata (`DEBT_RECYCLING.md` §21.3). FIRE also raises `RULES_REFRESH_OVERDUE` (§19). The UI shows the date and notice from the result (`UI_DESIGN.md` §14A) and never compares dates itself; About and the Terms of use page show `RULE_REFRESH.lastConfirmedRefresh`, which the engine exports.

## 21. Calculation architecture

The engine is plain TypeScript with one public entry point, `src/engine.ts`, which exports `calculateFirePlan`, `validateInputs`, `FireInputValidationError`, `getMaximumModelledExtraContribution`, `buildProjectionYears`, `buildProjectionExport`, `MODEL_VERSION` and the input and result types. The UI calls it from a Web Worker (`UI_DESIGN.md` section 13) and never does financial maths itself.

Source layout:

```text
src/
  engine.ts
  model/
    calculateFirePlan.ts            orchestration and result assembly (§17–18)
    validateInputs.ts               input validation (§19)
    accumulate.ts                   working accumulation path (§13)
    candidateFireSearch.ts          sequential core FI search (§14.9)
    reserveAwareRetirementSearch.ts strategyReadyDate and fireDate (§14.11)
    validateFireDate.ts             fresh rerun and headline capital at fireDate
    retirementSimulation.ts         authoritative normal retirement simulation (§14.10)
    retirementRuleCache.ts          shared rule resolutions across candidate runs
    authoritativeCapitalRequirement.ts
    authoritativeCapitalTrialState.ts  authoritative capital solver and its trial state (§14.8)
    fireCapitalRequirement.ts       analytical decomposition (§14.2–14.7)
    accessibilityPeriods.ts         accessibility periods and first-access point (§14.1)
    preSuperCapital.ts              analytical pre-super living and mortgage estimates
    postSuperFundingGap.ts          analytical signed post-super gap (§14.4)
    solver.ts                       shared bracketing and bisection
    presentValue.ts                 PV helpers
    sequenceOfReturns.ts
    runSequenceOfReturns.ts         SOR paths and reruns (§6.1)
    withdrawalPolicy.ts             withdrawal order (§15.2)
    nonSuperLedger.ts               person-attributed non-super ledger (§5.3)
    nonSuperReturnSchedule.ts       working non-super returns by person
    fireInfrastructureState.ts      FIRE non-super sub-ledger and debt-character state
    fireRetirementSale.ts           retirement sales with linked debt reclassification (§13.5)
    investmentTax.ts                return decomposition and effective returns (§7.9)
    progressiveInvestmentTax.ts     progressive financial-year settlement helper
    retirementInvestmentTax.ts
    retirementInvestmentTaxShadow.ts  retirement progressive ordinary tax (§7.9.6)
    returns.ts, expenses.ts, debt.ts, dates.ts, money.ts
    debtRecycling.ts, debtRecyclingComparison.ts, debtRecyclingLoanSplits.ts,
    debtRecyclingScenarioMatrix.ts, debtRecyclingBreakeven.ts,
    aggregateInvestmentCostBase.ts, standaloneStrategyTax.ts
                                    debt recycling (`DEBT_RECYCLING.md` §23)
  tax/      calculateIncomeTax.ts, calculateMedicareLevy.ts, calculateEmploymentCashflow.ts
  super/    calculateContributions.ts, calculateDivision293.ts, maximumModelledExtraContribution.ts,
            preservation.ts, retirementPhase.ts
  pension/  calculateAgePension.ts, calculateAssessableAssets.ts, calculateDeemedIncome.ts
  rules/    (§20)
  types/    inputs.ts, projection.ts, result.ts, warnings.ts, debtRecycling.ts

tests/
  unit/  boundary/  golden/  property/  acceptance/  performance/  helpers/  e2e/
```

Module responsibilities:

- `calculateFirePlan.ts` runs these stages: validation (§19), rule resolution, the working accumulation path, built once (§13), the sequential core FI search (§14.9), the fresh rerun of the winner, the reserve-aware searches (§14.11), the analytical decomposition and authoritative capital at `fireDate` (§14.7–14.8), `fireNumberTodayReal` (§14.12), SOR (§6.1), which runs last and only with a valid `fireDate`, and result assembly.
- `presentValue.ts` holds reusable, independently tested PV helpers for end-of-month periodic cash flows and terminal values.
- `accessibilityPeriods.ts` defines which accounts are available in each period of the retirement path. Mortgage and living cash flows are assigned by date to those periods, not to separate funding pools.
- `candidateFireSearch.ts` performs the sequential monthly search in §14.9. Every candidate receives one full normal progressive-tax retirement simulation; no analytical estimate rejects or accepts a candidate (§14.2).
- `postSuperFundingGap.ts` keeps the analytical signed first-access gap for the decomposition and reference tests. The authoritative capital solver is separate: it finds the minimum opening non-super capital by rerunning the full progressive-tax simulation at the reporting date.
- `investmentTax.ts` owns the FIRE return decomposition, the working and analytical marginal-rate approximation, franking and the future-CGT drag. `progressiveInvestmentTax.ts` holds the generic financial-year progressive settlement, which the retirement simulation uses without depending on the standalone Debt Recycling modules. No core FIRE module keeps parcel-level CGT lots.
- `aggregateInvestmentCostBase.ts` is used only by the standalone comparison. It tracks aggregate market value and cost base for buy-and-hold holdings. The standalone Stepped strategy also keeps the limited planned-split holding state in `DEBT_RECYCLING.md` §14.3 and §15.2 (split identity, acquisition month and linked deductible principal), solely for its carry and consolidation-sale mechanics. That state must not become general parcel selection or replace the FIRE return-drag method.
- `debt.ts` is the single implementation of mortgage interest, offset and P&I amortisation. `debtRecycling.ts` adds debt-character transitions and deductible-interest attribution, using `debt.ts` rather than its own mortgage formulas.
- `money.ts` owns nominal and as-of-real conversion and presentation-independent numeric helpers.
- `retirementSimulation.ts` is the authoritative retirement feasibility and projection engine. The candidate search, the reserve-aware search, the capital solvers and the `expected` SOR scenario all call it, so there is one definition of FIRE feasibility.
- `sequenceOfReturns.ts` owns the stress-path construction, the 10-year recovery maths and the retirement-year mapping. `runSequenceOfReturns.ts` runs the four scenarios only after a valid reserve-aware `fireDate` exists, through the same retirement simulation with a return-path and withdrawal-order override, so SOR has no separate tax, mortgage, super-access or Age Pension logic.

Code under `src/engine.ts`, `src/model`, `src/tax`, `src/super`, `src/pension`, `src/rules` and `src/types` must not import React, use a browser API (such as `window`, `document`, `localStorage` or `fetch`), make a network request or log inputs or results.

## 22. Core invariants

The following must hold for every valid projection. Each invariant restates a rule defined elsewhere; the section that defines it governs, and §23 lists the tests that check it. Invariants 68–91 cover debt recycling (`DEBT_RECYCLING.md` sections 13–15 and 22; tests in its §26).

1. balances never become `NaN` or infinite (§4.8),
2. internal projection cash flows/balances have an explicit nominal basis; returned forecast values have an explicit real/nominal basis (§2.5, §4.4),
3. debt principal never falls below zero (§12.1),
4. a fully repaid debt never generates another repayment or mortgage fee (§12.1),
5. without debt recycling, mortgage interest is calculated on `max(0, principal - min(principal, modelledOffsetBalance))`; with debt recycling, offset is applied to private/non-deductible debt first and only remaining offset reduces deductible-debt interest (§12.1),
6. the entire user-entered current offset is excluded from `nonSuper.balance` (§5.5, §12.2),
7. the Emergency fund is never counted as accessible non-super investments and is never used for spending, scheduled repayments, retirement-date payoff, or debt recycling (§12.2),
8. working-period offset allocation is controlled by `prioritiseOffsetDuringAccumulation`, not by `mortgageAtRetirement` (§5.5, §12.2),
9. when offset is prioritised, useful excess offset is retained/built before direct investment and is released only when it exceeds useful capacity; when offset is not prioritised, excess offset is invested directly or recycled at model start (§12.2),
10. `mortgageAtRetirement: 'pay_off'` and `'continue_repayments'` are both compatible with direct investing and debt recycling; retirement treatment does not silently alter the working-period cash strategy (§5.5, §12.3),
11. excess offset above useful offset capacity is released to ordinary/direct non-super; the Emergency fund is never released (§12.2),
12. super contributions stop when that person stops employment (§9.1, §13.2),
13. each person's super access is determined independently (§10.3),
14. super cannot be spent before that person's modelled condition of release (§10.2),
15. retirement phase commences automatically at the specified v1 commencement date (§11),
16. contributions tax is applied once (§9.2),
17. annual employment/tax/contribution inputs are treated as full-financial-year scenario values; no YTD amounts are inferred (§4.5),
18. core FIRE is the earliest chronological candidate whose authoritative normal forward retirement simulation is feasible; analytical PV is not an independent FIRE authority (§14.9),
19. pre-super living capital contains only living cash flows occurring before the exact first-super-access transaction instant (§14.2),
20. pre-super mortgage capital contains only mortgage obligations occurring before the exact first-super-access transaction instant (§14.3),
21. all mortgage obligations from the first-super-access transaction instant onward are included in the post-access funding solver (§14.4),
22. a negative post-super funding gap never reduces a pre-super living or mortgage requirement (§14.6),
23. only `max(0, postSuperFundingGapAtFirstAccess)` is discounted back and added to the FIRE requirement (§14.6),
24. if super is already accessible at retirement there is no pre-super bridge, and mortgage obligations are funded through the post-access solver, including from accessible super (§14.1, §14.4),
25. v1 debt inputs are mortgages only and each mortgage uses exactly one explicit `mortgageAtRetirement` strategy (§5.5),
26. under `continue_repayments`, repayments continue using the ring-fenced-offset-adjusted amortisation until principal reaches zero (§12.3),
27. under `pay_off`, excess offset above the Emergency fund is applied first, the remaining principal is paid from opening-accessible assets, the Emergency fund remains untouched, and no later mortgage payments occur (§12.3),
28. the post-access solver requires no unfunded month as well as the target ending balance (§14.4),
29. the feasibility predicate is monotonic in added accessible capital over the supported v1 rule and model domain; the capital solvers' bisection relies on this, and tests must detect violations (§14.5, §14.8),
30. first-super-access timing distinguishes start-of-month access from end-of-month access and uses the exact corresponding number of non-super return periods (§14.1),
31. the production FIRE search evaluates candidate months sequentially without coarse/event-based skipping (§14.9),
32. no analytical estimate rejects a candidate: the optimistic pre-super estimate is not used by the search (§14.2, §14.9),
33. every candidate month receives one full candidate-start authoritative normal retirement simulation; the analytical signed-gap solver is not run to reject or accept a candidate (§14.9),
34. at `fireDate`, the analytical signed gap and decomposition are calculated for explanation and a separate candidate-start simulation solver calculates the authoritative minimum accessible capital (§14.7, §14.8, §14.9),
35. solver calculations use unrounded values and deterministic convergence rules (§4.8, §14.5),
36. a fresh deterministic rerun of the returned core FI candidate passes; analytical-versus-simulation capital differences are expected and are not a consistency error (§14.9),
37. a failed fresh rerun of the core FI candidate, or a failed `expected` SOR scenario, raises `AUTHORITATIVE_SIMULATION_INCONSISTENCY`, and a capital-solver failure raises `SOLVER_FAILED_TO_BRACKET` (§6.1.5, §14.9, §19),
38. `financialIndependenceDate` is independent of `additionalWorkAfterFireMonths` and `retirementCashReserveMonths`; those strategy settings can change the final `fireDate` but not the core FI threshold (§14.11),
39. projection ends when the youngest household member reaches `targetAge` (§6),
40. government rules are selected by effective date and future continuation is explicit per rule (§4.7, §20),
41. display rounding never feeds back into calculations (§4.8),
42. the current non-super split, the future-additions owner and the debt-recycling owner each sum to 100%; the opening ordinary/direct pool uses the current split, later ordinary/direct additions use the future-additions owner, the opening and later debt-recycled pools and deductible-interest attribution use the debt-recycling owner, and household accessible and assessable non-super is the sum of the person-attributed balances (§5.3),
43. return inputs are after fees and before investment tax; the calculation has no after-tax return input (§6, §7.9),
44. income/capital-growth decomposition and franking treatment are applied consistently across non-super and super return derivation (§7.9.1, §7.9.8),
45. capital gains embedded in the opening non-super balance before the projection start are not fabricated or taxed by the future-CGT approximation (§7.9.4, §7.9.4A),
46. all projected future non-super capital growth uses the inflation-indexed future-CGT approximation and never the 50% individual CGT discount (§7.9.4),
47. working accumulation and analytical/PV FIRE return functions remain independent of absolute portfolio balance; the authoritative normal retirement simulation is explicitly balance-dependent because ordinary non-super investment income is settled progressively by person (§7.9.2, §7.9.6),
47A. person-attributed non-super balances are the primary investment state throughout accumulation and retirement; household non-super is their derived sum (§7.9.5),
47B. a negative normal total return never creates negative ordinary investment income or negative franking; ordinary income is floored at zero and the loss remains in capital return (§7.9.1),
47C. retirement progressive tax state starts at zero at the candidate FIRE date, includes only modelled post-FIRE investment income/franking in the first partial financial year, and resets at July without reversing prior cash tax (§7.9.6, §7.9.7),
47D. the normal/expected retirement path uses progressive ordinary non-super tax, while stressed SOR paths retain the existing effective-return tax contract and must not receive additional progressive ordinary tax (§6.1.2, §7.9.6),
48. retirement withdrawals are not separately grossed-up for transaction-level CGT after the continuous future-CGT return-drag approximation has already been applied (§7.9.4, §15.2),
49. the projection makes no network request (§2.2, §25),
50. with zero reserve, `strategyReadyDate === financialIndependenceDate` (§14.11),
51. with a positive reserve, `strategyReadyDate` is the earliest sequential candidate where the full reserve is fundable from accessible non-super after retirement-start transitions and the remaining ordinary/base plan is feasible (§6.2.3, §14.11),
52. working accumulation does not progressively accumulate a retirement reserve and is unchanged by the reserve selection (§6.2.1),
53. `additionalWorkAfterFireMonths` is measured from core FI and is not added again after `strategyReadyDate` (§14.11),
54. final `fireDate` is re-tested at its actual candidate month and later candidates are scanned sequentially if required (§14.11),
55. a valid reserve-aware `fireDate` funds the full reserve and has zero reserve shortfall (§6.2.3),
56. `fireNumberTodayReal` and the core FIRE capital requirement exclude the selected retirement reserve (§14.8, §14.12),
57. SOR stressed-return paths do not change `financialIndependenceDate`, `strategyReadyDate`, `fireDate` or the core capital requirement (§6.1.5),
58. every SOR stress environment has the same 120-month compound factor as its corresponding normal derived return schedule when non-return cash flows are disabled (§6.1.3),
59. SOR annual returns use effective annual-to-monthly conversion and normal derived returns resume from retirement year 11 (§6.1.1, §6.1.3),
60. the retirement cash reserve receives no modelled return and is never automatically replenished (§6.2.4, §6.2.6),
61. the Emergency fund is never transferred into or drawn by the retirement cash reserve (§6.2),
62. the non-super SOR reference market index starts at `1.0`, is independent of balances/withdrawals, and continues even if non-super reaches zero (§6.2.5),
63. before first recovery, reserve cash is inserted before invested withdrawals whenever the reference index remains below `1.0`, including zero/positive recovery periods (§6.2.5),
64. reserve protection ends permanently when the reference index first reaches or exceeds `1.0` (§6.2.5),
65. reserve exhaustion falls back to the ordinary invested-asset order and the reserve never becomes negative (§6.2.5),
66. remaining retirement reserve is included in applicable Age Pension financial-asset/deeming calculations and ending investable assets (§6.2.7),
67. SOR results contain no pass fraction, probability, confidence score or aggregate risk grade (§6.1).
68. deductible debt is always a component of gross mortgage principal; `privateDebt + deductibleDebt = grossDebt` (§12.1, §13.1).
69. a recycling transaction reduces private debt and increases deductible debt by the same amount, increases the debt-recycled non-super pool by that amount, and does not change gross debt at the transaction instant (§13.1).
70. the Emergency fund is never recycled (§12.2, §13.1).
71. `prioritiseOffsetDuringAccumulation` and enabled debt recycling are mutually exclusive; debt recycling is compatible with either `mortgageAtRetirement` choice (§5.5).
72. with debt recycling enabled, modelled offset applies to private/non-deductible debt first and only remaining offset applies to deductible debt; only deductible interest actually incurred after that ordering receives the modelled deduction (§7.10, §12.1).
73. scheduled P&I principal amortises both private and deductible debt; offset-generated principal acceleration follows whether the interest saving arose on private or deductible debt (§12.1).
74. the current debt-recycled investment value is a subset of `nonSuper.balance`; the remaining opening pool uses the current split and all later ordinary/direct additions use the future-additions owner, while current and future recycled holdings and deductible-interest attribution use the debt-recycling owner (§5.3).
75. explicit non-super drawdowns are pro rata across person-attributed balances, except that a sale funding one person's progressive investment tax draws first from that person's balance (§5.3, §7.9.6), and, within a person, pro rata across direct and debt-recycled sub-balances; the fraction removed from the debt-recycled pool reclassifies the same fraction of remaining deductible debt to private debt while the mortgage continues (§13.5, §15.2).
76. debt-recycling deductible-interest tax benefits use the shared person-specific tax rules and never a user-entered or fixed marginal-tax-rate shortcut; the ordinary deductions input excludes the mortgage interest modelled separately by DR (§7.10).
76A. current excess offset is recycled immediately up to remaining private debt when DR is enabled; any remainder is invested directly, and no new recycling is initiated after retirement (§12.2, §13.1).
76B. under `pay_off + debt recycling`, the retirement-start payoff clears both private and deductible debt; any surviving debt-recycled investments remain owned as before but have zero linked deductible principal (§12.3, §13.5).
76C. the authoritative capital solver preserves DR linkage: reducing trial non-super below the actual candidate total proportionally disposes linked DR investments and reclassifies deductible debt; extra trial capital above the actual candidate total is ordinary/direct and does not fabricate extra deductible debt (§14.8).
76D. standalone Debt Recycling ordinary investment income uses the progressive YTD tax settlement in `DEBT_RECYCLING.md` §15.3A, including a fixture where investment income crosses a supported tax threshold and therefore changes the effective incremental tax rate with portfolio size.
76E. standalone Debt Recycling investment-income tax and deductible-interest tax-benefit reporting components reconcile exactly to the net ordinary strategy-tax cashflow for each owner and for Joint 50/50 ownership (`DEBT_RECYCLING.md` §15.3A).
76F. standalone Debt Recycling resets only its internal strategy-tax accumulators at the financial-year boundary; it does not require user-entered YTD investment income or deductions and does not introduce the balance-dependent tax treatment into the FIRE PV/solver path (`DEBT_RECYCLING.md` §15.3A).
77. in the standalone Debt Recycling calculator, opening offset cash explicitly available to allocate is applied immediately by strategy and cannot remain simultaneously in offset and in an investment/recycling pool (`DEBT_RECYCLING.md` §6.4).
78. standalone non-borrowed investment purchases use Direct-investment ownership even when they occur inside a Debt Recycle scenario; only recycled-borrowing purchases and deductible-interest attribution use DR ownership (`DEBT_RECYCLING.md` §15.3).
79. standalone fixed $25k/$50k/$100k/$200k debt-recycling approaches are buy-and-hold and contain no generic annual sell/rebuy operation (`DEBT_RECYCLING.md` §14.2).
80. fixed-strategy loan split count is structural: `ceil(openingLoanBalance / selectedFixedSplitSize)` and does not depend on how many splits have become deductible by the comparison date (`DEBT_RECYCLING.md` §14.1).
81. Stepped has at most one planned physical split of each standard size `$25k,$50k,$100k,$200k,$400k,...`, plus at most one final residual split; duplicate standard Stepped split sizes are forbidden (`DEBT_RECYCLING.md` §14.3).
82. Stepped loan structure sums exactly to the opening loan balance; artificial `$1` loan adjustments are forbidden (`DEBT_RECYCLING.md` §14.3).
83. Stepped boundary examples are fixed: `$200k→25+50+125`, `$400k→25+50+100+225`, `$423k→25+50+100+200+48`, `$900k→25+50+100+200+400+125`, `$929k→25+50+100+200+400+154` (`DEBT_RECYCLING.md` §14.3).
84. `loanSplitsRequired` is the number of planned physical/modelled loan splits implied by the selected strategy, not maximum simultaneously deductible splits and not recycling-event count (`DEBT_RECYCLING.md` §14.1, §14.7).
85. while standard Stepped rungs remain, the normal fresh-cash cadence is `$25k`; active deductible standard rungs behave like a binary counter and there is never more than one active physical split of a standard size (`DEBT_RECYCLING.md` §14.4).
86. a Stepped carry into a higher standard rung sells all required occupied lower-rung recycled holdings, returns their linked deductible principal to private/NDD character, and recycles the existing higher planned split; user-facing newly recycled amount is the net NDD conversion `T−L` (`DEBT_RECYCLING.md` §14.4).
87. every lower-rung holding required for a Stepped carry must be more than 12 months old and actual after-tax sale proceeds plus pool cash must fully fund the target; otherwise there is no sale, no duplicate split and pool cash waits (`DEBT_RECYCLING.md` §14.4).
88. the final residual Stepped split, when there is one, is terminal cleanup and can require more than `$25k` of fresh pool cash, so the structure never needs duplicate standard split sizes or artificial debt (`DEBT_RECYCLING.md` §14.5).
89. cash-funded Stepped actions follow deterministic ladder order; the next private planned split is recycled directly without a sale/holding-age test when the pool can fully fund it, and full-opening cash equal to the loan recycles the entire planned structure immediately (`DEBT_RECYCLING.md` §14.6).
90. standalone embedded CGT used for buy-and-hold wealth reporting assumes zero employment/baseline labour income for hypothetical eventual disposal, while actual Stepped carry sales use entered accumulation-period taxable income (`DEBT_RECYCLING.md` §15.4).
91. the standalone V1 scenario matrix has no generic investment-realisation dimension; voluntary sales occur only through Stepped carry/consolidation mechanics (`DEBT_RECYCLING.md` §2.4, §19).
92. for every month of `projection` and every ledger account, `openingNominal + Σ flowsNominal = closingNominal` to a tolerance of `1e-6 × max(1, |closingNominal|)` (§17.1).
93. to the tolerance of invariant 92: ledger continuity holds (each month's opening equals the previous month's closing, including across `fireDate`); the first month's openings are the state after the model-start allocation of §12.2; the `fireDate` month's openings, times that month's `todayDollarFactor`, equal `balancesAtFire` for the accounts it reports; the transfer pairs of §17.1 match each month; and each closing times `todayDollarFactor` equals the `...Real` field §17.1 maps it to. For every row of `buildProjectionYears` on both bases, `opening + Σ flows + inflationAdjustment = closing`, each row's opening equals the previous row's closing, `inflationAdjustment` is 0 in future dollars, and each `closingTotals` field equals the sum of its accounts' closings (§17.2).
94. the same inputs, `MODEL_VERSION` and `asOfDate` give a deep-equal `FireResult` and Debt Recycling result on repeated runs, and after a structured clone through the worker boundary (§18.1).

## 23. Testing requirements

Financial correctness is a first-class feature.

### 23.1 Unit tests

Required dedicated tests. Each names, in parentheses, the section that defines the rule it checks:

- resident income tax (§7.2, §7.3),
- LITO (§7.4),
- Medicare levy (§7.6),
- full-financial-year annualisation and `/12` monthly allocation (§4.5),
- SG calculation (§9.1),
- bonus excluded from SG when `bonusQualifiesForSuper = false` (§9.1),
- bonus included in SG when `bonusQualifiesForSuper = true` (§9.1),
- bonus inclusion crossing the maximum contribution base without employer SG exceeding that base (§9.1),
- salary already at/above the maximum contribution base making bonus SG treatment irrelevant to employer SG (§9.1),
- maximum contribution base (§9.1),
- contributions tax (§9.2),
- concessional cap headroom as a projected full-year value (§9.3),
- Division 293 boundaries (§9.4),
- preservation age boundaries and within-month eligibility convention (§10.1, §10.2),
- independent super-access dates for couples (§10.3),
- automatic retirement-phase commencement (§11),
- transfer balance cap (§11),
- nominal/as-of-real money conversion (§4.4),
- investment effective annual-to-monthly conversion (§7.9.10),
- after-fee-before-tax return decomposition into income and capital growth, including negative normal returns producing zero ordinary income/franking and assigning the loss to capital return (§7.9.1),
- simplified franking-credit treatment at high, low and zero marginal tax rates (§7.9.3),
- single-person 100% non-super ownership (§5.3),
- couple 50/50 and asymmetric non-super ownership weighting (§5.3, §7.9.5),
- the current non-super split as any percentage, and the future-additions owner limited to Person A, Person B or Joint 50/50 (§5.3),
- the opening ordinary pool attributed by the current split and later ordinary/direct additions by the future-additions owner (§5.3),
- debt-recycled additions attributed using an independently selected debt-recycling ownership (§5.3),
- mixed case where ordinary/direct investing is Person B and debt recycling is Person A (§5.3, §7.9.5),
- behavior-preserving person-attributed non-super ledger through accumulation and retirement, including pro-rata withdrawals and one owner reaching zero before the other (§7.9.5, §15.2),
- household non-super equals the sum of person-attributed balances and remains the amount used for accessibility and Age Pension assessment (§7.9.5, §16.3),
- one future-CGT approximation used across the whole projection using inflation indexation and no 50% individual discount (§7.9.4),
- projected gains before the future-CGT commencement date use that same future-CGT approximation rather than a transitional 50%-discount calculation (§7.9.4),
- the minimum income-tax rate on modelled real capital gains, at its §27 value (§7.9.4),
- `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED` when Age Pension and the simplified minimum-rate CGT treatment overlap (§7.9.4, §19),
- zero future CGT drag where modelled capital growth does not exceed inflation (§7.9.4),
- no tax attributed to capital gains already embedded in the opening non-super balance when `currentUnrealisedCapitalGain` is zero or blank (§7.9.4A),
- super-accumulation income tax with franking credits (§7.9.8),
- super-accumulation capital-growth tax-drag approximation (§7.9.8),
- retirement-phase super ordinary earnings tax of zero with franking-credit value retained (§7.9.9),
- balance-independent derived return schedule used consistently by working accumulation and analytical/PV helpers (§7.9.2, §7.9.10),
- annuity PV and terminal-value PV helpers using end-of-month cash-flow timing (§14.2),
- current-principal mortgage amortisation with fixed nominal rate/repayment/fees (§12.1),
- mortgage interest with a ring-fenced offset (§12.1),
- debt-recycling private/deductible debt decomposition summing to gross principal (§12.1, §13.1),
- offset applying to private/non-deductible debt first and then deductible debt only after private debt is fully offset (§12.1),
- deductible-interest tax using only deductible interest actually incurred after offset ordering (§7.10),
- scheduled P&I amortising both private and deductible debt with offset-driven principal acceleration following the component whose interest was saved (§12.1),
- continuous recycling conserving gross debt while moving debt from private to deductible (§13.1),
- current excess offset recycling immediately up to remaining private debt with any remainder invested directly (§12.2, §13.1),
- recycling stopping at zero private debt and later additions reverting to the future-additions owner (§5.3, §13.1),
- current debt-recycled investment value treated as a subset of opening non-super and attributed using DR ownership (§5.3, §5.5),
- pro-rata debt-recycled investment drawdown reclassifying the same fraction of remaining deductible debt to private character (§13.5),
- deductible-interest tax benefit allocated by debt-recycling ownership and calculated through shared tax rules (§7.10),
- standalone allocatable opening offset cash immediately staying in Offset, investing under Direct ownership, or entering the DR recycling pool according to strategy (`DEBT_RECYCLING.md` §6.4),
- standalone DR scenario where Direct ownership and DR ownership differ and later non-borrowed investing remains under Direct ownership (`DEBT_RECYCLING.md` §15.3),
- standalone fixed $25k/$50k/$100k/$200k approaches remaining buy-and-hold with no generic annual sale (`DEBT_RECYCLING.md` §14.2),
- standalone Stepped planned-split construction preserving exact loan balance with no duplicate standard rung sizes and no artificial `$1` debt (`DEBT_RECYCLING.md` §14.3),
- Stepped boundary layouts for `$200k`, `$400k`, `$423k`, `$900k` and `$929k` (`DEBT_RECYCLING.md` §14.3),
- Stepped normal `$25k` binary-carry progression across the existing planned rungs (`DEBT_RECYCLING.md` §14.4),
- a full-opening-cash fixture where Fixed $25k/$50k/$100k/$200k and Stepped all recycle the full private debt at model start and produce equivalent wealth paths when no sale/fee distinction exists (`DEBT_RECYCLING.md` §14.6),
- >12-month eligibility applying to every lower-rung holding required by a Stepped carry, with no sale or duplicate split when age/funding conditions fail (`DEBT_RECYCLING.md` §14.4),
- Stepped carry sales returning all sold holdings' linked deductible principal to private/NDD character before recycling the higher planned split while conserving gross mortgage debt (`DEBT_RECYCLING.md` §14.4),
- Stepped realised gains using the future-CGT methodology rather than the individual 50% discount (`DEBT_RECYCLING.md` §15.4),
- structural `loanSplitsRequired` remaining fixed through purpose changes, carry sales and investment aggregation (`DEBT_RECYCLING.md` §14.1),
- final residual Stepped splits acting as terminal cleanup and being allowed to require more than `$25k` fresh pool cash (`DEBT_RECYCLING.md` §14.5),
- standalone Offset capping cash at outstanding mortgage principal and investing all excess under Direct ownership before legal payoff (`DEBT_RECYCLING.md` §11),
- standalone embedded CGT using zero employment/baseline labour income for hypothetical eventual disposal while actual Stepped carry sales use entered accumulation-period taxable income (`DEBT_RECYCLING.md` §15.4),
- intermediate embedded-CGT snapshots leaving gross investment balances, cost bases and subsequent compounding unchanged (`DEBT_RECYCLING.md` §15.4),
- `prioritiseOffsetDuringAccumulation + debt recycling` rejected by domain validation (§5.5, §19),
- `pay_off + debt recycling` supported with both private and deductible debt cleared at the retirement transition (§12.3, §13.5),
- current offset balance versus Emergency-fund decomposition (§5.5, §12.2),
- `currentOffsetBalance >= minimumRingfencedOffsetBalance` validation (§5.5, §19),
- working-period offset prioritisation independent of the retirement payoff choice (§12.2),
- non-prioritised current excess offset invested directly when DR is off (§12.2),
- non-prioritised current excess offset recycled up to remaining private debt when DR is on (§12.2, §13.1),
- prioritised offset retained up to useful capacity regardless of `continue_repayments` versus `pay_off` (§12.2),
- scheduled principal reduction releases only excess offset and never Emergency fund (§12.2),
- fully offset prioritisation sends later working surplus to ordinary/direct non-super (§13.4),
- excess offset and Emergency fund both reduce interest while useful (§12.1, §12.2),
- offset applies to NDD before DD under active debt recycling (§12.1),
- excess offset above the Emergency fund used before accessible investments at retirement where it exists (§12.3),
- Emergency fund preserved through retirement-date payoff (§12.3),
- retained offset excluded from accessible FIRE assets and not double-counted (§12.5),
- mortgage early repayment caused by the offset (§12.1),
- `continue_repayments` strategy (§12.3),
- `pay_off` strategy (§12.3),
- Emergency fund excluded from payoff funding while excess offset above the Emergency fund is applied first (§12.3),
- ring-fenced offset excluded from accessible FIRE assets under both strategies (§12.5),
- ring-fenced offset included in Age Pension assessable financial assets and deeming (§16.4),
- pre-super living PV (§14.2),
- pre-super mortgage PV/value (§14.3),
- post-super mortgage obligations included in the post-access solver (§14.4),
- positive post-super funding gap discounted back to FIRE (§14.6),
- negative post-super funding gap excluded from the FIRE requirement (§14.6),
- first-access timing with super already accessible at retirement opening (`0` return periods) (§14.1),
- first-access timing when super becomes accessible during the candidate retirement month (`1` return period) (§14.1),
- residual-capital projection to first access versus an explicit month-by-month bridge simulation (§14.4),
- one full simulation for every candidate examined, with no candidate rejected by the optimistic pre-super estimate (§14.2, §14.9),
- sequential candidate search where every candidate is decided by the full progressive normal retirement simulation (§14.9),
- production candidate search versus an exhaustive full-simulation reference search (§14.9),
- progressive retirement ordinary investment-tax bracket crossing by person (§7.9.6),
- retirement franking refunds and later progressive catch-up tax as YTD income grows (§7.9.6),
- July retirement-tax-state reset with no double counting (§7.9.6),
- partial first retirement financial year starting with zero modelled retirement YTD state (§7.9.7),
- accumulation-to-retirement cutover with no return/tax month counted twice (§4.2, §7.9.7),
- authoritative minimum-opening-capital feasibility monotonicity across tax, Medicare, Age Pension, ownership, withdrawal, super-access, mortgage and ending-target boundaries (§14.8),
- analytical signed-gap monotonicity in its separate balance-independent model (§14.5),
- feasibility solver requiring no unfunded intermediate month (§14.10),
- solver negative-gap handling including deterministic removal from accessible assets (§14.4),
- solver bracketing/convergence/failure (§14.5, §14.8),
- deeming (§16.5),
- Age Pension income test (§16.6),
- Age Pension assets test (§16.7),
- withdrawal allocation (§15.2),
- per-rule future policy selection (§4.7),
- statutory indexation where implemented (§4.7),
- nominal hold fallback/warning where indexation cannot be supported (§4.7),
- earliest full-simulation-defined FIRE date versus exhaustive full-simulation reference search and deterministic winner rerun (§14.9),
- additional-work-after-FIRE months (§14.11),
- projection end when youngest person reaches target age (§6),
- display rounding helpers tested separately from model calculations (§4.8).
- each input-validation error listed in §19, rejected at its input path, and each warning code listed in §19, raised under the condition stated there and not otherwise (§19),
- Max super (§9.3, Max super), with Inflation 2.5%, as-of date 1 August 2026, SG 12%, no bonus and no real salary growth, the annual-rate contribution in the given month: salary $145,000: **$15,100.00** in Aug 2026 (gross concessional exactly the $32,500 cap), **$14,701.66** in Jul 2027 (salary $148,319.49), **$16,300.62** in Jul 2029 (salary $155,828.16, cap $35,000) and **$18,333.14** in Jul 2030 (salary $159,723.86, cap $37,500); salary $260,000: **$1,300.00** in Aug 2026 and **$0.40** in Jul 2028 (salary $272,600.99 above the maximum contribution base, SG $32,499.60); salary $20,000: **$20,000.00** in Aug 2026 (limited by salary); a fixed $10,000 in amount mode: **$10,228.93** in Jul 2027 (inflation only); a $20,000 bonus in Aug 2026 on salary $145,000: **$12,700.00** when it attracts SG and **$15,100.00** when it doesn't; Division 293 applied to the Max super contribution as §9.4, in Aug 2026: salary $240,000 gives Max super **$3,700.00** and Division 293 tax **$2,670.00** a year, and salary $253,125 gives Max super **$2,125.00**, taxable income exactly $250,000 and Division 293 tax **$4,875.00** a year; Extra super contributions Off sending 0 for both people; and the example result unchanged when no person uses Max super. The cap path behind these values is the engine's own continuation (§4.7); the M8c brief recomputes and pins every value,
- the return defaults recomputed from the return assumptions rule file (§6): the yearly-rebalanced 40/60 mix's annualised nominal return over 1996–97 to 2025–26 (8.93%), its real return with RBA G1 CPI (6.09%), plus 2.5% inflation less the 0.3% fee allowance (8.44%), rounded down to 0.5% gives **0.08**.

#### Sequence of returns and reserve-aware retirement

Required dedicated tests:

- fixed early paths `[-0.10, 0.00]`, `[-0.40]`, `[-0.13, -0.17, -0.20]` (§6.1),
- 120-month stressed-path compound-factor benchmark against the normal effective return schedule (§6.1.3),
- independent recovery solution for non-super, super accumulation and super retirement phase (§6.1.3),
- effective annual-to-monthly conversion for negative, zero and positive returns (§6.1.3),
- year-11 reversion to the normal effective return schedule for stressed SOR paths (§6.1.3),
- identical month-120 terminal balances for each stressed path and its analytical normal reference with non-return cash flows disabled (§6.1.3),
- reserve target from the first retired month's annualised living expenses and recalculation at each candidate month (§6.2.2),
- `pay_off` transition before reserve funding (§6.2.3),
- full reserve funding only from accessible non-super (§6.2.3),
- rejection of partial reserve candidates (§6.2.3),
- no reserve funding from super or Emergency cash (§6.2.3),
- working accumulation unchanged by reserve selection (§6.2.1),
- zero reserve giving a `fireDate` exactly `additionalWorkAfterFireMonths` after core FI when that candidate is feasible (§14.11),
- reserve selection not moving `financialIndependenceDate`, `fireNumberTodayReal` or core capital requirement (§14.11),
- positive reserve being able to delay `strategyReadyDate` and `fireDate` (§14.11),
- extra-work months measured from core FI rather than added after strategy readiness (§14.11),
- final candidate re-tested at the actual minimum retirement month and sequential search continuing if that candidate fails (§14.11),
- base validation holding the reserve outside returns and ordinary withdrawals (§6.2.3),
- expected SOR scenario rerunning the authoritative progressive-tax normal retirement path and passing at a valid reserve-aware `fireDate` (§6.1.5),
- a failed `expected` scenario reported as its scenario result and raising `AUTHORITATIVE_SIMULATION_INCONSISTENCY` (§6.1.5, §19),
- stressed SOR paths receiving no additional progressive ordinary-investment-tax settlement on top of their effective return overrides (§6.1.2),
- reference market index starting at exactly `1.0` (§6.2.5),
- reference index using the non-super SOR path and updating before withdrawals (§6.2.5),
- reference index continuing after actual non-super balance reaches zero (§6.2.5),
- reserve use through a zero-return recovery period while underwater (§6.2.5),
- reserve use through a positive-return recovery period while underwater (§6.2.5),
- exact recovery boundary where the full integrated scenario reaches `1.0` (§6.2.5),
- protection ending in the first recovery month and never reactivating later (§6.2.5),
- reserve exhaustion before recovery falling back to investments (§6.2.5),
- no reserve replenishment and no negative reserve balance (§6.2.6),
- Emergency cash unchanged even when an SOR scenario fails (§6.2),
- remaining reserve included in Age Pension assets/deeming and ending investable assets (§6.2.7),
- first-unfunded-month failure versus ending-balance-only failure (§14.10),
- no aggregate probability/pass-rate output (§6.1),
- an integrated 96-month-reserve `calculateFirePlan` result confirming reserve use is governed by cumulative recovery rather than the sign of one year (§6.2.5).

Projection ledger and reproducibility (§17.1, §17.2, §18.1):

- the balance identity, continuity, net-zero transfers and tie-back of invariants 92 and 93, as a property test over the golden scenario registry and generated inputs, covering a couple, `pay_off` and `continue_repayments`, a retirement cash reserve, FIRE debt recycling, prioritised offset and a scenario with an unfunded month,
- a pinned working-month formula case with zero returns and zero inflation whose ledger lines are worked by hand,
- `firstUnfundedMonthInProjection` in a working month, later months assuming the shortfall stays unpaid, and null whenever a `fireDate` exists and every working month is funded,
- `buildProjectionYears` on a hand-built ledger that starts mid-year: partial first and last rows, summed flows, opening and closing, the today's-dollar `inflationAdjustment`, and the unfunded-month marker on the right row,
- repeated runs and a structured-clone round trip giving deep-equal results (invariant 94),
- a stored fingerprint of the example scenario's result that fails when the result changes without a `MODEL_VERSION` bump,
- `ruleSetSummary.versionsUsed` listing the tax versions resolved across the projection with their source URLs, and each value's `value` equal to its rule file,
- the returned result's structured-clone size for the performance suite's worst-case scenario staying under the budget of §24,
- scenario diagnostics (§6.1.6): a synthetic golden (one person, super accessible only after retirement year 10, a non-super bridge that the Market crash exhausts) where `minimumAccessibleAssetsMonth` is the first unfunded month, `minimumAccessibleAssetsReal` is 0 within 1e-6 and `unfundedSpendingReal` is the deflated unfunded cash flow of the months from the first unfunded month to the month before super access (end-of-month flows in the access month can use super, as `superAccessibleForEndOfMonth`), less the part of the first unfunded month that was funded; a property over all four scenarios of the example and the fixtures that `unfundedMonthCount > 0` exactly when `failureReason === 'unfunded_month'`, with `minimumAccessibleAssetsReal ≤ 1e-6` in those scenarios and `unfundedSpendingReal ≥ 0` always; on the example, every stress scenario that runs short has an `unfundedSpendingReal` and `failureDate` different from each other one that runs short, and `expected` has `unfundedSpendingReal = 0` and `minimumAccessibleAssetsReal > 0`; on the example with the M8c defaults, all three stress scenarios run short (first unfunded months: Early downturn Sep 2042, Market crash Jan 2040, Extended downturn Mar 2039) and the `expected` minimum is in Oct 2044 (about $5,614, the month before super access); and for `expected`, `minimumAccessibleAssetsReal` equal to the minimum retired-month `accessibleInvestableAssetsReal` of the base projection.

### 23.2 Boundary tests

Boundary coverage must include the following. The current values are in §27.

- 30 June / 1 July transition into the 2027–28 resident tax schedule (§7.3),
- each LITO threshold (§7.4),
- WATO first applicable income year and its cap (§7.5),
- standard work-expense deduction with a user deduction of $0, below the standard amount, at it and above it (§7.1),
- Medicare low-income threshold, shade-in endpoint and ordinary full-rate cases (§7.6),
- statutory CPI-indexation effective dates and rounding increments (§4.7),
- statutory AWOTE-indexation effective dates and rounding increments (§4.7, §9.5),
- Age Pension March/September combined-rate proxy updates (§4.7, §16.10),
- Division 296 warning threshold before and after projected indexation (§9.6),
- current-year voluntary concessional contribution below, at and above `maximumModelledExtraConcessionalContribution` (§9.3, §19),
- a currently valid contribution remaining free of concessional-cap warnings when a later projected year would exceed a forecast cap (§9.3).

Each government threshold listed here (§7.3, §9.3, §9.4, §10.1, §16.6, §16.7) requires tests immediately below, exactly at, and immediately above it:

```text
each resident tax-bracket threshold - $1 / exact / +$1
concessional cap - $1 / exact / +$1
Division 293 threshold - $1 / exact / +$1
preservation age - 1 day / exact / +1 day
Age Pension free area - $1 / exact / +$1
Age Pension asset threshold - $1 / exact / +$1
```

The first-month interest rule (§5.5) is tested with a repayment $1 below, equal to and $1 above the first month's interest; only the last is valid.

Rule currency (§20, Rule refresh; §18, §19). `assessRuleCurrency` with `{ lastConfirmedRefresh: '2026-11-25', datedKnownChanges: [] }` gives `staleAfter` `2027-05-25` and `knownChangeDates` `['2027-03-20', '2027-07-01', '2027-09-20']` at every `asOfDate`, and:

| `asOfDate` | `overdue` | `overdueReasons` |
| --- | --- | --- |
| `2026-11-01` (before the refresh) | false | `[]` |
| `2026-11-25` | false | `[]` |
| `2027-03-19` | false | `[]` |
| `2027-03-20` | true | `['known_change_date_passed']` |
| `2027-05-25` | true | `['known_change_date_passed']` |
| `2027-05-26` | true | `['refresh_older_than_six_months', 'known_change_date_passed']` |

With `{ lastConfirmedRefresh: '2026-09-20', datedKnownChanges: [] }` (`staleAfter` `2027-03-20`, `knownChangeDates` `['2027-03-20', '2027-07-01', '2027-09-20']`), the case where the six-month date and the first change date coincide:

| `asOfDate` | `overdue` | `overdueReasons` |
| --- | --- | --- |
| `2027-03-19` | false | `[]` |
| `2027-03-20` | true | `['known_change_date_passed']` |
| `2027-03-21` | true | `['refresh_older_than_six_months', 'known_change_date_passed']` |

`staleAfter` for other refresh dates:

| `lastConfirmedRefresh` | `staleAfter` |
| --- | --- |
| `2026-08-31` | `2027-02-28` |
| `2027-08-31` | `2028-02-29` |
| `2026-12-31` | `2027-06-30` |
| `2027-01-31` | `2027-07-31` |

`knownChangeDates` for other metadata:

| `lastConfirmedRefresh` | `datedKnownChanges` | `knownChangeDates` |
| --- | --- | --- |
| `2027-03-20` | `[]` | `['2027-07-01', '2027-09-20', '2028-03-20']` |
| `2027-07-01` | `[]` | `['2027-09-20', '2028-03-20', '2028-07-01']` |
| `2027-09-19` | `[]` | `['2027-09-20', '2028-03-20', '2028-07-01']` |
| `2026-11-25` | `['2027-01-01']` | `['2027-01-01', '2027-03-20', '2027-07-01', '2027-09-20']` |
| `2026-11-25` | `['2027-07-01']` | `['2027-03-20', '2027-07-01', '2027-09-20']` |
| `2026-11-25` | `['2026-11-25', '2026-10-01']` | `['2027-03-20', '2027-07-01', '2027-09-20']` |

With `datedKnownChanges: ['2027-01-01']` and refresh `2026-11-25`, `asOfDate` `2026-12-31` is not overdue and `2027-01-01` is overdue with `['known_change_date_passed']`.

Through the engines, with the shipped `RULE_REFRESH`: the FIRE example inputs at `asOfDate` `2027-03-19` give `ruleCurrency.overdue` false and no `RULES_REFRESH_OVERDUE`; at `2027-03-20` they give `overdue` true and exactly one `RULES_REFRESH_OVERDUE`. The Debt Recycling example at the same two dates gives the same `ruleCurrency`. A unit test checks that `RULE_REFRESH.lastConfirmedRefresh` is on or after the latest `retrievedAt` in every rule file.

### 23.3 Golden scenarios

Create synthetic, privacy-safe household scenarios that exercise the full engine through `calculateFirePlan`. Each names, in parentheses, the section that defines the behaviour it checks. `tests/golden/TRACEABILITY.md` maps each numbered case, by this numbering, to its test.

At minimum:

1. single, no mortgage, FIRE before 60 (§14.9),
2. couple, FIRE before both reach 60 (§10.3, §14.9),
3. couple with the same super-access month (§10.3, §14.1),
4. couple with a 3-year age gap where one super balance is accessible and the other remains locked (§10.3, §14.1),
5. couple with a larger age gap where younger-partner later access materially changes the funding gap (§14.4),
6. FIRE after one person's super is already accessible (§14.1),
7. mortgage continues beyond FIRE with no offset (§12.3),
8. mortgage continues beyond FIRE with a material ring-fenced offset (§12.1, §12.2),
9. ring-fenced offset causes mortgage to finish earlier than without the offset (§12.1),
10. current offset exceeds the Emergency fund and the excess is modelled according to the working-period strategy (Prioritise offset, debt recycling or direct investing), not the mortgage-at-retirement choice (§12.2, §12.5),
11. ring-fenced offset is excluded from accessible FIRE assets but remains assessable/deemed for Age Pension (§12.5, §16.4),
12. `continue_repayments` with mortgage payments spanning pre- and post-super periods (§12.4),
13. pre-super mortgage payments increase required non-super FIRE capital (§14.3),
14. post-super mortgage payments are funded through the post-access solver rather than a duplicate mortgage reserve (§12.4, §14.4),
15. `pay_off` before super access requires full principal from accessible non-super assets (§12.3, §14.3),
16. `pay_off` when super is already accessible can be funded through post-access resources (§12.3, §14.4),
17. `pay_off` consumes only excess offset above the Emergency fund and preserves the Emergency fund (§12.3),
18. `pay_off` produces no mortgage repayments after retirement (§12.3),
19. with Prioritise offset off, current offset above the Emergency fund is immediately reallocated to non-super (§12.2),
20. with Prioritise offset on, current excess offset is retained, remaining useful offset is filled from working surplus, and later surplus is invested in non-super (§12.2),
21. `pay_off` applies only offset above Emergency fund to the retirement payoff and preserves Emergency fund (§12.3),
22. scheduled principal reduction with Prioritise offset on releases only offset above the new useful target (§12.2),
23. high-income Division 293 case (§9.4),
24. current-year voluntary concessional contribution above the modelled maximum is rejected by validation (§9.3, §19),
25. positive projected full-year concessional contribution headroom (§9.3),
26. FIRE one month before preservation age (§10.1, §10.2),
27. FIRE one month after preservation age (§10.1, §10.2),
28. birthday during month uses month-end eligibility convention (§10.1),
29. positive post-super funding gap (§14.4, §14.6),
30. zero post-super funding gap (§14.6),
31. negative post-super funding gap that does not reduce pre-super requirements (§14.6),
32. intermediate accessible assets run out before younger spouse super access: scenario is infeasible even if terminal balance could recover later (§14.10),
33. positive gap correctly discounted from first super access back to FIRE (§14.6),
34. Age Pension becomes payable late in retirement (§16),
35. homeowner vs non-homeowner pension comparison (§16.4, §16.7),
36. insufficient bridge assets despite high inaccessible super (§14.10),
37. a candidate whose accessible capital is below the optimistic pre-super estimate is still decided by its full simulation, and the search reports no candidate rejected without one (§14.2, §14.9),
38. a candidate with capital above the optimistic pre-super estimate that fails the authoritative progressive retirement simulation is not FIRE (§14.10),
39. the earliest authoritative full-simulation pass is returned as core FI and passes a fresh deterministic rerun (§14.9),
40. a deliberately inconsistent authoritative rerun fixture, and separately a failed `expected` SOR scenario, each produce `AUTHORITATIVE_SIMULATION_INCONSISTENCY` (§6.1.5, §14.9, §19),
41. zero additional work after FIRE (§14.11),
42. zero reserve with 12 months additional work leaves `financialIndependenceDate` unchanged and shifts `fireDate` exactly 12 months (§14.11),
43. negative current savings rate (§13.4),
44. target ending balance > 0 (§6),
45. youngest-person target-age projection end (§6),
46. known legislated future rule change (§4.7, §7.3),
47. supported statutory indexation case (§4.7),
48. unsupported statutory indexation falls back to nominal hold with warning (§4.7, §19),
49. asymmetric couple ownership where different tax brackets materially change non-super accumulation (§5.3, §7.9.5),
50. inflation-indexed future-CGT drag materially differs from taxing the full nominal capital-growth component (§7.9.4),
51. low-tax owner receives a material franking benefit without parcel-level tax modelling (§7.9.3),
52. no FIRE before projection end (§14.9),
53. retire at start of a month and first gain super access during that same month: first-access state uses one return period and super funds that month's end-of-month cash flows (§14.1),
54. super already accessible at retirement opening: first-access state uses zero return periods and super can fund an opening `pay_off` (§12.3, §14.1),
55. production sequential-feasibility search returns the same FIRE date as the exhaustive full-simulation reference search (§14.9),
56. a deliberately temporary early feasible window followed by later infeasibility confirms the sequential search returns the true earliest feasible month and guards against reintroducing coarse candidate skipping (§14.9),
57. zero retirement reserve gives a `fireDate` exactly `additionalWorkAfterFireMonths` after core FI when that candidate is feasible (§14.11),
58. a reserve target larger than available non-super at core FI delays `strategyReadyDate`/`fireDate` rather than partially funding the reserve (§6.2.3),
59. a 96-month reserve under Early downturn remains available through underwater zero/positive recovery periods and expected returns still pass (§6.2.5),
60. continuing mortgage under SOR while Emergency cash remains untouched (§6.1, §12.2),
61. `pay_off` completes before reserve creation under SOR (§6.2.3),
62. couple with staggered super access under Extended downturn (§6.1, §10.3),
63. retirement where super is already accessible at `fireDate` under Market crash (§6.1),
64. direct Age Pension/deeming comparison showing the reserve remains an assessable/deemable financial asset after being split from non-super (§6.2.7, §16.4),
65. non-super reaches zero before reference-market recovery while the recovery index continues independently (§6.2.5),
66. exact integrated recovery to reference index `1.0` switches withdrawal order in the correct month (§6.2.5),
67. positive target ending balance under an integrated stress run (§6, §6.1),
68. earlier `strategyReadyDate` exists but the minimum extra-work candidate is infeasible and a later sequential candidate becomes the final `fireDate` (§14.11),
69. strategy readiness exists but the minimum extra-work date lies beyond the projection horizon, preserving earlier dates while `fireDate` is null (§14.11).
70. `continue_repayments` with debt recycling enabled, current deductible debt/current recycled investment value, and private/deductible balances reconciling to gross mortgage principal (§12.1, §13.1).
71. couple where the future-additions owner is Person B and debt-recycled ownership is Person A, with materially different tax outcomes (§5.3).
72. debt recycling reaches zero private debt and subsequent non-super additions go to the future-additions owner (§5.3, §13.1).
73. ring-fenced Emergency cash remains untouched and is never recycled while debt recycling is active; after NDD is fully offset it reduces DD interest (§12.1, §12.2).
74. invalid `prioritiseOffsetDuringAccumulation + debt recycling` scenario is rejected before calculation (§5.5, §19).
75. `pay_off + debt recycling` is valid and clears NDD/DD at the retirement transition without losing surviving DR investment ownership (§12.3, §13.5).
76. current excess offset under DR is recycled up to NDD at model start and any remainder is direct-invested exactly once (§12.2, §13.1).
77. a DR-linked retirement/reserve drawdown sells a fraction of the DR pool and reclassifies the same fraction of remaining DD to NDD (§13.5).
78. authoritative capital-solver trials preserve DR linkage and do not create deductible debt when trial capital exceeds the actual candidate portfolio (§14.8).
79. the reported cumulative estimated deductible-interest tax benefit to retirement reconciles to monthly modelled DR tax benefits in today's dollars (§7.10).
80. blank/omitted `currentUnrealisedCapitalGain` gives exactly the same result as zero (§7.9.4A).
81. two otherwise identical opening non-super portfolios with low versus high current unrealised gain produce different authoritative capital requirements once opening holdings are sold during retirement (§7.9.4A).
82. retirement-date mortgage payoff and retirement-cash-reserve creation gross up opening-holding sales for embedded-CGT tax without double-counting the future-CGT drag (§7.9.4A).
83. when a DR-linked sale also realises opening embedded gain, DD→NDD reclassification uses the gross DR market value sold, not after-tax sale proceeds (§7.9.4A, §13.5).
84. authoritative capital-solver trials preserve the candidate embedded-gain ratio while scaling non-super capital and remain monotonic across a controlled high-gain case (§7.9.4A, §14.8).

Additional hardening scenarios must include:

- a long-horizon government-indexation scenario where CPI-linked Age Pension
  thresholds/TBC and AWOTE-linked super caps change over time (§4.7, §16.10),
- a lower-income employment case materially affected by LITO and Medicare (§7.4, §7.6),
- a 2027–28 employment case affected by WATO and the first marginal rate of the 2027–28 schedule (§7.3, §7.5),
- a high-super case that crosses the projected Division 296 warning threshold (§9.6),
- production versus exhaustive/reference FIRE search with retained mortgage
  excess offset under `pay_off` (§14.9).

The exhaustive/reference search must carry the same complete candidate opening
state as production, including mortgage excess offset. It differs only in search
strategy, never in the financial state supplied to the candidate calculation.

### 23.4 Independent expected values

Golden and other expected outputs must not be generated by the function being tested or by another production function. Each golden scenario records how its expected values were derived (hand calculation, formula case, published worked example, reference or relational).

- A **reference** value comes from a reference calculation in `tests/helpers` written from this spec without reading the production code.
- A **relational** expectation states an equality or a strict direction between two production runs that differ in one input, where the spec fixes that equality or direction (for example, omitting an input gives the same result as zero).
- A whole-household golden runs `calculateFirePlan`. It may observe internal calls made during that run (for example the retirement simulation or the Age Pension calculation) to read state that the results do not expose, but it must not change their inputs or outputs. Its expected values still come from outside the engine.
- A row whose required state exists only inside capital-solver trial runs, with no public output, stays Partial with that reason.

Government-rule unit tests must use a worked example or manual calculation from the authoritative source wherever the source publishes one.

Mortgage tests must include manually calculated month-by-month interest and principal examples with and without the ring-fenced offset.

### 23.5 Regression rule

A changed financial result requires one of:

- a deliberate rule change,
- a deliberate model-spec change,
- or a bug fix with a test demonstrating the previous error.

Golden values must not be updated merely to make tests pass. The change that rebaselines a golden or expected value names each value and the reason.

## 24. Performance

Optimisation priority:

1. correctness,
2. determinism,
3. readability,
4. performance.

The production calculation is:

```text
1. build the working accumulation path once                          O(C)
2. scan candidate retirement months sequentially                      O(C)
3. run one full retirement simulation for every candidate examined    O(R) each
4. at the reporting dates, solve the authoritative minimum capital    O(I × R)
5. calculate the analytical decomposition for explanation
6. run the reserve-aware sequential searches with the same simulation
7. run SOR only after a valid final fireDate exists
```

where:

```text
C = number of candidate retirement months
R = retirement months from candidate to projection end
I = authoritative capital-solver iterations
```

The worst-case candidate search is approximately `O(C × R)`. The authoritative capital solver is not run for every candidate.

Candidate months must not be skipped for speed: no coarse-to-fine, annual-grid, event-boundary or binary-search candidate-date algorithm. No analytical estimate rejects a candidate (§14.2); a rejection filter can be added only on the terms in §14.2.

Precomputing the working accumulation state and deterministic date and rule schedules is allowed. Memoisation or more complex caching requires profiling first.

When realistic worst-case scenarios are too slow, the remedy is the Web Worker and progress feedback in `UI_DESIGN.md` section 13, never weakening the earliest-month guarantee or returning to an inaccurate tax shortcut.

No wall-clock time budget is set. `pnpm test:performance` runs `tests/performance/calculationEngine.performance.test.ts`, which must record the runtime of representative and worst-case synthetic scenarios and of the production-scale default workload, without a hardware timing limit, and these counts from `assumptionsSummary.performanceDiagnostics` and `searchDiagnostics` (§18):

- candidate months examined;
- candidates rejected by the pre-super estimate (always 0);
- authoritative candidate retirement simulations executed;
- analytical signed-gap solver calls and iterations;
- authoritative capital-solver calls, iterations and simulations;
- reserve-aware candidate months examined;
- SOR runs;
- working accumulation path builds (always 1).

The projection ledger (§17.1) is built once, for the returned `projection`; candidate, solver and SOR simulations do not build it. The performance suite also records the structured-clone size of the returned `FireResult` for its worst-case scenario. The §23.1 size test holds it under a budget set when the ledger is built, from the measured size with headroom, and never above 4 MB.

## 25. Privacy requirements

§2.2 states the principle; this section lists the testable requirements. Browser persistence is in `UI_DESIGN.md` section 23. They apply to both calculators.

The production app must satisfy all of the following:

- no account is required;
- no backend database is required;
- no financial input or result is transmitted during calculation, and changing an input makes no network request other than same-origin `GET`s of the app's own calculation worker script and any same-origin module it imports, with no query string and no body (each calculation starts a fresh worker);
- no session-replay software runs on calculator pages;
- the site is static files on Cloudflare Pages (`UI_DESIGN.md` §23, Sharing and hosting). Cloudflare handles each request and necessarily sees the browser's IP address and request headers, but no input or result, because none is ever sent; Cloudflare Web Analytics is off;
- usage analytics sends only the events §25.1 lists, from the page's own code, and never an input, a result or a household or strategy choice;
- error reporting excludes calculator inputs and state: the calculation workers and their clients pass on only fixed failure messages, never an engine error message (which can contain input dates, identifiers or amounts), and the page gives `createRoot` `onUncaughtError`, `onCaughtError` and `onRecoverableError` handlers and adds `window` `error` and `unhandledrejection` listeners that call `preventDefault()`, none of which writes to the console (React's defaults do);
- inputs and results are never written to the console or any log;
- calculator drafts are saved automatically in versioned, validated browser-local storage;
- the UI states that the scenario is saved on the device and provides a reset that clears it;
- the session as-of date is derived locally and is not restored from saved state;
- sensitive state never appears in a URL, query string, fragment or page title;
- any scenario export is generated locally, and any import is parsed locally. Import doesn't exist in v1. Export makes no network request other than the `export` event of §25.1. It builds each file in the page from the current result, as a `Blob` saved through an object URL that is revoked afterwards, and a file name carries only fixed text, the as-of date and `MODEL_VERSION`. The screens are in `UI_DESIGN.md` §16.

Automated browser tests run against the production build. They must record every request while each calculator loads and while financial inputs change, and assert three things. First, the only request to another origin is an allowed §25.1 event to the analytics endpoint, and it matches the §25.1 wire format. Second, changing an input makes only the worker-script requests above, and exporting a file makes only its `export` event. Third, with analytics off (§25.1, Off), nothing is requested from another origin. They also assert that no entered value appears in a request, the URL or the page title, and that nothing is written to the console. `DEBT_RECYCLING.md` §26.22 states the standalone case.

### 25.1 Usage analytics

Usage analytics counts how the calculators are used: visits, which calculator is opened, which result sections are opened, exports, resets and errors. It never describes a household.

**Sender.** The page's own module in `src/analytics` sends the events. It calls the provider's HTTP endpoint with `fetch`. No provider script runs on the page. The engine and the calculation workers never send events, and never import `src/analytics`.

**Provider.** GoatCounter, site code `ockercalcs`, endpoint `https://ockercalcs.goatcounter.com/count` (roadmap decision D2). It sets no cookies and stores no IP address or user agent. Its sessions setting is on, so repeat views by the same browser count as one visit: it keeps the site, IP address and user agent in memory for up to 8 hours, linked to a random value. The random value is stored only if individual pageviews are collected, and they aren't. It stores data in Finland and Germany. The site's GoatCounter data-collection settings collect the country, which GoatCounter derives from the IP address and stores as a count. They collect no region, browser, system, language or screen-width data, and no individual pageviews. Referrer collection is on, and the app sends at most the referring site's origin (Wire format).

**Events.** Each event is one of the following. Its fields take only the values listed. Adding an event, a field or a value is a change to this section.

| Event | Sent when | Fields |
| --- | --- | --- |
| `page_view` | once when the page loads, and each time the view shown changes, including with the browser's Back and Forward buttons | `page`: the view shown (not `location.pathname`): `home`, `fire`, `debt_recycling`, `about`, `terms`, `privacy`, `changes`. An unknown path shows Home and counts as `home` (`UI_DESIGN.md` §3, Routes) |
| `section_opened` | the user opens one of the sections below. At most once per section per page view; closing a section sends nothing | `section`: see below |
| `export` | the user downloads an export file (`UI_DESIGN.md` §16, §3A), once per click, after the file is made | `calculator`: `fire`, `debt_recycling`; `format`: `csv` (the projection CSV), `summary` (the JSON scenario summary) |
| `reset` | the user confirms a reset. Cancelling sends nothing | `calculator`: `fire`, `debt_recycling` |
| `error` | see **When events are sent** | `code`: see below; `page`, as for `page_view` |

Sections:

- FIRE Planner results: `important_assumptions` (**Important assumptions**), `government_values` (**Government values used**) and `projection_by_year` (**Projection by year**).
- FIRE Planner methodology: `methodology`, when the user follows either methodology link (the Home calculator card's **How the FIRE calculation works**, or **How the calculation works** in the FIRE header). It shows **How the FIRE calculation works** on Home. The header link also changes the view, so it sends a `page_view` of `home` too.
- Debt Recycling results: `details` (**Details**), `loan_split_comparison` (**Compare loan split strategies**, inside **Details**) and `yearly_breakdown` (**Year by year**, inside **Details**). Each counts when it is opened, so opening more than one sends each.

**How the calculators have been checked** sends nothing: it is a part of About, which sends its own `page_view`. Nor do **About the example figures**, **About these estimates**, the Moneysmart link, **Report a problem**, the crash screen's **Clear saved data** or the **Support Ocker Calcs** link (`UI_DESIGN.md` §3, §14A): there is no `donate_opened` event (roadmap D25 as amended). The Terms of use, Privacy and Changes pages send only their `page_view`.

A result section counts only if it is shown for every calculated result. Input sections never send an event. Nor do **Needs attention** and the sequence-risk disclosures, because whether they appear depends on the result.

Error codes:

- `render_failed`: the error boundary replaced the page;
- `calculation_failed`: a calculation worker returned its fixed failure;
- `worker_failed`: a calculation worker couldn't start, or its reply couldn't be read;
- `saved_draft_unreadable`: a saved draft couldn't be restored, including a FIRE draft from before schema v6 (`UI_DESIGN.md` §23);
- `storage_unavailable`: saving a draft failed;
- `reset_not_deleted`: reset couldn't remove the saved draft.

A superseded calculation is not an error.

**Wire format.** Each event is a `POST` with no body to `https://ockercalcs.goatcounter.com/count?p=<name>`. Every event except `page_view` adds `&e=true`. The load's `page_view` adds `&r=<origin>` when `document.referrer` is from another origin. `<origin>` is only that URL's `origin` (scheme, host and port, with no path, query or fragment), encoded with `encodeURIComponent`. No other event carries `r`, and a referrer from this site's own origin is never sent. `<name>` is fixed:

| Event | `<name>` |
| --- | --- |
| `page_view` | `/`, `/fire`, `/debt-recycling`, `/about`, `/terms`, `/privacy`, `/changes` |
| `section_opened` | `fire-section-important-assumptions`, `fire-section-government-values`, `fire-section-projection-by-year`, `fire-section-methodology`, `dr-section-details`, `dr-section-loan-split-comparison`, `dr-section-yearly-breakdown` |
| `reset` | `fire-reset`, `dr-reset` |
| `export` | `fire-export-csv`, `fire-export-summary`, `dr-export-csv`, `dr-export-summary` |
| `error` | `error-<code>-<page>`: the code in kebab case, and the page as `home`, `fire`, `dr`, `about`, `terms`, `privacy` or `changes`. For example, `error-calculation-failed-fire` |

Names use only `a`–`z`, `0`–`9`, `-` and the leading `/` of a page path, so they need no encoding. The query has no other parameter: no title, screen size or page query. The request uses `mode: 'no-cors'`, `credentials: 'omit'`, `referrerPolicy: 'no-referrer'` and `keepalive: true`. The response is opaque and is ignored. The browser's IP address and user agent necessarily reach the provider, which uses them only as described under **Provider**.

**Never sent.** None of these is ever sent:

- an input value or a result, or a date from a result;
- which schema version a saved draft had;
- a range or band of values;
- a household or strategy choice, such as single or couple, home situation, debt recycling on or off, ownership, or loan-split strategy;
- a warning code or an engine error message;
- the page title, any part of the referrer other than its origin, the full URL, the screen size or the language;
- any identifier.

**No identifiers.** The app sets no cookie. It stores no identifier in `localStorage` or `sessionStorage` and sends none. It doesn't fingerprint the browser. The only linking is the provider's, in memory for up to 8 hours, as described under **Provider**.

**When events are sent.** Events are sent only when the user navigates or uses a feature. Editing an input never sends an event, and nor does a calculation finishing.

- The load's `page_view` is sent once, after the usage-counts choice is read and before any other event. It comes from code that runs once per page load, so a repeated React effect in development doesn't send it twice.
- `saved_draft_unreadable` is sent straight after the first `page_view` of that calculator in the load, with that calculator's page. `reset_not_deleted` is sent at reset.
- An error that follows an edit or a calculation is held in memory: `calculation_failed`, `worker_failed`, `storage_unavailable` and `render_failed`. A held error keeps the page where it occurred. `render_failed` takes its page from the URL path (`/fire`, `/debt-recycling`, `/about`, `/terms`, `/privacy`, `/changes`, otherwise `home`), because the error boundary is outside the app's views. It is sent just before the next `page_view`, or when the page is hidden (`pagehide`, or `visibilitychange` to hidden). This is done by code outside the React tree, so it still works after the error boundary has replaced the page. After each send, holding starts again.
- Errors are held only while analytics is on. Held errors are never stored.
- Each `error` name is sent at most once per page load.

**Off.** Analytics sends nothing when any of these holds:

- the browser sends Global Privacy Control (`navigator.globalPrivacyControl === true`);
- the browser sends Do Not Track (`navigator.doNotTrack === '1'`);
- the user has turned usage counts off with the switch on the Privacy page (`UI_DESIGN.md` §23, Usage counts);
- the page is served by the development server (`import.meta.env.DEV`);
- `location.origin` is not exactly `https://ockercalcs.pages.dev`. Cloudflare Pages preview deployments, `vite preview` and any other copy of the site therefore send nothing. This supersedes roadmap D23's "`vite preview` builds send real events". The production-build tests that check sending load the build at `https://ockercalcs.pages.dev` by answering every request to that origin from the built files through Playwright routing, so the shipped origin check runs unchanged; one test at the `vite preview` origin checks that nothing is sent there.

Turning usage counts off takes effect at once, and any held errors are discarded. Turning them back on sends nothing until the next event; the current view's `page_view` isn't repeated.

**Failures.** A failed or blocked request is ignored. There is no retry, nothing is queued in storage, and nothing is written to the console.

**Tests.** Unit tests cover:

- the exact request URL and options for every event and value;
- each **Off** condition;
- the error hold and the once-per-name rule;
- a failed request being silent.

A source scan checks three things. Only `src/analytics/transport.ts` calls `fetch`. Only `src/analytics/consent.ts` reads or writes `fire-calculator:analytics`, using the guarded storage helpers. No engine or worker file imports `src/analytics`.

The production-build network test (§25) checks:

- the event sequence in both calculators, and that every request matches the wire format;
- that no event is sent while inputs change;
- that nothing is requested from another origin with Global Privacy Control, with Do Not Track, or with usage counts turned off.

---

## 26. User-facing interpretation

User-facing wording describes household results, not engine internals. This section is the home of the user-facing names; the glossary (§30) maps each engine term to its name, and `UI_DESIGN.md` defines where each appears.

The UI uses these names:

- **Estimated retirement date** for `fireDate`, the actual retirement date after any selected extra work;
- **Financially independent from** for `financialIndependenceDate` when it is earlier than `fireDate`;
- **Retirement plan ready from** for `strategyReadyDate` when it is later than `financialIndependenceDate`;
- **Investments needed to retire today** for `fireNumberTodayReal`;
- **Investments needed when you retire** for the accessible capital requirement at `fireDate`, with **Total investments needed at retirement** as its total row;
- **To cover living costs until super is available**;
- **To cover mortgage costs until super is available**;
- **Extra capital needed after super access** for a positive later-retirement funding gap;
- **Retirement funding after super becomes available — Estimated surplus** for a negative later-retirement funding gap;
- **Estimated tax benefit from deductible interest** for `estimatedDebtRecyclingTaxBenefitToFireReal`;
- **Maximum extra contribution included** for current-year full-financial-year concessional headroom;
- **Cash currently in offset** and **Emergency cash kept aside** for the mortgage offset inputs;
- **Highest estimate** for the marker on the highest of the three standalone Debt Recycling strategy estimates (`DEBT_RECYCLING.md` §18).

Internal identifiers, warning codes and rule-continuation enum values must not be the primary text of normal user copy.

User-facing wording describes estimates, not advice. It must not use:

- "you should" or other instructions to act, such as "You should retire on...";
- "recommended", as in "Recommended contribution";
- "guaranteed";
- "safe" without explaining the deterministic assumptions;
- "best", "optimal" or "winner", including for the highest Debt Recycling estimate;
- "you can afford" or "on track";
- any claim of ASIC approval, legal compliance or reliance on a relief instrument.

It must not suggest an action drawn from a result, such as "Contribute $5,000 more to retire earlier", "Switch to debt recycling" or "Pay off your mortgage first", and there is no goal-seeking that proposes a contribution, product, loan or strategy. Results stay numerical estimates and descriptions of them.

One exception is required by ASIC's calculator instruments (2026/41 s8(1)(e)(v); 2022/603 s7(1)(f)(v)): the reliance statement (`UI_DESIGN.md` §14A) contains the sentence "Before making a financial decision, consider getting advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent." It may appear only as part of that statement, which About repeats in the same form and the Terms of use page's **Estimates, not advice** section repeats in its own words (`UI_DESIGN.md` §3). The plain **Choosing a financial adviser (Moneysmart)** link next to the statement and on About is also allowed (RG 276.98; self-assessment requirement 22). No other wording suggests getting advice or acting on a result.

Sequence-risk results use plain deterministic stress-test language such as **Expected returns**, **Early downturn**, **Market crash**, **Extended downturn**, **Pass**, **Runs short at age …**, and **Below ending-balance target**.

Do not show a scenario pass fraction, probability, confidence score or probability-like risk grade. A stress failure does not move the estimated retirement date. The selected retirement cash reserve can already have delayed the retirement date through strategy readiness before stress scenarios run.

### Product explanation

The UI must give this high-level explanation without describing implementation mechanics:

> **How the calculator works**
>
> The calculator projects your household month by month using the income, spending, investments, super, mortgage and assumptions you enter. It tracks the period before each person can access super, then continues through retirement to the plan-through age and ending balance you choose.
>
> For each possible retirement month, it runs the retirement plan forward and checks whether accessible investments can cover every required month through the planning horizon, including Australian tax and Age Pension rules where relevant. The result comes from that projection, with no fixed safe-withdrawal-rate or 25× expenses shortcut.
>
> Results are estimates and will change with the assumptions you use.

The UI does not expose PV functions, candidate search, solver mechanics, rule repositories or Worker architecture to explain the model.

### Capital-result timing

The interface must make the timing distinction explicit:

```text
Investments needed to retire today
= total accessible investment capital required for immediate retirement now

Investments needed when you retire
= total accessible investment capital required at the modelled actual retirement date
```

Neither value is a current shortfall.

The retirement-date result has one authoritative simulation-solved total and a reconciled analytical decomposition (§18):

```text
preSuperLivingCapitalAtFireReal               A
preSuperMortgageCapitalAtFireReal             B
positivePostSuperGapCapitalAtFireReal         C
simulationAdjustmentReal                      D
                                             ---
totalRequiredAccessibleCapitalAtFireReal     A+B+C+D
```

`A+B+C` is the analytical estimate. `D` is the signed reconciliation to the authoritative full-simulation capital requirement and is positive or negative. The main breakdown never shows `D` as its own row and never presents the analytical subtotal as a competing FIRE number: **To cover living costs until super is available** shows `A + D`, so the displayed rows add to the authoritative total (`UI_DESIGN.md` §15 defines the rows and their rounding). The analytical parts and `D` are kept for diagnostics and the scenario summary, and aren't shown (**How this total adds up** was removed in M8, roadmap D33).

The Emergency fund is shown separately as **Emergency cash kept aside**. It is not part of `totalRequiredAccessibleCapitalAtFireReal`.

When `postSuperFundingGapAtFirstAccessReal` is negative, the UI shows its absolute value as the **Estimated surplus** under **Retirement funding after super becomes available**, worded so that it does not replace the accessible investment bridge needed before super becomes available (`UI_DESIGN.md` §15).

### Concessional headroom

The UI shows each person's current-year concessional-cap headroom as **Maximum extra contribution included**. §9.3 defines the amount and the validation of an entered contribution above it; `UI_DESIGN.md` §10A defines where it appears.

### Results assumptions and limitations

Results must make material assumptions and limitations available without presenting all of them as errors. They use three user-facing levels, which `UI_DESIGN.md` §14A defines:

1. **Needs attention** — input or calculation states requiring action;
2. **Important assumptions** — applicable assumptions and exclusions;
3. **Government values used** — provenance and continuation methodology.

The UI validates an entered current-year voluntary contribution against the maximum included amount (§9.3). It must not show a future cap-breach warning because projected salary, bonus, employer super or indexed rule values change in later years.

Raw model warning codes remain internal identifiers.

Where relevant, the results must make these available:

- inflation and after-fee-before-tax investment return assumptions, including income/capital-growth split and franking-credit assumption,
- ordinary/direct and, where enabled, debt-recycled non-super ownership choices for couples and the investment-tax methodology, including progressive ordinary investment tax in the normal retirement projection and the balance-independent working/PV approximation,
- future-CGT approximation, including that gains already embedded in the opening balance are taxed only through the optional opening-gain estimate (§7.9.4A), and the loss of actual CGT deferral benefit,
- plan-through age and youngest-person policy,
- target ending balance,
- the base deterministic-return assumption and separate SOR stress methodology, including the convention that stressed SOR paths retain effective tax-adjusted return overrides rather than receiving the normal progressive retirement ordinary-tax settlement,
- the selected retirement cash reserve, its no-pre-retirement-cash-drag treatment, underwater recovery trigger and no-replenishment rule,
- tax-rule scope including LITO, WATO and ordinary Medicare,
- the single-deductions-input simplification,
- the partial first-retirement-financial-year convention, which models only investment income/franking generated after the retirement date and does not reconstruct earlier salary/YTD tax,
- Age Pension inclusion and residence assumption,
- Division 296 warning-only treatment,
- statutory minimum account-based pension drawdowns not modelled, which can require withdrawals above modelled spending (§15.4),
- future Age Pension rate approximation,
- government-rule projection proxies,
- current offset, Emergency cash kept aside, mortgage strategy, current deductible debt where applicable, the assumption that debt recycling uses separate investment-purpose splits, and that the offset reduces interest on private debt first and on deductible debt only once private debt is fully offset (§5.5, §12.1),
- each person's expected super-access date,
- each person's projected super balance at access.

Forecast values are displayed in as-of-date today's dollars. Display rounding follows §4.8: headline projected amounts to 3 significant figures and detailed amounts to the nearest $100. The exceptions show whole dollars or cents: the FIRE **Projection by year** summary and the Debt Recycling **Year by year** reconciliation tables show whole dollars, and the CSV exports, which a user checks by adding up, show cents (`UI_DESIGN.md` §16, §3A). Rounding never changes the underlying calculation.

The regulatory position is in §2.7. Debt Recycling is designed to meet Instrument 2026/41 s8; FIRE does not claim relief under Instrument 2022/603 but follows its disclosure conditions and RG 276's good practice: clear purpose, explained assumptions, today's-dollar values, material limitations, product-neutral outputs, a dated rule refresh and no false precision. Nothing in either calculator's wording, the Terms or the README claims ASIC approval, legal compliance or reliance on any instrument.

Normal browser printing must remain usable. So that a result can be reproduced (§18.1), Results offer a local export of the projection and a scenario summary, each showing `MODEL_VERSION` and the as-of date (`UI_DESIGN.md` §16). There is no compliance-retention store, and user financial data is never stored server-side (§25).

The FIRE header links to the explanation above (**How the calculation works**), and both calculators' Results link to **How the calculators have been checked** (`UI_DESIGN.md` §3), a plain summary of `docs/CONFIDENCE.md` that says which parts are checked against official material and which only for internal consistency.

## 27. Current rule snapshot used to bootstrap implementation

This section is the one place the specs list current government values; other
sections define the rules and point here for the numbers. It summarises the
versioned rule files, which are the executable source of truth together with
their tests. Official enacted or updated values always take precedence over
this snapshot. With the schedules it points to (§7.3 for the 2026–27 rates,
§7.4 for the LITO taper), it lists every rule-file value, including the
thresholds and increments that other sections only name.

### Australian resident income tax

§7.3 gives the 2026–27 schedule and the 2027–28 change, and how the final
enacted schedule is continued.

### Employment-tax items

- LITO: maximum **$700**, with statutory taper structure in §7.4,
- standard work-expense deduction: up to **$1,000** from 2026–27,
- WATO: up to **$250** from 2027–28,
- ordinary Medicare levy: **2%** subject to the applicable low-income
  reduction/exemption rules,
- Medicare low-income thresholds use explicit dated income-year rules and are
  then held/warned rather than automatically CPI-projected. The rule file holds
  the 2025–26 thresholds, which the Act applies from 2025–26 until new ones are
  published: individual threshold **$28,011**, individual phase-in limit
  **$35,013** (reference only, §7.6), family threshold **$47,238**, phase-in rate **10%**.

2027–28 resident schedule (from §7.3), with the base tax at each threshold:
$0–$18,200 nil; $18,201–$45,000 14% (base $0); $45,001–$135,000 30% (base
$3,752); $135,001–$190,000 37% (base $30,752); over $190,000 45% (base $51,102).

### Super — 2026–27

- SG: 12%,
- general concessional contributions cap: $32,500,
- maximum contribution base: $270,830 annual qualifying earnings,
- Division 293 threshold: $250,000,
- general transfer balance cap: $2.1 million,
- contributions tax: 15%; Division 293 tax rate: 15%,
- accumulation-phase earnings tax: 15%; accumulation capital-gains drag rate: 10% (15% on two-thirds of the gain, §7.9.8),
- Division 296 large-balance threshold: $3 million,
- preservation age: 60 for people born after 30 June 1964 (55 to 59 for the
  earlier cohorts in the rule file); unrestricted-access age: 65.

Indexation increments held with the continuation rules: concessional cap
rounded down to $2,500; maximum contribution base rounded down to $10;
transfer balance cap rounded down to $100,000; Division 296 threshold rounded
down to $150,000.

Future treatment: §9.5 (and §4.7 for the projection proxies).

### Capital gains — individual investment approximation

The enacted reform applying from 1 July 2027:

- replaces the individual/trust 50% CGT discount with cost-base indexation for the post-1 July 2027 gain component,
- applies a minimum 30% income-tax rate to relevant real capital gains,
- applies prospectively to gains accruing from 1 July 2027.

For modelling simplicity, v1 uses that **future CGT methodology for all capital growth generated by the projection**, including projected gains before 1 July 2027. This is an explicit prospective modelling assumption rather than a representation of the legal treatment of gains accruing before commencement. The model therefore has no transitional 50%-discount calculation.

v1 models future CGT as the simplified return drag in §7.9 rather than tax-lot accounting. Gains already embedded in the opening non-super balance are taxed only through the optional opening-gain approximation (§7.9.4A).

### Division 296

Division 296 applies from 2026–27. §9.6 defines the warning-only treatment.

### Age Pension — current on 20 September 2026

- Age Pension age: 67,
- deeming: 1.75% / 3.75% (1.25% / 3.25% before 20 September 2026),
- single deeming threshold: $66,800,
- pension-couple combined deeming threshold: $110,600,
- standard income free area: $226/fortnight single; $396/fortnight couple combined,
- income taper: $0.50 per $1 over the free area single; $0.25 per $1 of combined income for each age-eligible partner in a couple,
- maximum normal pension from 20 September 2026: $1,237.70/fortnight single; $933.00/fortnight for each person in a couple ($1,866.00 combined). From 20 March to 19 September 2026: $1,200.90 single, $905.20 each in a couple,
- full-pension assets threshold, homeowner: $333,000 single; $499,000 couple combined,
- full-pension assets threshold, non-homeowner: $600,000 single; $766,000 couple combined,
- assets taper: $3.00/fortnight per $1,000 over the threshold single; $1.50/fortnight per $1,000 of combined assets for each age-eligible partner in a couple.

Indexation increments (Social Security Act 1991 s1191, rounded to the nearest multiple under s1194, halfway rounds up): deeming thresholds $200 (items 35–36); income free areas $52 a year, which is $2 a fortnight (item 14); assets thresholds $250 (items 18–20). The maximum rate is projected unrounded (§16.10).

How these values are applied is defined in §16, and how they are projected after this rule version in §16.10.

### Sequence-of-returns methodology constants

```text
Early downturn       -10%, 0%
Market crash         -40%
Extended downturn    -13%, -17%, -20%
CAGR matching        normal derived 120-month compound factor by return environment
After year 10        normal derived return schedule resumes
Reserve trigger      non-super reference market index < 1.0 until first recovery
Recovery threshold   reference market index >= 1.0
Reserve replenished  no
Emergency fund use   never
```

These are product methodology constants rather than government rule values.

## 28. Authoritative sources

Each rule-file value must cite the exact source used, with its effective date (§2.3). The list below is the set of sources the specs rely on. The product-default, ASIC and Department of Social Services entries support the specs' reasoning and are not rule-file sources.

### Australian Taxation Office

- Resident tax rates:
  https://www.ato.gov.au/tax-rates-and-codes/tax-rates-australian-residents
- Working Australians Tax Offset:
  https://www.ato.gov.au/about-ato/new-legislation/in-detail/individuals/working-australians-tax-offset
- Standard deduction for work-related expenses:
  https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/deductions-you-can-claim/work-related-deductions/standard-deduction-for-work-related-expenses
- LITO:
  https://www.ato.gov.au/individuals-and-families/income-deductions-offsets-and-records/tax-offsets/low-income-tax-offset
- Medicare levy reduction:
  https://www.ato.gov.au/individuals-and-families/medicare-and-private-health-insurance/medicare-levy/medicare-levy-reduction
- Concessional contributions cap:
  https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/concessional-contributions-cap
- Division 293:
  https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-293-tax-on-concessional-contributions-by-high-income-earners
- Division 296 tax on large super balances:
  https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/growing-and-keeping-track-of-your-super/caps-limits-and-tax-on-super-contributions/division-296-tax/division-296-tax-on-large-super-balances
- Super guarantee / maximum contribution base:
  https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/super-guarantee
- Transfer balance cap:
  https://www.ato.gov.au/tax-rates-and-codes/key-superannuation-rates-and-thresholds/transfer-balance-cap
- Super withdrawal / preservation age:
  https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/super/withdrawing-and-using-your-super/super-withdrawal-options
- Complying-fund tax rate (accumulation earnings tax and capital-gains drag):
  https://www.ato.gov.au/individuals-and-families/super-for-individuals-and-families/self-managed-super-funds-smsf/smsf-administration-and-reporting/how-smsfs-are-taxed

### Federal Register of Legislation

- Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — CGT indexation/minimum-tax framework, WATO (Schedule 3) and the standard work-expense deduction (Schedule 4); the rule files cite the Act for WATO and the standard deduction, and the ATO pages above explain them:
  https://www.legislation.gov.au/C2026A00049/latest
- Income Tax Rates Amendment (Tax Reform No. 1) Act 2026 — minimum 30% CGT rate:
  https://www.legislation.gov.au/C2026A00050/latest
- Treasury Laws Amendment (More Cost of Living Relief) Act 2025 — 14% rate from 2027–28:
  https://www.legislation.gov.au/C2025A00028/latest
- Treasury Laws Amendment (Delivering an Efficient and Trusted Tax System) Act 2026, Schedule 5 — Medicare levy low-income thresholds:
  https://www.legislation.gov.au/C2026A00058/latest
- Treasury Laws Amendment (Building a Stronger and Fairer Super System) Act 2026 — Division 296 threshold and indexation:
  https://www.legislation.gov.au/C2026A00008/latest
- Social Security Act 1991 — CPI indexation table and rounding (ss 1191–1194), single non-homeowner assets value limit (s1203):
  https://www.legislation.gov.au/C2004A04121/latest

The CGT method (cost-base indexation with the minimum rate, §7.9, §27) is a modelling method drawn from C2026A00049 and C2026A00050, not a rule value; only the minimum rate is held in a rule file.

### Product-default reference

Sources for the editable default returns only (§6; roadmap D32 (2), D33 (4)). Neither is named in the UI.

- Vanguard Investments Australia — 2026 Vanguard Index Chart (data: Andex Charts Pty Ltd, June 2026), "Financial year total returns (%) for the major asset classes", 1997 to 2026, Australian shares and international shares (unhedged) used; Australian shares 9.0% a year and international shares 8.6% a year over 1 July 1996 to 30 June 2026. Checked 1 December 2026:
  https://fund-docs.vanguard.com/AU-Vanguard_Index_Chart_Brochure.pdf
- Reserve Bank of Australia — Table G1 Consumer Price Inflation, series GCPIAG (published 29 October 2026): 46.31 at June 1996, 102.31 at June 2026. Checked 1 December 2026:
  https://www.rba.gov.au/statistics/tables/csv/g1-data.csv

### Australian Securities and Investments Commission

- RG 276 Superannuation forecasts: Calculators and retirement estimates (presentation/design benchmark; not a statement of application compliance):
  https://www.asic.gov.au/regulatory-resources/find-a-document/regulatory-guides/rg-276-superannuation-forecasts-calculators-and-retirement-estimates/
- ASIC Corporations (Superannuation Calculators and Retirement Estimates)
  Instrument 2022/603 (FIRE does not claim relief under it, §2.7; scheduled repeal 1 July 2027):
  https://www.legislation.gov.au/F2022L00895/latest
- ASIC Corporations (Generic Calculators) Instrument 2026/41 (Debt Recycling is designed to meet s8, §2.7; scheduled repeal 1 April 2031):
  https://www.legislation.gov.au/F2026L00271/latest
- Moneysmart, Choosing a financial adviser (the referral link in `UI_DESIGN.md` §14A):
  https://moneysmart.gov.au/financial-advice/choosing-a-financial-adviser

### Department of Social Services

- Social Security Guide — liquid assets (includes mortgage offset accounts):
  https://guides.dss.gov.au/social-security-guide/1/1/l/50
- Social Security Guide — deeming of financial investments (includes home-loan offset accounts):
  https://guides.dss.gov.au/social-security-guide/4/4/2

### Services Australia

- Age Pension eligibility:
  https://www.servicesaustralia.gov.au/who-can-get-age-pension
- Age Pension rates:
  https://www.servicesaustralia.gov.au/how-much-age-pension-you-can-get
- Income test:
  https://www.servicesaustralia.gov.au/income-test-for-age-pension
- Assets test:
  https://www.servicesaustralia.gov.au/assets-test-for-age-pension
- Deeming:
  https://www.servicesaustralia.gov.au/deeming

---

## 29. Definition of a working v1 engine

The calculation-engine milestone is complete when:

1. a valid `FireInputs` object can be passed to `calculateFirePlan`,
2. the engine begins on the defined projection start month and applies one deterministic month event order,
3. all internal projection cash flows/balances use nominal dollars and user-facing forecast outputs are explicitly converted to as-of real dollars, except the labelled future-dollar table basis and the CSV exports (§4.4),
4. annual salary, bonus, deductions, tax, super contributions, Division 293, and concessional-cap headroom use the documented full-financial-year scenario conventions,
5. investment returns are supplied after fees and before investment tax; negative normal returns never fabricate negative ordinary distributions or franking,
6. working accumulation retains the balance-independent person-specific investment-tax return approximation while non-super balances are stored by person,
7. the normal retirement simulation progressively settles actual modelled ordinary non-super investment income/franking by person and financial year, while future CGT remains a separate continuous drag approximation,
8. the first partial retirement financial year starts with zero modelled retirement YTD state and includes only post-retirement investment income/franking,
9. the engine runs and stores the working accumulation path once through the date the youngest household member reaches `targetAge`,
10. mortgage projection, offset, Emergency cash and other approved debt rules retain their documented semantics,
11. every candidate retirement month is examined sequentially without coarse, annual-grid, event-boundary or binary-search skipping,
12. no candidate is rejected without a full simulation; the optimistic pre-super estimate is not used by the search (§14.2, §14.9),
13. every candidate is tested by the full normal progressive-tax retirement simulation from its actual candidate opening state,
14. the earliest passing candidate is `financialIndependenceDate`, or `null` if none passes before the horizon,
15. person-specific super access, retirement-phase commencement, Age Pension, mortgage obligations, withdrawal order and target ending balance are included in that authoritative candidate simulation,
16. the analytical pre-super living, pre-super mortgage and signed post-super gap calculations remain independently tested explanatory estimates,
17. the analytical signed-gap solver remains monotonic/deterministic within its own balance-independent model,
18. after a selected reporting date is known, a separate candidate-start solver finds the authoritative minimum opening accessible non-super capital using the same full retirement simulation,
19. the authoritative minimum-capital solver is protected by monotonicity/property tests across tax, Medicare, pension, ownership, withdrawal, access, mortgage and target boundaries,
20. `simulationAdjustmentReal` reconciles the analytical component subtotal to the one authoritative headline capital requirement,
21. `fireNumberTodayReal` is solved using the same authoritative immediate-retirement feasibility method rather than deflating a future result,
22. a deterministic rerun of the returned core FI candidate passes; analytical-versus-authoritative capital differences are not treated as a mismatch error,
23. reserve-aware `strategyReadyDate` and final `fireDate` use the same authoritative normal retirement simulation after splitting the full reserve,
24. extra-work months remain measured from core FI and are not double-counted after strategy readiness,
25. the ordinary/base retirement projection keeps the reserve outside normal investment returns and ordinary withdrawals,
26. the `expected` SOR result uses the authoritative normal progressive-tax retirement path,
27. the three stressed SOR paths retain the existing effective-return tax contract and do not receive additional progressive ordinary investment tax,
28. stressed SOR paths preserve their analytical 120-month compound benchmark and run only after a valid final `fireDate`,
29. super accumulation, retirement-phase super, Age Pension and continuous future-CGT treatments retain their separately documented scope,
30. numerical solvers and financial comparisons use unrounded values; display rounding is isolated from model logic,
31. person-attributed non-super balances always reconcile exactly to the household total within numeric tolerance,
32. retirement non-super withdrawals remain pro rata by attributed balance, apart from the investment-tax sale exception in §5.3, and do not optimise tax by owner,
33. generic progressive FY tax-settlement infrastructure is independently tested and does not couple FIRE to the standalone Debt Recycling feature,
34. production candidate search matches an exhaustive full-simulation reference search on applicable golden/property scenarios,
35. all golden scenarios pass after only deliberately approved model changes are rebaselined,
36. performance tests cover worst-case sequential full-simulation searches and capital-solver iterations,
37. no React/browser API is required to execute the model,
38. no network access is required,
39. current rule modules identify authoritative sources and effective dates,
40. known exclusions and transition approximations generate the appropriate assumptions/warnings,
41. results are reproducible and deterministic.

Scenario management, stochastic or Monte Carlo return paths, a before-tax SOR redesign and other features that would change these semantics are outside v1.

Additional v1 hardening conditions:

- government-rule continuation uses per-parameter enacted schedules,
  statutory indexation or nominal holding rather than freezing entire rule
  families,
- CPI-linked pension/TBC thresholds use the explicit inflation proxy with
  statutory timing/rounding,
- AWOTE-linked super caps use the national wage proxy and statutory
  timing/rounding,
- maximum Age Pension rate uses the documented combined-rate CPI approximation,
- Division 296 affected scenarios produce a warning rather than a fabricated tax
  calculation,
- `warnings`, rule provenance and material assumptions are actually surfaced by
  the UI,
- an invalid hydrated draft can never display an unrelated fallback calculation
  as `Model current`,
- production and exhaustive/reference FIRE search use equivalent complete
  candidate state, including mortgage excess offset,
- browser-level regression coverage protects hydration, warning visibility,
  results hierarchy and both mortgage strategies.


---

## 30. Glossary

This section defines each engine term once. Other sections use the term and link here, rather than redefining it. The user-facing name is the wording the UI uses, from §26 and `UI_DESIGN.md`; a dash means the term is not shown to users. "Defined in" points to the section that holds the full rule, and that section wins if a row disagrees with it. Rows follow the order of the defining sections: FIRE terms first, then standalone Debt Recycling terms, then tests and the browser.

| Term | Meaning | User-facing name (§26) | Defined in |
| --- | --- | --- | --- |
| `asOfDate` | The date the inputs describe. Today's dollars are dollars at this date. Projection activity starts on the first day of the following month when it is not the first of a month. | — (set from the device's date; not shown as an input) | §4.1, §5 |
| `projectionEndDate` | First day of the month in which the youngest person reaches `targetAge`. That month is the last projected month. | Plan-through age (the age, not the date) | §6 |
| `projectionStartDate` | The first projected month: `asOfDate` when it is the first of a month, otherwise the first day of the following month. | — | §4.1 |
| Nominal | Dollars at the date of the cash flow. Every internal balance and cash flow is nominal. | Future dollars, only where a value is labelled as such | §2.5, §4.4 |
| Real | Nominal dollars converted to dollars at `asOfDate` using the inflation assumption. Headline results are real. | Today's dollars | §2.5, §4.4 |
| `financialIndependenceDate` | Earliest candidate month whose normal retirement simulation passes, ignoring the retirement cash reserve and extra work. Reaching it is core financial independence (core FI). | Financially independent from | §14.11 |
| `strategyReadyDate` | Earliest month at or after `financialIndependenceDate` in which the full retirement cash reserve can be split out and the remaining plan still passes. Equals `financialIndependenceDate` when no reserve is selected. | Retirement plan ready from | §14.11 |
| `fireDate` | The first retired month: the earliest reserve-aware feasible month at or after both `strategyReadyDate` and `financialIndependenceDate + additionalWorkAfterFireMonths`. | Estimated retirement date | §14.11 |
| Additional work after FIRE | `additionalWorkAfterFireMonths`: the minimum whole months worked after `financialIndependenceDate`; 0 means none. | Extra time | §6, §14.11 |
| Ending-balance target | `targetEndingBalanceReal`: ending investable assets the plan must leave at `projectionEndDate`, in today's dollars: non-super, super in every phase and any remaining retirement cash reserve. Excludes the Emergency fund. | Amount to leave at the end | §6 |
| Homeownership | `homeownership`: the household's Age Pension homeowner status, set by Your home. A `nonHomeowner` household has no mortgage. | Your home (Renting; Own with a mortgage; Own outright) | §5.1, §16.7 |
| Retirement spending multiplier | `retirementMultiplier`: scales an expense in retired months only; 0.8 means 20% lower. Defaults to 1.0. | Spending in retirement (% of current) | §5.4 |
| Mortgage offset | Cash in an offset account linked to a mortgage. It reduces the interest charged, against private debt first, and earns no investment return. `currentOffsetBalance` is the opening amount, including the Emergency fund. | Cash currently in offset | §5.5, §12.1, §12.2 |
| Emergency fund | `minimumRingfencedOffsetBalance`: offset cash kept aside while a mortgage exists. Never spent on ordinary retirement costs, never used for the retirement-date payoff, never recycled and never counted as accessible capital. | Emergency cash kept aside | §5.5, §12.2 |
| Current excess offset | `currentOffsetBalance - minimumRingfencedOffsetBalance` at `asOfDate`. The working-period strategy decides whether it stays in offset, is recycled or is invested. | — | §5.5, §12.2 |
| Prioritise offset | `prioritiseOffsetDuringAccumulation`: the working-period strategy that adds working surplus to the offset up to useful offset capacity before investing. If any mortgage uses it, no mortgage uses debt recycling. | Prioritise offset | §5.5, §13.4 |
| Mortgage strategy at retirement | `mortgageAtRetirement`: `continue_repayments` keeps scheduled repayments in retirement; `pay_off` repays the mortgage at the opening of `fireDate` from offset cash above the Emergency fund, then from assets accessible at that instant. It never sets the working-period strategy. | Continue repayments; Pay off | §5.5, §12.3 |
| Retirement cash reserve | Months of modelled retirement spending split from accessible non-super into cash at `fireDate`, kept outside ordinary returns and withdrawals, and used only on stressed paths while the market is below its starting level. Not replenished. | Retirement cash reserve | §6.2 |
| Sequence-of-returns (SOR) scenarios | Four deterministic return paths run from `fireDate`: `expected` and three stylised stress paths. They test the plan and never move `fireDate`. | Sequence risk | §6.1 |
| Reference market index | SOR: a synthetic index that starts at 1.0 at retirement and follows the scenario's non-super return path. Reserve protection is active while it is below 1.0 before first recovery. | — | §6.2.5 |
| Ordinary/direct non-super | Non-super investments not funded by recycled borrowing: the opening ordinary pool and every later non-borrowed addition. Owned by the current split and then the future-additions owner. | Direct investments; Investments outside super (with debt-recycled) | §5.3 |
| Future-additions owner | `nonSuper.futureAdditionsOwnershipShareByPerson`: Person A, Person B or Joint 50/50, the owner of every ordinary/direct non-super addition after model start, including retirement surplus and extra trial capital. The current split covers only the opening pool. | Owner of future investments outside super | §5.3 |
| Opening embedded gain | `currentUnrealisedCapitalGain`: an optional household estimate of capital gain already in the opening non-super balance, taxed when those holdings are sold. Blank means 0. | Current unrealised capital gain | §5.3, §7.9.4A |
| Debt-recycled non-super | Non-super investments linked to deductible (recycled) debt, held in their own sub-ledger with their own owner. Included in `nonSuper.balance`. | Debt-recycled investments | §5.3, §5.5, §13.5 |
| Accessible capital | Assets the household can spend at a given month: non-super investments, plus each person's super once that person meets a condition of release. Excludes the Emergency fund, offset cash and inaccessible super. | Investments needed when you retire (for the requirement at `fireDate`); Investments needed to retire today (for `fireNumberTodayReal`) | §12.5, §14.1, §14.8 |
| Effective return | The after-fee, before-tax return input less the modelled investment tax for one tax environment: person-specific non-super, super accumulation, or retirement-phase super. | — | §6, §7.9 |
| Income share and franking | `incomeReturnShare`: the part of the return paid as income, the rest being capital growth. `frankingCreditRate`: franking credits as a share of that income. One composition is shared by non-super and super. | Income share of investment return; Franking credits relative to distributions | §6, §7.9.1 |
| LITO and WATO | The Low Income Tax Offset and the Working Australians Tax Offset, applied to individual income tax on employment income. | — | §7.4, §7.5 |
| Medicare levy and MLS | The Medicare levy is modelled per person with the low-income reduction. The Medicare Levy Surcharge (MLS) is not modelled, and every result carries `MLS_NOT_MODELLED`. | — | §7.6, §7.7 |
| Progressive YTD settlement | Monthly tax taken as the change in year-to-date (YTD) progressive tax since the previous modelled month of the same financial year, reset each 1 July. FIRE uses it for investment tax in normal retirement; the standalone calculator for investment income and deductible interest. | — | §7.9.6, `DEBT_RECYCLING.md` §15.3A |
| Super guarantee (SG) | Employer super at the legislated rate on salary, and on bonus where the person's input says so, up to the maximum contribution base. | Employer super rate, if different (an override of the SG rate) | §9.1 |
| Concessional-cap headroom | `maximumModelledExtraConcessionalContribution`: the general concessional cap less expected employer super for the current full financial year. `additionalConcessionalContributionHeadroom` is what remains after the entered salary sacrifice. | Maximum extra contribution included | §9.3 |
| Division 293 | Additional tax on concessional contributions for a person whose Division 293 income is above the threshold. | — | §9.4 |
| Division 296 | Additional tax on super earnings for large balances. Not calculated: `DIV296_NOT_MODELLED` appears when a person's projected super reaches the threshold. | — | §9.6 |
| Preservation age | The age from which a person's super can be released on retirement, set from date of birth. | — | §10.1 |
| Condition of release | The model's assumption that retiring at or after preservation age, or reaching 65, releases that person's super. | Expected super access (the resulting date) | §10.2, §10.3 |
| Transfer balance cap | The limit on super a person can move into tax-free retirement phase. Super above it stays in accumulation phase. | — | §11 |
| Private debt | Non-deductible debt (NDD): the part of a mortgage's principal that is not debt-recycled; its interest is not deductible. Offset applies to it first. Without debt recycling, all principal is private debt. | — | §5.5, §12.1 |
| Deductible debt | Deductible debt (DD): the part of a mortgage's principal created by debt recycling, whose interest the model treats as an investment deduction for the debt-recycling owner. A component of the principal, never an extra loan. | Current deductible debt (the opening amount) | §5.5, §12.1, §7.10 |
| Useful offset capacity | The offset that can still reduce interest: up to `max(Emergency fund, principal)` in total. Retained excess offset above it is released to non-super. | — | §12.2 |
| Continuous recycling | FIRE's debt-recycling rule: each working-period addition to non-super first converts the same amount of private debt to deductible debt and is invested as debt-recycled non-super, until private debt is zero. No split sizes or timing. | Debt recycling | §13.1 |
| Linked deductible principal | The deductible debt still linked to debt-recycled investments. Selling a fraction of those investments returns the same fraction of it to private debt. | — | §13.5 |
| Estimated tax benefit from deductible interest | The sum, in today's dollars, of the modelled deductible-interest tax benefit over the working months before `fireDate`. | Estimated tax benefit from deductible interest | §7.10 |
| Accessibility period | A run of retirement months in which the same people's super is accessible. A new period starts at each person's super access. Age Pension eligibility is not an accessibility period. | — | §14.1 |
| First-access point | `firstAccessibleSuperPointAtCandidate`: the month and instant (`start_of_month` or `end_of_month`) at which super first becomes accessible after a candidate retirement month, with the return periods from the candidate start. | — | §14.1 |
| Analytical estimate | The present-value decomposition of the capital requirement (living and mortgage costs before super, and the positive post-super gap) using the balance-independent analytical return schedule. Explanatory only; it never decides a date. | To cover living costs until super is available; To cover mortgage costs until super is available; Extra capital needed after super access | §14.2–14.7 |
| Optimistic pre-super estimate | The analytical pre-super living plus mortgage PV. Intended as a lower bound on the capital the simulation needs; not proven for the shipped return conversion and not used to reject candidates. | — | §14.2, §14.3 |
| Normalised first-access state | The state at the first-access point with non-super set to zero, after a zero-non-super bridge from the candidate month. The analytical post-super gap is measured from it. | — | §14.4 |
| Signed post-super funding gap | `postSuperFundingGapAtFirstAccessReal`: analytical capital to add (positive) at the first-access point, or that could be removed (negative), for the later plan to succeed. | Extra capital needed after super access (positive); Estimated surplus, under Retirement funding after super becomes available (negative) | §14.4 |
| Candidate month | A possible first retired month tested by the FIRE search, which runs every month from `projectionStartDate` to `projectionEndDate` in order. | — | §14.9 |
| Authoritative simulation | The full monthly normal retirement simulation with progressive ordinary investment tax, from a candidate month to `projectionEndDate`. It alone decides feasibility. | — | §14.10 |
| Authoritative capital requirement | `totalRequiredAccessibleCapitalAtFireReal`: the minimum opening accessible non-super at `fireDate` for which the authoritative simulation is feasible, without the retirement cash reserve. | Investments needed when you retire | §14.8 |
| Simulation adjustment | `simulationAdjustmentReal`: the authoritative capital requirement less the analytical total. Either sign. | — (never a row: shown inside To cover living costs until super is available, §26) | §14.8 |
| Strategy readiness | Whether the full retirement cash reserve can be split out at a month and the rest of the plan still passes; the first such month at or after `financialIndependenceDate` is `strategyReadyDate`. | Retirement plan ready from | §6.2.3, §14.11 |
| `fireNumberTodayReal` | The authoritative capital requirement for retirement starting at `projectionStartDate`, from the current state. Not a current shortfall. | Investments needed to retire today | §14.12 |
| Withdrawal order | The fixed order for funding a retirement shortfall: non-super pro rata by person, then retirement-phase super, then accessible accumulation super, each super tier in person order. | — | §15.2 |
| SOR withdrawal override | On a stressed SOR path, the retirement cash reserve is drawn first while the reference market is below its starting level before first recovery. | — (described with the retirement cash reserve) | §6.2.5, §15.3 |
| Minimum pension drawdown | The statutory minimum withdrawal from an account-based pension. Not modelled: retirement-phase super is drawn only as needed. | — (disclosed as a limitation) | §15.4 |
| Age Pension age | The age from which a person can receive Age Pension, a versioned rule value. | — | §16.1, §27 |
| Assessable assets | The assets counted by the Age Pension assets test: all non-super, the Emergency fund, any retained excess offset, the remaining retirement cash reserve and assessable super; the home is excluded. | — | §16.4 |
| Deemed income | Income the Age Pension income test assumes financial assets earn, at the deeming rates, regardless of actual returns. | — | §16.5 |
| Income test | The Age Pension amount after reducing the maximum rate for deemed income above the free area. | — | §16.6 |
| Assets test | The Age Pension amount after reducing the maximum rate for assessable assets above the threshold. The lower of the two tests is paid. | — | §16.7, §16.8 |
| Rule continuation | How a government value is set after the latest explicit rule version: a legislated schedule, statutory indexation using the inflation or wage proxy, or held at its last value. | Government values used (the disclosure) | §4.7, §16.10 |
| Maximum Age Pension rate approximation | Projecting the maximum Age Pension rate by half a year of inflation at each March and September adjustment date, instead of the statutory benchmarks. | Future Age Pension rates are estimated | §4.7, §16.10 |
| Standalone strategies | Prioritise offset (Strategy A), Invest directly (Strategy B) and Debt recycle (Strategy C): three uses of the same opening offset cash and monthly excess cash, compared at one date. | Prioritise offset; Invest directly; Debt recycle | `DEBT_RECYCLING.md` §11–13 |
| Monthly excess cash | Standalone: the same monthly cash in every strategy, after normal spending and the scheduled mortgage repayment. | Monthly excess cash | `DEBT_RECYCLING.md` §5.2, §6.1 |
| Offset cash available to allocate | Standalone calculator: offset cash the user chooses to include in the comparison, allocated at model start by each strategy. Not FIRE's `currentOffsetBalance`. | Offset cash available to allocate | `DEBT_RECYCLING.md` §5.1, §6.4 |
| Recycling pool | Standalone Debt Recycle: cash waiting in the offset until it can fund the next planned split. It offsets private debt while it waits. | — | `DEBT_RECYCLING.md` §13.1 |
| Fixed split approach | Standalone: the loan divided into repeated splits of $25k, $50k, $100k or $200k plus at most one final residual split, held buy and hold. | $25k splits; $50k splits; $100k splits; $200k splits | `DEBT_RECYCLING.md` §5.7, §14.2 |
| Stepped | Standalone: the approach with at most one split of each standard rung plus at most one final residual split, progressing by $25k carries. Internal `ladder` identifiers mean Stepped. | Stepped | `DEBT_RECYCLING.md` §2.3, §5.7, §14.3–14.6 |
| Planned loan split | Standalone: one of the purpose-specific splits the opening loan is divided into for a fixed or Stepped approach. The set never changes during the projection; each split is private or deductible at any time. | Loan split strategy (the choice of structure) | `DEBT_RECYCLING.md` §14.1–14.3 |
| `loanSplitsRequired` | The number of planned loan splits for the opening loan. A structural count, not a count of recycling events or deductible splits. | Loan splits required | `DEBT_RECYCLING.md` §14.1, §14.7 |
| Stepped rung | A Stepped standard split of $25k, $50k, $100k, $200k and so on, at most one of each size. | Stepped (the approach) | `DEBT_RECYCLING.md` §14.3 |
| Carry | Stepped: selling the holdings linked to every lower rung, once each is more than 12 months old, to recycle the next private rung with their after-tax proceeds and pool cash. | — (described as consolidating lower-rung investments) | `DEBT_RECYCLING.md` §14.4 |
| Final residual split | The last planned split, smaller or larger than the standard size, that makes the planned splits sum exactly to the opening loan. Recycled only from pool cash, never by a carry. | Final remainder | `DEBT_RECYCLING.md` §14.3, §14.5 |
| Direct-investment and debt-recycled investment ownership | Standalone: the owner of non-borrowed investments, and separately the owner of investments bought with recycled borrowing and their deductible interest. Person A, Person B or Joint 50/50. | Owner of direct investments; Owner of debt-recycled investments | `DEBT_RECYCLING.md` §2.2, §5.5 |
| Baseline scheduled payoff | Standalone: the month the mortgage would be repaid by scheduled repayments alone. The comparison date is set from it. | — | `DEBT_RECYCLING.md` §6.2 |
| Comparison date | Standalone: the common date all strategies are measured at, the first 12-month anniversary of the model start on or after the baseline scheduled payoff. | Compared at | `DEBT_RECYCLING.md` §6.2 |
| Breakeven investment return | Standalone: the investment return at which a strategy and its matched Offset comparison give the same projected after-tax wealth. | — (not shown) | `DEBT_RECYCLING.md` §20 |
| `ProjectionMonth` | One returned row of `FireResult.projection`: closing balances and the month's flows in as-of-date dollars, for each month from `projectionStartDate` to `projectionEndDate`. | — (used by the retirement graphs) | §17 |
| Projection ledger | Each `ProjectionMonth`'s nominal record of every account's opening balance, signed flow lines and closing balance, so the projection can be reconciled. | Monthly projection CSV; Projection by year closing totals | §17.1 |
| `todayDollarFactor` | A month's multiplier from nominal to as-of-date dollars. | Today's-dollar factor (CSV only) | §4.4, §17 |
| `MODEL_VERSION` | The engine's version, bumped whenever a result for the same inputs and as-of date can change. | Calculator version | §18.1 |
| Headline result (FIRE) | `fireDate` with each person's age and the time to retirement, followed by the authoritative capital requirement at `fireDate`. | Estimated retirement date; Investments needed when you retire | §18, §26 |
| Model warning | A `ModelWarning` returned with a result: a coded limitation or problem that does not stop the calculation. It has no severity field; the UI places each code at one result level. | Needs attention; Important assumptions; Government values used (the levels) | §19 |
| Validation error | An input error from `validateInputs`, with a code, input path and message. Any error blocks the calculation; it is never a warning. | Shown at the input; status **Check inputs** | §19 |
| Calculation-consistency warning | `AUTHORITATIVE_SIMULATION_INCONSISTENCY`: the fresh rerun of the selected candidate, or the `expected` SOR scenario, failed. | This result could not be verified reliably | §6.1.5, §14.9, §19 |
| Display rounding | Rounding applied only when a value is shown: 3 significant figures for headline projected amounts, $100 for detail. Calculations never use rounded values. | — | §4.8, §26 |
| Primary comparison metric | Standalone: `afterTaxStrategyWealthReal`, cash or offset plus investments less remaining mortgage debt and embedded tax at the comparison date, in today's dollars. Excludes the home. | Projected after-tax wealth | `DEBT_RECYCLING.md` §17 |
| Headline result (standalone) | The selected Prioritise offset, Invest directly and Debt recycle wealth, with signed differences from Offset and the configuration behind each; the highest is marked with an accent (roadmap D32 (1)), with a caveat that it depends on the assumptions and isn't a recommendation. | Highest estimate (the marker) | `DEBT_RECYCLING.md` §18 |
| Scenario matrix | Standalone: every ownership and loan-split combination the engine runs (for a couple 3 Offset, 3 Direct and 45 Debt Recycle cases), with matched comparisons. Only the selected cases are shown. | Compare loan split strategies (the five selected-owner rows) | `DEBT_RECYCLING.md` §19 |
| Rule file | A dated file under `src/rules` holding one family's government values (tax, Medicare, super or pension) with each value's source, effective date and continuation policy. | — | §20 |
| Rule refresh | `RULE_REFRESH` in `src/rules/refresh.ts`: the date every rule file was last confirmed against its sources, and any change already dated then. `assessRuleCurrency` turns it into `ruleCurrency` on each result: overdue more than six months after the refresh, or from the next 20 March, 1 July or 20 September after it. | Government rules current to [date]; **Government rules may be out of date** (the notice) | §20, §18 |
| `VersionedRuleValue` | One rule value with its `RuleMetadata` (source name and URL, effective dates, retrieval date) and its `futurePolicy`: `legislated_schedule`, `statutory_indexation` or `hold_nominal`. | — | §20, §4.7 |
| Core invariant | A property every valid projection must satisfy, numbered in §22. Each names the section whose rule it restates. | — | §22 |
| Golden scenario | A synthetic, privacy-safe household that runs the whole engine, with expected values not produced by the code under test. Listed in §23.3; `tests/golden/TRACEABILITY.md` maps each to its test. | — | §23.3, §23.4 |
| Exhaustive reference search | `tests/helpers/exhaustiveCandidateFireSearch.ts`: a test-only search that runs the full simulation for every candidate month from the same complete opening state as production, used to check the production search. | — | §23.3, §29 |
| Performance diagnostics | `assumptionsSummary.performanceDiagnostics` and `searchDiagnostics`: counts of candidate months, simulations and solver iterations, recorded by `pnpm test:performance`. | — | §18, §24 |
| Saved draft | A calculator's input draft saved automatically in browser `localStorage` under a versioned key; restored on load, never sent anywhere. | Saved on this device | `UI_DESIGN.md` §23 |
| Example scenario | The built-in demonstration inputs shown when no draft is saved, or after reset. Not saved until the user edits. | Example figures | `UI_DESIGN.md` §12, §23 |
| Calculation phase | The state of the displayed result: current, debouncing, calculating, invalid or error. A result retained in any phase other than current is stale. | Results up to date; Update pending; Calculating; Check inputs; Calculation error | `UI_DESIGN.md` §13 |

---

## 31. Change log

This log records how the specification changed. The body describes only current behaviour; history belongs here. Newest entries first.

- **1 December 2026 (M8c build).** §5.2: the TypeScript type is the only guard on `extraContributionMode`. §23.1: the Max super bonus and Division 293 test values, and the example's diagnostics pins with the 8.0% defaults (all three stress scenarios run short; the `expected` minimum is in Oct 2044).
- **1 December 2026 (M8b wording review, user decision D34).** §26 and §30: the first two capital rows are **To cover living costs until super is available** and **To cover mortgage costs until super is available**.
- **1 December 2026 (M8a, user decisions D32 and D33).** §2.7: the plan-through default is 92 (no longer a 2022/603 gap), the Privacy page names GoatCounter and Ko-fi only, and the accepted risks add the **Highest estimate** accent and the 8.0% default return. §4.6 and §9.3: **Max super** (`extraContributionMode`), recalculated each month from the cap and expected employer super; fixed amounts still grow with inflation only. §5.2: `extraContributionMode`. §6: default returns come from share index history in `src/rules/returnAssumptions` (8.0% in super, outside super and in Debt Recycling), replacing the DHHF reference. §6.1.6: Sequence risk diagnostics use money that can be reached (`minimumAccessibleAssetsReal`, `minimumAccessibleAssetsMonth`, `unfundedSpendingReal`, `unfundedMonthCount`), replacing `minimumInvestedAssetsReal`. §18: the scenario result type. §23.1: Max super, return-default and diagnostics tests. §25.1: the methodology links renamed, **How this is calculated** and **How this total adds up** removed. §26: the reconciliation disclosure removed. §28: the index-history and CPI sources. §30: the marker has an accent.

- **30 November 2026 (M7a, user decisions D28 and D29).** §2.7 now records the legal self-assessment (`docs/LEGAL_SELF_ASSESSMENT.md`): Debt Recycling is designed to meet Instrument 2026/41 s8; FIRE does not claim 2022/603 (D29 A); product-neutral, no credit assistance, no tax agent service, no compliance claims; the remaining risks accepted on 30 November 2026 (D29 C); the instrument dates to recheck at each rule refresh. §26: the one required "consider getting advice" sentence is allowed inside the reliance statement; "best", "optimal", "winner", "you can afford" and "on track" are banned, as is any suggested action drawn from a result; **Highest estimate** is named. §20: new Rule refresh subsection, `RULE_REFRESH` (last confirmed refresh 25 November 2026) and `assessRuleCurrency` (overdue more than six months after the refresh, or on or after the next 20 March, 1 July or 20 September, or a change already dated, with no grace period). §18: `ruleCurrency` on `FireResult` and `RuleCurrency`. §18.1: updating `RULE_REFRESH` bumps `MODEL_VERSION`; adding `ruleCurrency` and `RULES_REFRESH_OVERDUE` in M7b bumps it from `2026.11.0` to the next version for the month that change merges, and the example fingerprint is stored again with it. §19: `RULES_REFRESH_OVERDUE`, added once from `ruleCurrency`. §20: the six-month reason only ever accompanies a known-change reason. §23.2: rule-currency boundary tests with exact dates, including a 20 September refresh. §25: a hosting line (Cloudflare Pages sees requests, never inputs). §25.1: page views for `terms`, `privacy` and `changes`; `render_failed` takes `/terms`, `/privacy` and `/changes` from the path, and the sentence about `/fire` not being restored on load is removed; the usage-counts switch is on the Privacy page; no event for the new links, panels or the crash screen's **Clear saved data**; analytics sends only from the origin `https://ockercalcs.pages.dev`, superseding D23's "`vite preview` builds send real events"; the event set is otherwise unchanged. §26: the closing regulatory paragraph is rewritten to cite §2.7, 2026/41 and 2022/603, and the exception covers the Moneysmart link and the Terms' wording. §28: 2022/603's annotation now says FIRE doesn't claim relief under it; Instrument 2026/41 and Moneysmart are added. §30: **Highest estimate** and Rule refresh rows.
- **27 November 2026 (M5, user decision).** §17.2: `ProjectionYear` gains `closingTotals` (outside super, super, cash and mortgage debt), the household closing balances the **Projection by year** summary table shows (`UI_DESIGN.md` §16). §22 invariant 93 checks them.
- **27 November 2026 (M5 T0, user decisions D24).** Added §17.1 Projection ledger: each `ProjectionMonth` carries a nominal per-account ledger (opening, signed flow lines from a closed list, closing), `todayDollarFactor` and `unfundedCashFlowReal`; `PersonProjection` gains gross employment income, income tax, Medicare levy and net employment income. Added §17.2: the engine's `buildProjectionYears` (financial-year rows on a today's-dollar or future-dollar basis, with an engine-computed inflation adjustment) and `buildProjectionExport` (monthly nominal export rows). §18: `modelVersion`, `firstUnfundedMonthInProjection`, `value` and `versionsUsed` in `ruleSetSummary`, and new §18.1 Calculator version and reproducibility. §22: invariants 92–94. §23.1: ledger, year-row, reproducibility, rule-summary and result-size tests. §24: the ledger is built only for the returned projection, with a 4 MB result budget. §25: export is now in v1, generated locally as a `Blob`; the network test covers exporting. §25.1: `export` is wired; new sections `projection_by_year` and `yearly_breakdown`; the Results method link sends `methodology`. §26: the collapsed **How this total adds up** disclosure shows the simulation adjustment; Results link to the method and to **How the calculators have been checked**; the "no dedicated export" sentence is replaced.

- **26 November 2026 (M4 T4).** §25.1: `render_failed` takes its page from the URL path.
- **26 November 2026 (M4 T0, user decisions D2 and D23).** Added §25.1 Usage analytics: GoatCounter with sessions on, sent by the page's own code with no provider script. It covers the fixed event list, the request format, what is never sent, when events are sent (errors after an edit are held in memory), the **Off** conditions, failures and tests. The load's page view carries only the referring site's origin, and only when it is another site. §2.2 and §25 point to it. The §25 network-test assertions now allow only §25.1 events to another origin, and nothing at all while analytics is off.
- **26 November 2026 (M3 T0, user decisions).** §25: an input change may make a same-origin `GET` of the app's own calculation worker script, with no query string or body, because each calculation starts a fresh worker; any other request still fails. Error text leaving the workers is a fixed message, and the root and window error handlers log nothing. The browser network test runs against the production build, allows only the cross-origin loads `UI_DESIGN.md` §23 lists, and also checks URLs, the title and the console.
- **26 November 2026 (M2c T0, user decisions).** §19: a mortgage in a `nonHomeowner` household is `NON_HOMEOWNER_MORTGAGE` at `debts[i]`. §26: the results list now includes the §15.4 minimum-drawdown limitation.
- **25 November 2026 (M2b A2, user decisions).** §10.1: the access month is the first month whose month-end finds the person at or above the age in the rule version in force then; the access date is the exact date in that month the age is reached (the first of the month if a later version lowered the age, the date reached if before the projection), and a first-of-month date gives access from the start of the month (§14.1) (matches §15.2, §23.2 and the engine). §4.3: a 29 February birthday reaches every model age (preservation, unrestricted access, Age Pension, `targetAge`) on 28 February in a non-leap year. §12.1 and §12.3: no mortgage fee in the month a start-of-month `pay_off` clears the principal. §7.9.4: the retirement future-CGT drag uses the marginal rates at the zero non-investment income context (30% floor, 0% Medicare under current rules), as the engine does. §7.9.10: annual drag rates are subtracted before the monthly conversion (clarification, matches the engine). §12.1 DR split: the baseline is capped at the principal paid every month, and when the offset savings exceed the principal paid (baseline zero), the private saving is applied before the deductible saving, as the engine does; the capped reductions sum to the principal paid. No engine or expected value changed.
- **25 November 2026 (M2b, Medicare shade-out).** §7.6: the individual shade-in applies to every income above the threshold, so income exactly at the published upper threshold ($35,013 for 2025–26 figures) takes the shade-in amount ($700.20), matching the ATO and the Act; `individualPhaseInLimit` no longer enters the formula. User decision.
- **25 November 2026 (M2a, defect 101).** §12.1: closing balances at or below the shared zero-debt tolerance are zero, so final-month residue charges no further fee.
- **25 November 2026 (M2a B7, F5, W1, rule checks).** §10.1 (decided by the user): preservation and unrestricted-access ages come from the rule version in force when the person reaches them, and access once reached is not withdrawn. §14.11 (Q20, defect 104): `fireDate` must pass both the reserve-aware test and the reserve-free core simulation. §19: from the `fireNumberTodayReal` simulation only the four Age Pension-triggered warnings are collected, and the UI shows each code once. §16.10 and §27 (defect 45): Age Pension indexation increments follow the Social Security Act 1991 s1191 rounding bases, deeming thresholds $200 (was $100) and assets thresholds $250 (was $500); the single non-homeowner assets threshold is indexed directly instead of derived under s1203. §27 now lists the Medicare thresholds, the 2027–28 base amounts, the super tax rates, Division 296 and the continuation increments. §28 (defects 44, 88) adds the Acts the rule files cite (C2025A00028, C2026A00058, C2026A00008, the Social Security Act) and the complying-fund tax page, cites C2026A00050 at `/latest`, and says the CGT method is not a rule value.

- **25 November 2026 (M2a F1b, decided by the user).** §18: when a person's super access month is before `projectionStartDate`, `projectedBalanceAtAccessReal` is the balance at the close of the first projection month; `accessDate` can be before `fireDate` or `projectionStartDate` when the unrestricted-access age was reached earlier. §14.4 (defect 102): the normalised first-access state carries the debt split converted by treating zero non-super as a disposal of the debt-recycled investments; the deductible-interest tax benefit is counted in the authoritative simulation, not the analytical breakdown.
- **25 November 2026 (M2a F1, decided by the user).** When the analytical decomposition fails for a reason other than first access after `projectionEndDate` and the authoritative solve succeeds, `capitalRequirementAtFire` keeps the authoritative total, with zero analytical components and the whole total in `simulationAdjustmentReal`, and a `SOLVER_FAILED_TO_BRACKET` warning (§14.7, §19).
- **25 November 2026 (M2a B3–B4, decision D18).** Rule continuation is per value: each value is explicit until its own `effectiveTo`, then indexed, held or flagged unsupported by its own policy, stepping from its latest explicit value at `max(0, proxy)`. The conventions are in §4.7, and the registry in §20. The maximum contribution base is derived from the cap and SG rate (§9.5). `ruleSetSummary` gives per-value provenance (§18). `RULES_PROJECTED_BEYOND_KNOWN_HORIZON` follows each value's horizon (§19). Added `pension/2026-09.ts`: the 20 September 2026 maximum rates and 1.75% / 3.75% deeming (§20, §27). The 2026-07 version now ends on 19 September 2026, and its maximum rate is dated from 20 March 2026. §16.10 projects each Age Pension value from its own horizon, with the non-decrease floor. The MODEL §20 note on the wage and CPI proxies, and the B1 rule fields, are also from M2a.
- **24 November 2026 (M1 D13 review).** Q19: excess offset invested at model start is owned by the future-additions owner (§5.3, §12.2, §13.1). Golden case 57 and its §23.1 test require the exact extra-work `fireDate` only when that candidate is feasible. Invariant 66 and §23 use "ending investable assets" (Q3).
- **24 November 2026 (M1 G7: whole file).** Added the requirement-words convention to the header and replaced the remaining permissive or soft wording in §2.6–2.8, §3, §4.3, §4.6–4.8, §5.5, §6, §6.2.5, §18, §21 and invariant 88, without changing a rule. §6 says the Emergency fund is reported separately. §16 lists its tests, user-facing wording and sources. §23.2 cites the section for each threshold boundary. The §30 Glossary is complete: it adds `projectionStartDate`, core FI, extra work, the ending-balance target, homeownership, the retirement multiplier, mortgage offset, Prioritise offset, the retirement mortgage strategy, SOR and the reference market index, the future-additions owner, the opening embedded gain, income share and franking, LITO and WATO, Medicare and MLS, the YTD settlement, SG, Divisions 293 and 296, NDD and DD, candidate months, the standalone strategies, monthly excess cash, the fixed and Stepped approaches, the baseline payoff and calculation phases. Its assessable-assets row now matches §16.4. §6 cites the current heading of the v6 return migration in `UI_DESIGN.md` §23.
- **24 November 2026 (M1 G6: §20–25, §29).** The optimistic pre-super estimate never rejects a candidate: §2.6, §2.8, §3, §7.9, §21, §22 (invariants 29, 32–33), §23.1, §23.3 (cases 37–38), §24 and §29 (items 12–13) now agree with §14.2 and §14.9. §20 lists the rule files that exist, says which other government values belong there, makes `effectiveTiming` and `roundingMethod` optional as in the code, and points to §4.7 for the proxies. §21 describes the shipped module layout, the stages `calculateFirePlan` runs and the purity rule for every engine directory. Every §22 invariant, §23.1–23.3 test and golden case now names its defining section. Invariants 37 and golden case 40 name `AUTHORITATIVE_SIMULATION_INCONSISTENCY` for a failed rerun or `expected` SOR scenario, and `SOLVER_FAILED_TO_BRACKET` for a solver failure. Invariants 42 and 74, §23.1 and golden cases 71–72 use the current split and the future-additions owner (§5.3). Invariant 34 reports at `fireDate`; invariant 75 and §29 item 32 note the investment-tax sale exception. Golden cases 10 and 19–22 follow the working strategy, not the retirement choice; case 55 uses the full-simulation reference search. §23.1 requires a test for each §19 validation error and warning. §23.2 and the golden hardening list no longer restate government values. §23.4–23.5 require a recorded derivation and a named reason for each rebaselined value. §24 sets no wall-clock budget and lists what `pnpm test:performance` records. §25 is the testable privacy list, adds no console logging and the browser network test, and says export and import do not exist in v1. History and permissive wording removed from §20–25 and §29. Added glossary rows for the rule, test, persistence and example terms (§30). Invariant 76D now cites `DEBT_RECYCLING.md` §15.3A.
- **24 November 2026 (M1 G5: §17–19, §26).** §19 is now the single list of warning codes, with the condition for each, and of input-validation errors, including those §5–6 state (fees, the household-wide debt-recycled total, the household-wide strategy exclusion, the first-month interest rule, the homeowner rule and the bounds that were missing). `INSUFFICIENT_PRE_SUPER_LIQUIDITY`, `TRANSFER_BALANCE_HISTORY_REQUIRED` and `MORTGAGE_NEGATIVE_AMORTISATION` (as a warning) were removed: nothing emits them, and the last is a validation error. A failed `expected` SOR scenario raises `AUTHORITATIVE_SIMULATION_INCONSISTENCY` (§6.1.5). Clarified, matching the code: the projection rows and their real conversion (§17); `retirementPortfolioWithdrawalsReal`, `householdEmploymentIncomeReal` and `retirementFeasibleFromHere` (§17); `superAccessByPerson`, `balancesAtFire`, `mortgagesAtFire`, the no-`fireDate` offset fields, `projectedEndingBalanceAtFireReal`, `additionalProjectedLegacyFromAdditionalWorkReal`, `ruleSetSummary` and `assumptionsSummary` (§18); the headroom field holds headroom after salary sacrifice, and the maximum comes from `getMaximumModelledExtraContribution` (§18); validation-error delivery and rule-gap errors (§19). §26 now uses the UI's names: **Investments needed to retire today**, the simulation adjustment shown inside **Living costs before super is available** rather than as its own row, and **Estimated surplus**; its offset note follows §5.5 and §12.1; concessional headroom, display rounding and the regulatory position point to §9.3, §4.8 and §2.7. Advice wording rules now list ASIC approval claims. Added glossary rows for the §17–19 and §26 terms and the standalone results terms (§30). Decided Q16: when a person's super access is after `projectionEndDate`, `projectedBalanceAtAccessReal` is `null` (§18).
- **24 November 2026 (M1 G4: §14–16).** The production search runs a full simulation for every candidate and never rejects on the analytical estimate; the optimistic pre-super bound is described as unproven for the shipped monthly return conversion (§14.2, §14.9). The analytical pre-super mortgage estimate and the post-super handoff use the candidate's full offset and debt state, including retained excess offset and its release (§14.3, §14.4). The analytical decomposition and the authoritative requirement are calculated at `fireDate`, and an analytical failure must not block the authoritative solve (§14.7, §14.9). The authoritative requirement excludes the retirement cash reserve (§14.8). Retirement surplus goes to the future-additions owner (§15.1). Retained excess offset is assessable under either mortgage strategy (§16.4). The Age Pension rate-approximation warning follows §4.7 (§16.10). Clarified, matching the code: first-access timing (§14.1), the normalised first-access state and signed-capital trials (§14.4), solver bracketing, limits and result (§14.5, §14.8), feasibility (§14.10), `fireNumberTodayReal` timing, state and failure (§14.12), the withdrawal order between people and the opening-gain gross-up exception (§15.2), couple assessment (§16.3), the assessable-asset list and timing (§16.4), deemed income, the income and assets test formulas and the 26/12 conversion (§16.5–16.8), and the projection timing and increments (§16.10). §14.11 points to §6.2.2–6.2.3 for the reserve test and §15.3 to §6.2.5 for the SOR order. Current Age Pension values, including the tapers and the couple rate for each person, now live only in §27; §16 points there. History and permissive wording removed from §14–16. Added glossary rows for the §14–16 terms (§30). Decided Q12: extra trial capital the solvers add is owned by the future-additions owner (§14.4, §14.8). Decided Q13: when first super access is after `projectionEndDate`, the analytical breakdown treats the whole horizon as pre-super, the post-super gap is 0 and the simulation adjustment absorbs the rest, including the ending-balance target (§14.1–14.7, §18).
- **24 November 2026 (M1 G3: §12–13, §7.11).** Decided Q11: the useful-offset release now explicitly continues in retirement under `continue_repayments` until principal reaches zero (§12.2, §12.3). §12.5 says the working strategy, not `continue_repayments`, decides the model-start excess-offset transfer. The month list in §13 now points to §4.2. Clarified, matching the code: monthly fees and the error for a later month's interest above the repayment (§12.1), several debt-recycling mortgages (§13.1), several prioritised mortgages and the negative working surplus (§13.4), and per-owner deductibility linkage (§13.5). Duplicated Emergency-fund and release rules now live only in §12.2. Permissive "may" removed from §12–13. Added glossary rows for the debt and debt-recycling terms (§30). §7.11.1–7.11.6 now point to the standalone rules instead of restating them; the formulas and rules moved to `DEBT_RECYCLING.md` (term anchor §5.1, horizon and chart checkpoints §6.2, recycling-event guard §7, equal-final-split rule §14.3, progressive settlement §15.3A, CGT contexts §15.4).
- **24 November 2026 (M1 G2: §7–11, §27–28).** The `MLS_NOT_MODELLED` warning appears on every result (§7.7). §7.9.5 now follows §5.3: the opening debt-recycled pool and later additions keep their own owner, later ordinary/direct additions use the future-additions owner, and working returns are person-specific on each attributed balance. Clarified, matching the code: low-level tax-helper defaults (§7.2), the Medicare individual and couple formulas (§7.6), WATO limits and its use with debt-recycling interest and the standalone baseline (§7.5, §7.11.4A), the marginal-rate convention (§7.9.2), the CGT minimum-rate warning condition (§7.9.4), progressive opening-gain sale tax and capital-trial gain scaling (§7.9.4A), retirement tax state and refund routing (§7.9.6), the deductible-interest metric window (§7.10), opening Debt Recycle cash after payoff (§7.11.1), an equal final Stepped split being a standard rung and the recycling-event guard (§7.11.4), the Division 296 threshold and check timing (§9.6), and that no prior transfer-balance-cap use is modelled (§11). §11 now cites §7.9.8–7.9.9 for super returns. Current government values now live only in §27, which points to §7.3 and §9.5 for schedules and continuation; §4.5 points to §7.1 and §7.5. §27 no longer says opening gains are not reconstructed; §23.1 and §26 agree with §7.9.4A. §28 says which sources are rule-file sources. History wording, "should" and permissive "may" removed from §7–11, §27–28. Added the first glossary rows (§30). Decisions: Q9 (§7.11.4A, §7.11.5) and Q10 (§7.7).
- **24 November 2026 (M1 G1: §1–6).** Couple ownership now has a current % split and a separate Person A / Person B / Joint 50/50 owner for future direct additions (`futureAdditionsOwnershipShareByPerson`, §5.3). A mortgage requires a homeowner household (§5.1). Mortgage repayments must exceed the first month's interest, and Prioritise offset excludes debt recycling across the whole household (§5.5). The ending-balance target counts all investable assets (§6, §6.2.7). Percentage inputs display up to 2 decimal places (§4.8). Bonus growth uses the additive salary relationship (§4.6). The Age Pension rate-approximation warning condition is defined (§4.7). Per-person Division 293 draft migration removed (§9.4). Clarified, matching the code: whole-month elapsed time (§4.4), salary-sacrifice and deduction escalation (§4.6), expense date inclusion and the `retirementMultiplier` default (§5.4), `projectionEndDate` (§6), reserve-sale tax and unfunded payoff (§6.2.2–6.2.3), and the tax-funded sale exception (§5.3). §3 no longer excludes the opening-gain approximation. Retirement-date definitions now live only in §14.11 and the wage proxy only in §4.7. History wording and "should" removed from §1–6. Decisions: Q1 (§5.1), Q2 (§4.8), Q3 (§6), Q4 (§9.4), Q5 (§5.3), Q6 and Q7 (§5.5), Q8 (§4.6).
- **24 November 2026 (M1 G0).** Added the navigation header, the §30 Glossary and this change log. Moved the dated status history from the top of the file to this log.
- **1 September 2026.** Revised the simplified FIRE debt-recycling integration contract and the optional opening embedded-CGT input.
- **31 August 2026.** Specified hybrid simulation-authoritative FIRE feasibility and progressive taxation of ordinary investment income in retirement. Revised the standalone debt-recycling progressive investment-tax settlement, annual-anniversary comparison horizon and rate-sensitivity repayment anchoring.
- **30 August 2026.** Revised the standalone debt-recycling split strategy.
- **26 August 2026.** Added deterministic sequence-of-returns stress testing and the reserve-aware retirement strategy.
- **25 August 2026.** Revised investment-return tax treatment and the non-super ownership split.
