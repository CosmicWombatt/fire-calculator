# Australian FIRE Calculator — Model Specification

**Status:** Authoritative calculation contract for the FIRE calculator. Changes are recorded in [§31 Change log](#31-change-log).
**Rule reference date:** 18 August 2026
**Base jurisdiction:** Australia
**Primary implementation:** Pure TypeScript calculation engine running entirely in the browser

**Purpose.** This file defines the financial model of the FIRE calculator: its inputs, rules, calculations, results, invariants and tests. §1 states the question the model answers.

**Covers.** Time, money and numeric conventions; inputs and assumptions; tax, Medicare and superannuation; mortgages and offset; the monthly accumulation simulation; the FIRE capital requirement and FIRE date; retirement spending and withdrawal order; Age Pension; projection state and results; warnings and validation; rule and calculation architecture; invariants (§22) and required tests (§23); performance; privacy (§25); user-facing interpretation and wording (§26); the current rule values and their sources (§27–28). Engine terms are defined in the [§30 Glossary](#30-glossary).

**Doesn't cover.** The standalone Debt Recycling calculator and the debt-recycling mechanics FIRE shares with it (`DEBT_RECYCLING.md`, with the FIRE integration contract in its §22–23). Screens, interaction, wording and browser persistence (`UI_DESIGN.md`). Visual style (`STYLE.md`). What to build next (`ROADMAP.md`).

**Precedence.** Where the specs differ, this file wins, then `DEBT_RECYCLING.md`, then `UI_DESIGN.md`, then `STYLE.md`. Section numbers are stable because code and tests cite them; new sections are added at the end.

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

Present-value calculations have two limited roles:

- analytical pre-super PV may be used as a **rigorously optimistic lower-bound rejection** where the bound's preconditions are satisfied (optional; §14.2);
- the living/mortgage/post-super decomposition is an explanatory analytical estimate (§14.2–14.7);
- the headline accessible capital requirement is solved from the authoritative forward simulation and may differ from the analytical estimate;
- an analytical/simulation difference is therefore not itself a model inconsistency.

The calculation must still respect asset accessibility. Future super may fund obligations only once it becomes accessible and may never be used to satisfy earlier cash flows.

### 2.7 Regulatory posture

The application may use ASIC's current superannuation-calculator guidance and
relief framework as a **consumer-protection and presentation benchmark**, but v1
must not claim ASIC approval, legal compliance, or formal reliance on a relief
instrument unless that position is separately established.

As at the model review date:

- ASIC RG 276 applies to providers of superannuation calculators and is a useful
  benchmark for reasonable assumptions, today's-dollar communication,
  limitations, and avoidance of false precision;
- ASIC Corporations (Superannuation Calculators and Retirement Estimates)
  Instrument 2022/603 remains relevant to superannuation calculators but is
  scheduled to repeal on 1 July 2027;
- the integrated FIRE calculator must remain product-neutral and numerical,
  and must not make product-specific recommendations.

The model and UI adopt these transparency principles without removing
FIRE-specific functionality merely to imitate a narrower example calculator.

### 2.8 Core financial independence, retirement strategy readiness and sequence risk

The model distinguishes the core financial-independence threshold from the date at which the household's selected retirement strategy is ready.

`financialIndependenceDate` is the earliest chronological candidate month whose **authoritative normal forward retirement simulation is feasible**. It is independent of:

- `retirementCashReserveMonths`,
- `additionalWorkAfterFireMonths`,
- and all SOR stressed-return paths.

A rigorously proven analytical lower bound may reject an obviously underfunded candidate without running the full retirement simulation. Any candidate not rejected by such a safe bound must be tested by the authoritative forward simulation. Heuristic analytical estimates must never reject a candidate.

A selected retirement cash reserve is an additional strategy requirement. It may delay actual retirement because the full reserve must be fundable from accessible non-super wealth at retirement while the remaining invested state still supports the ordinary/base retirement plan under the same authoritative normal simulation.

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
- simulation-authoritative FIRE feasibility, with optional analytical PV lower-bound filtering (§2.6, §14.9) and explanatory capital decomposition,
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
- detailed CGT parcel accounting, exact tax-lot holding periods, or user-entered historical cost bases in the core FIRE engine; a standalone strategy calculator may maintain aggregate future cost-base state and the limited Stepped-strategy holding/acquisition-month state explicitly specified in `DEBT_RECYCLING.md` without introducing general parcel-level tax lots into FIRE,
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

The engine tracks exact DOBs and exact rule effective dates, but v1 does not prorate within a month.

For eligibility events that occur during a projection month, use the state applicable at the **end of that month** for that month's end-of-month transactions.

Examples:

- a person turning preservation age on 17 September may access super for the September end-of-month retirement cash flow if the modelled condition of release is otherwise satisfied,
- a person reaching Age Pension age during September is treated as age-eligible for the September end-of-month pension calculation,
- a rule change effective during a month applies to the end-of-month transaction if it is effective by that date.

Balance returns for the month use the account phase/status applicable after any start-of-month transitions. A super-access event that occurs later during the month may permit an end-of-month withdrawal, but it does not retrospectively change the return applied earlier in that month.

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

All normal forecast outputs are converted to as-of-date real dollars before display. This follows the useful presentation principle in ASIC RG 276 that future retirement estimates should be understandable in today's dollars; this specification uses RG 276 as a design benchmark and does not claim that the application falls within or complies with that relief framework.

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
- optional real salary growth may be supplied per person.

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

Annual salary sacrifice and annual tax deductions grow with inflation only.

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

The UI/methodology must state that actual future published indexed values may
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

### 4.8 Numeric precision and rounding

Financial calculations use full JavaScript numeric precision. Do not round intermediate balances to cents, dollars, or displayed values unless the applicable government rule explicitly requires a statutory rounding step.

Comparisons and solvers must use unrounded internal values.

Required conventions (display precision applies only to what the UI shows):

```text
solver monetary tolerance              $1
headline projected monetary values     nearest 3 significant figures
detailed future projected values       nearest $100 for display
current balances / user inputs          nearest $1 for display/input
statutory thresholds                    display exact rule value
percentage inputs                       up to 2 decimal places (e.g. 5.84%)
internal percentages                    unrounded supplied/stored value
```

The three-significant-figure headline convention is adopted as an anti-false-precision presentation principle consistent with ASIC RG 276's treatment of retirement estimates. It is a display rule only and must never feed back into the calculation engine.

Government-rule modules may implement different rounding where legislation or official calculation methods require it.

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
- `nonSuper.futureAdditionsOwnershipShareByPerson` is the owner of every future ordinary/direct addition to non-super, including released excess offset and the direct remainder after debt recycling. For a couple it is one of three choices: Person A, Person B or Joint 50/50 (`1/0`, `0/1`, `0.5/0.5`).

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

Debt recycling is **not** compatible with `prioritiseOffsetDuringAccumulation === true`. Those are alternative working-period uses of the same household cash, so the exclusion is household-wide: if any mortgage has `prioritiseOffsetDuringAccumulation === true`, no mortgage may have debt recycling enabled. The UI must prevent that combination and domain validation must reject it independently.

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

The built-in example/default values may use DHHF as a reference diversified-growth portfolio. DHHF is **not** special-cased in the calculation engine, and every return/composition field remains user-editable. Product defaults must be versioned separately from government rule data and presented as assumptions, not recommendations.

The model's deterministic return path must use the derived effective return from §7.9 consistently in accumulation, present-value discounting/projection and retirement simulation. The engine has no after-tax return inputs.

Saved drafts that hold after-tax return assumptions from an earlier schema are migrated without inverting them, as `UI_DESIGN.md` §23 ("Legacy investment-return migration") defines.

`targetAge` uses the policy:

```text
projection ends when the youngest household member reaches targetAge
```

`projectionEndDate` is the first day of the month in which the youngest household member reaches `targetAge`. That month is the final projected month and is processed in full under the month-end convention (§4.3). The engine must return `projectionEndDate`, and it must fall on or after the first projection month (§4.1).

`targetEndingBalanceReal` applies to **ending investable assets**: non-super, super in every phase whether or not its owner could access it at the projection end, and any remaining retirement cash reserve. It excludes the ring-fenced offset/emergency cash. The emergency cash may still be reported as part of total household assets/estate value, but it is not available to satisfy retirement spending or the investable legacy target in v1.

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
- the reserve still included in Age Pension financial-asset/deeming treatment and ending accessible wealth where applicable.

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

Zero-return or positive-return recovery periods may continue using reserve cash while the cumulative reference market remains below `1.0`.

Once recovery is reached, resume the ordinary withdrawal order and leave any remaining retirement reserve untouched.

If the reserve is exhausted before recovery, clamp it at zero and immediately fall back to the ordinary invested-asset withdrawal order even while the reference market remains underwater.

The retirement cash reserve may fund ordinary living costs and scheduled mortgage cash obligations while protection is active because it is accessible cash. It must never create access to otherwise inaccessible super.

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
                                                  if I < individualPhaseInLimit
  levyRate × I                                    otherwise
```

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

The analytical layer is used for accumulation, PV estimation and a rigorously optimistic pre-super rejection bound. It does not define retirement feasibility. The normal forward retirement simulation taxes the modelled investment income actually generated by each person's attributed balance.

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

This is a deterministic modelling convention, not a claim that real funds stop distributing income in down markets. It prevents fictional negative distributions and negative franking and is required for the analytical optimistic-bound proof in §14.9.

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

For the retirement analytical bound, zero non-investment income plus full refundable franking is intentionally optimistic relative to the authoritative progressive ordinary-tax calculation as long as the supported retirement tax context contains no additional taxable non-investment income. This direction is used only as specified in §14.9.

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

Working accumulation and analytical/PV helpers must use the same balance-independent derived return conventions. The authoritative normal retirement simulation must use the same gross market-return assumption, ownership attribution, franking assumption and continuous future-CGT approximation, but settles ordinary non-super tax progressively as specified above.

The analytical and authoritative paths are therefore intentionally not required to produce the same retirement balance. Their roles are different: analytical calculations estimate and explain, and supply the optional proven lower bound of §14.9; the authoritative normal simulation determines feasibility.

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

#### 7.11.1 Opening offset cash available to allocate

The standalone calculator's offset input is **allocatable strategy cash currently held in offset**, excluding any emergency/protected cash the user does not want included in the comparison.

At standalone model start, the same opening amount is immediately allocated by strategy:

```text
Offset
→ remains offset

Direct Invest
→ direct non-super investment
→ ordinary/direct ownership

Debt Recycle
→ recycling pool / offset
→ apply the selected strategy's planned-split rules immediately
→ for fixed strategies, recycle each planned split that opening cash can fully fund
→ for Stepped, recycle directly fundable planned splits without manufacturing a carry sale at model start
→ continue in the same opening boundary while another permitted direct recycling action can be fully funded or private debt reaches zero
```

For the user-facing **Stepped** approach, §7.11.4 defines the planned split structure, the `$25k` carry cadence, the waiting rules and the opening-cash order.

Opening cash that is invested or recycled must not also remain as offset cash. In Debt Recycle, opening cash left once private debt reaches zero is invested directly in the same opening boundary, under Direct-investment ownership. This standalone input is distinct from FIRE's `currentOffsetBalance`, which includes the Emergency-fund decomposition defined in §5.5.

#### 7.11.1A Standalone Offset useful-cap rule

The standalone Offset strategy does not accumulate cash above the amount that can reduce mortgage interest.

Its useful offset cap is the outstanding mortgage principal in that scenario:

```text
usefulOffsetCap = max(0, grossMortgageDebt)
```

At model start and every later monthly boundary:

```text
cash available to Offset
→ fill offset only up to usefulOffsetCap
→ immediately invest any excess using Direct-investment ownership
```

When scheduled P&I reduces the mortgage while the loan is already fully offset, any offset cash that becomes surplus to the lower outstanding principal is released to direct investment rather than remaining as economically useless offset cash.

Therefore direct investing can begin before legal mortgage payoff. Once the mortgage reaches zero, all remaining and future investable strategy cash continues as direct investment under Direct-investment ownership.

#### 7.11.1B Standalone comparison horizon and interest-rate sensitivity anchor

The standalone comparison must use whole 12-month intervals from the model start rather than append a partial final year solely because the baseline mortgage would finish part-way through an annual chart interval.

First derive the baseline scheduled mortgage payoff month count from the opening mortgage balance, annual interest rate and scheduled monthly repayment, ignoring offset benefits and all strategy effects:

```text
baselinePayoffMonths = whole monthly repayment boundaries until scheduled payoff
```

Then define the common standalone comparison horizon as:

```text
comparisonMonths = 12 × ceil(baselinePayoffMonths / 12)
comparisonDate = modelStartDate + comparisonMonths
```

If the baseline payoff already falls exactly on a 12-month anniversary, do not extend it by another year.

All standalone strategies continue to this same comparison date. If a mortgage is repaid before that date, the released scheduled repayment and other eligible cash follow the post-payoff direct-investment rules. Rounding the comparison horizon must not change mortgage amortisation before payoff or create synthetic mortgage payments after payoff.

The annual wealth chart therefore uses model-start and 12-month-anniversary checkpoints through `comparisonDate`, with no partial-year terminal point, and its final point must reconcile to the terminal scenario result.

For standalone interest-rate sensitivity, preserve the mortgage's internally derived **amortisation term**, rather than forcing the user to calculate a new repayment manually.

From the current opening balance `P`, scheduled repayment `A` and monthly mortgage rate `r = annualInterestRate / 12`, derive an internal remaining term in months:

```text
if r = 0:
  baselineAmortisationTermMonths = P / A
else:
  baselineAmortisationTermMonths =
    -ln(1 - (P × r / A)) / ln(1 + r)
```

This requires `A > P × r`, consistent with the standalone amortising-loan validation.

When the user changes only the mortgage interest rate, keep `baselineAmortisationTermMonths` fixed and recalculate the scheduled repayment:

```text
newMonthlyRate = newAnnualInterestRate / 12

if newMonthlyRate = 0:
  repayment = P / baselineAmortisationTermMonths
else:
  repayment =
    P × newMonthlyRate
    / (1 - (1 + newMonthlyRate)^(-baselineAmortisationTermMonths))
```

Preserving the continuous amortisation term makes an interest-rate round trip return to the original repayment up to floating-point precision, while preserving the same scheduled payoff month. Use full numeric precision for the scenario calculation. Any display rounding must not cause the derived payoff month to move. A shared pure model helper owns the term/repayment calculation; React must not implement independent mortgage algebra.

This term anchor is an interaction convenience, not an engine input. The calculation engine remains deterministic from the mortgage balance, rate and repayment it receives. When the user manually changes the balance or scheduled repayment, the UI re-derives `baselineAmortisationTermMonths` from those current mortgage facts. Subsequent interest-rate-only changes preserve that re-derived term. The separate monthly-excess-cash assumption is not automatically changed by an interest-rate edit; it remains the user's stated amount available after the recalculated scheduled repayment.

#### 7.11.2 Ownership source follows funding source

Standalone and FIRE ownership semantics are aligned:

```text
non-borrowed investment purchase
→ ordinary/direct ownership

purchase funded by recycled borrowing
→ debt-recycling ownership
```

Debt-recycling ownership applies only to recycled holdings and deductible-interest attribution. It does not take over later non-borrowed investments merely because they occur inside a Debt Recycle scenario.

Therefore, once private debt reaches zero, later direct investments in the standalone DR scenario use Direct-investment ownership while existing recycled holdings remain attributed to DR ownership.

#### 7.11.3 Fixed standalone DR approaches and loan-split structure

Fixed `$25k`, `$50k`, `$100k` and `$200k` approaches are buy-and-hold.

The selected fixed size describes the **physical/modelled loan split structure**, not merely the amount of the next recycling event.

For opening loan balance `L` and fixed split size `F`, construct:

```text
floor(L / F) standard splits of size F
+
one final residual split if L mod F > 0
```

Therefore:

```text
loanSplitsRequired = ceil(L / F)
```

Examples:

```text
$460k loan with $50k splits
→ 9 × $50k + $10k final
→ 10 loan splits required

$900k loan with $200k splits
→ 4 × $200k + $100k final
→ 5 loan splits required
```

The final residual split is a real modelled split for the strategy comparison even when it is smaller than the selected standard size.

The standalone result must expose:

```text
loanSplitsRequired
```

meaning the number of modelled physical/purpose-specific loan splits implied by the selected strategy for the opening home-loan balance.

This is the lender-complexity metric. It is **not** the maximum number of currently deductible/investment-purpose splits and is **not** a recycling-event count.

The count is structural and must not rise or fall as investments are sold, debt purpose changes, or the simulation progresses.

Product-specific lender limits, fees, minimum split sizes, account-closing mechanics and administration remain outside the model.

#### 7.11.4 Stepped loan structure and $25k carry/consolidation mechanics

The user-facing name is **Stepped**. Internal enum/type identifiers containing `ladder` are implementation details and must not appear in the UI.

##### Planned Stepped loan split structure

Stepped starts from the standard sizes:

```text
$25k
$50k
$100k
$200k
$400k
$800k
...
```

There is **at most one physical/modelled split of each standard size**.

Do not create duplicate standard Stepped splits such as:

```text
$25k + $25k
$50k + $50k
```

The split structure must sum exactly to the opening home-loan balance without adding artificial debt.

Do **not** add `$1` or any other artificial amount to avoid a boundary case.

Build the structure greedily from the smallest standard split upward, with at most one final residual split.

Before adding a standard split `S`, let:

```text
R = loan balance still unallocated to planned splits
remainderAfterS = R - S
```

If `R <= S`, make `R` the final split and stop. When `R` equals `S`, that final split is the standard rung `S` (it can be a carry target), not a residual split.

Otherwise, if adding `S` would leave `remainderAfterS` equal to a standard split size already included in the structure or equal to `S` itself, do **not** add `S`; make the full current `R` the final residual split and stop.

Otherwise add `S`, reduce `R`, double `S`, and continue.

This avoids duplicate standard split sizes while keeping the loan balance exact.

Required examples:

```text
$200k loan
→ $25k + $50k + $125k final
→ 3 loan splits required

$400k loan
→ $25k + $50k + $100k + $225k final
→ 4 loan splits required

$423k loan
→ $25k + $50k + $100k + $200k + $48k final
→ 5 loan splits required

$900k loan
→ $25k + $50k + $100k + $200k + $400k + $125k final
→ 6 loan splits required

$929k loan
→ $25k + $50k + $100k + $200k + $400k + $154k final
→ 6 loan splits required
```

A final residual split can be non-standard and smaller than an earlier standard split. It exists only to make the planned loan structure sum exactly to the opening loan balance.

##### Structural split count

For Stepped:

```text
loanSplitsRequired = number of planned Stepped loan splits
```

This number is fixed from model start.

Changing a split's debt purpose from private to deductible, selling a linked investment, or carrying recycled debt into a higher rung does not create or destroy the underlying modelled lender split.

The operational simulation tracks separately which planned splits are currently private or deductible, but the user-facing lender-complexity metric remains the structural `loanSplitsRequired`.

##### Direct cash-funded recycling and normal $25k carry cadence

While standard Stepped rungs remain available, the normal fresh-cash unit of progress is:

```text
$25k
```

Cash that can directly fund the next private planned split in Stepped order does not need a sale and is not subject to the >12-month holding rule.

At each supported strategy boundary, process the planned Stepped structure in deterministic ladder order rather than optimising across arbitrary subsets. Directly recycle the next private planned split when pool cash can fully fund it. Continue while the next permitted planned split can be directly funded.

Do not skip ahead merely because a larger private split also fits the pool; the Stepped strategy is a defined sequence, not a cash-allocation optimiser.

As a guard, the recycling loops for fixed and Stepped approaches stop the calculation with an error after 100,000 recycling events in one month. Supported inputs never reach this limit; it is not a cap on the result.

After immediately permitted cash-funded actions, the normal incremental Stepped mechanism uses the remaining pool cash and the binary carry rules below.

The active deductible standard rungs behave like a binary counter when progression is being funded in ordinary `$25k` increments.

Examples, ignoring investment gain/loss and tax for illustration:

```text
fresh recycled amount    active deductible standard rungs

$25k                      $25k
$50k                      $50k
$75k                      $50k + $25k
$100k                     $100k
$125k                     $100k + $25k
$150k                     $100k + $50k
$175k                     $100k + $50k + $25k
$200k                     $200k
```

There is never more than one active physical split of a given standard size because only one such split exists in the planned loan structure.

When the `$25k` split is the next private planned rung and pool cash can fund it, recycle it directly without a sale.

When the `$25k` split is already deductible, progressing by another `$25k` requires a **carry** into the first higher standard rung that is currently private.

To carry into target standard rung `T`:

1. all lower standard rungs required by the binary carry are already deductible;
2. their linked recycled investments must all satisfy the strict >12-month sale condition;
3. sell those required lower-rung investments;
4. pay modelled realised CGT from proceeds;
5. return the sold holdings' remaining linked deductible principal to private/NDD character;
6. combine after-tax sale proceeds with recycling-pool cash; and
7. recycle the existing planned target split `T`.

Example:

```text
active deductible splits:
$50k + $25k

new pool cash:
$25k

target:
$100k
```

If both linked holdings are eligible and after-tax proceeds plus pool cash can fully fund the `$100k` target:

```text
sell $50k and $25k investments
return their linked deductible principal to private character
recycle the existing $100k loan split

active deductible standard rungs:
$100k
```

This is why the strategy can normally progress after another `$25k` of fresh cash without requiring dozens of permanent `$25k` loan splits.

Actual required pool cash can differ from exactly `$25k` because investment returns and realised tax affect sale proceeds. The funding test uses actual after-tax proceeds.

##### Carry blocked by holding age or funding

The model must never create a duplicate standard split merely to keep investing.

If the next `$25k` increment would require a carry but any required lower-rung holding is not more than 12 months old:

```text
no sale
no duplicate standard split
no debt-character change
pool cash waits
```

Likewise, before a carry, prove:

```text
pool
+ after-tax proceeds of all required lower-rung holdings
>= target planned split balance
```

If the funding test fails:

```text
no sale
no realised CGT
no debt-character change
pool cash waits
```

Do not sell an arbitrary subset or choose parcels to optimise tax.

The carry set is determined by the occupied lower standard rungs required to reach the first available higher standard rung.

##### Carry debt accounting

For the lower-rung holdings sold in a successful carry let:

```text
L = sum of remaining linked deductible principal
P = private debt immediately before reclassification
T = amount recycled into the target planned split
```

Apply:

```text
private debt after sold linked debt returns to NDD = P + L
private debt after target recycle                  = P + L - T
deductible debt net change                         = T - L
gross mortgage debt                                = unchanged
```

The newly recycled private debt attributable to the carry is:

```text
T - L
```

not gross target `T`.

Under the ideal principal-only illustration, `T - L` is normally the next `$25k` increment. Scheduled P&I and the final residual case can make the actual amount differ.

##### Final residual split

The optional final residual split is a terminal edge-case split, not another standard binary rung.

Once no further standard rung in the planned structure can accept a normal `$25k` carry, the residual split is recycled only when the strategy can fully fund its remaining private balance under the cash/debt rules above.

Do not create a duplicate standard split to avoid waiting.

Because the final residual exists specifically to avoid duplicate physical split sizes and artificial `$1` debt, this terminal step can require more than `$25k` of fresh pool cash.

This is an accepted edge-case trade-off.

##### Opening cash

Opening allocatable cash uses the same planned split structure.

Apply opening cash in deterministic Stepped ladder order. Directly recycle each next private planned split that the pool can fully fund, without manufacturing a sale/CGT event merely to mimic a later carry.

Example:

```text
planned standard splits include $25k, $50k, $100k, ...

opening pool = $75k
→ directly recycle $25k
→ directly recycle $50k
→ pool = $0
```

If the next planned split cannot be directly funded, residual opening cash remains in the pool and follows the normal carry/waiting rules.

If opening allocatable cash equals the full private loan balance, recycle every planned split immediately in the opening boundary.

For a `$900k` loan the planned Stepped structure is:

```text
$25k + $50k + $100k + $200k + $400k + $125k final
```

and all six splits become deductible immediately when `$900k` opening allocatable cash is available.

With identical ownership and no fees, this full-opening case must remain economically equivalent across fixed and Stepped approaches even though the physical loan-split structures differ.

##### Operational holding state

Stepped maintains narrowly scoped state for the recycled investment linked to each currently deductible planned split:

```text
planned split identifier / size
acquisition month
market value
future aggregate cost base
remaining linked deductible principal
DR ownership
```

This is strategy-operational state only, not arbitrary brokerage tax-lot accounting.

The physical planned split structure persists even when its debt purpose changes between private and deductible.

When all private debt reaches zero, the model is allowed (optional) to move the remaining holdings to ordinary aggregate investment state for later compounding and reporting, but doing so must not change `loanSplitsRequired`.

#### 7.11.4A Standalone progressive ordinary investment-tax settlement

This subsection applies **only** to the standalone Debt Recycling calculator. It does not change the core FIRE return-drag architecture in §7.9 or the FIRE deductible-interest treatment in §7.10.

The standalone calculator explicitly simulates gross investment balances, distributions, franking credits and deductible interest. Because it is not inside the FIRE PV/funding-gap solver, its ordinary investment-tax calculation depends on the dollar amount of investment income.

Do **not** use the §7.9.2 fixed marginal investment-tax-rate approximation for standalone ordinary investment income. Investment income must be allowed to move an owner through supported progressive income-tax and Medicare thresholds.

For each owner and Australian financial year, maintain internal cumulative strategy-tax state for:

```text
grossed-up taxable investment income YTD
franking credits YTD
deductible interest YTD
```

These are internal projection accumulators only. Do not add user-facing YTD tax inputs. The entered annual taxable income remains the person's baseline **non-investment** taxable-income context for the financial year. The standalone form does not split that amount into labour and other income, so the whole baseline is also treated as net labour income for WATO (§7.5). For a partial first or final financial year, use only investment income, franking and deductible interest generated by the modelled months; do not invent pre-projection YTD investment activity.

For owner `p`, after each month's investment income and deductible interest have been accumulated, conceptually calculate:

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

Use the shared resident tax engine, supported offsets and Medicare logic. Taxable-income floors and other tax-engine details must follow the shared tax implementation rather than being recreated in Debt Recycling code.

`investmentIncomeTaxYtd_p` can be negative where refundable franking credits exceed the incremental tax attributable to investment income. Do not clamp a valid refund to zero.

The monthly cash tax effect is the change in the cumulative YTD liability since the previous modelled month in the same financial year:

```text
monthlyNetOrdinaryStrategyTax_p =
  netOrdinaryStrategyTaxYtd_p
  - priorNetOrdinaryStrategyTaxYtd_p
```

A positive amount is tax paid from strategy cash; a negative amount is a tax refund/benefit added to strategy cash. Reset the standalone YTD accumulators at the Australian financial-year boundary. This is a smooth tax-accrual convention for long-range modelling, not a prediction of ATO assessment/payment dates.

For reporting, retain separate cumulative components:

```text
investment-income tax / refund
deductible-interest tax benefit
```

Their monthly reported amounts are the corresponding changes in the cumulative YTD values. This decomposition must reconcile exactly to the net ordinary strategy-tax cashflow and must not calculate the deduction benefit independently from a stale fixed marginal rate.

For Joint 50/50 ownership, attribute investment income, franking credits and deductible interest to each owner before calculating tax, then sum the resulting household cash effects.

Actual Stepped consolidation CGT remains outside this ordinary-investment-tax accumulator. It continues to use the actual-sale treatment in §7.11.5: entered accumulation-period taxable income plus the realised gain under the project's future-CGT methodology, with tax paid from sale proceeds. Do not also include that realised gain in the ordinary distribution accumulator.

The standalone distribution model remains deliberately generic. `incomeReturnShare` and `frankingCreditRate` approximate the taxable income/franking characteristics of the investment; v1 does not separately model FITO, fund-distributed capital gains or AMIT tax-statement cost-base adjustments. Those omissions must not be silently approximated as extra tax credits or parcel events.

#### 7.11.5 Standalone embedded-CGT tax context

The standalone calculator distinguishes an **actual projected sale** from the **embedded CGT liability used only to report after-tax wealth**.

For ordinary investment income, franking and deductible-interest tax effects during the standalone projection, use the progressive owner-level YTD settlement in §7.11.4A against the person's entered baseline non-investment taxable-income context.

For an **actual Stepped consolidation sale during the projection**:

```text
realised gain
→ use the owner's entered baseline taxable-income context
→ apply the project's assumed future CGT methodology
→ pay the modelled realised tax from sale proceeds
```

This reflects that the modelled sale is an actual accumulation-period strategy event.

For **unrealised embedded CGT used in any standalone wealth snapshot or at the fixed comparison date**, do not assume the person's current employment income continues into the eventual disposal.

Use a retirement-disposal tax context:

```text
employment / baseline labour income = $0
+
the modelled taxable capital gain
→ apply the project's assumed future CGT methodology
```

The projected gain itself remains taxable. Continue to apply the future-CGT rules specified in §7.9, including the modelled 30% minimum income-tax component and supported Medicare treatment where applicable. Setting employment income to zero does not mean terminal CGT is zero.

This is a reporting assumption about the eventual disposal of buy-and-hold assets. It does not trigger a sale, reduce the gross investment balance, change future compounding, reset cost base, or create strategy cash.

Apply this same retirement-disposal tax context to:

- terminal embedded CGT for Direct Invest;
- terminal embedded CGT for Offset-mode direct investments;
- terminal embedded CGT for fixed DR buy-and-hold investments;
- terminal embedded CGT for unsold Stepped/recycled holdings; and
- embedded CGT used in the standalone wealth-over-time chart or other intermediate after-tax wealth snapshots.

For Joint 50/50 ownership, attribute the unrealised gain 50/50 and calculate each person's embedded liability independently under the same zero-employment-income disposal context.

Do not add a separate user input for retirement income or assumed CGT-sale income in V1.

#### 7.11.6 No generic annual sell/rebuy dimension

The standalone V1 scenario matrix does not contain a generic `annual_sell_rebuy` investment-realisation dimension. Direct Invest, Offset post-payoff investing and fixed DR approaches are buy-and-hold; only the conditional Stepped consolidation rule creates a voluntary projected sale.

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

This On/Off state is presentation/draft state, not an engine input.

For couples, values and headroom remain person-specific even when the UI uses one household-level Extra super contributions toggle.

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
- maximum contribution base uses its statutory AWOTE-based indexation/rounding,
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

Therefore the Emergency fund normally reduces private/non-deductible interest first. If private debt reaches zero while the mortgage continues, remaining offset cash may reduce deductible-debt interest. Only deductible interest actually incurred after this ordering enters the tax calculation.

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

Allocate `baselinePrincipalPaid` pro rata across opening private and deductible debt. Apply the private-offset interest saving as additional private principal reduction and the deductible-offset interest saving as additional deductible principal reduction. Cap all reductions so neither component becomes negative and their sum equals closing gross principal.

A recycling transaction changes debt character but not gross debt:

```text
privateDebt     -= recycledAmount
deductibleDebt  += recycledAmount
grossDebt        unchanged
```

`openingOffsetBalance` is working-strategy-specific:

- when `prioritiseOffsetDuringAccumulation` is false, it is the Emergency fund after model-start allocation of current excess offset to direct investment or debt recycling;
- when `prioritiseOffsetDuringAccumulation` is true, it is the Emergency fund plus retained useful excess offset.

`mortgageAtRetirement` does not determine the working-period offset balance.

Offset cash above principal produces no additional interest benefit.

Fees are cash expenses but do not reduce principal unless explicitly specified by a future feature.

If the scheduled repayment is insufficient to cover modelled interest, v1 treats the input as an unsupported/invalid amortisation scenario rather than silently modelling negative amortisation. The final repayment is reduced to the amount required to clear remaining principal plus that month's interest; do not overpay the loan.

The mortgage ends when principal reaches zero. Because the ring-fenced offset lowers interest while the scheduled repayment remains unchanged, the mortgage may be repaid earlier than it would be without the offset.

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

This is one asset/debt-character reallocation. The same current excess-offset dollar must not remain in offset and also appear as an investment.

#### Useful offset capacity

At any month-end while `prioritiseOffsetDuringAccumulation === true`:

```text
targetOffsetBalance =
  max(Emergency fund, closingPrincipalBalance)
```

If modelled offset exceeds this target because principal has fallen:

```text
releasedExcessOffset =
  modelledOffsetBalance - targetOffsetBalance
```

Move `releasedExcessOffset` to non-super investments.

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

The only invalid working-strategy combination is:

```text
prioritiseOffsetDuringAccumulation === true
AND debtRecycling.enabled === true
```

#### `continue_repayments`

Scheduled repayments and fees continue until gross principal reaches zero. The offset balance at retirement is whatever the working-period strategy has produced, subject to the protected Emergency fund and useful-offset rules.

If debt recycling remains present after retirement, deductible interest continues to be based on actual deductible interest after NDD-first offset ordering. Retirement drawdowns may reclassify deductible debt under §13.5. No new debt-recycling transactions are initiated after retirement.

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

Only assets legally accessible at the opening of the retirement month may fund `remainingMortgagePayoff`.

After payoff, and before testing/funding any selected retirement cash reserve:

- mortgage principal becomes zero,
- excess offset becomes zero,
- no mortgage interest is accrued for that retirement month or later,
- no scheduled mortgage repayment is generated for that month or later,
- no later mortgage fees are generated,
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
- if super is already accessible, the remaining payoff belongs to the post-access retirement funding problem and accessible super may contribute.

Under `continue_repayments`, each scheduled mortgage cash flow falls into the accessibility period in which it occurs.

This is the key rule:

> Future inaccessible super cannot reduce mortgage or living-cost capital required before super access, but once super is accessible it may fund both living costs and mortgage obligations.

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

For `continue_repayments`, the model-start transfer of current excess offset into non-super is a single asset reallocation; the same cash must not remain in offset state.

## 13. Monthly accumulation simulation

The engine first constructs the household's path while employment continues using the month convention in Section 4.

For each month:

1. load opening balances and debt state,
2. apply any start-of-month transition events such as a retirement-date mortgage payoff,
3. determine end-of-month ages/eligibility and applicable rules,
4. accrue investment returns on balances remaining after start-of-month transitions,
5. accrue mortgage interest on the offset-adjusted interest-bearing balance if the mortgage still exists,
6. apply monthly employment cash flow and monthly super contributions,
7. apply Age Pension/non-employment income where applicable,
8. pay living expenses,
9. pay scheduled debt repayments/fees where the debt still exists,
10. apply retirement withdrawals or allocate working-period cash surplus according to the selected mortgage strategy,
11. update debt principal and account balances,
12. record warnings and closing state.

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

When `prioritiseOffsetDuringAccumulation === false` and debt recycling is disabled, current excess offset and later eligible positive working surplus are invested directly using ordinary/direct ownership.

When debt recycling is enabled, current excess offset at model start and the portion of each later **working-period** positive surplus that the existing FIRE allocation logic would otherwise invest in non-super are continuously recycled while private debt remains:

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

The recycled addition uses the debt-recycling ownership choice. The direct remainder uses ordinary/direct ownership. Once private debt reaches zero, all later non-super additions are direct.

No new debt-recycling transaction is initiated after the household retires. Existing deductible debt and debt-recycled investments continue to be tracked through retirement, including deductibility reclassification on drawdown under §13.5.

The Emergency fund is never recycled.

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

When `prioritiseOffsetDuringAccumulation === true`, after the month's scheduled principal movement:

```text
targetOffsetBalance =
  max(Emergency fund, closingPrincipalBalance)
```

If current/modelled offset exceeds that target, transfer only the excess offset to ordinary/direct non-super investments.

Then allocate positive remaining working cash surplus:

```text
remainingOffsetCapacity =
  targetOffsetBalance - currentModelledOffsetBalance

allocationToOffset =
  min(positiveWorkingCashSurplus, remainingOffsetCapacity)

allocationToNonSuper =
  positiveWorkingCashSurplus - allocationToOffset
```

Once the useful offset target is full, all further positive working surplus is invested directly in non-super.

When `prioritiseOffsetDuringAccumulation === false`, positive working surplus that the ordinary FIRE allocation would send to non-super is not retained in offset:

- with debt recycling disabled, invest it directly using ordinary/direct ownership;
- with debt recycling enabled, route it through the continuous recycling rule in §13.1 while private debt remains, then invest any remainder directly.

The working-period deductible-interest tax benefit in §7.10 is household cash. When positive, it joins the normal working cash-surplus calculation and can therefore itself be recycled while private debt remains. Do not add it a second time as an investment contribution.

The Emergency fund is never released or recycled.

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

Market returns, franking and explicit tax/refund cashflows change the debt-recycled investment market balance but do not by themselves reclassify deductible debt. Reclassification occurs when the model explicitly removes value from the debt-recycled investment pool for spending, reserve creation or another non-investment use while the mortgage continues.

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

This models the principle that deductibility follows the proportion of the linked investment position still held, not the dollar sale proceeds compared with original borrowing. If the linked debt-recycled investment pool is fully withdrawn, all remaining linked deductible debt is reclassified to private/non-deductible debt.

The ordinary retirement withdrawal rule remains household/person pro-rata. Within each person's attributed non-super, the explicit reduction is pro rata across ordinary/direct and debt-recycled sub-balances. Therefore the model does not preferentially sell direct investments merely to preserve deductibility.

A retirement cash-reserve carve is also an explicit transfer out of invested non-super. If the mortgage continues, any pro-rata amount removed from debt-recycled investments triggers the same deductibility reclassification before the subsequent retirement simulation.

Under `mortgageAtRetirement === 'pay_off'`, the retirement-start transition clears both private and deductible debt. Asset sales needed to fund that payoff therefore do not require a separate intermediate deductibility reclassification. Any debt-recycled investments remaining after the mortgage is cleared retain their existing ownership but are unleveraged and have zero linked deductible principal.

This unit-equivalent rule is a planning approximation. It does not reconstruct actual security units, loan accounts, redraw tracing or legal deductibility records.

## 14. FIRE capital requirement and FIRE date

Core FIRE is defined by the **earliest candidate month whose full normal retirement simulation is feasible** under the model's accessibility, tax, mortgage, super, Age Pension and ending-balance rules.

The analytical PV machinery remains part of the product because it provides:

- a cheap optimistic pre-super rejection bound where formally valid;
- a familiar living/mortgage/post-super capital decomposition;
- a signed post-super analytical gap for explanation and diagnostics.

It does not independently define `financialIndependenceDate` after the progressive-retirement-tax revision.

### 14.1 Accessibility periods

Retirement funding remains organised around the dates on which additional assets become legally accessible.

For a two-person household the timeline may be:

```text
candidate retirement
    │
    ├── Period 1: no super accessible
    ├── Period 2: Person A super accessible
    ├── Period 3: Person B super accessible
    ├── later Age Pension/rule events
    └── projection end
```

Super access is represented as a transaction instant, not only as a calendar-month label.

Conceptually:

```ts
type MonthInstant = 'start_of_month' | 'end_of_month';

interface FirstAccessibleSuperPoint {
  month: ISODate;
  instant: MonthInstant;
  returnPeriodsFromCandidateStart: number;
}
```

If any person's super is accessible at the opening of the candidate retirement month, the first-access point is `start_of_month` with zero return periods. Otherwise use the earliest month in which super can fund that month's end-of-month cash flow; the first-access point is `end_of_month` and includes that month's return period.

Opening-of-month obligations cannot use super that becomes accessible only later during the same month.

These accessibility boundaries apply both to the analytical estimate and to the authoritative simulation.

### 14.2 Analytical pre-super living-cost estimate and optimistic bound

Calculate the analytical PV at the candidate date of non-mortgage living cash flows that occur before first accessible super.

Use the balance-independent analytical retirement non-super return schedule from §7.9. That schedule uses zero non-investment taxable income and full supported franking refunds, plus the existing continuous future-CGT approximation.

```text
analyticalPreSuperLivingCapitalAtFire =
  PV_nominal(
    living cash flows before first accessible super,
    analyticalRetirementMonthlyReturnSchedule
  )
```

Under the supported normal-return decomposition in §7.9, and while the retirement tax context contains no taxable non-investment income, this analytical ordinary-tax treatment is optimistic relative to the progressive normal simulation:

```text
analytical after-tax ordinary return
>= authoritative progressive after-tax ordinary return
```

Therefore the corresponding pre-super PV is a lower bound on the capital required by the authoritative normal simulation.

This direction must be protected by tests. If a future feature invalidates the proof, the bound must be disabled for rejection rather than used heuristically.

### 14.3 Analytical pre-super mortgage estimate

Calculate the mortgage component that must be funded before first accessible super using the existing accessibility and mortgage-strategy rules.

For `continue_repayments`, include scheduled repayments/fees occurring before first accessible super.

For `pay_off`, preserve the Emergency fund, apply any eligible excess offset once under the mortgage contract, and classify only the remaining payoff by accessibility. If super is already accessible at the opening retirement instant, that remaining payoff belongs to the post-access problem rather than the pre-super analytical component.

The Emergency fund is never used as payoff funding.

The sum:

```text
optimisticPreSuperBound =
  analyticalPreSuperLivingCapitalAtFire
  + analyticalPreSuperMortgageCapitalAtFire
```

may safely reject a candidate only while §14.2's optimistic-return proof applies.

### 14.4 Analytical signed post-super-access funding gap

Retain `postSuperFundingGapAtFirstAccessReal` as an **analytical explanatory measure** at `firstAccessibleSuperPointAtCandidate`.

It answers:

> Under the balance-independent analytical return approximation, how much additional accessible capital would be required, or could theoretically be removed, from the normalised first-access state while still satisfying the later retirement plan?

The normalised first-access state and signed-capital conventions remain as previously defined: pre-access cash flows are treated as already funded, the investable non-super baseline is zero, and signed capital `x` is added/removed at first access.

The analytical post-access simulation includes later super access, mortgage obligations, Age Pension, target ending balance and other supported retirement rules, but uses the analytical/effective return-tax treatment rather than the progressive owner-level retirement tax state.

A negative analytical gap is informative only and never offsets pre-super accessibility requirements.

### 14.5 Analytical signed-gap solver

Retain deterministic bisection for the analytical signed post-super gap:

```text
method: bisection
monetary convergence tolerance: $1 internal value
maximum iterations: 100
bounds: expand geometrically until a feasible/infeasible boundary is bracketed
failure to bracket: explicit solver/model error
```

The analytical feasibility predicate must remain monotonic in signed added accessible capital. This solver is used for decomposition, diagnostics and reference calculations; it is no longer the candidate FIRE authority.

Do not insert progressive retirement taxation into the old normalised first-access solver without carrying the bridge's person ownership and financial-year tax history. That state loss is precisely why the authoritative calculation now starts at the candidate date.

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

A negative analytical post-super surplus contributes zero.

### 14.7 Analytical capital estimate

The explanatory analytical total is:

```text
analyticalTotalRequiredAccessibleCapitalAtFire =
    preSuperLivingCapitalAtFire
  + preSuperMortgageCapitalAtFire
  + positivePostSuperGapCapitalAtFire
```

All components use a consistent candidate-date nominal basis internally and are returned in as-of real dollars.

This total is **not** the authoritative FIRE threshold after the progressive-retirement-tax change.

### 14.8 Authoritative capital requirement and simulation adjustment

For a candidate date used for headline capital reporting, solve the minimum candidate-start accessible non-super capital whose **full authoritative normal retirement simulation** is feasible.

When FIRE debt recycling is disabled, the solver varies total opening non-super along the candidate's actual person-attributed ownership ray:

```text
candidate ownership proportions
→ preserved while total non-super is varied
```

If that candidate has zero non-super, use the configured ordinary non-super ownership shares as the starting ownership ray.

When FIRE debt recycling is enabled, solver trials must also preserve the direct-versus-debt-recycled linkage rather than scaling a linked asset away while leaving its debt fully deductible.

Let `A` be the candidate's actual total non-super and `x` the trial total.

For `0 <= x <= A`:

```text
scale = x / A

trial ordinary/direct sub-balances = actual ordinary/direct sub-balances × scale
trial debt-recycled sub-balances   = actual debt-recycled sub-balances × scale
```

The reduction in the debt-recycled sub-balance is treated as an immediate pro-rata disposal under §13.5. Reclassify the same fraction of remaining deductible debt to private/non-deductible debt before running the trial simulation. Gross mortgage debt is unchanged.

For `x > A`, keep the actual debt-recycled sub-balances and debt character unchanged and add `x - A` as hypothetical ordinary/direct non-super using the configured ordinary ownership setting. Do not fabricate additional deductible debt merely because the capital solver needs more accessible assets.

If `A === 0`, all positive trial capital is ordinary/direct non-super using the configured ordinary ownership setting.

All other candidate facts remain unchanged, including:

- super balances/access dates,
- gross mortgage principal and offset cash,
- Emergency cash,
- expenses,
- Age Pension rules,
- target ending balance,
- return assumptions,
- retirement tax convention.

Under debt recycling, the private/deductible character of the fixed gross mortgage may change across `x <= A` trials only as the direct consequence of the linked-investment disposal rule above. This behaviour must be included in the solver's monotonicity/boundary tests.

Define:

```text
authoritativeRequiredAccessibleCapitalAtFire =
  minimum opening non-super total
  whose full progressive normal retirement simulation is feasible
```

The supported-domain feasibility predicate is expected to be monotonic in added opening accessible capital. Bisection may be used only with dedicated property/boundary tests covering tax thresholds, Medicare logic, Age Pension thresholds, ownership mixtures, withdrawal transitions, super-access transitions, mortgage states and ending-balance targets. If a future supported feature breaks monotonicity, redesign this solver rather than assuming it.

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

The adjustment may be positive or negative. It is an expected modelling reconciliation, not a `PV_SIMULATION_MISMATCH` error.

### 14.9 Finding `financialIndependenceDate`

The production search remains **strictly sequential by month**. Candidate months must not be skipped or sampled on a coarse grid.

Build the working accumulation path once. For each candidate chronologically:

1. read the actual candidate opening state, including person-attributed non-super balances;
2. construct the analytical pre-super living and mortgage bound;
3. if the optimistic-bound proof applies and accessible non-super is below that bound, reject the candidate without a full retirement simulation;
4. otherwise run the full authoritative normal retirement simulation from the candidate through `projectionEndDate`, starting a fresh retirement financial-year tax state under §7.9.7;
5. the first candidate whose full simulation has no unfunded month and meets the target ending balance is `financialIndependenceDate`.

Conceptually:

```ts
for (const candidate of candidateMonthsInChronologicalOrder) {
  const state = accumulationPath[candidate];

  const bound = tryCalculateOptimisticPreSuperBound(candidate, state);

  if (
    bound.isProvenSafe &&
    state.totalNonSuper < bound.requiredNonSuper
  ) {
    continue;
  }

  const simulation = simulateRetirement({
    startingState: state,
    retirementStartDate: candidate,
    returns: 'normal',
    nonSuperOrdinaryTax: 'person_progressive_fy',
    retirementTaxYtdStart: 'zero_at_candidate',
    retirementCashReserve: 0,
  });

  if (simulation.feasible) {
    financialIndependenceDate = candidate;
    break;
  }
}
```

A PV pass never proves feasibility. A heuristic analytical estimate must never reject a candidate.

After the winning core FI date is found:

- calculate the analytical decomposition in §§14.2–14.7;
- solve the authoritative minimum accessible capital in §14.8 for headline reporting;
- rerun the winning authoritative simulation deterministically as a consistency check.

### 14.10 Authoritative normal retirement simulation

The full monthly retirement simulation is the source of truth for core candidate feasibility and normal/expected retirement projection detail.

It must include:

- person-attributed non-super balances;
- progressive ordinary non-super investment taxation by financial year;
- living expenses;
- selected mortgage strategy;
- current offset and Emergency cash treatment;
- each person's independent super access and retirement-phase commencement;
- withdrawal allocation;
- Age Pension;
- existing continuous future-CGT drag;
- target ending balance.

A candidate is feasible when:

```text
no required month is unfunded
AND no required accessible account/state becomes invalid
AND ending investable assets >= targetEndingBalance
```

Re-running the same candidate with the same inputs must produce the same result. If the returned `financialIndependenceDate` fails an immediate deterministic rerun, expose a calculation-consistency error. Do not compare the analytical capital estimate to the authoritative total as though equality were required.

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

`fireDate` is the earliest reserve-aware feasible candidate at or after both `strategyReadyDate` and `minimumRetirementDateFromExtraWork`. Do not add the extra-work duration again after strategy readiness: time spent working while waiting for reserve readiness counts toward the selected extra-work period. With no selected reserve the same rule applies, with `strategyReadyDate = financialIndependenceDate`.

For each reserve-aware candidate:

1. read the actual working state for that month;
2. apply retirement-start transitions;
3. under `pay_off`, complete the retirement-date payoff first;
4. calculate the full reserve target;
5. reject if accessible non-super after transitions cannot fund the full reserve;
6. split the reserve from person-attributed accessible non-super pro rata;
7. run the authoritative normal progressive-tax retirement simulation with the reserve outside ordinary returns/withdrawals;
8. return the first passing candidate as `strategyReadyDate`.

For final `fireDate`, begin at the later of strategy readiness and the extra-work minimum, rerun the complete reserve-aware test at that month's actual state, and continue sequentially if necessary.

At final `fireDate`, all at-FIRE fields and the authoritative capital requirement are recalculated for that date. The ordinary/base plan must remain feasible without using the retirement cash reserve for ordinary withdrawals.

SOR stressed-return paths are not used by this search.

### 14.12 FIRE number today

`fireNumberTodayReal` is the **authoritative simulation-solved** accessible investable capital required for immediate retirement at the first retirement month permitted by the month-boundary convention.

It is not a current shortfall and is not the future FIRE requirement deflated to today.

Calculate it with the same minimum-opening-non-super solver as §14.8 using the current scenario's super, mortgage, expense, return, ownership, Age Pension and ending-balance state, with no future employment-driven income or contributions.

Ring-fenced Emergency cash and the selected retirement cash reserve remain separate from `fireNumberTodayReal`.

Return `null` with an explicit solver diagnostic if the authoritative minimum-capital solve cannot be completed.

## 15. Retirement spending and withdrawal order

### 15.1 Cash-flow order

Each retirement month follows the general month ordering in Section 4.2. For funding purposes:

1. receive non-employment cash income,
2. calculate/apply Age Pension where eligible,
3. pay living expenses,
4. pay mortgage/debt obligations due that month,
5. fund any remaining shortfall from assets that are legally accessible in that month.

The ring-fenced offset/emergency cash is never part of the withdrawal pool in v1.

### 15.2 Withdrawal policy

v1 uses a deterministic, explicit withdrawal policy rather than optimising tax/Centrelink outcomes.

Default:

1. non-super investments,
2. retirement-phase super,
3. accessible accumulation super.

```ts
allocateRetirementWithdrawal(state, requiredCash, policy)
```

Only accounts accessible under the current accessibility period may be considered.

Alternative strategies may be added later without changing the projection engine.


v1 does not separately gross-up each non-super retirement withdrawal for transaction-level CGT. Expenses are after-tax household spending. In the authoritative normal retirement simulation, ordinary non-super investment income is progressively taxed as it is generated under §7.9, while future CGT remains represented by the separate continuous return-drag approximation.

Therefore `retirementPortfolioWithdrawalsReal` may legitimately equal the household cash shortfall in periods where there is no other modelled non-portfolio income. Differences should arise from actual modelled cash-flow mechanics such as Age Pension and progressive ordinary investment-tax cash, not from a fabricated sale-by-sale CGT gross-up.

The different tax environments of non-super, super accumulation and retirement-phase super remain derived from the before-tax-after-fee return assumptions rather than supplied as three separate after-tax return inputs.

### 15.3 SOR withdrawal override

The base withdrawal policy in §15.2 remains unchanged for the ordinary/base retirement projection.

For SOR scenarios, use the reference-market trigger in §6.2.5.

Before first recovery, while the non-super reference market index remains below `1.0`:

```text
1. retirement cash reserve
2. non-super investments
3. retirement-phase super
4. accessible accumulation super
```

This can include zero-return or positive-return recovery periods while the cumulative reference market remains underwater.

When the reference index first reaches or exceeds `1.0`, reserve protection ends permanently and the base withdrawal order resumes. If the reserve exhausts before recovery, clamp it at zero and immediately use the base order.

The Emergency fund is excluded in all cases.

### 15.4 Minimum pension withdrawals

Detailed statutory minimum account-based pension withdrawals are outside v1. The model treats retirement-phase withdrawals as the amount needed to fund the scenario.

This limitation must be disclosed because actual pension accounts may require withdrawals above modelled spending.

## 16. Age Pension

### 16.1 Eligibility age

Age Pension age is 67 under current rules.

The rule is versioned, not embedded in the projection loop.

### 16.2 Residence assumption

If `assumeAgePensionResidenceEligible` is false, Age Pension is zero.

If true, v1 assumes residence requirements are satisfied and does not reconstruct residence history or social-security agreements.

### 16.3 Couple assessment

For couples, assess household income and assets under couple rules even if only one member has reached Age Pension age, using the applicable Services Australia rules for the situation.

### 16.4 Assessable assets

Age Pension assets must be calculated from a dedicated function rather than equating `investmentBalance` with `assessableAssets`.

```ts
calculateAssessableAssets(state, people, pensionRules)
```

The principal home is excluded from assessable assets under ordinary homeowner rules, but homeownership changes the applicable assets-test thresholds.

v1 assumes the non-super portfolio is assessable.

All mortgage-offset cash that remains in the model — the Emergency fund and retained excess offset under `pay_off` — is an assessable financial asset for Age Pension purposes even though it is unavailable for ordinary retirement spending. Mortgage offset accounts are financial assets under the social-security assessment framework; ring-fencing is a household modelling constraint, not an Age Pension exemption.

The retirement cash reserve is also an assessable financial asset while it remains in the model. Its separate SOR withdrawal rules do not create a Centrelink exemption.

Superannuation assessability is determined by **account phase and Age Pension age**, not by preservation/accessibility status:

```text
isSuperAssessable(person) =
  person.age >= agePensionAge
  OR person.superPhase === 'retirement'
```

- **Accumulation-phase** super is exempt from both the assets test and the income test for as long as its owner is under Age Pension age (67) — this applies even if the person has already met a condition of release (e.g. reached preservation age and retired) and their super is "accessible" under §10. Accessibility and Age Pension assessability are independent concepts and must not be conflated.
- **Retirement-phase** super (an account-based pension, per §11) is assessable **regardless of the owner's age**. Because §11 auto-commences retirement phase as soon as a person's super becomes accessible and the household has retired — which for most FIRE scenarios happens well before Age Pension age — a large share of assessable assets in this model will typically come from retirement-phase super held by people still in their 50s or early 60s.
- For a couple, each partner's super is assessed under this same person-specific rule and then combined for the couple assets/income test in §16.3.

### 16.5 Deemed income

```ts
calculateDeemedIncome(financialAssets, relationshipStatus, pensionRules)
```

`financialAssets` must include all modelled mortgage-offset cash where applicable and any remaining retirement cash reserve. Those balances remain subject to deeming even where the ordinary withdrawal policy cannot spend them.

`financialAssets` must also include each person's assessable superannuation as determined in §16.4 (retirement-phase super always; accumulation-phase super only once that person reaches Age Pension age).

Current reference values from 1 July 2026:

- single: first **$66,800** deemed at **1.25%**, remainder at **3.25%**,
- couple where at least one receives a pension: first **$110,600 combined** at **1.25%**, remainder at **3.25%**.

### 16.6 Income test

Current standard free areas:

- single: **$226 per fortnight**,
- couple: **$396 combined per fortnight**.

Standard taper:

- single: pension reduces by **$0.50 per $1** over the free area,
- couple: each person's pension reduces by **$0.25 per $1** of combined income over the free area, equivalent to **$0.50 combined per $1**.

### 16.7 Assets test

Current full-pension asset thresholds from 1 July 2026:

| Situation | Homeowner | Non-homeowner |
|---|---:|---:|
| Single | $333,000 | $600,000 |
| Couple combined | $499,000 | $766,000 |

The standard assets taper is $3 per fortnight per $1,000 of assets above the applicable free area for a single person, and $1.50 per person in a couple (equivalent to $3 combined).

### 16.8 Maximum pension

Current maximum total normal Age Pension rates before tax (20 March 2026 rates, current on the rule reference date):

- single: **$1,200.90 per fortnight**,
- couple: **$905.20 each / $1,810.40 combined per fortnight**.

The rate payable is the lower amount produced by the income and assets tests, bounded between zero and the maximum rate.

### 16.9 Tax on Age Pension

Age Pension is taxable income, but full retirement-income taxation including SAPTO is outside v1.

For v1 cash-flow purposes, Age Pension may be treated as available cash on the assumption that any tax is immaterial or offset for the modelled household. This must be flagged as an approximation when Age Pension is material to the result.

A future retirement-tax module should replace this approximation.

---

### 16.10 Future Age Pension rule projection

Current point-in-time Age Pension rules are versioned normally.

For long-range deterministic projections:

#### CPI-linked thresholds

Use `statutory_indexation` with the user's inflation assumption as the CPI
projection proxy for:

- assets-test free areas,
- income-test free areas,
- deeming thresholds.

Preserve the applicable statutory adjustment date and rounding/increment rule.

Actual future published thresholds may differ.

#### Deeming rates

Deeming rates are government-set/versioned rates rather than a generic CPI
forecast.

Hold the latest known deeming rates until a new explicit rule version exists.
Do not CPI-index them.

#### Maximum pension rate

v1 does not reproduce the full component-by-component CPI/PBLCI/MTAWE
benchmarking process.

Instead, project the current combined maximum normal pension rate using the
user's inflation assumption at the normal March and September adjustment points.

This is an explicit deterministic approximation.

When projected Age Pension materially contributes to the result, emit
`AGE_PENSION_RATE_INDEXATION_APPROXIMATED`.

#### Age Pension age and tapers

Age Pension age and the ordinary income/assets taper formulas remain explicit
statutory rules. Do not inflate fixed rates/tapers.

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

Returned projection state may expose both the household total and person-attributed balances for diagnostics/detail:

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
  householdEmploymentIncomeReal: number;

  // Ordinary household/employment tax cash flow. Normal-retirement progressive
  // investment tax is reported separately below.
  householdTaxReal: number;

  // Ordinary non-super investment tax/refund actually accrued in the normal
  // progressive retirement simulation for this month. During working
  // accumulation this may remain zero because ordinary investment tax is
  // embedded in the analytical effective return.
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
  retirementPortfolioWithdrawalsReal: number;

  accessibleInvestableAssetsReal: number;
  totalInvestableAssetsReal: number;

  hasRetired: boolean;
  retirementFeasibleFromHere?: boolean;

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
  additionalConcessionalContributionHeadroomReal: number;
  contributionsTaxReal: number;
  division293TaxReal: number;
}
```

Internal calculations remain nominal. Returned real fields are derived explicitly; do not overload one field with both nominal and real meaning.

## 18. Result model

```ts
export interface FireCapitalRequirement {
  // Analytical PV at FIRE of living expenses before first accessible super.
  preSuperLivingCapitalAtFireReal: number;

  // Analytical PV/value at FIRE of mortgage obligations before first accessible super.
  preSuperMortgageCapitalAtFireReal: number;

  // Analytical signed funding gap at first super access. May be negative.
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

  minimumInvestedAssetsReal: number;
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

  concessionalCapHeadroomRealByPerson: Record<string, number>;
  maximumModelledExtraConcessionalContributionRealByPerson: Record<string, number>;

  superAccessByPerson: Record<string, {
    accessDate: ISODate;
    projectedBalanceAtAccessReal: number;
  }>;

  balancesAtFire?: {
    nonSuperReal: number;
    nonSuperRealByPerson: Record<string, number>;
    ringfencedOffsetEmergencyCashReal: number;
    mortgageExcessOffsetReal: number;
    mortgageOffsetBalanceReal: number;
    superRealByPerson: Record<string, number>;
    debtReal: number;
  };

  sequenceOfReturns: SequenceOfReturnsResult | null;

  validation: {
    authoritativeRetirementSimulationValidated: boolean | null;
    firstUnfundedMonth?: ISODate;
    solverError?: string;
  };

  ruleSetSummary: RuleSetSummary;
  assumptionsSummary: AssumptionsSummary;

  warnings: ModelWarning[];
  projection: ProjectionMonth[];
}
```

If no candidate passes the authoritative normal retirement simulation before `projectionEndDate`, `financialIndependenceDate`, `strategyReadyDate` and `fireDate` are all `null`.

If core FI exists but the selected reserve is never fully strategy-ready before the horizon, preserve `financialIndependenceDate` while returning `strategyReadyDate = null` and `fireDate = null`.

If strategy readiness exists but no final planned retirement candidate qualifies before the horizon, preserve both earlier dates and return `fireDate = null`.

If `fireDate` is null, `sequenceOfReturns` is null.

An analytical capital estimate differing from the authoritative total is expected and is represented by `simulationAdjustmentReal`. A deterministic rerun failure of the authoritative candidate is a genuine consistency error and must be surfaced.

## 19. Warnings and validation

Warnings are part of the model contract, not UI-only text.

```ts
type ModelWarningCode =
  | 'DIV293_APPLIES'
  | 'DIV296_NOT_MODELLED'
  | 'MLS_NOT_MODELLED'
  | 'HELP_NOT_MODELLED'
  | 'AGE_PENSION_TAX_APPROXIMATED'
  | 'AGE_PENSION_RATE_INDEXATION_APPROXIMATED'
  | 'AGE_PENSION_RESIDENCE_ASSUMED'
  | 'TRANSFER_BALANCE_HISTORY_REQUIRED'
  | 'RULES_PROJECTED_BEYOND_KNOWN_HORIZON'
  | 'NEGATIVE_INVESTABLE_SURPLUS'
  | 'INSUFFICIENT_PRE_SUPER_LIQUIDITY'
  | 'AUTHORITATIVE_SIMULATION_INCONSISTENCY'
  | 'SOLVER_FAILED_TO_BRACKET'
  | 'UNSUPPORTED_RULE_INDEXATION'
  | 'MORTGAGE_NEGATIVE_AMORTISATION'
  | 'CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED';
```

`ModelWarning` may carry structured context needed for accurate public explanation. Current-year concessional-cap overages are handled as validation errors rather than projection warnings.

Hard validation errors include:

- negative balances entered as assets,
- DOB after as-of date,
- target age not above the current age of the youngest household member,
- negative salary/expense values,
- non-super ownership shares outside 0–100%, missing ownership for a household member, or couple shares that do not sum to 100%,
- current unrealised capital gain below 0 or above `nonSuper.balance`,
- `incomeReturnShare` outside 0–100%,
- `frankingCreditRate` outside 0–100%,
- annual return assumptions <= -100%,
- non-finite `retirementCashReserveMonths`,
- `retirementCashReserveMonths < 0`,
- salary sacrifice above gross salary/bonus cash income,
- current entered salary sacrifice above the current-year full-financial-year `maximumModelledExtraConcessionalContribution`,
- current debt principal <= 0,
- scheduled monthly debt repayment <= 0,
- current offset balance < 0,
- ring-fenced Emergency fund < 0,
- current offset balance below the ring-fenced Emergency fund,
- debt-recycling deductible debt below 0 or above the mortgage's current principal balance,
- current debt-recycled investment value below 0 or above `nonSuper.balance`,
- positive current deductible debt with no positive current debt-recycled investment value,
- debt recycling disabled while calculation inputs contain non-zero current deductible debt or a non-zero separately identified current debt-recycled investment value,
- debt-recycling ownership missing a household member, outside the supported Person A / Person B / Joint 50/50 patterns, or not summing to 100%,
- debt recycling enabled together with `prioritiseOffsetDuringAccumulation: true`,
- debt interest rate <= -100%,
- scheduled mortgage repayment is insufficient to cover modelled monthly interest,
- household/person-count mismatch,
- projection rule gap for the as-of date.

A failed SOR scenario is a scenario result, not a model warning and not a base-calculation validation error.

---

## 20. Rule architecture

```text
src/
  rules/
    tax/
      2025-26.ts
      2026-27.ts
      2027-28.ts
    medicare/
      2025-26.ts
      2026-27.ts
    super/
      2026-27.ts
    pension/
      2026-07.ts
    preservationAge.ts
    repository.ts
    continuation.ts
    indexation.ts
```

Each rule object includes source/effective-date metadata:

```ts
interface RuleMetadata {
  sourceName: string;
  sourceUrl: string;
  effectiveFrom: ISODate;
  effectiveTo?: ISODate;
  retrievedAt: ISODate;
}
```

Each value that may need to continue beyond the known rule horizon must identify
its continuation policy:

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
    effectiveTiming: string;
    roundingMethod: string;
  };
}
```

The continuation engine must operate **per parameter**, not by freezing or
escalating an entire tax/super/pension family as one block.

For every projected material value, retain provenance sufficient for
`ruleSetSummary` to explain:

```text
rule family
source/effective date
explicit versus projected value
continuation policy
projection proxy, if any
statutory rounding/increment method
```

### v1 forecast proxies

```text
CPI proxy:
  inputs.assumptions.inflation

