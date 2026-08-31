# Australian FIRE Calculator — Model Specification

**Status:** Authoritative calculation contract for the web application — investment-return tax treatment and non-super ownership split revised 25 August 2026; deterministic sequence-of-returns stress testing and reserve-aware retirement strategy added 26 August 2026; debt-recycling FIRE integration contract added 28 August 2026; standalone debt-recycling split strategy revised 30 August 2026; standalone debt-recycling progressive investment-tax settlement, annual-anniversary comparison horizon and rate-sensitivity repayment anchoring revised 31 August 2026
**Rule reference date:** 18 August 2026
**Base jurisdiction:** Australia
**Primary implementation:** Pure TypeScript calculation engine running entirely in the browser

---

## 1. Purpose

The Australian FIRE Calculator estimates the earliest date at which a household can stop employment and fund its planned real spending through a combination of:

- non-super investments,
- superannuation once legally accessible,
- Age Pension when eligible,
- and any other explicitly modelled cash flows.

The model is a **scenario modeller**, not a prediction of investment returns or future government policy. It should answer:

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

The application may serve static HTML, JavaScript, CSS, and rule metadata from a host, but all household modelling occurs locally in the browser.

No calculator state is to be placed in:

- query strings,
- URL fragments intended for sharing,
- analytics events,
- error-report payloads,
- session replay,
- server logs,
- or AI/API requests.

Calculator draft persistence may be automatic and must remain local to the device.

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

### 2.6 Present value defines the FIRE capital requirement

The primary FIRE calculation is a **present-value capital requirement constrained by asset accessibility**, not a withdrawal-rate multiple and not a forward-simulation-only solvency test.

At each candidate FIRE month, the model asks:

> How much accessible non-super capital is required at this date to fund obligations before super becomes accessible and, once super is accessible, any remaining positive funding gap after all accessible retirement resources are considered?

The calculation must respect distinct accessibility periods. Future super may fund obligations after it becomes accessible, including mortgage obligations, but it may never be used to reduce capital required for cash flows that occur before access.

The monthly forward retirement simulation remains mandatory as a validation and projection layer. It must not silently replace the PV calculation as the definition of FIRE.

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
- the integrated FIRE calculator should remain product-neutral and numerical,
  and should avoid product-specific recommendations.

The model and UI should therefore adopt useful transparency principles without
removing FIRE-specific functionality merely to imitate a narrower example
calculator.

### 2.8 Core financial independence, retirement strategy readiness and sequence risk

The model distinguishes the core financial-independence threshold from the date at which the household's selected retirement strategy is ready.

`financialIndependenceDate` remains the earliest month that satisfies the existing PV/accessibility FIRE definition. It is independent of:

- `retirementCashReserveMonths`,
- `additionalWorkAfterFireMonths`,
- and all SOR stressed-return paths.

A selected retirement cash reserve is an additional strategy requirement. It may delay actual retirement because the full reserve must be fundable from accessible non-super wealth at retirement while the remaining invested state still supports the ordinary/base retirement plan under normal returns.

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
- non-super investment accumulation with person-specific ownership allocation for couples,
- optional debt recycling for `continue_repayments` mortgages, including separate ownership attribution for ordinary/direct versus debt-recycled future non-super additions,
- simplified tax treatment of investment income, franking credits and future capital gains,
- super accumulation with investment tax derived from pre-tax-after-fee return assumptions,
- one or more principal-and-interest mortgages/splits including a ring-fenced minimum offset balance,
- PV-based FIRE capital requirement calculated at each candidate month,
- monthly retirement simulation for validation and detailed projection,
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
- tax on capital gains already embedded in the opening non-super balance before the projection start,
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

`financialIndependenceDate` is the first day of the earliest calendar month in which the household satisfies the ordinary/core FIRE requirement with no retirement-cash-reserve requirement.

`strategyReadyDate` is the first day of the earliest calendar month, at or after `financialIndependenceDate`, in which the full selected retirement cash reserve can be split from accessible non-super wealth after retirement-start transitions and the remaining invested state still supports the ordinary/base retirement plan under normal return assumptions.

When `retirementCashReserveMonths === 0`:

```text
strategyReadyDate = financialIndependenceDate
```

The extra-work setting remains measured from core FI:

```text
minimumRetirementDateFromExtraWork =
  financialIndependenceDate
  + additionalWorkAfterFireMonths
```

`fireDate` is the actual planned retirement month. With a selected reserve it is the earliest reserve-aware feasible candidate at or after both `strategyReadyDate` and `minimumRetirementDateFromExtraWork`. Do not add the extra-work duration again after strategy readiness; time spent working while waiting for reserve readiness already counts toward the user's selected extra-work period.

With no selected reserve, preserve the existing extra-work semantics. The previous month is the final working month.

If `asOfDate` is not the first day of a month, the engine begins projection activity on the first day of the following month. The partial month between `asOfDate` and that date is ignored in v1.

### 4.2 Monthly event ordering

For every projection month, use this ordering consistently:

```text
opening balances/state
    ↓
start-of-month transition events that are defined to occur immediately
(e.g. `pay_off` at the start of the first retired month)
    ↓
investment returns and debt interest accrue on balances remaining after those transitions
    ↓
end-of-month employment cash flows and super contributions
    ↓
end-of-month non-employment income / Age Pension
    ↓
end-of-month living expenses and debt payments
    ↓
end-of-month retirement withdrawals / surplus investment
    ↓
closing balances/state
```

Recurring cash flows are therefore treated as end-of-month cash flows. Present-value helpers for recurring monthly cash flows should use the same convention.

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
work-expense deduction as a minimum where the person has sufficient modelled
labour income:

```text
statutoryStandardWorkDeduction =
  min(1_000, max(0, assessableLabourIncome))

effectiveAnnualTaxDeductions =
  max(
    annualTaxDeductions,
    statutoryStandardWorkDeduction
  )
```

This is an intentional v1 simplification.

The statutory rules can produce a different total where a person has a mixture
of covered work-related deductions and other deductions that do not reduce the
standard-deduction top-up. v1 does **not** ask the user to classify deductions
into multiple categories. A user with more complicated deductions should enter
their expected **total** annual deduction after taking the standard deduction
into account.

For WATO purposes, v1 also treats `effectiveAnnualTaxDeductions` as reducing
modelled labour income. This can differ from the statutory result where a
material part of the person's deductions is unrelated to labour income. Because
WATO is capped at a relatively small amount, v1 accepts this approximation in
order to avoid tax-return-level input complexity. The assumption must be
documented in the assumptions/methodology summary.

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
observations are unknowable, v1 may use the user's `inflation` assumption as an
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
an `AGE_PENSION_RATE_INDEXATION_APPROXIMATED` warning whenever projected Age
Pension materially contributes to the result.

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

Recommended conventions:

```text
solver monetary tolerance              $1
headline projected monetary values     nearest 3 significant figures
detailed future projected values       nearest $100 for display
current balances / user inputs          nearest $1 for display/input
statutory thresholds                    display exact rule value
percentage inputs                       0.1 percentage point display precision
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

  // Ownership of the opening non-super pool and future ordinary/direct
  // non-super additions.
  // Single-person households must map that person's id to 1.0.
  // Couple shares must sum to 1.0.
  ownershipShareByPerson: Record<string, number>;
}
```

v1 presents ordinary/direct non-super ownership as one of three public choices for a couple:

```text
Person A
Person B
Joint 50/50
```

These map to `100/0`, `0/100`, or `50/50`. For a single person ownership is always 100% that person.

`nonSuper.ownershipShareByPerson` applies to:

- the opening non-super balance; and
- future **ordinary/direct** additions to non-super.

When debt recycling is enabled, future debt-recycled additions may use a different ownership choice defined on the mortgage debt-recycling configuration in §5.5. The engine therefore retains person-attributed non-super balances internally. Household accessibility, withdrawal capacity and Age Pension asset assessment continue to use the combined non-super balance.

The opening non-super balance is not retrospectively split into ordinary versus historical debt-recycled parcels. The entered current deductible-debt amount does not imply a corresponding current investment market value. Users model the ownership of the current total non-super pool through `nonSuper.ownershipShareByPerson`; the debt-recycling ownership choice governs deductible-interest attribution and future recycled additions.

Retirement withdrawals from non-super are allocated pro rata across the person-attributed non-super balances in v1. This is a deterministic ownership-preserving rule, not a tax-optimised withdrawal strategy.

`nonSuper.balance` must **exclude the entire `currentOffsetBalance`**. Offset cash and investable non-super wealth are separate asset states and must never be double-counted.

Non-super returns are entered **after investment fees but before personal investment tax**. Each person's attributed balance receives the applicable person-specific effective after-tax return from §7.9. Household non-super is the sum of those attributed balances. Detailed CGT parcel accounting is intentionally not required.

The opening `nonSuper.balance` is treated as the starting market value for **future-gain modelling only**. v1 does not attempt to estimate capital gains or losses already embedded in that opening balance before the projection start. This avoids requiring historical purchase prices or tax lots and must be disclosed as a modelling limitation.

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

Expense inflation is applied as an effective annual growth rate:

```text
expenseNominalGrowth = (1 + inflation)^(inflationMultiplier) - 1
```

If `inflationMultiplier` is omitted, default to `1.0`.

Expenses are **after-tax household spending**.