National real wage-growth proxy:
  1.2%

National nominal wage-growth proxy:
  inflation + 1.2%
```

The national wage proxy is internal methodology, not a routine user input and
not a person's salary-growth assumption.

`statutory_indexation` may only be used where the engine implements the relevant
statutory timing and rounding/increment process. Otherwise hold the last known
value and emit `UNSUPPORTED_RULE_INDEXATION`.

A rule change should normally require editing rule data/indexation policy and
tests, not FIRE projection algorithms.

Known enacted schedules always override forecast proxies.

SOR scenario constants are product methodology constants, not government rule data. Keep them in model methodology/configuration and tests rather than tax/super/pension rule modules.

## 21. Calculation architecture

Recommended source layout:

```text
src/
  model/
    calculateFirePlan.ts
    accumulate.ts
    candidateFireSearch.ts
    fireCapitalRequirement.ts
    accessibilityPeriods.ts
    presentValue.ts
    preSuperCapital.ts
    postSuperFundingGap.ts
    retirementSimulation.ts
    sequenceOfReturns.ts
    runSequenceOfReturns.ts
    validateFireDate.ts
    solver.ts
    cashflow.ts
    expenses.ts
    debt.ts
    debtRecycling.ts
    debtRecyclingComparison.ts
    returns.ts
    investmentTax.ts
    aggregateInvestmentCostBase.ts
    withdrawalPolicy.ts
    age.ts
    dates.ts
    money.ts

  tax/
    calculateIncomeTax.ts
    calculateMedicareLevy.ts
    calculateEmploymentCashflow.ts

  super/
    calculateContributions.ts
    calculateDivision293.ts
    preservation.ts
    retirementPhase.ts

  pension/
    calculateAgePension.ts
    calculateAssessableAssets.ts
    calculateDeemedIncome.ts

  rules/
    ...

  types/
    inputs.ts
    projection.ts
    result.ts
    warnings.ts