Do not gross-up retirement expenses using marginal tax brackets. The retirement simulation should instead model cash available and explicit taxes/cash flows.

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

  mortgageAtRetirement:
    | 'continue_repayments'
    | 'pay_off';

  // Optional v1 debt-recycling state. Deductible debt is part of
  // currentPrincipalBalance, not an additional liability.
  debtRecycling?: {
    enabled: boolean;
    currentDeductibleDebt: number;

    // Ownership used for future debt-recycled investment additions and for
    // allocating deductible investment interest.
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
```

The entire `currentOffsetBalance` must be excluded from `nonSuper.balance`.

At the as-of date:

```text
Emergency fund =
  minimumRingfencedOffsetBalance

current excess offset =
  currentOffsetBalance - minimumRingfencedOffsetBalance
```

How the current excess offset is treated depends on `mortgageAtRetirement`:

- `continue_repayments` — assume all current excess offset is immediately moved to the non-super investment pool at the model start; only the Emergency fund remains in the offset,
- `pay_off` — retain current excess offset in the mortgage offset, subject to the useful-offset cap in §12, because it contributes to the planned retirement payoff strategy.

Cash above useful offset capacity is released to non-super investments while preserving the Emergency fund.

Historical interest rates, redraws, refinancing history, and past extra repayments remain outside v1. The current principal and current offset are the opening forward-looking mortgage state.

When debt recycling is enabled:

```text
privateDebt = currentPrincipalBalance - currentDeductibleDebt
deductibleDebt = currentDeductibleDebt
privateDebt + deductibleDebt = currentPrincipalBalance
```

`currentDeductibleDebt` does not sit alongside the mortgage as an additional loan balance.

Debt recycling is supported only with `mortgageAtRetirement: 'continue_repayments'` in v1. `pay_off` and debt recycling are mutually exclusive and the engine must reject that combination.

The ring-fenced Emergency fund is never recyclable. V1 assumes recycled borrowings are kept in separate investment-purpose splits/sub-accounts and the modelled offset reduces interest on private/home-purpose debt only. Combined/blended facilities where one offset reduces interest across both private and deductible debt are outside v1.

Multiple mortgage debts/splits are supported. Non-mortgage debt types are outside v1 and should be added later as additional discriminated-union members rather than overloading mortgage fields.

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

  targetAge: number; // e.g. 100
  targetEndingBalanceReal: number; // default 0

  // Minimum employment period after core financial independence is first reached.
  // Time spent waiting for reserve readiness counts toward this duration.
  additionalWorkAfterFireMonths: number; // default 0

  // Dedicated retirement cash reserve, expressed as months of modelled
  // retirement living expenses. Zero means no dedicated reserve.
  retirementCashReserveMonths: number; // default 0, finite and >= 0
}
```

Government-rule projection also uses non-user-facing methodology assumptions:

```text
CPI projection proxy =
  ModelAssumptions.inflation

National real wage-growth proxy =
  1.2% p.a.

National nominal wage-growth proxy =
  inflation + 1.2%
```

These values exist to project statutory CPI/AWOTE-linked rules. The national
wage proxy must never be derived from either person's `realSalaryGrowth`.

They must be included in `assumptionsSummary` / rule methodology so the
projection remains inspectable without cluttering the normal input UI.

Return inputs are deliberately separated from investment tax.

The user supplies two **after-fee, before-investment-tax** nominal total-return assumptions:

- one for investments outside super,
- one for the underlying super portfolio.

The engine then derives the effective return for each tax environment:

- non-super — person-specific tax treatment applied to person-attributed non-super balances, with ordinary/direct and debt-recycled additions allowed to use different supported ownership choices,
- super accumulation — simplified fund investment tax including franking credits and the ordinary super CGT concession,
- retirement-phase super — zero ordinary earnings tax, with available franking credits added to the return.

`incomeReturnShare` and `frankingCreditRate` are shared portfolio-composition assumptions in v1 to keep the input set compact. If a user's non-super and super portfolios have materially different income/franking characteristics, the result is an approximation; a future version may support separate return profiles.

The built-in example/default values may use DHHF as a reference diversified-growth portfolio. DHHF is **not** special-cased in the calculation engine, and every return/composition field remains user-editable. Product defaults must be versioned separately from government rule data and presented as assumptions, not recommendations.

The model's deterministic return path must use the derived effective return from §7.9 consistently in accumulation, present-value discounting/projection and retirement simulation. Do not mix the new before-tax inputs with legacy after-tax return fields.

Legacy after-tax return assumptions cannot be uniquely converted back to these new before-tax inputs. A persisted-draft migration must therefore **not** mathematically invert the old three return fields. The UI persistence layer should preserve unrelated household inputs and replace only the obsolete return fields with the current versioned defaults, then ask the user to review the revised return assumptions.

`targetAge` uses the policy:

```text
projection ends when the youngest household member reaches targetAge
```

The engine must return the resulting `projectionEndDate`.

`targetEndingBalanceReal` applies to **investable assets only** and excludes the ring-fenced offset/emergency cash. The emergency cash may still be reported as part of total household assets/estate value, but it is not available to satisfy retirement spending or the investable legacy target in v1.

v1 does not model mortality, survivor spending changes, or widow/widower Age Pension transitions. Both household members remain in the scenario until the projection end date.

### 6.1 Deterministic sequence-of-returns stress testing

Once a valid reserve-aware `fireDate` has been established and the ordinary/base retirement result has been validated, rerun retirement under four deterministic return paths:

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
  use the normal derived return schedule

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

#### 6.1.2 Relationship to the existing investment-tax return model

SOR does not replace the return/tax methodology in §7.9.

For the `expected` scenario, use the same normal derived monthly effective-return schedule that the base retirement simulation would apply to each environment:

- non-super,
- super accumulation,
- super retirement phase.

For a stressed scenario, use that normal derived schedule to calculate the 120-month normal compound benchmark for each return environment independently:

```text
normalTenYearFactor(environment) =
  product over retirement months 1..120 of
  (1 + normalDerivedMonthlyReturn(environment, month))
```

The fixed stress-year returns and solved recovery returns are then effective nominal SOR return overrides for the stress simulation. Do not apply the §7.9 investment-tax drag again on top of those already-effective SOR overrides.

This preserves the existing before-tax user inputs, ownership weighting, franking, future-CGT approximation and super tax methodology in the base/expected return schedule instead of reintroducing legacy after-tax input fields.

#### 6.1.3 Same 10-year compound-return rule

Each stressed return environment must have exactly the same 120-month compound factor as its corresponding normal derived return schedule.

For fixed stressed annual returns `s1 ... sk`, `n = 10 - k` whole recovery years, and normal ten-year factor `G` for that environment:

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

From retirement year 11 onward, stop the SOR override and resume the normal date-specific derived return schedule from §7.9.

#### 6.1.4 Sequence invariant

With withdrawals, contributions, taxes/cash flows, debt cash flows, Age Pension and reserve movements disabled, a stressed path and its corresponding normal path must have the same balance at the end of retirement month 120 when they start from the same invested balance.

This invariant must be tested independently for each return environment.

#### 6.1.5 Relationship to retirement-date search

The selected retirement cash reserve participates in the retirement-date search under §14.11.

The SOR stressed-return paths do not.

After `fireDate` is established:

- all four scenarios start from the same reserve-aware retirement state,
- `expected` uses the normal derived return schedule,
- the three stress scenarios vary only the return sequence,
- scenario outcomes do not feed back into any retirement date.

Because a valid reserve-aware `fireDate` requires the ordinary/base plan to remain feasible after the full reserve is split from non-super, the `expected` scenario should pass by construction. A failure indicates a calculation-consistency defect that must be surfaced/tested, not accepted as an ordinary stress result.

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

- existing non-super remains invested,
- working surplus follows the existing mortgage/investment allocation rules,
- super contributions and returns continue normally,
- the Emergency fund remains separate.

At each candidate retirement month, test whether the household can split the full selected reserve from accessible non-super at that point while leaving the ordinary/base retirement plan feasible.

#### 6.2.2 Target reserve at a candidate retirement date

At each reserve-aware candidate month, first apply the existing start-of-retirement transitions, including the selected mortgage treatment.

Under `pay_off`, complete the candidate retirement-date mortgage payoff before testing/funding the retirement cash reserve.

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
  accessibleNonSuperAfterRetirementTransitions - targetReserve
```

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

Any remaining reserve counts toward ending accessible wealth in both the base result and each SOR scenario. The Emergency fund retains its existing separate treatment and remains unavailable for retirement spending.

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
types. v1 accepts that approximation. Users with material non-work deductions
should enter their expected total annual deduction after considering the
standard deduction.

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

`TaxBreakdown` should expose at least:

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
inputs. It may differ from the exact statutory outcome where a material part of
the person's deductions is unrelated to labour income.

The WATO amount is:

- non-refundable,
- capped at the statutory maximum (currently $250),
- based on the statutory hypothetical basic income-tax liability on net labour
  income.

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

The result must produce a warning when household income suggests MLS could be
relevant unless the feature is explicitly disabled in the UI because the user
confirms appropriate hospital cover.

### 7.8 Other tax items

HELP/HECS, private-health adjustments, foreign income, business income, rental
property tax, SAPTO/full retirement-income taxation, and most specialist
offsets are outside v1.

The engine must not describe `totalTax` as an exact tax-return estimate when
excluded items could apply.

### 7.9 Investment-return tax approximation

Investment tax in the core FIRE engine is modelled as a **return drag**, not as parcel-level tax-return accounting. The purpose is to let one before-tax market assumption behave differently across non-super, super accumulation and retirement-phase super while preserving a deterministic FIRE model.

A standalone debt-recycling strategy calculator may maintain aggregate future cost-base state for buy-and-hold holdings and a narrowly scoped set of Stepped-strategy holdings solely to implement the cash-cascade and conditional >12-month consolidation-sale rules defined in `DEBT_RECYCLING.md`. Because Stepped uses one planned split per standard rung plus at most one residual split, this operational holding set remains deliberately small. That standalone state is outside the core FIRE PV/solver and does not create general parcel-level tax lots in `investmentTax.ts`.

#### 7.9.1 Return decomposition

For an annual nominal return after fees but before investment tax `R`:

```text
incomeReturnRate = R * incomeReturnShare
capitalGrowthRate = R * (1 - incomeReturnShare)
frankingCreditRateOnBalance = incomeReturnRate * frankingCreditRate
```

`incomeReturnShare` and `frankingCreditRate` must each be between `0` and `1`.

Franking credits are treated as additional tax credits/value **outside** the entered after-fee return. A return assumption sourced from a fund/provider must therefore be interpreted consistently: if the source return already includes franking credits, the user should enter `frankingCreditRate = 0` to avoid double counting.

#### 7.9.2 Person-specific marginal investment-tax rate

For non-super returns the engine derives a person-specific marginal tax rate from the person's modelled **non-investment taxable income** for the relevant period and the applicable resident tax/Medicare rules.

This is intentionally a marginal-rate approximation **for the core FIRE return-drag model**. Investment income itself does not push the person through additional tax brackets for this core return calculation, and investment income does not change LITO/WATO, Division 293 or other tax calculations. After household retirement, employment income is zero; Age Pension and other retirement income are not used to re-derive the marginal investment-tax rate in v1.

This keeps the core FIRE investment-return function independent of the investment balance, which is required so PV calculations and the signed funding-gap solver remain deterministic and monotonic. The standalone Debt Recycling calculator is outside that PV/solver boundary and must instead use the balance-dependent progressive ordinary-investment-tax settlement in §7.11.4A.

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

The ordinary Medicare component may use the supported v1 low-income/full-rate logic, but must not introduce portfolio-balance dependence.

#### 7.9.3 Non-super income and franking

For owner `p` with marginal income-tax rate `T_p` including the modelled Medicare component for this approximation:

```text
cashIncomeRate = incomeReturnRate
frankingRate   = frankingCreditRateOnBalance

grossedUpIncomeRate = cashIncomeRate + frankingRate
incomeTaxDragRate_p = grossedUpIncomeRate * T_p - frankingRate

afterTaxIncomeRate_p = cashIncomeRate - incomeTaxDragRate_p
```

`incomeTaxDragRate_p` may be negative where refundable franking credits exceed the estimated marginal tax on the grossed-up income. Do not clamp a valid franking benefit to zero.

This is a portfolio-level approximation. It does not reproduce AMIT components, foreign-tax offsets, eligibility holding-period rules, or tax-return-level offset interactions.

#### 7.9.4 Simplified future CGT — one methodology for all projected gains

To keep the long-range model simple and internally consistent, **all capital growth generated by the projection uses the future individual CGT methodology**, regardless of whether the projected gain accrues before or after the legislation's 1 July 2027 commencement date.

This is a deliberate modelling simplification. It is not a statement that the future CGT rules legally apply before 1 July 2027. The calculator uses one prospective tax method for the entire future projection rather than maintaining a short transitional period under the former 50% individual CGT discount.

Because v1 does not track tax lots, approximate the taxable **future real capital-growth rate** as:

```text
realCapitalGainRate =
  max(0, capitalGrowthRate - inflation)
```

This is an accrual proxy for inflation indexation of the future cost base. It is not an attempt to reproduce the exact statutory indexation factor for every purchase date.

For each owner:

```text
cgtIncomeTaxRate_p =
  max(personMarginalIncomeTaxRate_p, 30%)

estimatedCgtDragRate_p =
  realCapitalGainRate
  * (cgtIncomeTaxRate_p + personMedicareRate_p)
```

The 30% floor applies to the income-tax component; the Medicare component remains separate.

v1 deliberately does **not** model the statutory minimum-CGT-rate exemptions for Age Pension and other listed income-support recipients because doing so would make the return depend on means-tested retirement state and undermine the simple PV/solver structure. When the projection includes a positive Age Pension payment in a period where this minimum-rate CGT approximation is relevant, emit `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED` and explain that the CGT drag may be overstated.

If `capitalGrowthRate <= inflation`, the future-CGT drag for that period is zero. v1 does not create a tax credit for a real capital loss and does not carry capital losses forward.

Capital gains already embedded in the opening non-super balance before the projection starts are excluded from this approximation.

The CGT approximation is a reserved **future tax drag** applied to projected returns as gains accrue. It therefore gives up the economic benefit of deferring actual CGT payment until disposal. This is conservative relative to perfect tax-deferral modelling but avoids cost-base and sale-timing state.

#### 7.9.5 Person-attributed non-super ownership

Calculate the applicable non-super effective return independently for each person's attributed non-super balance:

```text
personNonSuperEffectiveReturn_p =
    afterTaxIncomeRate_p
  + capitalGrowthRate
  - estimatedCgtDragRate_p
```

`estimatedCgtDragRate_p` always uses the single future real-gain approximation in §7.9.4 throughout the projection.

At model start, attribute `nonSuper.balance` using `nonSuper.ownershipShareByPerson`.

Future additions are attributed by source:

```text
ordinary/direct non-super addition
→ nonSuper.ownershipShareByPerson

debt-recycled non-super addition
→ mortgage.debtRecycling.ownershipShareByPerson
```

For Joint, the supported public choice is exactly 50/50.

Each attributed balance compounds using that person's applicable effective return. Household non-super is the sum of the attributed balances.

For any calculation that requires a scalar household non-super return schedule, derive the schedule deterministically from the person-attributed opening balances and person-specific return paths. Retirement non-super withdrawals are pro rata across the attributed balances, so withdrawals do not introduce tax-driven owner selection. The resulting schedule may depend on the candidate state's ownership composition but must not depend on the absolute dollar scale of the non-super balance.

This preserves deterministic PV/solver behaviour while allowing future ordinary/direct and debt-recycled additions to use different ownership.

#### 7.9.6 Super accumulation

For super accumulation, use `superNominalReturnAfterFeesBeforeTax` with the same income/capital-growth/franking composition assumptions:

```text
superIncomeRate = superReturn * incomeReturnShare
superGrowthRate = superReturn * (1 - incomeReturnShare)
superFrankingRate = superIncomeRate * frankingCreditRate

superIncomeTaxDragRate =
  15% * (superIncomeRate + superFrankingRate)
  - superFrankingRate

superCgtDragRate =
  superGrowthRate * 10%

superAccumulationEffectiveReturn =
  superReturn
  - superIncomeTaxDragRate
  - superCgtDragRate
```

The 10% capital-growth drag is a deliberate approximation of the effective tax rate after the ordinary one-third CGT discount for a complying super fund. v1 does not model fund tax lots or actual realisation timing.

The post-1 July 2027 individual CGT indexation/minimum-tax regime does not replace this super-fund treatment.

#### 7.9.7 Retirement-phase super

For assets supporting the modelled tax-free retirement phase, ordinary investment earnings tax is zero. Available franking credits are therefore treated as additional return value:

```text
superRetirementEffectiveReturn =
  superNominalReturnAfterFeesBeforeTax
  + superFrankingRate
```

Any super remaining in accumulation phase continues to use the accumulation effective return.

Division 296 remains warning-only under §9.6 and is **not** included in either derived super return.

#### 7.9.8 Monthly conversion and PV consistency

After deriving the applicable effective nominal annual return for the account/environment/date, convert it to a monthly rate using the standard effective-rate convention:

```text
monthlyEffectiveReturn =
  (1 + annualEffectiveReturn)^(1/12) - 1
```

Do not divide annual investment returns or tax-adjusted returns by 12.

`returns.ts`, accumulation, PV helpers, candidate FIRE search and retirement simulation must all use the same derived effective-return schedule. Where the applicable tax rate changes with date or employment status, PV calculations must use the corresponding deterministic sequence of monthly discount factors rather than silently reverting to one legacy constant after-tax return.

The person-specific return functions must remain independent of investment balance. Where a scalar household schedule is required, the aggregate schedule may reflect the candidate state's fixed person-attributed ownership composition but must remain independent of the absolute dollar scale being solved for.

### 7.10 Debt-recycling deductible-interest tax effect

When debt recycling is enabled, interest accrued on the deductible debt component is an investment-purpose deduction in the model.

Allocate deductible interest using `mortgage.debtRecycling.ownershipShareByPerson`.

The core FIRE engine does not add investment income to taxable income transaction by transaction. To remain consistent with the existing simplified investment-tax architecture, calculate the deductible-interest cash-tax effect as an incremental annualised tax difference using the person's non-investment tax context for that projection month.

Conceptually for owner `p`:

```text
annualisedDeductibleInterest_p =
  monthlyDeductibleInterest
  × 12
  × debtRecyclingOwnershipShare_p

taxWithoutDeduction_p =
  supportedAnnualTax(personTaxContext_p)

taxWithDeduction_p =
  supportedAnnualTax(
    personTaxContext_p
    with taxable deductions increased by annualisedDeductibleInterest_p
  )

monthlyDebtRecyclingTaxBenefit_p =
  max(0, taxWithoutDeduction_p - taxWithDeduction_p) / 12
```

Use the same resident income-tax, offsets and supported Medicare logic as the ordinary tax engine. Do not use an entered or fixed marginal-tax-rate shortcut.

The resulting monthly tax benefit is strategy-generated household cash. During working accumulation it follows the same surplus-allocation rule as other household cash: while eligible private debt remains and debt recycling is enabled, cash that would otherwise be invested in non-super may itself be recycled.

This is a planning approximation, not a tax-return or audit calculation. It does not validate legal deductibility, reconstruct mixed-purpose accounts, or model transaction-level investment income deductions.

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

For the user-facing **Stepped** approach (the implementation may retain an internal `ladder` identifier), the loan is first represented by a planned set of purpose-specific loan splits. There is at most one standard Stepped split of each size:

```text
$25k, $50k, $100k, $200k, $400k, $800k, ...
```

plus at most one final residual split required to make the split structure sum exactly to the opening loan balance.

The Stepped strategy is not "save the whole next doubled target". Its normal cadence is a `$25k` fresh-cash increment. Existing lower-rung recycled investments may be sold and their linked debt returned to private character so that, together with the new cash, the next higher existing loan split can be recycled. This produces binary-counter-like active rung states such as `$50k + $25k`, then `$100k`, rather than duplicate `$25k` splits.

If an existing lower-rung investment needed for a carry is not yet eligible under the strict >12-month sale condition, new cash remains in the recycling pool until the carry can be executed. The model must never create a second physical `$25k`, `$50k`, `$100k`, etc. Stepped loan split.

It must not remain common offset cash after being invested or recycled. This standalone input is distinct from FIRE's `currentOffsetBalance`, which includes the Emergency-fund decomposition defined in §5.5.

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

Therefore direct investing may begin before legal mortgage payoff. Once the mortgage reaches zero, all remaining and future investable strategy cash continues as direct investment under Direct-investment ownership.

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

The annual wealth chart may therefore use model-start and 12-month-anniversary checkpoints through `comparisonDate` without a partial-year terminal point, and its final point must reconcile to the terminal scenario result.

For standalone interest-rate sensitivity, preserve the mortgage's internally derived **amortisation term**, rather than forcing the user to calculate a new repayment manually.

From the current opening balance `P`, scheduled repayment `A` and monthly mortgage rate `r = annualInterestRate / 12`, derive an internal remaining term in months:

```text
if r = 0:
  baselineAmortisationTermMonths = P / A
else:
  baselineAmortisationTermMonths =
    -ln(1 - (P × r / A)) / ln(1 + r)
```

This requires `A > P × r`, consistent with the existing amortising-loan validation.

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

Preserving the continuous amortisation term makes an interest-rate round trip return to the original repayment up to floating-point precision, while preserving the same scheduled payoff month. Use full numeric precision for the scenario calculation. Any display rounding must not cause the derived payoff month to move. A shared pure model helper should own the term/repayment calculation; React must not implement independent mortgage algebra.

This term anchor is an interaction convenience, not a new engine input. The calculation engine remains deterministic from the mortgage balance, rate and repayment it receives. When the user manually changes the balance or scheduled repayment, the UI establishes a new `baselineAmortisationTermMonths` from those current mortgage facts. Subsequent interest-rate-only changes preserve that new term. The separate monthly-excess-cash assumption is not automatically changed by an interest-rate edit; it remains the user's stated amount available after the recalculated scheduled repayment.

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

The user-facing name is **Stepped**. Existing internal enum/type identifiers containing `ladder` may remain implementation details and must not leak into the UI.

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

There may be **at most one physical/modelled split of each standard size**.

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

If `R <= S`, make `R` the final split and stop.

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

A final residual split may be non-standard and may be smaller than an earlier standard split. It exists only to make the planned loan structure sum exactly to the opening loan balance.

##### Structural split count

For Stepped:

```text
loanSplitsRequired = number of planned Stepped loan splits
```

This number is fixed from model start.

Changing a split's debt purpose from private to deductible, selling a linked investment, or carrying recycled debt into a higher rung does not create or destroy the underlying modelled lender split.

The operational simulation may separately know which planned splits are currently private or deductible, but the user-facing lender-complexity metric remains the structural `loanSplitsRequired`.

##### Direct cash-funded recycling and normal $25k carry cadence

While standard Stepped rungs remain available, the normal fresh-cash unit of progress is:

```text
$25k
```

Cash that can directly fund the next private planned split in Stepped order does not need a sale and is not subject to the >12-month holding rule.

At each supported strategy boundary, process the planned Stepped structure in deterministic ladder order rather than optimising across arbitrary subsets. Directly recycle the next private planned split when pool cash can fully fund it. Continue while the next permitted planned split can be directly funded.

Do not skip ahead merely because a larger private split also fits the pool; the Stepped strategy is a defined sequence, not a cash-allocation optimiser.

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

Actual required pool cash may differ from exactly `$25k` because investment returns and realised tax affect sale proceeds. The funding test uses actual after-tax proceeds.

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

Under the ideal principal-only illustration, `T - L` is normally the next `$25k` increment. Scheduled P&I and the final residual case may make the actual amount differ.

##### Final residual split

The optional final residual split is a terminal edge-case split, not another standard binary rung.

Once no further standard rung in the planned structure can accept a normal `$25k` carry, the residual split is recycled only when the strategy can fully fund its remaining private balance under the existing cash/debt rules.

Do not create a duplicate standard split to avoid waiting.

Because the final residual exists specifically to avoid duplicate physical split sizes and artificial `$1` debt, this terminal step may require more than `$25k` of fresh pool cash.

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

Stepped may maintain narrowly scoped state for the recycled investment linked to each currently deductible planned split:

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

When all private debt reaches zero, ordinary aggregate investment state may be used for future compounding/reporting where safe, but doing so must not change `loanSplitsRequired`.

#### 7.11.4A Standalone progressive ordinary investment-tax settlement

This subsection applies **only** to the standalone Debt Recycling calculator. It does not change the core FIRE return-drag architecture in §7.9 or the FIRE deductible-interest treatment in §7.10.

The standalone calculator explicitly simulates gross investment balances, distributions, franking credits and deductible interest. Because it is not inside the FIRE PV/funding-gap solver, its ordinary investment-tax calculation may and should depend on the dollar amount of investment income.

Do **not** use the §7.9.2 fixed marginal investment-tax-rate approximation for standalone ordinary investment income. Investment income must be allowed to move an owner through supported progressive income-tax and Medicare thresholds.

For each owner and Australian financial year, maintain internal cumulative strategy-tax state for:

```text
grossed-up taxable investment income YTD
franking credits YTD
deductible interest YTD
```

These are internal projection accumulators only. Do not add user-facing YTD tax inputs. The entered annual taxable income remains the person's baseline **non-investment** taxable-income context for the financial year. For a partial first or final financial year, use only investment income, franking and deductible interest generated by the modelled months; do not invent pre-projection YTD investment activity.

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

`investmentIncomeTaxYtd_p` may be negative where refundable franking credits exceed the incremental tax attributable to investment income. Do not clamp a valid refund to zero.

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

For 2026–27 the general concessional cap is $32,500.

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

`additionalConcessionalContributionHeadroom` retains its existing meaning: unused general-cap headroom **after** the currently modelled voluntary contribution.

`maximumModelledExtraConcessionalContribution` is the maximum voluntary concessional contribution included by the current full-financial-year scenario for that person after expected employer contributions. The employer contribution used here must use §9.1, including the person's `bonusQualifiesForSuper` choice and the maximum contribution base.

The engine/domain boundary must make `maximumModelledExtraConcessionalContribution` available to the UI without requiring a successful calculation using an over-limit salary-sacrifice draft. Reuse the same contribution/rule logic used by the engine; do not duplicate SG/cap formulas in React.

The normal UI must expose this as **Maximum extra contribution included** or equivalent plain-language wording.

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

The UI may allow the user to type the value while editing, but it must remain invalid for calculation until:

```text
salarySacrifice <= maximumModelledExtraConcessionalContribution
```

The UI must:

- show the applicable maximum included amount immediately,
- explain that carry-forward cap amounts are not modelled,
- offer a convenience action such as **Use maximum included amount** if useful,
- never silently clamp or rewrite the user's draft.

The UI may retain a dormant salary-sacrifice value while the **Extra super contributions** strategy is Off. In that state the adapter must pass:

```text
salarySacrifice = 0
```

to the calculation engine. Switching the strategy back On restores the retained UI draft value.

This On/Off state is presentation/draft state and does not require a new financial-engine strategy field.

For couples, values and headroom remain person-specific even when the UI uses one household-level Extra super contributions toggle.

### Future projected concessional-cap treatment

Current-year input validation and future projection are deliberately separated.

A voluntary concessional contribution that is valid against the current-year full-financial-year `maximumModelledExtraConcessionalContribution` remains a valid public input. The UI must **not** later show a concessional-cap warning merely because deterministic projections of salary, bonus, employer SG, inflation, AWOTE-linked maximum contribution bases or indexed concessional caps produce a hypothetical future-year excess.

Future rule values and employer contributions must still be projected using the normal rule/indexation logic. However, v1 does not use those forecast values to create a future concessional-cap warning or to invalidate an otherwise valid current scenario.

The engine must not silently rewrite the user's current contribution input. Future projected contribution amounts also remain scenario cash-flow assumptions; v1 does not attempt to forecast future user decisions to resize salary sacrifice in response to changing cap headroom.

This is an explicit v1 simplification. The model does not reproduce the future excess concessional contributions assessment process, and projected future cap headroom should not be presented as a statement of what the person will legally be able to contribute in that future year.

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

The default 2026–27 threshold is $250,000.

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

The engine may retain per-person `division293PaymentSource` support for calculation modularity and low-level tests, but the supported public UI must not create a mixed-source couple scenario. This is a product-input constraint; the Division 293 tax formula itself is unchanged.

Legacy persisted drafts must migrate to the shared household choice as follows:

- single-person draft: preserve that person's stored source;
- couple with the same stored source for both people: preserve that source;
- couple with different stored sources: migrate to `cash`;
- missing legacy source: use `cash`.

### 9.5 2026–27 reference values and future continuation

The 2026–27 rule module includes at least:

- SG rate: **12%**,
- general concessional cap: **$32,500**,
- maximum contribution base: **$270,830** annual qualifying earnings,
- Division 293 threshold: **$250,000**,
- general transfer balance cap: **$2.1 million**.

Future treatment:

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
- and the new super return input is intentionally **before** super investment tax,
  so Division 296 cannot be assumed to be hidden inside a user-supplied after-tax return.

Instead, the engine must project the applicable Division 296 balance thresholds
using their statutory CPI indexation/increment rules and emit
`DIV296_NOT_MODELLED` when a person's modelled super balance reaches the
applicable large-balance region.

The warning must explain that Division 296 is not calculated and that projected
super balances may therefore be overstated for an affected person.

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
- accessible super belonging to either person may fund household expenses,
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

The spreadsheet's permanent merge into one accessible balance is not retained.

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

For a person who has never previously used their cap, the projected general
cap applicable at retirement may be used. The 2026–27 general transfer balance
cap is $2.1 million.

Future general transfer balance caps are projected using the statutory CPI
indexation mechanism, the user's inflation assumption as the deterministic CPI
proxy, and the statutory $100,000 increment. An explicit official future cap,
when known, overrides the proxy.

The engine must not use a future nominal $2.1 million cap indefinitely.

v1 does not attempt to reconstruct historical personal-transfer-balance-cap usage. If a user indicates prior retirement-phase usage, the calculator must either accept a user-entered remaining personal cap or mark the scenario unsupported.

Balances remaining in accumulation phase use the derived super-accumulation effective return from §7.9.6. Retirement-phase balances use the derived retirement-phase effective return from §7.9.7.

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

When debt recycling is enabled, decompose the same gross principal into private and deductible components:

```text
openingGrossDebt = openingPrivateDebt + openingDeductibleDebt

usefulOpeningOffset =
  min(openingPrivateDebt, openingOffsetBalance)

privateInterest =
  max(0, openingPrivateDebt - usefulOpeningOffset)
  * monthlyLoanRate

deductibleInterest =
  openingDeductibleDebt
  * monthlyLoanRate

interest =
  privateInterest + deductibleInterest
```

The offset never reduces deductible-debt interest in v1.

Scheduled P&I principal reduction must amortise both debt components. To avoid allowing offset savings to reduce deductible debt, split the month's principal movement into:

```text
grossInterestWithoutOffset =
  openingGrossDebt * monthlyLoanRate

baselinePrincipalPaid =
  max(
    0,
    scheduledMonthlyRepaymentExcludingFees
    - grossInterestWithoutOffset
  )

offsetInterestSaving =
  grossInterestWithoutOffset - interest
```

Allocate `baselinePrincipalPaid` pro rata across opening private and deductible debt. Apply `offsetInterestSaving` as additional principal reduction to private debt only. Cap all reductions so neither component becomes negative and so their sum equals closing gross principal.

A recycling transaction changes debt character but not gross debt:

```text
privateDebt     -= recycledAmount
deductibleDebt  += recycledAmount
grossDebt        unchanged
```

`openingOffsetBalance` is strategy-specific:

- under `continue_repayments`, it is the Emergency fund after the model-start reallocation of current excess offset,
- under `pay_off`, it is the Emergency fund plus retained/built excess offset.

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

For `continue_repayments`:

```text
openingOffsetBalance =
  Emergency fund

openingNonSuper =
  nonSuper.balance + currentExcessOffset
```

All current excess offset is assumed invested immediately in non-super.

For `pay_off`:

```text
targetOffsetBalance =
  max(Emergency fund, currentPrincipalBalance)

openingOffsetBalance =
  min(currentOffsetBalance, targetOffsetBalance)

openingNonSuper =
  nonSuper.balance
  + max(0, currentOffsetBalance - targetOffsetBalance)
```

The retained amount above the Emergency fund is the model's **offset available for payoff**.

#### Useful offset capacity

At any month-end under `pay_off`:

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

If debt recycling is enabled for that mortgage, the only supported v1 strategy is:

```text
mortgageAtRetirement = 'continue_repayments'
```

`pay_off + debt recycling` is invalid. The UI must prevent the combination without silently changing either setting, and domain validation must reject it independently.

#### `continue_repayments`

At model start, all `currentOffsetBalance` above the Emergency fund is assumed invested in non-super assets.

After that:

- only the Emergency fund remains in the mortgage offset,
- scheduled repayments and fees continue until principal reaches zero,
- positive working-period household cash surplus is invested in non-super assets,
- no additional payoff-directed excess offset is accumulated.

The Emergency fund continues reducing interest while the mortgage exists.

#### `pay_off`

At model start, current excess offset remains in the mortgage offset up to the useful target in §12.2.

During the working period:

1. preserve the Emergency fund,
2. retain/build excess offset using positive household cash surplus,
3. continue until total modelled offset reaches the current useful target,
4. invest further positive working surplus in non-super assets,
5. release excess-offset cash to non-super if scheduled principal reduction later causes the useful target to fall.

The mortgage is repaid as a **start-of-month transition at the opening of the first retired month**.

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
                + afterTaxInvestmentReturn
                + workingSurplusAllocatedToNonSuper
                + releasedExcessOffset
                - retirementWithdrawalsFromNonSuper
```

Neither the Emergency fund nor retained excess offset under `pay_off` is part of `openingNonSuper` or `closingNonSuper`.

For `continue_repayments`, current excess offset is transferred to non-super at model start using the ordinary/direct non-super ownership choice.

When debt recycling is disabled, all later positive working surplus is invested directly in non-super.

When debt recycling is enabled, the portion of positive working surplus that would otherwise be invested in non-super is continuously recycled while private debt remains:

```text
eligibleNonSuperAddition = X

private debt      - X
deductible debt   + X
non-super assets  + X
gross debt        unchanged
```

The added investment uses the debt-recycling ownership choice. `X` cannot exceed remaining private debt. Any amount above remaining private debt, and all later additions after private debt reaches zero, are invested directly using the ordinary/direct non-super ownership choice.

The Emergency fund is never recycled.

For `pay_off`, §13.4 determines how much positive working surplus remains in the offset before any remainder is invested in non-super.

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


### 13.4 Working-period surplus allocation under `pay_off`

After the month's scheduled principal movement:

```text
targetOffsetBalance =
  max(Emergency fund, closingPrincipalBalance)
```

If current/modelled offset exceeds that target, transfer only the excess offset
to non-super investments.

Then allocate positive remaining working cash surplus:

```text
remainingOffsetCapacity =
  targetOffsetBalance - currentModelledOffsetBalance

allocationToOffset =
  min(positiveWorkingCashSurplus, remainingOffsetCapacity)

allocationToNonSuper =
  positiveWorkingCashSurplus - allocationToOffset
```

Once the useful offset target is full, all further positive working surplus is invested in non-super.

Under `continue_repayments`, all positive working surplus is allocated to non-super. If debt recycling is enabled, the eligible non-super amount is routed through the continuous recycling rule in §13.1 while private debt remains; otherwise it is invested directly.

The Emergency fund is never released.

The working accumulation path is constructed without a retirement cash sleeve and without SOR stressed returns. `retirementCashReserveMonths` does not redirect working surplus or change working investment returns. SOR begins only after the final `fireDate` is established.

## 14. FIRE capital requirement and FIRE date

FIRE is defined by the household's **required accessible non-super capital at the candidate retirement date**, using present-value mathematics for pre-access cash flows and a deterministic feasibility solver for the retirement period once super becomes accessible.

It is not defined by a fixed withdrawal-rate multiple and not solely by whether an opaque forward simulation survives.

### 14.1 Accessibility periods

Retirement funding is organised around the dates on which additional assets become legally accessible.

For a two-person household the timeline may be:

```text
candidate retirement
    │
    ├── Period 1: no super accessible
    │     accessible assets: non-super only
    │
    ├── Period 2: Person A super accessible
    │     accessible assets: non-super + A accessible super
    │
    ├── Period 3: Person B super accessible
    │     accessible assets: non-super + A super + B super
    │
    ├── later Age Pension/rule events
    │
    └── projection end
```

Super access is represented as a **transaction instant**, not only as a calendar-month label. This avoids ambiguity when retirement begins at the start of a month but super becomes accessible later during that same month.

Conceptually:

```ts
type MonthInstant = 'start_of_month' | 'end_of_month';

interface FirstAccessibleSuperPoint {
  month: ISODate; // first day identifying the calendar month
  instant: MonthInstant;

  // Number of monthly non-super investment-return periods between the
  // candidate retirement opening state and this first-access state.
  returnPeriodsFromCandidateStart: number;
}
```

Define `firstAccessibleSuperPointAtCandidate` as follows:

- if any person's super is already legally accessible at the **opening** of the candidate retirement month, the first-access point is `start_of_month` in that month and `returnPeriodsFromCandidateStart = 0`,
- otherwise use the earliest month in which a person's super becomes available for that month's end-of-month withdrawal; the first-access point is `end_of_month`, and `returnPeriodsFromCandidateStart = calendarMonthsBetween(candidateMonth, accessMonth) + 1`.

Examples:

```text
retire 1 Sep; super already accessible at 1 Sep opening
→ first access = 1 Sep start-of-month
→ return periods = 0

retire 1 Sep; person turns preservation age on 17 Sep
→ first access = September end-of-month state
→ return periods = 1

retire 1 Sep; person first becomes accessible during November
→ first access = November end-of-month state
→ return periods = 3
```

For an `end_of_month` first-access point, construct the state **after that month's investment/debt return accrual and eligibility transition, but before end-of-month income, living expenses, mortgage payments, or retirement withdrawals**. Super that becomes accessible during the month may therefore fund those end-of-month cash flows, but it does not retrospectively receive a retirement-phase return for that month.

For a `start_of_month` first-access point, construct the state at the opening of the retirement month before start-of-month retirement transitions such as a `pay_off`. Super already accessible at that opening instant may therefore help fund the payoff.

Opening-of-month obligations cannot use super that becomes accessible only later during the same month.

### 14.2 Pre-super living-cost capital

The living-cost bridge is the PV at the candidate FIRE date of non-mortgage retirement living cash flows that occur before `firstAccessibleSuperPointAtCandidate`. End-of-month cash flows occurring at an `end_of_month` first-access point are post-access cash flows because accessible super may fund them.

Use nominal cash flows and the derived nominal after-tax non-super return schedule from §7.9 internally. The equivalent user-facing component is returned in as-of real dollars.

```text
preSuperLivingCapitalAtFire =
  PV_nominal(
    living cash flows before first accessible super,
    derivedMonthlyNonSuperReturnSchedule
  )
```

If super is accessible at retirement, this component is zero.

### 14.3 Pre-super mortgage capital

The mortgage component included directly in required non-super FIRE capital is only the PV/value of mortgage obligations that must be funded **before any super is accessible**.

For `continue_repayments`, this is the PV of scheduled repayments/fees occurring before first accessible super.

For `pay_off`:

1. preserve the Emergency fund,
2. apply `max(0, openingOffsetBalance - Emergency fund)` to opening principal,
3. classify only the **remaining** payoff by accessibility.

If no super is accessible at the opening of the first retired month, the remaining payoff is the pre-super requirement. If super is already accessible, the remaining payoff belongs to the post-access funding problem and this pre-super component is zero.

The Emergency fund is never applied as payoff funding.

### 14.4 Signed post-super-access funding gap

The model must calculate a signed `postSuperFundingGapAtFirstAccessReal` at `firstAccessibleSuperPointAtCandidate`.

It answers:

> Once the first super is accessible, how much additional accessible capital is required, or how much surplus could theoretically be removed, while still funding all subsequent retirement obligations through the projection end and meeting the target ending balance?

The solver uses a **normalised first-access state** at the exact transaction instant defined in §14.1. The pre-super reserve is assumed to have funded all required pre-access living and mortgage cash flows and to leave no residual investable non-super capital at first access. The state still includes the correctly projected debt balance, ring-fenced Emergency fund, retained excess offset where applicable, accessible/inaccessible super balances, and all other non-investable state. Signed additional capital `x` is then added to that zero investable non-super baseline.

If the first-access point is `end_of_month`, the normalised state is after that month's returns but before that month's end-of-month retirement cash flows. If it is `start_of_month`, it is the opening retirement state before start-of-month transitions. The solver must use the same timing convention as the production candidate-feasibility search.

This makes the post-access gap a property of the retirement obligations/resources rather than a function of how much surplus non-super wealth the candidate household happens to have.

The post-access simulation must include all later events and obligations, including:

- all super already accessible at first access,
- each younger person's inaccessible super continuing to accumulate,
- later access to that person's super,
- retirement-phase commencement and transfer balance cap treatment,
- all living expenses from first access onward,
- **all mortgage obligations from first access onward**, including an immediate opening-of-retirement `pay_off` only where super was already accessible at that opening instant,
- Age Pension,
- relevant retirement taxes/approximations,
- target ending balance,
- the ring-fenced offset remaining unavailable.

The value is signed:

- **positive** — additional accessible capital must exist at first access,
- **zero** — projected resources are exactly sufficient within solver tolerance,
- **negative** — projected post-access resources exceed the minimum required.

A negative value is informative but must never reduce any living or mortgage funding requirement that occurs before first super access.

### 14.5 Feasibility solver

The post-access solver must solve for feasibility, not merely terminal balance.

For signed additional capital `x` added to the normalised first-access state's zero investable non-super baseline:

```text
isRetirementFeasible(x) =
    no month has unfunded required cash flow
    AND no accessible required balance becomes invalid/negative
    AND ending investable assets >= targetEndingBalance
```

The signed funding gap is the minimum `x` satisfying that predicate:

```text
postSuperFundingGapAtFirstAccess =
  minimum x such that isRetirementFeasible(x)
```

The solver must allow `x < 0`.

Apply the signed adjustment deterministically:

- if `x >= 0`, add `x` as accessible non-super capital at first access,
- if `x < 0`, model an immediate one-off removal of `abs(x)` from assets accessible at first access using the normal withdrawal allocation order; the removal must not create a negative account balance.

A negative solution is therefore the maximum modelled amount that could be removed from then-accessible retirement resources while preserving feasibility and the target outcome. This is a measurement device, not a recommended withdrawal.

Use deterministic bisection:

```text
method: bisection
monetary convergence tolerance: $1 internal value
maximum iterations: 100
bounds: expand geometrically until a feasible/infeasible boundary is bracketed
failure to bracket: explicit solver/model error
```

Do not use displayed/rounded values during solving.

Bisection is valid only because `isRetirementFeasible(x)` is required to be monotonic over the supported v1 model domain: once a given added-capital amount is feasible, a larger added-capital amount must not become infeasible. This must be tested across Age Pension means-test boundaries and withdrawal-order transitions. If a future feature or rule treatment breaks this property, both the bisection solver and the production candidate-search shortcut in §14.9 must be redesigned before that feature is accepted.

### 14.6 Capital at FIRE for a positive post-access gap

Only the positive portion contributes to the required non-super FIRE capital:

```text
positivePostSuperGapAtFirstAccess =
  max(0, postSuperFundingGapAtFirstAccess)
```

If the first-access point occurs after the candidate retirement opening state, discount this required future nominal capital back using the derived after-tax non-super monthly return schedule and the exact return periods defined in §14.1.

If super is already accessible at the opening of retirement, `returnPeriodsFromCandidateStart = 0` and no discounting period exists.

```text
positivePostSuperGapCapitalAtFire =
  discountThroughReturnSchedule(
    positivePostSuperGapAtFirstAccess,
    candidateRetirementOpening,
    firstAccessibleSuperPointAtCandidate,
    derivedNonSuperMonthlyReturnSchedule,
  )
```

This timing is deliberate. For example, if the household retires on 1 September and super first becomes accessible for the September end-of-month cash flow, the funding gap is measured after one monthly return period and is discounted back by one period, not zero.

A negative post-access surplus contributes zero to the FIRE capital requirement.

### 14.7 Total FIRE capital requirement

At candidate month `m`:

```text
requiredAccessibleCapitalAtFire =
    preSuperLivingCapitalAtFire
  + preSuperMortgageCapitalAtFire
  + positivePostSuperGapCapitalAtFire
```

All three components are calculated internally in a consistent nominal basis at the candidate retirement date and converted to as-of real dollars for reporting.

FIRE is achieved when:

```text
accessibleNonSuperInvestmentsAtCandidate
  >= requiredAccessibleCapitalAtFire
```

`accessibleNonSuperInvestmentsAtCandidate` excludes all modelled offset cash: both the Emergency fund and retained excess offset under `pay_off`.

This formulation deliberately permits accessible super to fund mortgage obligations **after** super access while preventing future inaccessible super from reducing the bridge required before access.

### 14.8 User-facing capital decomposition

Return and display the decomposition rather than one opaque number:

```text
Living-cost bridge before super access       A
Mortgage funding before super access          B
PV of positive post-super funding gap         C
                                             ---
Total accessible investments required       A+B+C
```

Also return the signed post-super funding gap separately, including when it is negative.

Offset cash is reported separately from accessible investments.

The Emergency fund remains a non-spendable scenario constraint and is never subtracted from the mortgage payoff.

Under `pay_off`, excess offset above the Emergency fund is earmarked for the mortgage payoff. It reduces the remaining mortgage payoff requirement exactly once and is not also counted as accessible FIRE capital.

### 14.9 Finding the FIRE date

The production FIRE-date search is **sequential by month**. Candidate months must not be skipped or sampled on a coarse grid. This preserves the exact earliest-feasible-month guarantee without requiring a second event-detection model.

The working accumulation path is built once from `projectionStartDate` through `projectionEndDate`. Candidate evaluation reads the already-computed working state for each month rather than re-simulating employment from the as-of date.


The working accumulation path is strategy-specific. Under `pay_off`, it includes retained current excess offset, working-surplus allocation into offset, offset-cap rebalancing, and the resulting mortgage interest. Under `continue_repayments`, current excess offset is invested into non-super at model start and no later excess offset is accumulated.

The engine must **not** run the signed post-super funding-gap bisection at every candidate month merely to answer the yes/no question of whether that candidate can retire.

For each candidate retirement month in chronological order:

1. read the candidate opening state from the precomputed working accumulation path,
2. calculate `preSuperLivingCapitalAtFire` and `preSuperMortgageCapitalAtFire`,
3. if accessible non-super investments are less than the total pre-super requirement, reject the candidate immediately without running the post-access retirement simulation,
4. otherwise calculate the residual non-super capital attributable to the post-access period,
5. project that residual to `firstAccessibleSuperPointAtCandidate` using the same derived non-super return schedule and transaction timing used by the PV calculation,
6. construct the normalised first-access state from §14.4 and add the projected residual as non-negative accessible capital `x`,
7. call `isRetirementFeasible(x)` **once**,
8. the first candidate for which the pre-super requirement is affordable and `isRetirementFeasible(x)` is true is `financialIndependenceDate`.

Conceptually:

```ts
for (const candidate of candidateMonthsInChronologicalOrder) {
  const state = accumulationPath[candidate];

  const firstAccessPoint = getFirstAccessibleSuperPoint(candidate, state);
  const preSuper = calculatePreSuperCapital(candidate, state, firstAccessPoint);

  if (state.nonSuper < preSuper.total) {
    continue;
  }

  const residualAtFire = state.nonSuper - preSuper.total;

  const residualAtFirstAccess = projectResidualToFirstAccess({
    residualAtFire,
    candidate,
    firstAccessPoint,
    derivedNonSuperMonthlyReturnSchedule,
  });

  const firstAccessState = buildNormalisedFirstAccessState(
    candidate,
    firstAccessPoint,
  );

  if (isRetirementFeasible(firstAccessState, residualAtFirstAccess)) {
    financialIndependenceDate = candidate;
    break;
  }
}
```

`projectResidualToFirstAccess` must be mathematically consistent with the PV helpers. If the entire pre-super requirement is represented as a PV at the candidate date using the same derived non-super return schedule, the residual may be projected using the corresponding sequence of future-value factors. Tests must compare this shortcut with an explicit month-by-month bridge simulation, including start-of-month mortgage payoff cases and end-of-month first-super-access cases.

This candidate test is algebraically equivalent to comparing available capital with the positive post-super funding gap, provided the feasibility predicate is monotonic in added accessible capital — the same monotonicity required by the bisection solver in §14.5. In practical terms, the search asks directly whether the capital actually available at first access is sufficient rather than first solving for the minimum sufficient capital.

After the earliest feasible `financialIndependenceDate` has been identified:

1. run the signed funding-gap bisection for that winning candidate to calculate the exact `postSuperFundingGapAtFirstAccessReal`, including any negative surplus used for reporting,
2. calculate the complete `FireCapitalRequirement` decomposition for that candidate,
3. verify that the exact requirement and the production candidate-feasibility result agree within the model's monetary solver tolerance,
4. run the full retirement validation in §14.10.

The exact negative signed funding gap is therefore a **reporting/decomposition calculation**, not work that must be repeated for every rejected candidate.

A full reference implementation that solves the signed funding gap and complete capital requirement for **every** candidate month may be retained in tests/debug tooling. It must return the same `fireDate` as the production sequential-feasibility search on all golden scenarios. It is not the production algorithm.

Do not replace the sequential search with binary search, annual/coarse sampling, or event-aware skipping unless a future model revision can formally prove that no earlier feasible month can be missed.

### 14.10 Forward retirement simulation as core-candidate validation

After the production sequential search identifies `financialIndependenceDate` and the exact signed-gap/capital decomposition has been calculated for that winning core candidate, run the full monthly retirement simulation from that date through `projectionEndDate` using actual balances and monthly cash flows.

The validation simulation must include:

- living expenses,
- the selected mortgage strategy,
- current offset, Emergency-fund, and strategy-specific excess-offset treatment,
- investment returns,
- each person's independent super access,
- retirement-phase commencement,
- withdrawal allocation,
- Age Pension,
- relevant tax approximations,
- and the target ending balance.

The expected relationship is:

```text
sequential monthly candidate-feasibility search
(algebraically equivalent to the PV/accessibility threshold)
        ↓
exact signed-gap solve and capital decomposition at the winning core FI date
        ↓
full forward simulation validates the result and produces projection detail
```

The candidate search is an optimisation of how the PV/accessibility definition is evaluated; it does not redefine FIRE as an unrelated simulation-only test.

The core validation simulation must not silently choose a different `financialIndependenceDate`. A mismatch between the candidate search, exact capital requirement, or full validation produces an explicit model-consistency warning/error. The final planned `fireDate` is separately reserve-aware and revalidated under §14.11.

### 14.11 Financial independence, strategy readiness and FIRE date

The model distinguishes three dates:

```text
financialIndependenceDate =
  earliest ordinary/core qualifying candidate month

strategyReadyDate =
  earliest candidate at or after financialIndependenceDate
  where the full selected retirement cash reserve can be split out
  and the remaining state still satisfies the ordinary/base plan

fireDate =
  actual planned retirement month after satisfying both
  reserve readiness and the minimum extra-work duration measured from core FI
```

`financialIndependenceDate` deliberately ignores `retirementCashReserveMonths` and `additionalWorkAfterFireMonths`.

When `retirementCashReserveMonths === 0`:

```text
strategyReadyDate = financialIndependenceDate
```

The extra-work constraint is:

```text
minimumRetirementDateFromExtraWork =
  financialIndependenceDate
  + additionalWorkAfterFireMonths
```

Do not calculate:

```text
fireDate = strategyReadyDate + additionalWorkAfterFireMonths
```

because time already spent working until reserve readiness counts toward the user's selected minimum extra work after core FI.

#### Reserve-aware candidate search

After core FI is found, reuse the already-computed normal working accumulation path. Do not rebuild working accumulation with a zero-return cash reserve.

For each candidate month at or after `financialIndependenceDate`:

1. read the candidate state from the normal working path,
2. apply start-of-retirement transitions including the selected mortgage strategy,
3. under `pay_off`, complete the retirement-date payoff first,
4. calculate that candidate month's full retirement cash-reserve target under §6.2.2,
5. reject the candidate if accessible non-super after those transitions cannot fund the full reserve,
6. split the full reserve from accessible non-super,
7. test the ordinary/base retirement plan under normal derived returns with the reserve outside investment returns and unavailable to ordinary/base withdrawals,
8. return the first passing candidate as `strategyReadyDate`.

To determine final `fireDate`:

1. calculate `minimumRetirementDateFromExtraWork`,
2. begin at the later of `strategyReadyDate` and that minimum date,
3. re-run the complete reserve-aware candidate test using that month's actual working state and recalculated reserve target,
4. if the candidate fails, continue sequentially month-by-month,
5. return the first passing month as `fireDate`.

A strategy-ready candidate does not guarantee every later candidate is feasible; do not skip the final re-test.

For a zero reserve, preserve the existing no-reserve extra-work behaviour, subject to the existing final validation consistency check.

During every additional working month, use the normal working accumulation model. Do not divert assets to a separate retirement cash sleeve.

At final `fireDate`, recalculate all fields described as **at FIRE**, apply the retirement-start transitions, split the full selected reserve, and run the full ordinary/base retirement validation through `projectionEndDate`. The base plan must remain feasible without using the retirement cash reserve for ordinary/base withdrawals.

If core FI exists but `strategyReadyDate` is null before the horizon, the result must preserve the core FI date and return no final retirement date. If `strategyReadyDate` exists but no later candidate satisfies the final retirement constraints before the horizon, preserve `strategyReadyDate` and return `fireDate = null`.

SOR stressed-return paths are not used by this search.

### 14.12 FIRE number today

`fireNumberTodayReal` is the total accessible investable capital requirement for
immediate retirement at the first retirement month permitted by the month-boundary
convention. It is calculated by running the existing accessibility-aware capital
requirement against the current super, mortgage, expense, return, Age Pension and
ending-balance scenario, with no future employment-driven income or contributions.

It is not the gap after subtracting current non-super assets and is not the future
FIRE requirement deflated to today. Ring-fenced offset/emergency cash remains a
separate non-investable state. The selected retirement cash reserve is also
separate and does not increase `fireNumberTodayReal`. The result is in as-of-date real dollars; return
`null` with an existing solver diagnostic if the calculation cannot be completed.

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


v1 does not separately gross-up each non-super retirement withdrawal for CGT or other investment tax. Expenses are after-tax household spending, while non-super investment income tax and the estimated future-CGT liability are reflected through the derived effective return in §7.9.

Therefore `retirementPortfolioWithdrawalsReal` may legitimately equal the household cash shortfall in periods where there is no other modelled non-portfolio income. Differences should arise from actual modelled cash-flow mechanics such as Age Pension, not from a fabricated transaction-level withdrawal-tax gross-up.

The different tax environments of non-super, super accumulation and retirement-phase super are derived from the before-tax-after-fee return assumptions rather than supplied as three separate after-tax return inputs.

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

```ts
export interface ProjectionMonth {
  date: ISODate;

  people: PersonProjection[];

  // Internal implementation may store nominal state separately; these returned
  // projection values are normal display/reporting values in as-of real dollars.
  nonSuperBalanceReal: number;

  // Permanent ring-fenced Emergency fund.
  ringfencedOffsetEmergencyCashReal: number;

  // Offset cash above the Emergency fund retained under `pay_off`.
  // Zero after model-start reallocation under `continue_repayments`.
  mortgageExcessOffsetReal: number;

  // Dedicated retirement cash reserve. Zero before fireDate.
  retirementCashReserveReal: number;

  // Total cash-reserve/offset position for Results charting. May include the
  // retirement reserve, Emergency cash and retained excess offset while those
  // component balances remain separately available.
  cashReservesReal: number;

  debtBalanceReal: number;

  householdEmploymentIncomeReal: number;

  // Cash tax from the ordinary household tax/cash-flow model. Investment-return
  // tax drag is reported separately below and must not be double-counted here.
  householdTaxReal: number;

  // Estimated investment-tax drag embedded in account returns for this month.
  // Future-CGT drag is an accrual estimate, not necessarily tax paid in-month.
  nonSuperInvestmentTaxDragReal: number;
  superInvestmentTaxDragReal: number;
  estimatedFutureCgtDragReal: number;
  expensesReal: number;
  debtRepaymentsReal: number;
  agePensionReal: number;

  // Living expenses plus scheduled mortgage repayments and fees. Excludes tax,
  // investment transfers, and a lump-sum pay-off transition.
  householdSpendingReal: number;

  // Regular retirement withdrawals used to fund the household cash shortfall
  // after non-portfolio income. Excludes inaccessible super, Emergency fund,
  // retained excess offset, and the start-of-month lump-sum mortgage payoff.
  //
  // v1 does not separately gross-up this withdrawal for CGT/investment tax;
  // the simplified investment-tax effect is embedded in derived returns.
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

  superAccumulationBalanceReal: number;
  superRetirementBalanceReal: number;
  canAccessSuper: boolean;

  grossConcessionalContributionsReal: number;
  additionalConcessionalContributionHeadroomReal: number;
  contributionsTaxReal: number;
  division293TaxReal: number;
}
```

Internally the model uses nominal values for projection calculations. Returned real fields must be derived explicitly; do not overload one field with both nominal and real meaning.

## 18. Result model

```ts
export interface FireCapitalRequirement {
  // PV at FIRE of living expenses occurring before first accessible super.
  preSuperLivingCapitalAtFireReal: number;

  // PV/value at FIRE of mortgage obligations that occur before first accessible super.
  preSuperMortgageCapitalAtFireReal: number;

  // Signed funding gap measured when first super is accessible. Includes all
  // post-access living costs and mortgage obligations. May be negative.
  postSuperFundingGapAtFirstAccessReal: number;

  // PV at FIRE of max(0, postSuperFundingGapAtFirstAccessReal).
  positivePostSuperGapCapitalAtFireReal: number;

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

  // Combined invested non-super + invested super at the lowest point.
  // Excludes retirement cash reserve and Emergency cash.
  minimumInvestedAssetsReal: number;

  projectedEndingAssetsReal: number;
}

export interface SequenceOfReturnsResult {
  retirementCashReserveMonths: number;
  targetRetirementCashReserveAtFireReal: number;
  openingRetirementCashReserveAtFireReal: number;

  // Diagnostic/contract field. Must be zero whenever a valid reserve-aware
  // fireDate exists because partial reserve funding cannot qualify.
  retirementCashReserveShortfallAtFireReal: number;

  scenarios: SequenceOfReturnsScenarioResult[];
}

export interface FireResult {
  asOfDate: ISODate;
  projectionStartDate: ISODate;
  projectionEndDate: ISODate;

  financialIndependenceDate: ISODate | null;

  // Earliest month the selected reserve strategy is fully fundable while the
  // remaining ordinary/base retirement plan is feasible.
  strategyReadyDate: ISODate | null;

  fireDate: ISODate | null;
  fireAgeByPerson: Record<string, number> | null;
  yearsToFire: number | null;

  // Immediate-retirement total capital requirement, not a gap and not a
  // deflated future FIRE requirement.
  fireNumberTodayReal: number | null;
  capitalRequirementAtFire: FireCapitalRequirement | null;
  accessibleNonSuperAtFireReal: number | null;
  ringfencedOffsetEmergencyCashAtFireReal: number;
  mortgageExcessOffsetAtFireReal: number;
  mortgageOffsetBalanceAtFireReal: number;
  capitalSurplusAtFireReal: number | null;

  additionalWorkAfterFireMonths: number;
  targetAge: number;
  targetEndingBalanceReal: number;
  projectedEndingBalanceAtFireReal: number | null;
  additionalProjectedLegacyFromAdditionalWorkReal: number | null;

  concessionalCapHeadroomRealByPerson: Record<string, number>;

  // Current-year full-financial-year maximum voluntary concessional contribution
  // under the v1 general-cap model, after expected employer super.
  // This value must also be obtainable at the validation/domain boundary for
  // over-limit UI drafts; the UI must not duplicate contribution rules.
  maximumModelledExtraConcessionalContributionRealByPerson: Record<string, number>;

  superAccessByPerson: Record<string, {
    accessDate: ISODate;
    projectedBalanceAtAccessReal: number;
  }>;

  balancesAtFire?: {
    nonSuperReal: number;
    ringfencedOffsetEmergencyCashReal: number;
    mortgageExcessOffsetReal: number;
    mortgageOffsetBalanceReal: number;
    superRealByPerson: Record<string, number>;
    debtReal: number;
  };

  // Null when there is no valid final fireDate to stress-test.
  sequenceOfReturns: SequenceOfReturnsResult | null;

  validation: {
    pvDefinedFireDateValidated: boolean | null;
    firstUnfundedMonth?: ISODate;
    solverError?: string;
  };

  ruleSetSummary: RuleSetSummary;
  assumptionsSummary: AssumptionsSummary;

  warnings: ModelWarning[];
  projection: ProjectionMonth[];
}
```

If no month reaches the PV/accessibility-defined core FIRE capital requirement before `projectionEndDate`, `financialIndependenceDate`, `strategyReadyDate` and `fireDate` are all `null`.

If core FI exists but the selected reserve is never fully strategy-ready before the horizon, preserve `financialIndependenceDate` while returning `strategyReadyDate = null` and `fireDate = null`.

If strategy readiness exists but no final planned retirement candidate qualifies before the horizon, preserve both earlier dates and return `fireDate = null`.

If `fireDate` is null, `sequenceOfReturns` is null.

If the defined FIRE date does not pass the forward validation simulation, expose the inconsistency rather than silently replacing the FIRE date.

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
  | 'PV_SIMULATION_MISMATCH'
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
- debt-recycling ownership missing a household member, outside the supported Person A / Person B / Joint 50/50 patterns, or not summing to 100%,
- debt recycling enabled together with `mortgageAtRetirement: 'pay_off'`,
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

`candidateFireSearch.ts` performs the exact sequential monthly production search from §14.9. It uses cheap pre-super rejection and one post-access feasibility simulation for candidates that pass that rejection. It must not run the signed-gap bisection for every candidate.

`postSuperFundingGap.ts` uses the deterministic solver and retirement engine to find the minimum signed additional capital required at first super access for the selected FIRE/planned-retirement reporting calculations and reference tests.

`investmentTax.ts` owns the core FIRE portfolio return decomposition, person-specific non-super tax-rate approximation, franking-credit treatment and simplified future-CGT drag. It must remain independent of React and must not track tax parcels or aggregate cost bases.

`aggregateInvestmentCostBase.ts` is permitted only for standalone strategy comparisons. It may track aggregate future market value/cost base for buy-and-hold holdings. The standalone Stepped strategy may additionally maintain the limited planned-split/operational holding state defined in §7.11, including split identity, acquisition month and linked deductible principal, solely for its binary carry and conditional consolidation-sale mechanics; this must not become general parcel selection and must not replace the FIRE return-drag methodology.

`debt.ts` remains the single implementation of shared mortgage interest, offset and P&I amortisation mechanics. `debtRecycling.ts` adds debt-character transitions and deductible-interest attribution; it must not duplicate mortgage formulas.

`money.ts` owns nominal/as-of-real conversion and presentation-independent numeric helpers.

`retirementSimulation.ts` is a validation/projection engine. It must not become a hidden alternative definition of FIRE.

`sequenceOfReturns.ts` owns fixed stress-path construction, same-10-year-factor recovery maths and retirement-year/month mapping. `runSequenceOfReturns.ts` orchestrates the four scenario reruns only after a valid reserve-aware `fireDate` exists.

`retirementSimulation.ts` may accept a deterministic return-path/withdrawal-policy override so SOR can reuse the ordinary retirement engine without duplicating tax, mortgage, super-access or Age Pension logic.

No file under `model/`, `tax/`, `super/`, `pension/`, or `rules/` may import React.

## 22. Core invariants

The following must hold for every valid projection:

1. balances never become `NaN` or infinite,
2. internal projection cash flows/balances have an explicit nominal basis; returned forecast values have an explicit real/nominal basis,
3. debt principal never falls below zero,
4. a fully repaid debt never generates another repayment or mortgage fee,
5. without debt recycling, mortgage interest is calculated on `max(0, principal - min(principal, modelledOffsetBalance))`; with debt recycling, offset reduces private-debt interest only and deductible-debt interest accrues on the full deductible balance,
6. the entire user-entered current offset is excluded from `nonSuper.balance`,
7. the Emergency fund is never counted as accessible non-super investments and is never used for spending, scheduled repayments, or retirement-date payoff,
8. under `continue_repayments`, current excess offset is transferred once to non-super at model start and no later excess offset is accumulated,
9. under `pay_off`, retained excess offset is not accessible FIRE capital, is applied to mortgage payoff before other assets, and the Emergency fund remains untouched,
10. under `pay_off`, positive working surplus fills useful offset capacity before further surplus is invested in non-super,
11. excess offset above the strategy target may be released to non-super but the Emergency fund is never released,
12. super contributions stop when that person stops employment,
13. each person's super access is determined independently,
14. super cannot be spent before that person's modelled condition of release,
15. retirement phase commences automatically at the specified v1 commencement date,
16. contributions tax is applied once,
17. annual employment/tax/contribution inputs are treated as full-financial-year scenario values; no YTD amounts are inferred,
18. FIRE is defined by accessible non-super capital meeting the PV/accessibility-based FIRE requirement,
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
33. candidates that pass the pre-super test require at most one post-access feasibility simulation for the search; the signed funding-gap solver is not run merely to reject/accept each candidate,
34. the exact signed funding gap and full capital decomposition are solved for the winning FIRE date and must agree with the production feasibility result within tolerance,
35. solver calculations use unrounded values and deterministic convergence rules,
36. the forward retirement simulation validates the defined FIRE date but does not silently redefine it,
37. a candidate-search/capital-requirement/simulation mismatch produces an explicit warning/error,
38. `financialIndependenceDate` is independent of `additionalWorkAfterFireMonths` and `retirementCashReserveMonths`; those strategy settings may change the final `fireDate` but not the core FI threshold,
39. projection ends when the youngest household member reaches `targetAge`,
40. government rules are selected by effective date and future continuation is explicit per rule,
41. display rounding never feeds back into calculations,
42. the opening/ordinary non-super ownership and debt-recycling ownership each sum to 100%; opening and ordinary/direct additions use the former, debt-recycled additions and deductible-interest attribution use the latter, and household accessible/assessable non-super is the sum of the person-attributed balances,
43. return inputs are after fees and before investment tax; no legacy after-tax return field is used in the production calculation,
44. income/capital-growth decomposition and franking treatment are applied consistently across non-super and super return derivation,
45. capital gains embedded in the opening non-super balance before the projection start are not fabricated or taxed by the future-CGT approximation,
46. all projected future non-super capital growth uses the inflation-indexed future-CGT approximation and does not use the former 50% individual discount,
47. core FIRE person-specific investment-tax return functions remain independent of portfolio balance; any aggregate household non-super return schedule used by the FIRE PV/funding-gap solver may depend on fixed person-attributed ownership composition at the relevant candidate state but not on the absolute dollar scale being solved for, preserving PV identities and solver monotonicity; the standalone Debt Recycling progressive tax settlement in §7.11.4A is explicitly outside this invariant,
48. retirement withdrawals are not separately grossed-up for transaction-level CGT after the return-drag approximation has already been applied,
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
69. a recycling transaction reduces private debt and increases deductible debt by the same amount, increases non-super by that amount, and does not change gross debt at the transaction instant.
70. the Emergency fund is never recycled.
71. debt recycling is valid only with `mortgageAtRetirement: 'continue_repayments'`; `pay_off + debt recycling` is rejected.
72. the modelled offset reduces private-debt interest only when debt recycling is enabled.
73. scheduled P&I principal amortises both private and deductible debt; offset-generated extra principal reduction is applied to private debt only.
74. future debt-recycled additions use the debt-recycling ownership choice; future ordinary/direct additions use the ordinary non-super ownership choice, including after private debt reaches zero.
75. retirement withdrawals from non-super are pro rata across person-attributed non-super balances and do not optimise owner selection.
76. debt-recycling deductible-interest tax benefits use the shared person-specific tax rules and never a user-entered or fixed marginal-tax-rate shortcut.
76A. standalone Debt Recycling ordinary investment income uses the §7.11.4A progressive YTD tax settlement, including a fixture where investment income crosses a supported tax threshold and therefore changes the effective incremental tax rate with portfolio size.
76B. standalone Debt Recycling investment-income tax and deductible-interest tax-benefit reporting components reconcile exactly to the net ordinary strategy-tax cashflow for each owner and for Joint 50/50 ownership.
76C. standalone Debt Recycling resets only its internal strategy-tax accumulators at the financial-year boundary; it does not require user-entered YTD investment income or deductions and does not introduce the balance-dependent tax treatment into the FIRE PV/solver path.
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
- after-fee-before-tax return decomposition into income and capital growth,
- simplified franking-credit treatment at high, low and zero marginal tax rates,
- single-person 100% non-super ownership,
- couple 50/50 and asymmetric non-super ownership weighting,
- ordinary/direct non-super ownership limited to Person A / Person B / Joint 50/50 in the supported public UI,
- opening and ordinary/direct additions attributed using normal non-super ownership,
- debt-recycled additions attributed using an independently selected debt-recycling ownership,
- mixed case where ordinary/direct investing is Person B and debt recycling is Person A,
- pro-rata retirement withdrawals across person-attributed non-super balances,
- household non-super equals the sum of person-attributed balances and remains the amount used for accessibility and Age Pension assessment,
- one future-CGT approximation used across the whole projection using inflation indexation and no 50% individual discount,
- projected gains before 1 July 2027 use that same future-CGT approximation rather than a transitional 50%-discount calculation,
- 30% minimum income-tax rate on modelled real capital gains,
- `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED` when Age Pension and the simplified minimum-rate CGT treatment overlap,
- zero future CGT drag where modelled capital growth does not exceed inflation,
- no tax attributed to capital gains already embedded in the opening non-super balance,
- super-accumulation income tax with franking credits,
- super-accumulation 10% capital-growth tax-drag approximation,
- retirement-phase super ordinary earnings tax of zero with franking-credit value retained,
- derived return schedule used consistently by accumulation and PV helpers,
- annuity PV and terminal-value PV helpers using end-of-month cash-flow timing,
- current-principal mortgage amortisation with fixed nominal rate/repayment/fees,
- mortgage interest with a ring-fenced offset,
- debt-recycling private/deductible debt decomposition summing to gross principal,
- offset reducing private-debt interest only when debt recycling is enabled,
- deductible-debt interest unaffected by offset,
- scheduled P&I amortising both private and deductible debt with offset-generated extra principal applied to private debt only,
- continuous recycling conserving gross debt while moving debt from private to deductible,
- recycling stopping at zero private debt and later additions reverting to ordinary/direct ownership,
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
- `pay_off + debt recycling` rejected by domain validation,
- current offset balance versus Emergency-fund decomposition,
- `currentOffsetBalance >= minimumRingfencedOffsetBalance` validation,
- `continue_repayments` model-start investment of all current excess offset,
- `pay_off` retention of current excess offset up to useful capacity,
- `pay_off` model-start release of offset cash above useful capacity,
- `pay_off` working surplus fills offset before non-super,
- scheduled principal reduction releases only excess offset and never Emergency fund,
- fully offset `pay_off` sends later working surplus to non-super,
- excess offset and Emergency fund both reduce interest while useful,
- excess offset used before accessible investments at retirement,
- Emergency fund preserved through retirement-date payoff,
- excess offset excluded from accessible FIRE assets and not double-counted,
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
- sequential candidate pre-super early rejection,
- single-simulation candidate feasibility versus the exact signed-gap threshold,
- production candidate search versus exhaustive per-candidate signed-gap reference search,
- feasibility monotonicity in added accessible capital across supported Age Pension/withdrawal-rule cases,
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
- PV/accessibility-defined FIRE date versus forward-simulation validation,
- additional-work-after-FIRE months,
- projection end when youngest person reaches target age,
- display rounding helpers tested separately from model calculations.

#### Sequence of returns and reserve-aware retirement

Required dedicated tests include:

- fixed early paths `[-0.10, 0.00]`, `[-0.40]`, `[-0.13, -0.17, -0.20]`,
- 120-month normal compound-factor benchmark from the existing derived return schedule,
- independent recovery solution for non-super, super accumulation and super retirement phase,
- effective annual-to-monthly conversion for negative, zero and positive returns,
- year-11 reversion to the normal derived schedule,
- identical month-120 terminal balances for normal/stressed paths with non-return cash flows disabled,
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
- expected SOR scenario passing at a valid reserve-aware `fireDate`,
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
37. FIRE requirement exceeds accessible assets by $1 and FIRE is not reached,
38. accessible assets equal the FIRE requirement and FIRE is reached,
39. defined FIRE date passes the forward retirement validation,
40. deliberately inconsistent fixture produces `PV_SIMULATION_MISMATCH`,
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
70. `continue_repayments` with debt recycling enabled, current deductible debt, and private/deductible balances reconciling to gross mortgage principal.
71. couple where ordinary/direct non-super ownership is Person B and debt-recycled ownership is Person A, with materially different tax outcomes.
72. debt recycling reaches zero private debt and subsequent non-super additions revert to ordinary/direct ownership.
73. ring-fenced Emergency cash remains untouched and is never recycled while debt recycling is active.
74. invalid `pay_off + debt recycling` scenario is rejected before calculation.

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

The production algorithm avoids the expensive form:

```text
candidate months × signed-gap solver iterations × retirement simulation length
```

by solving the signed funding gap only after the earliest feasible candidate has been found.

The required performance structure is:

```text
1. build working accumulation path once                     O(C)
2. scan candidate retirement months sequentially            O(C)
3. reject candidates failing the pre-super capital test     cheap/PV only
4. for remaining candidates run one feasibility simulation  O(R) each
5. solve signed gap for winning candidate                    O(I × R)
6. run final full validation/projection                      O(R)
```

where:

```text
C = number of candidate retirement months
R = retirement months from the relevant access state to projection end
I = signed-gap bisection iterations
```

The worst-case search is therefore approximately `O(C × R + I × R)` rather than `O(C × I × R)`, and practical runtime should be lower because early candidates will often fail the inexpensive pre-super capital test without any retirement simulation.

Candidate months must not be skipped merely for speed. Do not use a coarse-to-fine, annual-grid, event-boundary, or binary-search candidate algorithm in v1.

Precomputing the working accumulation path and deterministic date/rule schedules is encouraged because it does not alter model semantics. Beyond that, do not add memoisation, caching, approximate solvers, or closed-form FIRE shortcuts until profiling demonstrates a need and equivalence tests protect correctness.

Reserve-aware strategy search reuses the same working path and remains sequential. The four SOR retirement simulations run only after a valid final `fireDate` exists. Do not run SOR stress scenarios for each retirement-date candidate.

If realistic worst-case scenarios remain slow, move calculation to a Web Worker and provide progressive UI feedback rather than weakening the earliest-month guarantee.

Performance tests should record at least:

- total candidate months examined,
- candidates rejected by the pre-super test,
- post-access feasibility simulations executed,
- signed-gap solver calls and iterations,
- total runtime for representative and worst-case synthetic scenarios.

The production FIRE-date search should normally execute the signed-gap solver once for `fireDate` (plus any explicitly requested planned-retirement/reporting calculation), not once per candidate month.

---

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
> For each possible retirement month, it checks whether your accessible investments can cover the remaining plan, including Australian tax and Age Pension rules where relevant. The result comes from that projection, with no fixed safe-withdrawal-rate or 25× expenses shortcut.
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

The retirement-date decomposition is:

```text
Living costs before super is available       A
Mortgage costs before super is available      B
Extra capital needed after super access       C
                                             ---
Total investments needed at retirement       A+B+C
```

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
- ordinary/direct and, where enabled, debt-recycled non-super ownership choices for couples and the simplified investment-tax methodology,
- future-CGT approximation, including the exclusion of gains already embedded in the opening balance and the loss of actual CGT deferral benefit,
- plan-through age and youngest-person policy,
- target ending balance,
- the base deterministic-return assumption and separate SOR stress methodology,
- the selected retirement cash reserve, its no-pre-retirement-cash-drag treatment, underwater recovery trigger and no-replenishment rule,
- tax-rule scope including LITO, WATO and ordinary Medicare,
- the single-deductions-input simplification,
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

This section is a bootstrap reference only. The executable source of truth is
the versioned rule files and their tests. Official enacted/updated values always
take precedence over this prose snapshot.

### Australian resident income tax

#### 2026–27

- tax-free threshold: $18,200,
- 15% marginal rate from $18,201 to $45,000,
- 30% from $45,001 to $135,000,
- 37% from $135,001 to $190,000,
- 45% over $190,000.

#### 2027–28

- separate enacted rule version,
- first marginal rate from $18,201 to $45,000: **14%**,
- other thresholds/rates from the enacted schedule.

Do not CPI-index tax brackets after the final enacted schedule.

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

Future treatment:

- concessional cap: AWOTE-linked statutory indexation using the v1 national
  wage-growth proxy and statutory increment,
- maximum contribution base: AWOTE-linked statutory indexation/rounding,
- transfer balance cap: CPI-linked statutory indexation using the user's
  inflation assumption as proxy and statutory increment,
- SG/Division 293: hold unless legislation changes them.

### Capital gains — individual investment approximation

The enacted reform applying from 1 July 2027:

- replaces the individual/trust 50% CGT discount with cost-base indexation for the post-1 July 2027 gain component,
- applies a minimum 30% income-tax rate to relevant real capital gains,
- applies prospectively to gains accruing from 1 July 2027.

For modelling simplicity, v1 uses that **future CGT methodology for all capital growth generated by the projection**, including projected gains before 1 July 2027. This is an explicit prospective modelling assumption rather than a representation of the legal treatment of gains accruing before commencement. The model therefore has no transitional 50%-discount calculation.

v1 models future CGT as the simplified return drag in §7.9 rather than tax-lot accounting. Existing unrealised gains embedded in the opening non-super balance are not reconstructed.

### Division 296

Division 296 applies from 2026–27 to sufficiently large total superannuation
balances.

v1 does not calculate Division 296 tax separately. It projects the applicable
large-balance thresholds using their statutory CPI indexation/increments and
warns that projected super balances may be overstated for affected people. The
before-tax super return input must not be described as already including this tax.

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

Rule modules should cite the exact authoritative source used. Initial sources:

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
2. the engine begins on the defined projection start month and applies one deterministic month-end event order,
3. all internal projection cash flows/balances use nominal dollars and user-facing forecast outputs are explicitly converted to as-of real dollars,
4. annual salary, bonus, deductions, tax, super contributions, Division 293, and concessional-cap headroom use full-financial-year scenario values without YTD inputs; employer SG respects each person's `bonusQualifiesForSuper` choice and the maximum contribution base; current-year contribution validation does not become a future projected cap warning; tax includes the standard work-expense deduction floor, LITO, WATO when applicable, and ordinary Medicare levy,
5. investment returns are supplied after fees and before investment tax; the engine decomposes them into income/capital growth, applies simplified franking and future-CGT treatment, applies person-specific non-super tax to person-attributed balances, and derives super accumulation/retirement-phase effective returns,
6. the derived investment return schedule is used consistently in accumulation, PV/candidate calculations and retirement simulation without parcel-level CGT state,
7. the engine runs and stores the working accumulation path once through the date the youngest household member reaches `targetAge`,
8. mortgage projection starts from current principal/current offset/current scheduled repayment and preserves the Emergency-fund floor; when debt recycling is enabled, private plus deductible debt reconcile to the same gross principal, offset affects private debt only, and deductible interest receives the specified simplified tax treatment,
9. `continue_repayments` reallocates current excess offset to ordinary/direct non-super at model start and may continuously recycle later eligible non-super additions while private debt remains; `pay_off` retains/builds useful excess offset before investing later surplus and is mutually exclusive with debt recycling; the Emergency fund remains unavailable to fund FIRE, spending, repayments, payoff, or recycling,
10. at every candidate retirement month the engine constructs the relevant asset-accessibility periods and exact first-super-access transaction instant,
11. it calculates pre-super living and pre-super mortgage capital only for obligations occurring before that first-access instant,
12. it scans candidate retirement months sequentially without coarse, annual-grid, event-boundary, or binary-search skipping,
13. it rejects candidates that cannot fund the pre-super requirement without running a post-access retirement simulation,
14. for each remaining candidate it projects residual capital to the first-access state and evaluates post-access feasibility once, including all living costs, mortgage obligations, later partner super access, Age Pension, and target ending balance,
15. the candidate feasibility predicate is monotonic in added accessible capital over the supported v1 model domain,
16. after the earliest feasible candidate is found, it runs the signed funding-gap solver for that winning date to calculate the exact positive/zero/negative reporting value and capital decomposition,
17. the post-access solver permits a signed negative surplus but requires that no intermediate month is unfunded,
18. a negative post-super surplus never reduces pre-super requirements,
19. only a positive post-super funding gap is discounted back and added to required accessible FIRE capital using the exact derived non-super return schedule to the first-access state,
20. the production sequential-feasibility search and exact capital requirement agree within tolerance and the earliest feasible month is returned, or `null` if none exists,
21. if super is already accessible at retirement, post-retirement mortgage obligations may be funded through accessible super and are not forced into a separate non-super mortgage reserve,
22. `continue_repayments` preserves only the Emergency fund in offset after model-start reallocation; `pay_off` applies excess offset first, pays remaining principal from opening-accessible assets, preserves the Emergency fund, and generates no later mortgage payments,
23. it independently runs the full monthly retirement simulation from `fireDate` to validate the defined result and produce detailed projection output,
24. a candidate-search/capital-requirement/validation inconsistency is surfaced rather than silently changing the FIRE date,
25. it derives final `fireDate` from reserve readiness plus the minimum extra-work date measured from core FI, re-tests the actual candidate month sequentially, and recalculates requirement/surplus at that date,
26. each person's super-access and retirement-phase commencement dates are handled independently,
27. rule values carry explicit future continuation policies and unsupported statutory indexation falls back to nominal hold with warning,
28. numerical solvers and financial comparisons use unrounded values; display rounding is isolated from model logic,
29. tax, investment-tax, super, mortgage, PV, accessibility, candidate-search, solver, Age Pension, and money-basis modules are independently unit-tested,
30. the production sequential-feasibility search matches the exhaustive per-candidate signed-gap reference implementation on all applicable golden scenarios,
31. all golden scenarios pass,
32. no React/browser API is required to execute the model,
33. no network access is required,
34. current rule modules identify authoritative sources and effective dates,
35. known exclusions generate appropriate warnings,
36. results are reproducible and deterministic,
37. the engine returns `strategyReadyDate` separately from core `financialIndependenceDate`,
38. the full selected retirement cash reserve is created only at the qualifying retirement date after applicable retirement-start transitions, with no pre-retirement cash drag,
39. final `fireDate` satisfies both reserve readiness and extra-work constraints without double-counting extra-work months,
40. the ordinary/base retirement projection validates final `fireDate` with the reserve outside returns and ordinary withdrawals,
41. the base projection keeps the retirement reserve as a separate cash component for reporting, Age Pension treatment and ending wealth,
42. the four deterministic SOR scenarios run only after a valid final base retirement result,
43. stressed paths preserve the normal 120-month compound benchmark for each return environment and resume normal derived returns from year 11,
44. the non-super reference-market recovery trigger controls reserve withdrawals, including underwater zero/positive recovery periods,
45. first recovery permanently ends reserve protection; exhaustion falls back to investments; reserve is never replenished automatically,
46. Emergency cash remains separate and protected in every scenario,
47. SOR scenario outcomes are returned individually without probability or aggregate pass-rate language.

Only after this milestone should the project invest heavily in additional scenario management, stochastic/Monte Carlo return paths, more advanced reserve strategies, or deployment features that would change these semantics.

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