tests/
  unit/
  boundary/
  golden/
```

`presentValue.ts` must contain reusable, independently tested PV helpers for end-of-month periodic cash flows and terminal values.

`accessibilityPeriods.ts` defines which accounts are available for each period of the retirement path. Mortgage and living cash flows are assigned by date to those periods rather than being given permanently separate funding pools.

`candidateFireSearch.ts` performs the exact sequential monthly production search from §14.9. It may use only the rigorously optimistic pre-super bound for cheap rejection; every remaining candidate is decided by one full normal progressive-tax retirement simulation. It must not use the analytical signed-gap solver to accept/reject every candidate.

`postSuperFundingGap.ts` retains the deterministic **analytical** signed first-access gap for decomposition/reference tests. A separate candidate-start capital solver finds the authoritative minimum opening non-super capital by repeatedly running the full progressive-tax retirement simulation at the selected reporting date.

`investmentTax.ts` owns the shared FIRE return decomposition, working/analytical marginal-rate approximation, franking treatment and simplified future-CGT drag. Generic financial-year progressive ordinary-tax settlement should live in a reusable tax/model helper that can be consumed by the normal retirement simulation without coupling FIRE to the standalone Debt Recycling feature. No core FIRE module gains parcel-level CGT tax lots.

`aggregateInvestmentCostBase.ts` is permitted only for standalone strategy comparisons. It may track aggregate future market value/cost base for buy-and-hold holdings. The standalone Stepped strategy may additionally maintain the limited planned-split/operational holding state defined in §7.11, including split identity, acquisition month and linked deductible principal, solely for its binary carry and conditional consolidation-sale mechanics; this must not become general parcel selection and must not replace the FIRE return-drag methodology.

`debt.ts` remains the single implementation of shared mortgage interest, offset and P&I amortisation mechanics. `debtRecycling.ts` adds debt-character transitions and deductible-interest attribution; it must not duplicate mortgage formulas.

`money.ts` owns nominal/as-of-real conversion and presentation-independent numeric helpers.

`retirementSimulation.ts` is the authoritative normal retirement feasibility/projection engine. Candidate search, reserve-aware search and headline capital solving must call the same deterministic simulation semantics rather than maintain a second hidden FIRE definition.

`sequenceOfReturns.ts` owns fixed stress-path construction, same-10-year-factor recovery maths and retirement-year/month mapping. `runSequenceOfReturns.ts` orchestrates the four scenario reruns only after a valid reserve-aware `fireDate` exists.

`retirementSimulation.ts` may accept a deterministic return-path/withdrawal-policy override so SOR can reuse the ordinary retirement engine without duplicating tax, mortgage, super-access or Age Pension logic.

No file under `model/`, `tax/`, `super/`, `pension/`, or `rules/` may import React.

## 22. Core invariants

The following must hold for every valid projection:

1. balances never become `NaN` or infinite,
2. internal projection cash flows/balances have an explicit nominal basis; returned forecast values have an explicit real/nominal basis,
3. debt principal never falls below zero,
4. a fully repaid debt never generates another repayment or mortgage fee,
5. without debt recycling, mortgage interest is calculated on `max(0, principal - min(principal, modelledOffsetBalance))`; with debt recycling, offset is applied to private/non-deductible debt first and only remaining offset reduces deductible-debt interest,
6. the entire user-entered current offset is excluded from `nonSuper.balance`,
7. the Emergency fund is never counted as accessible non-super investments and is never used for spending, scheduled repayments, retirement-date payoff, or debt recycling,
8. working-period offset allocation is controlled by `prioritiseOffsetDuringAccumulation`, not by `mortgageAtRetirement`,
9. when offset is prioritised, useful excess offset is retained/built before direct investment and is released only when it exceeds useful capacity; when offset is not prioritised, excess offset is invested directly or recycled at model start,
10. `mortgageAtRetirement: 'pay_off'` and `'continue_repayments'` are both compatible with direct investing and debt recycling; retirement treatment does not silently alter the working-period cash strategy,
11. excess offset above the working-strategy target may be released to ordinary/direct non-super but the Emergency fund is never released,
12. super contributions stop when that person stops employment,
13. each person's super access is determined independently,
14. super cannot be spent before that person's modelled condition of release,
15. retirement phase commences automatically at the specified v1 commencement date,
16. contributions tax is applied once,
17. annual employment/tax/contribution inputs are treated as full-financial-year scenario values; no YTD amounts are inferred,
18. core FIRE is the earliest chronological candidate whose authoritative normal forward retirement simulation is feasible; analytical PV is not an independent FIRE authority,
19. pre-super living capital contains only living cash flows occurring before the exact first-super-access transaction instant,
20. pre-super mortgage capital contains only mortgage obligations occurring before the exact first-super-access transaction instant,
21. all mortgage obligations from the first-super-access transaction instant onward are included in the post-access funding solver,
22. a negative post-super funding gap never reduces a pre-super living or mortgage requirement,
23. only `max(0, postSuperFundingGapAtFirstAccess)` is discounted back and added to the FIRE requirement,
24. if super is already accessible at retirement there is no pre-super bridge and mortgage obligations may be funded by accessible super through the post-access solver,
25. v1 debt inputs are mortgages only and each mortgage uses exactly one explicit `mortgageAtRetirement` strategy,
26. under `continue_repayments`, repayments continue using the ring-fenced-offset-adjusted amortisation until principal reaches zero,
27. under `pay_off`, excess offset above the Emergency fund is applied first, the remaining principal is paid from opening-accessible assets, the Emergency fund remains untouched, and no later mortgage payments occur,
28. the post-access solver requires no unfunded month as well as the target ending balance,
29. the feasibility predicate is monotonic in added accessible capital over the supported v1 rule/model domain; bisection and the candidate-search shortcut both rely on this invariant and tests must detect violations,
30. first-super-access timing distinguishes start-of-month access from end-of-month access and uses the exact corresponding number of non-super return periods,
31. the production FIRE search evaluates candidate months sequentially without coarse/event-based skipping,
32. candidates that cannot meet the pre-super requirement are rejected without running a post-access simulation,
33. every candidate not safely rejected by the optimistic bound receives one full candidate-start authoritative normal retirement simulation; the analytical signed-gap solver is not run merely to reject/accept that candidate,
34. after the winning core FI date is found, the analytical signed gap/decomposition is calculated for explanation and a separate candidate-start simulation solver calculates the authoritative minimum accessible capital,
35. solver calculations use unrounded values and deterministic convergence rules,
36. an immediate deterministic rerun of the returned authoritative FIRE candidate must pass; analytical-versus-simulation capital differences are expected and are not a mismatch error,
37. an authoritative candidate rerun failure, capital-solver failure, or other genuine internal inconsistency produces an explicit warning/error,
38. `financialIndependenceDate` is independent of `additionalWorkAfterFireMonths` and `retirementCashReserveMonths`; those strategy settings may change the final `fireDate` but not the core FI threshold,
39. projection ends when the youngest household member reaches `targetAge`,
40. government rules are selected by effective date and future continuation is explicit per rule,
41. display rounding never feeds back into calculations,
42. the opening/ordinary non-super ownership and debt-recycling ownership each sum to 100%; opening and ordinary/direct additions use the former, debt-recycled additions and deductible-interest attribution use the latter, and household accessible/assessable non-super is the sum of the person-attributed balances,
43. return inputs are after fees and before investment tax; no legacy after-tax return field is used in the production calculation,
44. income/capital-growth decomposition and franking treatment are applied consistently across non-super and super return derivation,
45. capital gains embedded in the opening non-super balance before the projection start are not fabricated or taxed by the future-CGT approximation,
46. all projected future non-super capital growth uses the inflation-indexed future-CGT approximation and does not use the former 50% individual discount,
47. working accumulation and analytical/PV FIRE return functions remain independent of absolute portfolio balance; the authoritative normal retirement simulation is explicitly balance-dependent because ordinary non-super investment income is settled progressively by person,
47A. person-attributed non-super balances are the primary investment state throughout accumulation and retirement; household non-super is their derived sum,
47B. a negative normal total return never creates negative ordinary investment income or negative franking; ordinary income is floored at zero and the loss remains in capital return,
47C. retirement progressive tax state starts at zero at the candidate FIRE date, includes only modelled post-FIRE investment income/franking in the first partial financial year, and resets at July without reversing prior cash tax,
47D. the normal/expected retirement path uses progressive ordinary non-super tax, while stressed SOR paths retain the existing effective-return tax contract and must not receive additional progressive ordinary tax,
48. retirement withdrawals are not separately grossed-up for transaction-level CGT after the continuous future-CGT return-drag approximation has already been applied,
49. the projection makes no network request,
50. with zero reserve, `strategyReadyDate === financialIndependenceDate`,
51. with a positive reserve, `strategyReadyDate` is the earliest sequential candidate where the full reserve is fundable from accessible non-super after retirement-start transitions and the remaining ordinary/base plan is feasible,
52. working accumulation does not progressively accumulate a retirement reserve and is unchanged by the reserve selection,
53. `additionalWorkAfterFireMonths` is measured from core FI and is not added again after `strategyReadyDate`,
54. final `fireDate` is re-tested at its actual candidate month and later candidates are scanned sequentially if required,
55. a valid reserve-aware `fireDate` funds the full reserve and has zero reserve shortfall,
56. `fireNumberTodayReal` and the core FIRE capital requirement exclude the selected retirement reserve,
57. SOR stressed-return paths do not change `financialIndependenceDate`, `strategyReadyDate`, `fireDate` or the core capital requirement,
58. every SOR stress environment has the same 120-month compound factor as its corresponding normal derived return schedule when non-return cash flows are disabled,
59. SOR annual returns use effective annual-to-monthly conversion and normal derived returns resume from retirement year 11,
60. the retirement cash reserve receives no modelled return and is never automatically replenished,
61. the Emergency fund is never transferred into or drawn by the retirement cash reserve,
62. the non-super SOR reference market index starts at `1.0`, is independent of balances/withdrawals, and continues even if non-super reaches zero,
63. before first recovery, reserve cash is inserted before invested withdrawals whenever the reference index remains below `1.0`, including zero/positive recovery periods,
64. reserve protection ends permanently when the reference index first reaches or exceeds `1.0`,
65. reserve exhaustion falls back to the ordinary invested-asset order and the reserve never becomes negative,
66. remaining retirement reserve is included in applicable Age Pension financial-asset/deeming calculations and ending accessible wealth,
67. SOR results contain no pass fraction, probability, confidence score or aggregate risk grade.
68. deductible debt is always a component of gross mortgage principal; `privateDebt + deductibleDebt = grossDebt`.
69. a recycling transaction reduces private debt and increases deductible debt by the same amount, increases the debt-recycled non-super pool by that amount, and does not change gross debt at the transaction instant.
70. the Emergency fund is never recycled.
71. `prioritiseOffsetDuringAccumulation` and enabled debt recycling are mutually exclusive; debt recycling is compatible with either `mortgageAtRetirement` choice.
72. with debt recycling enabled, modelled offset applies to private/non-deductible debt first and only remaining offset applies to deductible debt; only deductible interest actually incurred after that ordering receives the modelled deduction.
73. scheduled P&I principal amortises both private and deductible debt; offset-generated principal acceleration follows whether the interest saving arose on private or deductible debt.
74. the current debt-recycled investment value is a subset of `nonSuper.balance`; the remaining opening pool and all future ordinary/direct additions use ordinary ownership, while current/future recycled holdings and deductible-interest attribution use the debt-recycling ownership choice.
75. explicit non-super drawdowns are pro rata across person-attributed balances and, within a person, pro rata across direct and debt-recycled sub-balances; the fraction removed from the debt-recycled pool reclassifies the same fraction of remaining deductible debt to private debt while the mortgage continues.
76. debt-recycling deductible-interest tax benefits use the shared person-specific tax rules and never a user-entered or fixed marginal-tax-rate shortcut; the ordinary deductions input excludes the mortgage interest modelled separately by DR.
76A. current excess offset is recycled immediately up to remaining private debt when DR is enabled; any remainder is invested directly, and no new recycling is initiated after retirement.
76B. under `pay_off + debt recycling`, the retirement-start payoff clears both private and deductible debt; any surviving debt-recycled investments remain owned as before but have zero linked deductible principal.
76C. the authoritative capital solver preserves DR linkage: reducing trial non-super below the actual candidate total proportionally disposes linked DR investments and reclassifies deductible debt; extra trial capital above the actual candidate total is ordinary/direct and does not fabricate extra deductible debt.
76D. standalone Debt Recycling ordinary investment income uses the §7.11.4A progressive YTD tax settlement, including a fixture where investment income crosses a supported tax threshold and therefore changes the effective incremental tax rate with portfolio size.
76E. standalone Debt Recycling investment-income tax and deductible-interest tax-benefit reporting components reconcile exactly to the net ordinary strategy-tax cashflow for each owner and for Joint 50/50 ownership.
76F. standalone Debt Recycling resets only its internal strategy-tax accumulators at the financial-year boundary; it does not require user-entered YTD investment income or deductions and does not introduce the balance-dependent tax treatment into the FIRE PV/solver path.
77. in the standalone Debt Recycling calculator, opening offset cash explicitly available to allocate is applied immediately by strategy and cannot remain simultaneously in offset and in an investment/recycling pool.
78. standalone non-borrowed investment purchases use Direct-investment ownership even when they occur inside a Debt Recycle scenario; only recycled-borrowing purchases and deductible-interest attribution use DR ownership.
79. standalone fixed $25k/$50k/$100k/$200k debt-recycling approaches are buy-and-hold and contain no generic annual sell/rebuy operation.
80. fixed-strategy loan split count is structural: `ceil(openingLoanBalance / selectedFixedSplitSize)` and does not depend on how many splits have become deductible by the comparison date.
81. Stepped has at most one planned physical split of each standard size `$25k,$50k,$100k,$200k,$400k,...`, plus at most one final residual split; duplicate standard Stepped split sizes are forbidden.
82. Stepped loan structure sums exactly to the opening loan balance; artificial `$1` loan adjustments are forbidden.
83. Stepped boundary examples are fixed: `$200k→25+50+125`, `$400k→25+50+100+225`, `$423k→25+50+100+200+48`, `$900k→25+50+100+200+400+125`, `$929k→25+50+100+200+400+154`.
84. `loanSplitsRequired` is the number of planned physical/modelled loan splits implied by the selected strategy, not maximum simultaneously deductible splits and not recycling-event count.
85. while standard Stepped rungs remain, the normal fresh-cash cadence is `$25k`; active deductible standard rungs behave like a binary counter and there is never more than one active physical split of a standard size.
86. a Stepped carry into a higher standard rung sells all required occupied lower-rung recycled holdings, returns their linked deductible principal to private/NDD character, and recycles the existing higher planned split; user-facing newly recycled amount is the net NDD conversion `T−L`.
87. every lower-rung holding required for a Stepped carry must be more than 12 months old and actual after-tax sale proceeds plus pool cash must fully fund the target; otherwise there is no sale, no duplicate split and pool cash waits.
88. the optional final residual Stepped split is terminal cleanup and may require more than `$25k` of fresh pool cash; this is preferred to duplicate standard split sizes or artificial debt.
89. cash-funded Stepped actions follow deterministic ladder order; the next private planned split may be recycled directly without a sale/holding-age test when the pool can fully fund it, and full-opening cash equal to the loan recycles the entire planned structure immediately.
90. standalone embedded CGT used for buy-and-hold wealth reporting assumes zero employment/baseline labour income for hypothetical eventual disposal, while actual Stepped carry sales use entered accumulation-period taxable income.
91. the standalone V1 scenario matrix has no generic investment-realisation dimension; voluntary sales occur only through Stepped carry/consolidation mechanics.

## 23. Testing requirements

Financial correctness is a first-class feature.

### 23.1 Unit tests

Required dedicated tests:

- resident income tax,
- LITO,
- Medicare levy,
- full-financial-year annualisation and `/12` monthly allocation,
- SG calculation,
- bonus excluded from SG when `bonusQualifiesForSuper = false`,
- bonus included in SG when `bonusQualifiesForSuper = true`,
- bonus inclusion crossing the maximum contribution base without employer SG exceeding that base,
- salary already at/above the maximum contribution base making bonus SG treatment irrelevant to employer SG,
- maximum contribution base,
- contributions tax,
- concessional cap headroom as a projected full-year value,
- Division 293 boundaries,
- preservation age boundaries and within-month eligibility convention,
- independent super-access dates for couples,
- automatic retirement-phase commencement,
- transfer balance cap,
- nominal/as-of-real money conversion,
- investment effective annual-to-monthly conversion,
- after-fee-before-tax return decomposition into income and capital growth, including negative normal returns producing zero ordinary income/franking and assigning the loss to capital return,
- simplified franking-credit treatment at high, low and zero marginal tax rates,
- single-person 100% non-super ownership,
- couple 50/50 and asymmetric non-super ownership weighting,
- ordinary/direct non-super ownership limited to Person A / Person B / Joint 50/50 in the supported public UI,
- opening and ordinary/direct additions attributed using normal non-super ownership,
- debt-recycled additions attributed using an independently selected debt-recycling ownership,
- mixed case where ordinary/direct investing is Person B and debt recycling is Person A,
- behavior-preserving person-attributed non-super ledger through accumulation and retirement, including pro-rata withdrawals and one owner reaching zero before the other,
- household non-super equals the sum of person-attributed balances and remains the amount used for accessibility and Age Pension assessment,
- one future-CGT approximation used across the whole projection using inflation indexation and no 50% individual discount,
- projected gains before 1 July 2027 use that same future-CGT approximation rather than a transitional 50%-discount calculation,
- 30% minimum income-tax rate on modelled real capital gains,
- `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED` when Age Pension and the simplified minimum-rate CGT treatment overlap,
- zero future CGT drag where modelled capital growth does not exceed inflation,
- no tax attributed to capital gains already embedded in the opening non-super balance when `currentUnrealisedCapitalGain` is zero or blank (§7.9.4A),
- super-accumulation income tax with franking credits,
- super-accumulation 10% capital-growth tax-drag approximation,
- retirement-phase super ordinary earnings tax of zero with franking-credit value retained,
- balance-independent derived return schedule used consistently by working accumulation and analytical/PV helpers,
- annuity PV and terminal-value PV helpers using end-of-month cash-flow timing,
- current-principal mortgage amortisation with fixed nominal rate/repayment/fees,
- mortgage interest with a ring-fenced offset,
- debt-recycling private/deductible debt decomposition summing to gross principal,
- offset applying to private/non-deductible debt first and then deductible debt only after private debt is fully offset,
- deductible-interest tax using only deductible interest actually incurred after offset ordering,
- scheduled P&I amortising both private and deductible debt with offset-driven principal acceleration following the component whose interest was saved,
- continuous recycling conserving gross debt while moving debt from private to deductible,
- current excess offset recycling immediately up to remaining private debt with any remainder invested directly,
- recycling stopping at zero private debt and later additions reverting to ordinary/direct ownership,
- current debt-recycled investment value treated as a subset of opening non-super and attributed using DR ownership,
- pro-rata debt-recycled investment drawdown reclassifying the same fraction of remaining deductible debt to private character,
- deductible-interest tax benefit allocated by debt-recycling ownership and calculated through shared tax rules,
- standalone allocatable opening offset cash immediately staying in Offset, investing under Direct ownership, or entering the DR recycling pool according to strategy,
- standalone DR scenario where Direct ownership and DR ownership differ and later non-borrowed investing remains under Direct ownership,
- standalone fixed $25k/$50k/$100k/$200k approaches remaining buy-and-hold with no generic annual sale,
- standalone Stepped planned-split construction preserving exact loan balance with no duplicate standard rung sizes and no artificial `$1` debt,
- Stepped boundary layouts for `$200k`, `$400k`, `$423k`, `$900k` and `$929k`,
- Stepped normal `$25k` binary-carry progression across the existing planned rungs,
- a full-opening-cash fixture where Fixed $25k/$50k/$100k/$200k and Stepped all recycle the full private debt at model start and produce equivalent wealth paths when no sale/fee distinction exists,
- >12-month eligibility applying to every lower-rung holding required by a Stepped carry, with no sale or duplicate split when age/funding conditions fail,
- Stepped carry sales returning all sold holdings' linked deductible principal to private/NDD character before recycling the higher planned split while conserving gross mortgage debt,
- Stepped realised gains using the future-CGT methodology rather than the historical 50% discount,
- structural `loanSplitsRequired` remaining fixed through purpose changes, carry sales and investment aggregation,
- final residual Stepped splits acting as terminal cleanup and being allowed to require more than `$25k` fresh pool cash,
- standalone Offset capping cash at outstanding mortgage principal and investing all excess under Direct ownership before legal payoff,
- standalone embedded CGT using zero employment/baseline labour income for hypothetical eventual disposal while actual Stepped carry sales use entered accumulation-period taxable income,
- intermediate embedded-CGT snapshots leaving gross investment balances, cost bases and subsequent compounding unchanged,
- `prioritiseOffsetDuringAccumulation + debt recycling` rejected by domain validation,
- `pay_off + debt recycling` supported with both private and deductible debt cleared at the retirement transition,
- current offset balance versus Emergency-fund decomposition,
- `currentOffsetBalance >= minimumRingfencedOffsetBalance` validation,
- working-period offset prioritisation independent of the retirement payoff choice,
- non-prioritised current excess offset invested directly when DR is off,
- non-prioritised current excess offset recycled up to remaining private debt when DR is on,
- prioritised offset retained up to useful capacity regardless of `continue_repayments` versus `pay_off`,
- scheduled principal reduction releases only excess offset and never Emergency fund,
- fully offset prioritisation sends later working surplus to ordinary/direct non-super,
- excess offset and Emergency fund both reduce interest while useful,
- offset applies to NDD before DD under active debt recycling,
- excess offset above the Emergency fund used before accessible investments at retirement where it exists,
- Emergency fund preserved through retirement-date payoff,
- retained offset excluded from accessible FIRE assets and not double-counted,
- mortgage early repayment caused by the offset,
- `continue_repayments` strategy,
- `pay_off` strategy,
- Emergency fund excluded from payoff funding while excess offset above the Emergency fund is applied first,
- ring-fenced offset excluded from accessible FIRE assets under both strategies,
- ring-fenced offset included in Age Pension assessable financial assets and deeming,
- pre-super living PV,
- pre-super mortgage PV/value,
- post-super mortgage obligations included in the post-access solver,
- positive post-super funding gap discounted back to FIRE,
- negative post-super funding gap excluded from the FIRE requirement,
- first-access timing with super already accessible at retirement opening (`0` return periods),
- first-access timing when super becomes accessible during the candidate retirement month (`1` return period),
- residual-capital projection to first access versus an explicit month-by-month bridge simulation,
- safe optimistic pre-super rejection proving no false-negative candidate rejection under the supported normal-return/tax domain,
- sequential candidate search where every non-rejected candidate is decided by the full progressive normal retirement simulation,
- production candidate search versus an exhaustive full-simulation reference search,
- progressive retirement ordinary investment-tax bracket crossing by person,
- retirement franking refunds and later progressive catch-up tax as YTD income grows,
- July retirement-tax-state reset with no double counting,
- partial first retirement financial year starting with zero modelled retirement YTD state,
- accumulation-to-retirement cutover with no return/tax month counted twice,
- authoritative minimum-opening-capital feasibility monotonicity across tax, Medicare, Age Pension, ownership, withdrawal, super-access, mortgage and ending-target boundaries,
- analytical signed-gap monotonicity in its separate balance-independent model,
- feasibility solver requiring no unfunded intermediate month,
- solver negative-gap handling including deterministic removal from accessible assets,
- solver bracketing/convergence/failure,
- deeming,
- Age Pension income test,
- Age Pension assets test,
- withdrawal allocation,
- per-rule future policy selection,
- statutory indexation where implemented,
- nominal hold fallback/warning where indexation cannot be supported,
- earliest full-simulation-defined FIRE date versus exhaustive full-simulation reference search and deterministic winner rerun,
- additional-work-after-FIRE months,
- projection end when youngest person reaches target age,
- display rounding helpers tested separately from model calculations.

#### Sequence of returns and reserve-aware retirement

Required dedicated tests include:

- fixed early paths `[-0.10, 0.00]`, `[-0.40]`, `[-0.13, -0.17, -0.20]`,
- 120-month stressed-path compound-factor benchmark from the legacy analytical/effective return schedule,
- independent recovery solution for non-super, super accumulation and super retirement phase,
- effective annual-to-monthly conversion for negative, zero and positive returns,
- year-11 reversion to the legacy analytical/effective normal schedule for stressed SOR paths,
- identical month-120 terminal balances for each stressed path and its analytical normal reference with non-return cash flows disabled,
- reserve target from the first retired month's annualised living expenses and recalculation at each candidate month,
- `pay_off` transition before reserve funding,
- full reserve funding only from accessible non-super,
- rejection of partial reserve candidates,
- no reserve funding from super or Emergency cash,
- working accumulation unchanged by reserve selection,
- zero reserve preserving prior extra-work FIRE-date semantics,
- reserve selection not moving `financialIndependenceDate`, `fireNumberTodayReal` or core capital requirement,
- positive reserve being able to delay `strategyReadyDate` and `fireDate`,
- extra-work months measured from core FI rather than added after strategy readiness,
- final candidate re-tested at the actual minimum retirement month and sequential search continuing if that candidate fails,
- base validation holding the reserve outside returns and ordinary withdrawals,
- expected SOR scenario reusing/rerunning the authoritative progressive-tax normal retirement path and passing at a valid reserve-aware `fireDate`,
- stressed SOR paths receiving no additional progressive ordinary-investment-tax settlement on top of their effective return overrides,
- reference market index starting at exactly `1.0`,
- reference index using the non-super SOR path and updating before withdrawals,
- reference index continuing after actual non-super balance reaches zero,
- reserve use through a zero-return recovery period while underwater,
- reserve use through a positive-return recovery period while underwater,
- exact recovery boundary where the full integrated scenario reaches `1.0`,
- protection ending in the first recovery month and never reactivating later,
- reserve exhaustion before recovery falling back to investments,
- no reserve replenishment and no negative reserve balance,
- Emergency cash unchanged even when an SOR scenario fails,
- remaining reserve included in Age Pension assets/deeming and ending accessible wealth,
- first-unfunded-month failure versus ending-balance-only failure,
- no aggregate probability/pass-rate output,
- an integrated 96-month-reserve `calculateFirePlan` result confirming reserve use is governed by cumulative recovery rather than the sign of one year.

### 23.2 Boundary tests

Boundary coverage must include:

- 30 June / 1 July transition into the 2027–28 resident tax schedule,
- LITO boundaries at $37,500, $45,000 and $66,667,
- WATO first applicable income year and $250 cap,
- standard work-expense deduction at $0, below $1,000, $1,000 and above $1,000 user deduction assumptions,
- Medicare low-income threshold, shade-in endpoint and ordinary full-rate cases,
- statutory CPI-indexation effective dates and rounding increments,
- statutory AWOTE-indexation effective dates and rounding increments,
- Age Pension March/September combined-rate proxy updates,
- Division 296 warning threshold before/after projected indexation,
- current-year voluntary concessional contribution at/below/above `maximumModelledExtraConcessionalContribution`,
- a currently valid contribution remaining free of concessional-cap warnings when a later projected year would exceed a forecast cap.


Every government threshold requires tests immediately below, exactly at, and immediately above the threshold.

Examples:

```text
$18,200 / $18,201
$45,000 / $45,001
$135,000 / $135,001
$190,000 / $190,001

concessional cap - $1 / exact / +$1
Division 293 threshold - $1 / exact / +$1
preservation age - 1 day / exact / +1 day
Age Pension free area - $1 / exact / +$1
asset threshold - $1 / exact / +$1
mortgage repayment equal to monthly interest / $1 below / $1 above
```

### 23.3 Golden scenarios

Create synthetic, privacy-safe household scenarios that exercise the full engine.

At minimum:

1. single, no mortgage, FIRE before 60,
2. couple, FIRE before both reach 60,
3. couple with the same super-access month,
4. couple with a 3-year age gap where one super balance is accessible and the other remains locked,
5. couple with a larger age gap where younger-partner later access materially changes the funding gap,
6. FIRE after one person's super is already accessible,
7. mortgage continues beyond FIRE with no offset,
8. mortgage continues beyond FIRE with a material ring-fenced offset,
9. ring-fenced offset causes mortgage to finish earlier than without the offset,
10. current offset exceeds the Emergency fund and the excess is modelled according to the selected mortgage-at-retirement strategy,
11. ring-fenced offset is excluded from accessible FIRE assets but remains assessable/deemed for Age Pension,
12. `continue_repayments` with mortgage payments spanning pre- and post-super periods,
13. pre-super mortgage payments increase required non-super FIRE capital,
14. post-super mortgage payments are funded through the post-access solver rather than a duplicate mortgage reserve,
15. `pay_off` before super access requires full principal from accessible non-super assets,
16. `pay_off` when super is already accessible can be funded through post-access resources,
17. `pay_off` consumes only excess offset above the Emergency fund and preserves the Emergency fund,
18. `pay_off` produces no mortgage repayments after retirement,
19. `continue_repayments` starts with current offset above Emergency fund and immediately reallocates that excess to non-super,
20. `pay_off` retains current excess offset, fills remaining useful offset from working surplus, then invests later surplus in non-super,
21. `pay_off` applies only offset above Emergency fund to the retirement payoff and preserves Emergency fund,
22. scheduled principal reduction under `pay_off` releases only offset above the new useful target,
23. high-income Division 293 case,
24. current-year voluntary concessional contribution above the modelled maximum is rejected by validation,
25. positive projected full-year concessional contribution headroom,
26. FIRE one month before preservation age,
27. FIRE one month after preservation age,
28. birthday during month uses month-end eligibility convention,
29. positive post-super funding gap,
30. zero post-super funding gap,
31. negative post-super funding gap that does not reduce pre-super requirements,
32. intermediate accessible assets run out before younger spouse super access: scenario is infeasible even if terminal balance could recover later,
33. positive gap correctly discounted from first super access back to FIRE,
34. Age Pension becomes payable late in retirement,
35. homeowner vs non-homeowner pension comparison,
36. insufficient bridge assets despite high inaccessible super,
37. a candidate one dollar below the proven optimistic pre-super bound is safely rejected,
38. a candidate that passes the analytical bound but fails the authoritative progressive retirement simulation is not FIRE,
39. the earliest authoritative full-simulation pass is returned as core FI and passes an immediate deterministic rerun,
40. a deliberately inconsistent authoritative rerun fixture produces `AUTHORITATIVE_SIMULATION_INCONSISTENCY`,
41. zero additional work after FIRE,
42. zero reserve with 12 months additional work leaves `financialIndependenceDate` unchanged and shifts `fireDate` exactly 12 months,
43. negative current savings rate,
44. target ending legacy > 0,
45. youngest-person target-age projection end,
46. known legislated future rule change,
47. supported statutory indexation case,
48. unsupported statutory indexation falls back to nominal hold with warning,
49. asymmetric couple ownership where different tax brackets materially change non-super accumulation,
50. inflation-indexed future-CGT drag materially differs from taxing the full nominal capital-growth component,
51. low-tax owner receives a material franking benefit without parcel-level tax modelling,
52. no FIRE before projection end,
53. retire at start of a month and first gain super access during that same month: first-access state uses one return period and super may fund that month's end-of-month cash flows,
54. super already accessible at retirement opening: first-access state uses zero return periods and may fund an opening `pay_off`,
55. production sequential-feasibility search returns the same FIRE date as exhaustive per-candidate signed-gap solving,
56. a deliberately temporary early feasible window followed by later infeasibility confirms the sequential search returns the true earliest feasible month and guards against reintroducing coarse candidate skipping,
57. zero retirement reserve preserves the pre-SOR core FI/extra-work retirement-date result,
58. a reserve target larger than available non-super at core FI delays `strategyReadyDate`/`fireDate` rather than partially funding the reserve,
59. a 96-month reserve under Early downturn remains available through underwater zero/positive recovery periods and expected returns still pass,
60. continuing mortgage under SOR while Emergency cash remains untouched,
61. `pay_off` completes before reserve creation under SOR,
62. couple with staggered super access under Extended downturn,
63. retirement where super is already accessible at `fireDate` under Market crash,
64. direct Age Pension/deeming comparison showing the reserve remains an assessable/deemable financial asset after being split from non-super,
65. non-super reaches zero before reference-market recovery while the recovery index continues independently,
66. exact integrated recovery to reference index `1.0` switches withdrawal order in the correct month,
67. positive target ending balance under an integrated stress run,
68. earlier `strategyReadyDate` exists but the minimum extra-work candidate is infeasible and a later sequential candidate becomes the final `fireDate`,
69. strategy readiness exists but the minimum extra-work date lies beyond the projection horizon, preserving earlier dates while `fireDate` is null.
70. `continue_repayments` with debt recycling enabled, current deductible debt/current recycled investment value, and private/deductible balances reconciling to gross mortgage principal.
71. couple where ordinary/direct non-super ownership is Person B and debt-recycled ownership is Person A, with materially different tax outcomes.
72. debt recycling reaches zero private debt and subsequent non-super additions revert to ordinary/direct ownership.
73. ring-fenced Emergency cash remains untouched and is never recycled while debt recycling is active; after NDD is fully offset it may reduce DD interest.
74. invalid `prioritiseOffsetDuringAccumulation + debt recycling` scenario is rejected before calculation.
75. `pay_off + debt recycling` is valid and clears NDD/DD at the retirement transition without losing surviving DR investment ownership.
76. current excess offset under DR is recycled up to NDD at model start and any remainder is direct-invested exactly once.
77. a DR-linked retirement/reserve drawdown sells a fraction of the DR pool and reclassifies the same fraction of remaining DD to NDD.
78. authoritative capital-solver trials preserve DR linkage and do not create deductible debt when trial capital exceeds the actual candidate portfolio.
79. the reported cumulative estimated deductible-interest tax benefit to retirement reconciles to monthly modelled DR tax benefits in today's dollars.
80. blank/omitted `currentUnrealisedCapitalGain` is exactly equivalent to zero and preserves the prior FIRE result.
81. two otherwise identical opening non-super portfolios with low versus high current unrealised gain produce different authoritative capital requirements once opening holdings are sold during retirement.
82. retirement-date mortgage payoff and retirement-cash-reserve creation gross up opening-holding sales for embedded-CGT tax without double-counting the future-CGT drag.
83. when a DR-linked sale also realises opening embedded gain, DD→NDD reclassification uses the gross DR market value sold, not after-tax sale proceeds.
84. authoritative capital-solver trials preserve the candidate embedded-gain ratio while scaling non-super capital and remain monotonic across a controlled high-gain case.

Additional hardening scenarios must include:

- a long-horizon government-indexation scenario where CPI-linked Age Pension
  thresholds/TBC and AWOTE-linked super caps change over time,
- a lower-income employment case materially affected by LITO and Medicare,
- a 2027–28 employment case affected by WATO and the 14% first marginal rate,
- a high-super case that crosses the projected Division 296 warning threshold,
- production versus exhaustive/reference FIRE search with retained mortgage
  excess offset under `pay_off`.

The exhaustive/reference search must carry the same complete candidate opening
state as production, including mortgage excess offset. It may differ in search
strategy, not in the financial state supplied to the candidate calculation.

### 23.4 Independent expected values

Golden expected outputs must not be generated by the same function being tested.

Government-rule unit tests should use worked examples/manual calculations from authoritative rules where feasible.

Mortgage tests should include manually calculated month-by-month interest/principal examples with and without the ring-fenced offset.

### 23.5 Regression rule

A changed financial result requires one of:

- a deliberate rule change,
- a deliberate model-spec change,
- or a bug fix with a test demonstrating the previous error.

Do not update golden values merely to make tests pass.

## 24. Performance

A normal household projection to age 100 should complete comfortably in-browser.

Optimisation priority:

1. correctness,
2. determinism,
3. readability,
4. performance.

The production architecture after progressive retirement taxation is:

```text
1. build working accumulation path once                         O(C)
2. scan candidate retirement months sequentially                O(C)
3. safely reject candidates failing the optimistic pre-super bound
4. for every remaining candidate run one full retirement simulation  O(R) each
5. at selected reporting dates solve authoritative minimum opening capital O(I × R)
6. calculate analytical signed-gap/decomposition for explanation
7. run reserve-aware sequential searches using the same simulation
8. run SOR only after a valid final fireDate exists
```

where:

```text
C = number of candidate retirement months
R = retirement months from candidate to projection end
I = authoritative capital-solver iterations
```

The worst-case candidate search is approximately `O(C × R)`. The authoritative capital solver is not run for every candidate.

Candidate months must not be skipped merely for speed. Do not use a coarse-to-fine, annual-grid, event-boundary, or binary-search candidate-date algorithm.

The optimistic analytical pre-super bound is valuable only as a **safe** rejecting filter. If its preconditions are not satisfied, skip the filter and simulate the candidate rather than substituting a heuristic rejection.

Precompute working accumulation state and deterministic date/rule schedules where helpful. Profile before adding memoisation or more complex caching.

Reserve-aware strategy search reuses the same working path and authoritative normal simulation. SOR stress simulations run only after a valid final `fireDate` exists.

If realistic worst-case scenarios remain too slow, prefer a Web Worker/progressive UI feedback over weakening the earliest-month guarantee or reverting to an inaccurate tax shortcut.

Performance tests should record at least:

- total candidate months examined,
- candidates rejected by the safe analytical bound,
- authoritative candidate retirement simulations executed,
- analytical signed-gap iterations where calculated,
- authoritative capital-solver calls and iterations,
- reserve-aware candidate simulations,
- SOR runs,
- total runtime for representative and worst-case synthetic scenarios.

## 25. Privacy requirements

The production app must satisfy all of the following:

- no account required,
- no backend database required,
- no financial data transmitted during calculation,
- no session-replay software on calculator pages,
- analytics events contain no financial values,
- error reporting excludes calculator inputs/state,
- calculator drafts may be saved automatically in versioned, validated browser-local storage,
- the UI states that the scenario is saved on the device and provides reset/clear,
- the session as-of date is derived locally and is not restored from saved state,
- exported scenarios are generated locally,
- imported scenarios are parsed locally,
- sensitive state never appears in URLs.

Automated tests should intercept browser network requests during a calculation and assert that changing financial inputs creates no outbound request.

---

## 26. User-facing interpretation

Normal product language should describe household decisions and results rather than engine internals.

Preferred user-facing concepts include:

- **Estimated retirement date** for the actual retirement date after any selected extra work;
- **Financially independent from** for the earlier economic threshold where relevant;
- **Capital needed to retire today** for `fireNumberTodayReal`;
- **Investments needed when you retire** for the accessible investment capital requirement at the actual retirement date;
- **Living costs before super is available**;
- **Mortgage costs before super is available**;
- **Extra capital needed after super access** for a positive later-retirement funding gap;
- **After super becomes available — Projected surplus** for a negative later-retirement funding gap;
- **Maximum extra contribution included** for current-year full-financial-year concessional headroom;
- **Cash currently in offset** and **Emergency cash kept aside** for the user-facing mortgage inputs.

Avoid presenting internal identifiers, warning codes or rule-continuation enum values as normal user copy.

Avoid language such as:

- "You should retire on...",
- "Recommended contribution",
- "Guaranteed",
- "Safe" without explaining deterministic assumptions.

Sequence-risk results use plain deterministic stress-test language such as **Expected returns**, **Early downturn**, **Market crash**, **Extended downturn**, **Pass**, **Runs short at age …**, and **Below ending-balance target**.

Do not show a scenario pass fraction, probability, confidence score or probability-like risk grade. A stress failure does not move the estimated retirement date. The selected retirement cash reserve may already have delayed the retirement date through strategy readiness before stress scenarios run.

### Product explanation

The normal UI should provide this high-level mental model without describing implementation mechanics:

> **How the calculator works**
>
> The calculator projects your household month by month using the income, spending, investments, super, mortgage and assumptions you enter. It tracks the period before each person can access super, then continues through retirement to the plan-through age and ending balance you choose.
>
> For each possible retirement month, it runs the retirement plan forward and checks whether accessible investments can cover every required month through the planning horizon, including Australian tax and Age Pension rules where relevant. The result comes from that projection, with no fixed safe-withdrawal-rate or 25× expenses shortcut.
>
> Results are estimates and will change with the assumptions you use.

The UI does not need to expose PV functions, candidate search, solver mechanics, rule repositories or Worker architecture to explain the model.

### Capital-result timing

The interface must make the timing distinction explicit:

```text
Capital needed to retire today
= total accessible investment capital required for immediate retirement now

Investments needed when you retire
= total accessible investment capital required at the modelled actual retirement date
```

Neither value is a current shortfall.

The retirement-date result uses one authoritative simulation-solved total and a reconciled analytical decomposition:

```text
Living costs before super is available       A
Mortgage costs before super is available      B
Extra capital needed after super access       C
Projection and tax adjustment                 D
                                             ---
Total investments needed at retirement       A+B+C+D
```

`A+B+C` is the analytical estimate. `D` is the signed reconciliation to the authoritative full-simulation capital requirement and may be positive or negative. Do not present the analytical subtotal as a competing FIRE number.

The Emergency fund is shown separately as **Emergency cash kept aside**. It is not part of `totalRequiredAccessibleCapitalAtFireReal`.

If `postSuperFundingGapAtFirstAccessReal` is negative, the UI may show its absolute value as **Projected surplus after super access**. It must explain that this later-retirement surplus does not replace the accessible investment bridge required before super becomes available.

### Concessional headroom

Where applicable the UI must expose each person's current-year:

**Maximum extra contribution included**

This is the full-financial-year maximum voluntary concessional contribution after expected employer super. It is not YTD-aware and does not include carry-forward cap amounts.

A current entered voluntary contribution above this amount remains invalid for normal calculation as defined in §9.3.

### Results assumptions and limitations

The result experience must make material assumptions and limitations accessible without presenting all of them as errors.

Use three user-facing levels:

1. **Needs attention** — input or calculation states requiring action;
2. **Important assumptions** — applicable assumptions and exclusions;
3. **Government values used** — provenance and continuation methodology.

The concessional-contribution UI should validate the person's entered current-year voluntary contribution against the current full-financial-year maximum included amount. It must not surface a future cap-breach warning solely because projected salary, bonus, employer-super or indexed rule values change in later years.

Raw model warning codes remain internal identifiers.

The UI should make accessible, where relevant:

- inflation and after-fee-before-tax investment return assumptions, including income/capital-growth split and franking-credit assumption,
- ordinary/direct and, where enabled, debt-recycled non-super ownership choices for couples and the investment-tax methodology, including progressive ordinary investment tax in the normal retirement projection and the balance-independent working/PV approximation,
- future-CGT approximation, including that gains already embedded in the opening balance are taxed only through the optional opening-gain estimate (§7.9.4A), and the loss of actual CGT deferral benefit,
- plan-through age and youngest-person policy,
- target ending balance,
- the base deterministic-return assumption and separate SOR stress methodology, including the temporary convention that stressed SOR paths retain effective tax-adjusted return overrides rather than receiving the normal progressive retirement ordinary-tax settlement,
- the selected retirement cash reserve, its no-pre-retirement-cash-drag treatment, underwater recovery trigger and no-replenishment rule,
- tax-rule scope including LITO, WATO and ordinary Medicare,
- the single-deductions-input simplification,
- the partial first-retirement-financial-year convention, which models only investment income/franking generated after the retirement date and does not reconstruct earlier salary/YTD tax,
- Age Pension inclusion and residence assumption,
- Division 296 warning-only treatment,
- future Age Pension rate approximation,
- government-rule projection proxies,
- current offset, Emergency cash kept aside, mortgage strategy, current deductible debt where applicable, and the assumption that debt recycling uses separate investment-purpose splits with offset benefit applied only to private debt,
- each person's expected super-access date,
- each person's projected super balance at access.

Forecast values should be displayed in as-of-date today's dollars by default. Headline projected values should use approximately three significant figures to avoid false precision; detailed views may show more granular rounded values without changing underlying calculations.

The application may reference ASIC RG 276 and the current superannuation-calculator framework as a presentation/consumer-protection benchmark for clear purpose, explainable assumptions, today's-dollar communication, material limitations, product-neutral outputs and avoidance of false precision.

v1 does **not** claim ASIC approval or formal reliance on Instrument 2022/603. That instrument is scheduled to repeal on 1 July 2027, so regulatory posture must be reassessed before any public compliance claim.

Normal browser printing should remain usable. Dedicated export/compliance retention infrastructure is deferred until the intended regulatory pathway is confirmed; do not store user financial data server-side merely for regulatory version retention.

## 27. Current rule snapshot used to bootstrap implementation

This section is the one place the specs list current government values; other
sections define the rules and point here for the numbers. It summarises the
versioned rule files, which are the executable source of truth together with
their tests. Official enacted or updated values always take precedence over
this snapshot. The rule files hold further values not listed here (for example
the Medicare thresholds, the Division 296 threshold, the Age Pension tapers and
the indexation increments).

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
  then held/warned rather than automatically CPI-projected.

### Super — 2026–27

- SG: 12%,
- general concessional contributions cap: $32,500,
- maximum contribution base: $270,830 annual qualifying earnings,
- Division 293 threshold: $250,000,
- general transfer balance cap: $2.1 million,
- preservation age: 60 for people born after 30 June 1964.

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

### Age Pension — current on 18 August 2026

- Age Pension age: 67,
- deeming: 1.25% / 3.25%,
- single deeming threshold: $66,800,
- pension-couple combined deeming threshold: $110,600,
- standard income free area: $226/fortnight single; $396/fortnight couple combined,
- maximum normal pension: $1,200.90/fortnight single; $1,810.40/fortnight couple combined,
- full-pension assets threshold, homeowner: $333,000 single; $499,000 couple combined,
- full-pension assets threshold, non-homeowner: $600,000 single; $766,000 couple combined.

Future deterministic treatment:

- assets/income free areas and deeming thresholds: CPI proxy with statutory
  timing/rounding,
- maximum combined pension rate: CPI approximation at March/September adjustment
  points,
- deeming rates: hold latest explicit rate until a new version exists,
- pension age and taper formulas: explicit statutory rules, not inflation
  assumptions.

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

### Federal Register of Legislation

- Treasury Laws Amendment (Tax Reform No. 1) Act 2026 — CGT indexation/minimum-tax framework:
  https://www.legislation.gov.au/C2026A00049/latest
- Income Tax Rates Amendment (Tax Reform No. 1) Act 2026 — minimum 30% CGT rate:
  https://www.legislation.gov.au/C2026A00050/asmade

### Product-default reference

- Betashares Diversified All Growth ETF (DHHF) — reference source for editable example/default return composition only:
  https://www.betashares.com.au/fund/diversified-all-growth-etf/
- DHHF factsheet — underlying index yield / franked yield reference where used by the default assumptions:
  https://www.betashares.com.au/files/factsheets/DHHF-Factsheet.pdf

### Australian Securities and Investments Commission

- RG 276 Superannuation forecasts: Calculators and retirement estimates (presentation/design benchmark; not a statement of application compliance):
  https://www.asic.gov.au/regulatory-resources/find-a-document/regulatory-guides/rg-276-superannuation-forecasts-calculators-and-retirement-estimates/
- ASIC Corporations (Superannuation Calculators and Retirement Estimates)
  Instrument 2022/603 (current benchmark; scheduled repeal 1 July 2027):
  https://www.legislation.gov.au/F2022L00895/latest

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
3. all internal projection cash flows/balances use nominal dollars and user-facing forecast outputs are explicitly converted to as-of real dollars,
4. annual salary, bonus, deductions, tax, super contributions, Division 293, and concessional-cap headroom use the documented full-financial-year scenario conventions,
5. investment returns are supplied after fees and before investment tax; negative normal returns never fabricate negative ordinary distributions or franking,
6. working accumulation retains the balance-independent person-specific investment-tax return approximation while non-super balances are stored by person,
7. the normal retirement simulation progressively settles actual modelled ordinary non-super investment income/franking by person and financial year, while future CGT remains a separate continuous drag approximation,
8. the first partial retirement financial year starts with zero modelled retirement YTD state and includes only post-retirement investment income/franking,
9. the engine runs and stores the working accumulation path once through the date the youngest household member reaches `targetAge`,
10. mortgage projection, offset, Emergency cash and other approved debt rules retain their documented semantics,
11. every candidate retirement month is examined sequentially without coarse, annual-grid, event-boundary or binary-search skipping,
12. a candidate is rejected without full simulation only when it fails a formally proven optimistic pre-super analytical bound,
13. every remaining candidate is tested by the full normal progressive-tax retirement simulation from its actual candidate opening state,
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
32. retirement non-super withdrawals remain pro rata by attributed balance and do not optimise tax by owner,
33. generic progressive FY tax-settlement infrastructure is independently tested and does not couple FIRE to the standalone Debt Recycling feature,
34. production candidate search matches an exhaustive full-simulation reference search on applicable golden/property scenarios,
35. all golden scenarios pass after only deliberately approved model changes are rebaselined,
36. performance tests cover worst-case sequential full-simulation searches and capital-solver iterations,
37. no React/browser API is required to execute the model,
38. no network access is required,
39. current rule modules identify authoritative sources and effective dates,
40. known exclusions and transition approximations generate the appropriate assumptions/warnings,
41. results are reproducible and deterministic.

Only after this milestone should the project invest heavily in additional scenario management, stochastic/Monte Carlo return paths, a before-tax SOR redesign, or other features that would change these semantics.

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

This section defines each engine term once. Other sections use the term and link here, rather than redefining it. The user-facing name is the wording the UI uses, from §26; a dash means the term is not shown to users. "Defined in" points to the section that holds the full rule.

*In progress (M1 spec pass). Terms are added as each group of sections is reviewed; the M1 list must include at least `financialIndependenceDate`, `strategyReadyDate`, `fireDate`, real, nominal and accessible capital.*

| Term | Meaning | User-facing name (§26) | Defined in |
| --- | --- | --- | --- |
| `asOfDate` | The date the inputs describe. Today's dollars are dollars at this date. Projection activity starts on the first day of the following month when it is not the first of a month. | — (set from the device's date; not shown as an input) | §4.1, §5 |
| `projectionEndDate` | First day of the month in which the youngest person reaches `targetAge`. That month is the last projected month. | Plan-through age (the age, not the date) | §6 |
| Nominal | Dollars at the date of the cash flow. Every internal balance and cash flow is nominal. | Future dollars, only where a value is labelled as such | §2.5, §4.4 |
| Real | Nominal dollars converted to dollars at `asOfDate` using the inflation assumption. Headline results are real. | Today's dollars | §2.5, §4.4 |
| `financialIndependenceDate` | Earliest candidate month whose normal retirement simulation passes, ignoring the retirement cash reserve and extra work. | Financially independent from | §14.11 |
| `strategyReadyDate` | Earliest month at or after `financialIndependenceDate` in which the full retirement cash reserve can be split out and the remaining plan still passes. Equals `financialIndependenceDate` when no reserve is selected. | Retirement plan ready from | §14.11 |
| `fireDate` | The first retired month: the earliest reserve-aware feasible month at or after both `strategyReadyDate` and `financialIndependenceDate + additionalWorkAfterFireMonths`. | Estimated retirement date | §14.11 |
| Emergency fund | `minimumRingfencedOffsetBalance`: offset cash kept aside while a mortgage exists. Never spent on ordinary retirement costs, never used for the retirement-date payoff, never recycled and never counted as accessible capital. | Emergency cash kept aside | §5.5, §12.2 |
| Current excess offset | `currentOffsetBalance - minimumRingfencedOffsetBalance` at `asOfDate`. The working-period strategy decides whether it stays in offset, is recycled or is invested. | — | §5.5, §12.2 |
| Retirement cash reserve | Months of modelled retirement spending split from accessible non-super into cash at `fireDate`, kept outside ordinary returns and withdrawals, and used only on stressed paths while the market is below its starting level. Not replenished. | Retirement cash reserve | §6.2 |
| Ordinary/direct non-super | Non-super investments not funded by recycled borrowing: the opening ordinary pool and every later non-borrowed addition. Owned by the current split and then the future-additions owner. | Direct investments; Investments outside super (with debt-recycled) | §5.3 |
| Debt-recycled non-super | Non-super investments linked to deductible (recycled) debt, held in their own sub-ledger with their own owner. Included in `nonSuper.balance`. | Debt-recycled investments | §5.3, §5.5, §13.5 |
| Accessible capital | Assets the household can spend at a given month: non-super investments, plus each person's super once that person meets a condition of release. Excludes the Emergency fund, offset cash and inaccessible super. | Investments needed when you retire (for the requirement at `fireDate`); Capital needed to retire today (for `fireNumberTodayReal`) | §12.5, §14.1, §14.8 |
| Effective return | The after-fee, before-tax return input less the modelled investment tax for one tax environment: person-specific non-super, super accumulation, or retirement-phase super. | — | §6, §7.9 |
| Concessional-cap headroom | `maximumModelledExtraConcessionalContribution`: the general concessional cap less expected employer super for the current full financial year. `additionalConcessionalContributionHeadroom` is what remains after the entered salary sacrifice. | Maximum extra contribution included | §9.3 |
| Preservation age | The age from which a person's super can be released on retirement, set from date of birth. | — | §10.1 |
| Condition of release | The model's assumption that retiring at or after preservation age, or reaching 65, releases that person's super. | Expected super access (the resulting date) | §10.2, §10.3 |
| Transfer balance cap | The limit on super a person can move into tax-free retirement phase. Super above it stays in accumulation phase. | — | §11 |

---

## 31. Change log

This log records how the specification changed. The body describes only current behaviour; history belongs here. Newest entries first.

- **24 November 2026 (M1 G2: §7–11, §27–28).** The `MLS_NOT_MODELLED` warning appears on every result (§7.7). §7.9.5 now follows §5.3: the opening debt-recycled pool and later additions keep their own owner, later ordinary/direct additions use the future-additions owner, and working returns are person-specific on each attributed balance. Clarified, matching the code: low-level tax-helper defaults (§7.2), the Medicare individual and couple formulas (§7.6), WATO limits and its use with debt-recycling interest and the standalone baseline (§7.5, §7.11.4A), the marginal-rate convention (§7.9.2), the CGT minimum-rate warning condition (§7.9.4), progressive opening-gain sale tax and capital-trial gain scaling (§7.9.4A), retirement tax state and refund routing (§7.9.6), the deductible-interest metric window (§7.10), opening Debt Recycle cash after payoff (§7.11.1), an equal final Stepped split being a standard rung and the recycling-event guard (§7.11.4), the Division 296 threshold and check timing (§9.6), and that no prior transfer-balance-cap use is modelled (§11). §11 now cites §7.9.8–7.9.9 for super returns. Current government values now live only in §27, which points to §7.3 and §9.5 for schedules and continuation; §4.5 points to §7.1 and §7.5. §27 no longer says opening gains are not reconstructed; §23.1 and §26 agree with §7.9.4A. §28 says which sources are rule-file sources. History wording, "should" and permissive "may" removed from §7–11, §27–28. Added the first glossary rows (§30).
- **24 November 2026 (M1 G1: §1–6).** Couple ownership now has a current % split and a separate Person A / Person B / Joint 50/50 owner for future direct additions (`futureAdditionsOwnershipShareByPerson`, §5.3). A mortgage requires a homeowner household (§5.1). Mortgage repayments must exceed the first month's interest, and Prioritise offset excludes debt recycling across the whole household (§5.5). The ending-balance target counts all investable assets (§6, §6.2.7). Percentage inputs display up to 2 decimal places (§4.8). Bonus growth uses the additive salary relationship (§4.6). The Age Pension rate-approximation warning condition is defined (§4.7). Per-person Division 293 draft migration removed (§9.4). Clarified, matching the code: whole-month elapsed time (§4.4), salary-sacrifice and deduction escalation (§4.6), expense date inclusion and the `retirementMultiplier` default (§5.4), `projectionEndDate` (§6), reserve-sale tax and unfunded payoff (§6.2.2–6.2.3), and the tax-funded sale exception (§5.3). §3 no longer excludes the opening-gain approximation. Retirement-date definitions now live only in §14.11 and the wage proxy only in §4.7. History wording and "should" removed from §1–6.
- **24 November 2026 (M1 G0).** Added the navigation header, the §30 Glossary and this change log. Moved the dated status history from the top of the file to this log.
- **1 September 2026.** Revised the simplified FIRE debt-recycling integration contract and the optional opening embedded-CGT input.
- **31 August 2026.** Specified hybrid simulation-authoritative FIRE feasibility and progressive taxation of ordinary investment income in retirement. Revised the standalone debt-recycling progressive investment-tax settlement, annual-anniversary comparison horizon and rate-sensitivity repayment anchoring.
- **30 August 2026.** Revised the standalone debt-recycling split strategy.
- **26 August 2026.** Added deterministic sequence-of-returns stress testing and the reserve-aware retirement strategy.
- **25 August 2026.** Revised investment-return tax treatment and the non-super ownership split.
