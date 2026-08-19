# UI Design

## 1. Purpose

This document defines the UX, information architecture, interaction model, and visual direction for the FIRE calculator UI.

It is the frontend source of truth for product and design decisions.

The financial model and calculation behaviour remain defined by the engine and `MODEL.md`. This document must not override or duplicate financial logic.

---

## 2. Product Principles

The application should feel like a serious financial modelling tool.

Design qualities:

- clean
- professional
- calm
- precise
- restrained
- medium-to-high information density
- desktop-first, but responsive
- designed for repeated modelling rather than one-time onboarding

The core interaction is:

**enter assumptions → see FIRE outcome → adjust assumptions → immediately see the effect**

### Primary UX principle

**The results are the product. Inputs support the results.**

The interface should make the FIRE outcome immediately understandable while still allowing users to inspect the assumptions and calculations behind it.

### Avoid generic AI/SaaS styling

Do not use:

- gradients
- glassmorphism
- glow effects
- decorative illustrations
- hero sections
- oversized headings
- excessive whitespace
- excessive cards
- rounded containers around every section
- pill-shaped controls unless semantically appropriate
- icons beside every heading
- unnecessary icons
- large or decorative shadows
- arbitrary accent colours
- dashboard grids of unrelated cards
- verbose explanatory copy where a clear label is sufficient

Prefer:

- strong typographic hierarchy
- restrained neutral colours
- one restrained accent colour
- subtle borders
- modest corner radii
- consistent spacing
- compact financial inputs
- clear alignment of labels, values, and units
- progressive disclosure
- accessible native-feeling controls
- strong keyboard usability

---

### Regulatory and projection posture

Use ASIC RG 276 and the current superannuation-calculator framework as a
consumer-protection/design benchmark, not as a public compliance claim.

The UI should:

- stay numerical and product-neutral,
- present outputs as estimates based on assumptions,
- make material assumptions and limitations easy to find,
- explain today's-dollar presentation,
- surface model/rule warnings,
- avoid implying certainty or product suitability.

Do not remove useful FIRE features merely to imitate a narrower standard
retirement calculator.

Do not state or imply ASIC approval or formal reliance on Instrument 2022/603
without separate legal/compliance confirmation. The current instrument is
scheduled to repeal on 1 July 2027, so the product should remain adaptable to a
replacement framework.

## 3. Application Structure

The application is a single modelling workspace.

Routing is not required for v1.

### Desktop structure

Use a split workspace with three functional regions:

```text
┌─────────────────────────────────────────────────────────────┐
│ Application header                                          │
├──────────────┬───────────────────────┬──────────────────────┤
│ Input        │ Active input section  │ Results              │
│ navigation   │                       │                      │
│              │ Compact form rows     │ FIRE age/date        │
│ Household    │                       │ Capital summary      │
│ People       │                       │ Warnings             │
│ Investments  │                       │ Detail disclosure    │
│ Expenses     │                       │                      │
│ Mortgage     │                       │                      │
│ Assumptions  │                       │                      │
└──────────────┴───────────────────────┴──────────────────────┘
```

The navigation and form should occupy approximately 45% of the available width, with results receiving approximately 55%.

The primary FIRE result should remain visible while the user edits assumptions.

### Application header

Keep the header compact.

It may contain:

- product name
- as-of date summary
- calculation status

Do not introduce marketing-style navigation or hero content.

The as-of date is established once from the user's local calendar date when a
calculator session begins. Show it once in the header as **As at [date]**; it is
not a routine editable input or repeated in the primary result.

---

## 4. Input Information Architecture

Use persistent section navigation with the following categories:

1. Household
2. People
3. Investments
4. Expenses
5. Mortgage
6. Assumptions

Technical engine fields should not be exposed unless users need to edit them.

Derived values should be displayed as context rather than editable inputs.

---

## 5. Household

### Frequently used

- Relationship status
- Homeownership

The normal UI quietly assumes Age Pension residence requirements are met. This
is not exposed as a routine Household control.

### Derived / display-only

- Single versus two-person form structure
- Current ages calculated from date of birth
- Projection end date once results exist

### Person labels

Do not expose `Person 1` and `Person 2` as the primary UI labels.

Use:

- **You**
- **Partner**

These are presentation labels only and must not require new name fields in the engine.

---

## 6. People

Render once or twice based on relationship status.

### Frequently used

- Date of birth
- Current super balance
- Annual salary excluding super
- Annual bonus
- Annual salary sacrifice

### Advanced

- Annual tax deductions
- Employer super rate override
- **Employer super is paid on bonus**
- Division 293 payment source
- **Salary growth above inflation**

This field represents annual salary growth above the calculator's Inflation
assumption.

For user-facing explanation and projected nominal salary growth, use the model's
deliberately simplified additive relationship:

**nominal salary growth = inflation + salary growth above inflation**

Do not compound the two rates in the UI.

Show concise read-only context derived from the same current Inflation
assumption used by the calculator.

When the salary-growth field is blank or zero, for example:

**Inflation 2.5% + salary growth 0.0% → nominal salary growth 2.5%**

When a value is entered, for example:

**Inflation 2.5% + salary growth 1.0% → nominal salary growth 3.5%**

The percentages above are examples only. The displayed Inflation value and
derived nominal salary growth must come from the calculator's current shared
assumption state. They must never be hard-coded or maintained as a separate
People-specific copy.

When Inflation changes in the Assumptions section, this People-page context must
update automatically without a reload or duplicate edit.

If the Inflation draft is temporarily invalid, do not present a derived nominal
salary-growth figure based on that invalid draft.

Employer super rate is an optional override. Blank means use the model SG rate;
supporting text should show the applicable rate only when it is available from
the engine/rule API rather than being duplicated in UI code.

For **Annual tax deductions**, keep one field. Do not split work-related and
other deductions in v1.

Supporting text:

**Expected total deductions for the year. From 2026–27 the model applies at
least the statutory $1,000 standard work-expense deduction where eligible. If
your expected total deduction is higher, enter that total.**

The UI does not ask users to classify deductions for WATO. The engine uses the
same effective deduction as a deliberate v1 approximation.

Do not add:

- a work-related deductions field,
- an other-deductions field,
- a standard-deduction toggle,
- a WATO input,
- a deduction-classification migration prompt.

Advanced settings should be progressively disclosed.

---

## 7. Investments

### Frequently used

- Non-super investment balance

The ring-fenced offset is not part of Investments because it belongs to the mortgage and has materially different withdrawal treatment.

---

## 8. Expenses

Use a compact editable list based on the existing `ExpenseItem` fields.

The UI may collect an expense amount at a user-selected frequency for convenience,
while the engine continues to receive the annual amount required by `ExpenseItem`.

### Section guidance

Show a concise note near the top of the Expenses section:

**Do not include mortgage repayments here. They are modelled separately under Mortgage.**

Do not broaden this statement to imply that every type of loan repayment is
modelled elsewhere unless the engine actually supports that debt.

### Core fields

- Name
- Amount
- Frequency
- Optional category

Supported frequency choices:

- Weekly
- Fortnightly
- Monthly
- Annual

The entered amount is interpreted according to the selected frequency.

The UI converts the entered value to the engine's annual amount using:

```text
Weekly       × 52
Fortnightly  × 26
Monthly      × 12
Annual       × 1
```

This conversion is a UI/domain-adapter convenience only. Do not add frequency
to `ExpenseItem` solely to support the editor unless persistence or another
product requirement later needs the user's chosen entry frequency.

Changing Frequency changes the meaning of the currently entered Amount.

For example, changing `$300 Weekly` to `$300 Monthly` means `$300 per month`;
do not silently alter the entered amount in an attempt to preserve the previous
annual equivalent.

For Weekly, Fortnightly, and Monthly expenses, show a concise read-only annual
equivalent to make the modelled amount clear, for example:

```text
$300 Weekly
Equivalent to $15,600/year
```

The annual equivalent must be derived from the same current Amount and Frequency
draft state used to build the engine input. Do not maintain a second annual
amount that can drift out of sync.

For Annual frequency, the derived annual-equivalent note may be omitted to keep
the list compact.

All expense amounts are entered in today's dollars. Communicate this once in the
section heading/column context rather than repeating a long explanation on every
expense.

### Advanced per-expense fields

- Inflation multiplier
- Retirement multiplier
- Start date
- End date

Avoid making every expense a large card.

---

## 9. Mortgage

The current model supports mortgage debt only.

### Visibility

Show the Mortgage section by default where the household/homeownership state makes mortgage inputs relevant.

Do not use a generic SaaS-style “Add mortgage” interaction for the primary mortgage.

### Frequently used

- Current principal
- Current offset balance
- Scheduled monthly repayment excluding fees
- Annual interest rate
- Retirement treatment:
  - Continue repayments
  - Pay off at retirement

### Advanced

- Annual fees
- Emergency fund

Use the user-facing labels:

- **Current offset balance**
- **Emergency fund**

**Current offset balance** means the actual cash held in the mortgage offset today.

Supporting text:

**Actual cash currently held in the offset. Keep this separate from non-super investments.**

**Emergency fund** means the minimum part of that offset balance that must remain ring-fenced.

Supporting text:

**Minimum cash reserve kept ring-fenced from FIRE spending and from a mortgage payoff.**

Require:

```text
Current offset balance >= Emergency fund
```

The non-super investment input must exclude the entire Current offset balance.

### Strategy treatment of current offset

For **Continue repayments**:

- assume all Current offset balance above the Emergency fund is invested in
  non-super at the start of the model;
- retain only the Emergency fund in the mortgage offset;
- invest future positive working cash surplus in non-super.

For **Pay off at retirement**:

- retain current offset above the Emergency fund because it contributes to the
  future payoff;
- direct future positive working cash surplus into the offset until total useful
  offset reaches the current remaining principal;
- then invest further surplus in non-super;
- release only offset above the useful target if scheduled principal reduction
  later makes the offset excessive;
- never release or consume the Emergency fund.

Do not add another allocation control.

### Mortgage payoff presentation

Do not imply that the Emergency fund is used to pay the mortgage.

Where useful, show:

```text
Projected mortgage balance       $500,000
Projected offset balance         $500,000
Emergency fund                   $100,000
Offset available for payoff      $400,000
Remaining payoff from assets     $100,000
```

Use:

```text
Projected offset balance =
  Emergency fund
  + Offset available for payoff
```

and:

```text
Remaining payoff from assets =
  Projected mortgage balance
  - Offset available for payoff
```

The Emergency fund remains after payoff.

Prefer **Offset available for payoff** in user-facing results over an
engine-oriented label such as `Mortgage payoff reserve`.

### Derived / hidden engine values

Where v1 fixes values such as mortgage type or repayment type, derive them in the UI layer rather than exposing unnecessary controls.

---

## 10. Assumptions

### Frequently used

- Inflation
- Non-super nominal return after tax and fees
- Super accumulation nominal return after tax and fees
- Super retirement nominal return after tax and fees
- Target age
- Target ending balance
- Additional work after FIRE

Return fields must explicitly use the word **nominal** because that distinction is part of the model.

Show one concise note with the return assumptions:

**Returns are after tax and fees. v1 does not separately calculate CGT when non-super investments are sold or gross up withdrawals for tax. Set the non-super return to reflect your expected effective tax and fee drag, including expected realisation effects where material. Use the super retirement return to reflect the different retirement-phase tax environment.**

Do not imply that the Retirement funding graph separately calculates a tax gross-up when moving from non-super to super.

### Government-rule projection

Do not add routine CPI-indexation or national-wage inputs.

Use the existing **Inflation** assumption as the deterministic proxy for
government parameters that are genuinely CPI-indexed, while preserving the
engine's statutory timing/rounding rules.

For AWOTE/wage-indexed super parameters, the engine uses an internal national
wage-growth methodology:

```text
nominal national wage growth =
  Inflation
  + 1.2% real national wage growth
```

This is **not** the person's Salary growth above inflation.

Normal UI should expose this only as concise methodology/assumption context, for
example:

**Government thresholds: legislated values are used where known; CPI-linked
values are projected using your Inflation assumption; AWOTE-linked super caps
use a separate national wage-growth assumption.**

Do not add a national-wage-growth input in v1.

Advanced or less commonly changed assumptions should be progressively disclosed where appropriate.

---

## 11. Input Design Rules

Inputs should be compact and consistent.

Prefer:

```text
Annual retirement expenses       $ 80,000
```

over a large card containing a label, oversized input, and explanatory paragraph.

Requirements:

- persistent labels
- units visually associated with the field
- users should not have to type `$` or `%`
- sensible numeric formatting
- inline validation
- keyboard and tab navigation
- supporting help only where needed
- advanced settings progressively disclosed

Money and percentage inputs may format displayed values, but must not pass rounded values to the engine.


Numeric parsing should accept familiar pasted presentation values. Money fields
may tolerate an appropriate currency symbol, valid grouping commas or spaces,
and surrounding whitespace. Percentage fields may tolerate a trailing `%`.
Malformed or ambiguous grouping remains invalid.

Blank semantics are field-specific:

- additive values whose natural default is zero map blank drafts to zero;
- optional override values map blank drafts to the model/default value, not zero.

This distinction belongs in draft-to-domain conversion rather than being
inferred by the shared numeric control.

### Numeric editing behaviour

Numeric fields have three distinct representations:

1. the stored/domain numeric value
2. the editable draft string
3. the unfocused presentation string

When an existing numeric value first receives focus, initialise the editable
draft from a **clean human-readable decimal representation**.

Do not expose raw floating-point serialisation or representation artefacts in
edit mode.

Examples:

```text
Stored/domain value          Focused edit string
5.740000000000001            5.74
5.5                          5.5
5                            5
928804.1000000001            928804.10
```

This cleaning is an edit/display concern only. Do not round or mutate the
underlying engine/domain value merely because a cleaner edit string is shown.

Once the user starts editing:

- preserve the user's draft string exactly
- do not continuously reformat on each keystroke
- do not inject thousands separators into the editable value
- do not move the cursor by rewriting the value
- render units such as `$` and `%` separately from the editable string where practical

Apply presentation formatting when the field loses focus or when an unfocused
value is rendered.

Example:

```text
Unfocused:   5.74%
Focused:     5.74
Typing:      5.7425
Unfocused:   5.74%
```

If the user deliberately enters additional valid precision, preserve the parsed
value supplied to the domain even when the unfocused presentation is more
concise.

Focusing and blurring a field without editing it must not mutate the underlying
calculator value or trigger an artificial calculation change.

The same principle applies to money, percentage, and other formatted numeric
controls.


Money is the exception to generic trailing-zero removal: cents are semantically
two-digit. A money draft with a fractional-dollar component must preserve two
decimal places in edit mode, even when the second digit is zero.


### Numeric display precision

Presentation formatting must not reduce the precision supplied to the calculation engine.

#### Money

Money fields represent dollars and cents.

When a money field enters edit mode:

- allow at most 2 decimal places
- if a fractional-dollar component is present, preserve it as two-digit cents
- do not shorten `.10` to `.1` or `.50` to `.5`
- suppress floating-point artefacts before constructing the edit string
- do not expose sub-cent precision

Examples:

```text
Stored/domain value          Focused edit string
928804                       928804
928804.1                     928804.10
928804.01                    928804.01
928804.5                     928804.50
928804.1000000001            928804.10
```

This fixed-two-digit fractional rule applies specifically to money edit strings.
Percentage fields do not need to preserve insignificant trailing zeros in the
same way.

When a money input is not focused, display it rounded to the nearest whole dollar with normal currency/grouping formatting.

Examples:

```text
928804.1   →   $928,804
5421.49    →   $5,421
5421.50    →   $5,422
```

This rounding is presentation-only. Preserve the underlying parsed value for calculation.

When the field receives focus, initialise edit mode from the clean canonical
money representation defined above, including two-digit cents where a
fractional-dollar component exists. Do not initialise from the rounded
presentation string or raw floating-point serialisation.

#### Percentages

When a percentage input is not focused:

- display at most 2 decimal places
- omit insignificant trailing zeros
- suppress floating-point representation artefacts

Examples:

```text
5                       →   5%
5.5                     →   5.5%
5.43                    →   5.43%
5.430000000000000604    →   5.43%
```

This is display formatting only. Do not round or truncate the value passed to the engine merely to match the visual presentation.


When a percentage field enters edit mode, use a clean canonical decimal string.
For example, a floating-point value equivalent to `5.740000000000001%` should
enter edit mode as `5.74`, not expose the floating-point artefact.

---

## 12. Initial State

The calculator should open with a **realistic prefilled example state**, rather than an entirely blank form.

Reasons:

- immediately demonstrates how the calculator works
- avoids an empty or broken-looking results workspace
- provides realistic context for units and formatting
- makes the initial visual design easier to understand

The initial example values must be clearly treated as editable example inputs, not financial recommendations.

Do not persist user data to a server as part of this behaviour.

---

## 13. Calculation Lifecycle

Use live recalculation.

### Calculation states

The UI should distinguish between:

- **current** — the displayed result corresponds to the current valid inputs
- **debouncing** — a valid edit has been received but calculation has not started yet
- **calculating** — a calculation is currently in progress
- **stale** — the displayed result belongs to an earlier valid input state
- **invalid** — the current draft inputs cannot produce a valid calculation
- **error** — the calculation failed unexpectedly

The application header or equivalent compact status area should communicate meaningful non-idle states without dominating the interface.

### Recommended behaviour


A result labelled **Model current** must always have been calculated from the
currently visible valid domain inputs.

Hard invariant:

```text
visible inputs != inputs used for displayed result
→ result cannot be Model current
```

On hydration:

- restore the saved draft,
- migrate it if an explicit migration exists,
- validate it through the normal draft-to-domain boundary,
- if invalid, keep the restored draft visible and show the normal invalid/stale
  state,
- do **not** calculate fallback/example inputs while leaving the invalid saved
  values visible.

`Model current` means calculation freshness only. It does not mean that every
future government rule is an officially published value.


1. Preserve editable numeric values as UI draft strings.
2. Convert them into engine input values only when parseable.
3. Run `validateInputs`.
4. Calculate only when validation succeeds.
5. Retain the last valid result while the current edit is temporarily incomplete, invalid, debouncing, or calculating.
6. Mark that retained result as stale whenever it no longer corresponds to the current input state.
7. Replace the displayed result only when the latest relevant valid calculation completes.
8. Older or superseded calculations must never overwrite a result from newer inputs.

The implementation may satisfy the latest-result-wins requirement through cancellation, worker termination, calculation identifiers, discarding obsolete responses, or another reliable mechanism. The UX requirement is that outdated calculations cannot race and replace newer results.

### Recalculation timing

Use a short debounce for valid edits, approximately **150–300 ms**.

This debounce controls **when a calculation starts** after editing. It is not a target or assumption for how long the calculation itself takes.

Do not require a prominent Calculate button for normal use.

Do not wait for blur before updating unless a specific control requires it.

### Calculation performance

Do not assume that all valid FIRE calculations complete near-instantly.

The UI must remain understandable while a longer calculation is in progress, including retaining the prior result as stale where one exists.

Calculation must not cause unacceptable UI blocking. If measured engine runtime makes input interaction visibly unresponsive, move calculation work off the main UI thread, for example using a Web Worker. This is a performance-driven implementation choice rather than a mandatory v1 architecture.

The debounce and calculation duration are separate concerns and should be measured separately.

---

## 14. Results Information Architecture

Results have three levels of importance.

### Level 1 — Primary outcome

The primary FIRE result must be understandable within a few seconds.

Show prominently:

- FIRE age for each household member
- FIRE date
- time to FIRE in years/months
- FIRE number today

For couples, do not collapse two different ages into one household FIRE age.

### Effective FIRE date and additional work

The main user-facing **FIRE date** is the date the household actually plans to
retire after applying **Additional work after FIRE**.

If the engine first reaches financial independence at an earlier date and the
user elects to continue working for additional months:

- the headline **FIRE date** is the later planned-retirement date;
- FIRE ages, years/months to FIRE, capital values, mortgage values, super values,
  charts, and other headline/secondary statistics must be evaluated consistently
  at that same later date;
- do not show a headline FIRE date from one point in time while showing capital
  or balance statistics from another.

Where additional work is non-zero, the earlier threshold may be shown quietly as:

**Financial independence reached — [date]**

Use natural time-to-retirement wording beneath the headline, for example:

**Retire in 13 years 10 months**

Do not use technical phrasing such as:

`13.8 years from the as-of date`

### FIRE number today

Show a compact result answering:

> How much accessible investable capital would be required today to retire
> immediately under the current scenario?

Use the user-facing label:

**FIRE number today**

Place it compactly within the primary/upper-secondary result area near the FIRE
date rather than burying it in detailed diagnostics. It should be easy to find
without competing visually with the FIRE date itself.

This is the **total accessible investable capital requirement**, not the
additional gap between that requirement and the household's current non-super
investments.

It is also not the future FIRE requirement deflated back to today's dollars.

Conceptually, it answers the "lottery today" question: what total investable
capital target would need to exist at the as-of date for employment to stop
immediately while the rest of the model continues under the same assumptions?

The calculation should retain the scenario's current:

- super balances;
- mortgage state and retirement treatment;
- living expenses;
- Emergency fund;
- investment-return assumptions;
- super-return assumptions;
- tax and Age Pension rules;
- target ending balance;
- other retirement assumptions.

Current non-super investments may be shown separately for comparison, but they
must **not** be subtracted from the displayed FIRE number today.

Future employment income and future employment-driven contributions must not be
assumed after immediate retirement, except where the model explicitly defines a
same-period treatment.

Do not approximate this value by deflating the future Total required at FIRE.
Use an engine/result calculation that evaluates the immediate-retirement capital
requirement consistently with the model.

### No-FIRE state

When no FIRE date is found before the target age, provide a clear dedicated state.

The exact messaging remains a design decision until the relevant failure/shortfall information is reviewed in the implemented UI.

---

## 14A. Important Assumptions and Limitations

Material warnings and assumptions must be visible from the Results experience;
they must not exist only in diagnostics.

Immediately below the primary result area, provide one compact,
progressively-disclosed block such as:

**Important assumptions and limitations**

Normal collapsed state should show only material active warnings/status, not a
wall of legal text.

Examples of information that may appear:

- deterministic returns; actual market returns will vary,
- results shown in today's dollars,
- current-law and future-rule projection method,
- rules projected beyond explicit published values,
- Division 296 not separately modelled where relevant,
- Age Pension rate indexation is approximated where relevant,
- Age Pension residence requirements assumed,
- MLS/HELP or other excluded tax items where relevant,
- super-access condition-of-release assumption,
- standard-deduction/WATO deduction-classification simplification.

Always distinguish:

```text
calculation warning
model limitation
government-rule projection assumption
```

Do not use generic alarming styling for routine modelling limitations.

### Purpose / reliance wording

Use concise product-neutral wording in or adjacent to this disclosure area.

The UI should convey that:

- this is an estimate based on the user's assumptions and modelled rules,
- results are not guaranteed,
- it does not recommend a particular financial product,
- users should not rely on the calculation alone for a financial-product or tax
  decision where professional advice is appropriate.

Do not rely on **Not financial advice** as the only disclosure.

Do not state or imply ASIC approval or formal compliance with a relief
instrument.

### Rule provenance

Provide an expandable assumptions/rules view capable of showing:

- rule family,
- effective/source date,
- whether the value is explicit, projected/indexed or held,
- CPI/wage proxy where used,
- material engine warnings.

Keep source URLs and detailed methodology out of the primary result hierarchy;
they belong in this expandable view.

### Printing

The normal browser print flow must remain usable and produce an intelligible
result/assumptions summary.

Dedicated PDF/export and compliance-retention infrastructure are deferred in v1
unless later required by the chosen regulatory pathway.

Do not introduce server-side storage of user financial data to support
printing/version retention.

## 15. Secondary Results

Secondary results should explain **what the FIRE capital requirement is made of**
without exposing engine-oriented terminology or turning the Results workspace
into a dashboard of unrelated cards.

Use user-facing FIRE terminology while preserving the engine values and
semantics underneath. UI labels may differ from engine field names; do not
rename engine fields solely for presentation.

### Required at FIRE

Present one clear capital decomposition beneath the primary FIRE outcome.

Use the following user-facing concepts where applicable:

- **Living expenses funding**
- **Mortgage**
- **Emergency fund**
- **Super top-up required**
- **Total required at FIRE**

A representative structure is:

```text
Required at FIRE

Living expenses funding          $620,000
Mortgage                         $180,000
Emergency fund                    $80,000
Super top-up required            $140,000
                                 ─────────
Total required at FIRE         $1,020,000
```

Use the engine's capital-requirement outputs as the source of truth. Do not
recreate the FIRE calculation in presentation code merely to produce this
summary.

The displayed components should reconcile to the engine's **Total required at
FIRE** according to the model. If they do not reconcile, treat that as an
implementation/model mapping issue rather than adding an unexplained balancing
line.

### Living expenses funding

Use **Living expenses funding** rather than engine-facing labels such as
`Pre-super living capital` or overly narrow terminology such as
`Bridge-to-super expenses`.

The user's expense assumptions may continue through multiple retirement phases;
the label should describe what the capital funds, not imply that the underlying
expenses exist only before super access.

### Mortgage

Use the simple user-facing label **Mortgage** in the capital decomposition where
a mortgage requirement applies.

The value must reflect the existing engine semantics for the selected mortgage
treatment.

Do not invent a separate mortgage requirement in UI code.

### Emergency fund

Use **Emergency fund** consistently with the Mortgage input terminology.

This is the ring-fenced cash reserve defined by the model. It remains part of
the FIRE capital requirement according to the existing model semantics.

### Super funding position

Only the **household-level super funding position** moves above the Retirement
assets graph.

Do **not** move the person-specific Super access/balance detail with it.

This block is never nested beneath **You** or **Partner**.

#### Positive result

Keep **Super top-up required** inside **Required at FIRE**, included in **Total required at FIRE**.

Immediately before the first graph, show a compact household-level result such as:

```text
Super position

Top-up required                 $6,079
Included in Total required at FIRE.
```

It is acceptable to omit the repeated dollar value and show **Top-up required —
included above** if visually cleaner.

#### Zero result

The separate Super position block may be omitted where it adds no information.

#### Negative result

Show before the first graph:

```text
Super position

Super funding surplus           $65,000
May indicate scope to reduce future super contributions.
This surplus does not reduce the capital required at FIRE.
```

Use the absolute value for presentation.

### Capital surplus / shortfall at the FIRE date

Do not show a routine **Capital surplus / shortfall** metric alongside a valid
FIRE result.

At the selected FIRE date the model has, by definition, found a qualifying
candidate. Any small positive excess may reflect monthly search granularity and
is not a useful headline planning result.

If no FIRE date is found, use the dedicated No-FIRE state and relevant
failure/shortfall diagnostics rather than displaying a normal FIRE-date surplus
metric.

Any raw candidate surplus or signed diagnostic value may remain available in
detailed calculation diagnostics if genuinely useful.

### Secondary-results order

Use this order:

```text
Primary FIRE outcome
Required at FIRE
Super position — household top-up/surplus only
Retirement assets
Retirement funding
Super — person-specific access dates and balances
Later retirement / Age Pension
Mortgage at FIRE
```

The household-level Super position must never be nested beneath You or Partner.

### Retirement graphs

Secondary Results include two restrained time-series graphs placed after
**Required at FIRE** and the household-level **Super position**, and before the
person-specific **Super** / later-retirement detail.

The two graphs have distinct jobs:

1. **Retirement assets** — where retirement capital sits and when it becomes accessible.
2. **Retirement funding** — how much the household spends and how much the invested portfolio must actually provide.

Do not combine these into one overloaded chart.

#### Retirement assets

Title: **Retirement assets**

Show:

- **Accessible retirement assets** as the primary series.
- **Non-super assets** as a visually subordinate secondary series.
- **Cash reserves** as an additional restrained series where the model exposes
  ring-fenced cash.

Before super access, inaccessible super must not be included in Accessible
retirement assets merely because it exists.

When a person's super becomes accessible, the accessible-assets series may show
a step increase reflecting that newly available capital. Couples may therefore
show separate step changes as each person's super becomes accessible.

The non-super series should remain continuous according to the modelled
projection and should show the bridge drawdown rather than stepping upward when
super becomes accessible.

**Cash reserves** shows the modelled mortgage-offset/cash-reserve state separately from ordinary investments.

For **Continue repayments**:

- current offset above the Emergency fund is assumed invested at model start;
- Cash reserves therefore shows the Emergency fund only.

For **Pay off at retirement**:

- Cash reserves includes the Emergency fund plus retained/built excess offset;
- current excess offset is visible from the start of the projection;
- future working surplus may increase Cash reserves until the useful offset target is full;
- principal reduction may release excess offset to non-super;
- at FIRE, **Offset available for payoff** is applied to the mortgage and Cash reserves falls accordingly;
- the Emergency fund remains.

Use the series label **Cash reserves**.

Tooltips may decompose it into:

- **Emergency fund**
- **Excess offset / Offset available for payoff**

Do not label the whole series **Emergency fund** and do not imply it is ordinary spendable non-super wealth.

A future explicitly modelled sequence-of-returns cash reserve may join this series when that feature exists. Do not invent it in v1.

If the selected mortgage treatment pays the mortgage off at retirement, the
capital impact should be visible through the modelled asset balances. Do not add
a fake annual-spending spike for a lump-sum mortgage payoff.

Use existing modelled projection/accessibility data. Do not reimplement
preservation-age or super-access rules in chart code.

Event markers may include, where applicable:

- FIRE
- You — super accessible
- Partner — super accessible
- Mortgage paid off
- Estimated Age Pension start

Do not add separate super-balance lines in v1 unless later testing shows they
are needed; the Super section provides person-specific balances at access.

#### Retirement funding

Title: **Retirement funding**

Context: **Annual amounts in today's dollars**

Begin this graph at the effective user-facing **FIRE date**, not the as-of date.
Before retirement, salary is funding the household and a zero
portfolio-withdrawal line adds little useful information.

If Additional work after FIRE is non-zero, begin this graph at the later planned
FIRE date used by the rest of the headline results.

Show two series:

1. **Household spending**
2. **Portfolio withdrawals**

##### Household spending

Household spending represents the household's modelled cash spending burden.

Include:

- modelled living expenses;
- scheduled mortgage repayments while applicable;
- mortgage fees while applicable.

Do not include tax itself in Household spending.

Do not include a lump-sum mortgage payoff as an annual spending spike. A payoff
at retirement is a capital event.

Although mortgage repayments appear in this graph, users must still be told not
to enter mortgage repayments in the Expenses input section. The graph combines
the separately modelled Expenses and Mortgage cash flows for presentation.

This should create an intuitive drop in Household spending when a continuing
mortgage is fully repaid.

##### Portfolio withdrawals

Show:

**Portfolio withdrawals**

This is the regular amount actually withdrawn from investable retirement assets
to fund the household cash shortfall after modelled non-portfolio income such as
Age Pension.

Use the engine's actual retirement-withdrawal output.

v1 does **not** separately gross-up non-super withdrawals for CGT or another
generic investment tax. The non-super and super return assumptions are already
defined as after-tax-and-fee effective returns.

Therefore Household spending and Portfolio withdrawals may legitimately be the
same while there is no Age Pension or other modelled non-portfolio cash income.

Do not manufacture a difference merely because super becomes accessible.

The tax/fee benefit of the super environment is represented through the
different after-tax-and-fee return assumption and should appear in the
**Retirement assets** trajectory, not through a fake funding gross-up.

Portfolio withdrawals should fall below Household spending when actual modelled
non-portfolio income, such as Age Pension, supplies part of the household cash
requirement.

Exclude the start-of-retirement lump-sum mortgage payoff from this regular
funding line. That is a capital transition shown through the FIRE capital
decomposition and Retirement assets graph.

##### Real-dollar presentation

The Retirement funding graph should be presented in today's dollars so ordinary
inflation does not obscure meaningful changes.

For expense items that simply track inflation with no real multiplier change,
their real/today-dollar contribution should remain broadly flat.

A fixed **nominal** mortgage repayment is different: its real burden should
gradually decline over time before dropping away when the mortgage ends. Do not
"correct" this economically valid decline into a flat real line.

To make that shape understandable, decompose Household spending in the tooltip
where practical:

```text
Household spending        $164,959
  Living expenses         $121,000
  Mortgage                 $43,959

Portfolio withdrawals     $164,959
```

The living-expense component should remain broadly flat in real terms where the
underlying expense simply tracks inflation; the mortgage component may decline
because the repayment is fixed nominally.

Audit the graph by decomposing the source data enough to distinguish correctly
flat real living expenses, correctly declining fixed-nominal mortgage payments,
and genuine expense start/end/multiplier changes.

Use existing real/today-dollar projection values or an existing engine/model
conversion where available. Do not double-deflate nominal values and do not
introduce a second inflation model in chart code.

If only nominal series are exposed and no established safe conversion exists at
the result boundary, report the gap.

##### Event markers

Use major retirement events where applicable:

- FIRE
- Mortgage paid off
- You — super accessible
- Partner — super accessible
- Estimated Age Pension start

Keep the chart readable when events occur close together.

#### Graph interaction and styling

Both graphs should be calm, analytical, and subordinate to the primary FIRE
date and Required-at-FIRE total.

Prefer:

- line charts;
- restrained grid lines;
- concise axes;
- tabular currency tooltips;
- clear series names;
- accessible hover/focus values;
- responsive width;
- event markers rather than decorative annotation.

Avoid:

- gradients;
- decorative filled areas;
- animation that delays understanding;
- glowing lines;
- excessive colour;
- markers on every period;
- 3D effects;
- dashboard-style chart cards.

Tooltips should identify the date or age, each visible series value, and relevant
events where applicable.

Where practical, allow keyboard users to inspect meaningful chart values or
provide an equivalent accessible data summary.

Use enough projection granularity to preserve meaningful step changes and
turning points. Do not arbitrarily sample away super-access, mortgage-payoff, or
Age-Pension-start events.

### Person-specific Super detail

Keep the person-specific **Super** section below the two retirement graphs:

```text
Super

You
Super accessible                Mar 2049
Balance at access               $1,087,729

Partner
Super accessible                Jan 2052
Balance at access                 $700,874
```

Do not display the predictable access age alongside the date.

Do not place the household-level top-up/surplus result under You or Partner.


### Other secondary context

Show additional context only where it materially helps explain the FIRE result,
such as:

- the person-specific **Super** section below the graphs
- each person's super access date
- each person's projected super balance at access
- estimated Age Pension start
- mortgage balance and selected retirement treatment
- target ending balance
- projected ending balance
- planned-retirement information when additional work after FIRE applies

#### Estimated Age Pension start

Show **Estimated Age Pension start** as a later-retirement result.

This means the first modelled projection period in which the relevant Age Pension
payment is greater than zero. It is **not** merely the statutory Age Pension
eligibility age.

Where the engine/projection exposes Age Pension payments per person, show this
per person alongside their other later-retirement timing:

```text
You
Super accessible                 Mar 2049
Estimated Age Pension start      Age 71

Partner
Super accessible                 Jan 2052
Estimated Age Pension start      Not projected
```

Where useful and available, a date may accompany the age.

Use the following presentation states:

- first positive modelled payment in a later period → show the person's age,
  optionally with the date;
- positive Age Pension payment in the first relevant projection period →
  **Already receiving** where that wording accurately reflects the model state;
- no positive Age Pension payment anywhere in the projection horizon →
  **Not projected**.

Use **Not projected** rather than **Never**, because the model only establishes
that no payment occurs within the modelled projection horizon.

If the current engine exposes Age Pension only at household level rather than per
person, do not invent a person-level allocation in UI code. Show a household-level
**Estimated Age Pension start** result or report the result-model/API limitation
for design review.

Do not independently reimplement Age Pension eligibility, means testing, or
payment rules in frontend code. Derive the displayed start from existing
modelled projection/result data.

Do not give these values equal visual weight to **Total required at FIRE** or the
primary FIRE date.

Detailed engine-oriented values such as accessible non-super at FIRE, raw
pre-super capital components, signed post-super gap values, and candidate search
surpluses belong in detailed/diagnostic views unless needed to explain an
exceptional state.

---

## 16. Detailed and Diagnostic Results

Detailed outputs should be progressively disclosed and must not compete visually with the primary outcome.

Detailed views should include, where relevant:

- monthly projection
- person-specific super accumulation and retirement balances
- income
- tax
- expenses
- mortgage payments
- Age Pension
- asset balances
- assumptions summary
- rule-set summary
- model warnings
- validation status
- first unfunded month
- concessional-cap headroom
- calculation consistency errors

Warnings must be rendered, not merely returned by the engine.

Warnings should be visually ranked:

1. invalid input errors
2. material calculation/rule warnings visible from Results
3. model limitations/assumptions
4. detailed diagnostic information

Examples of material warnings include:

- rules projected beyond the explicit known horizon,
- unsupported rule indexation,
- Division 296 not separately modelled for an affected balance,
- Age Pension maximum-rate indexation approximation when material,
- MLS/HELP exclusions when relevant,
- PV/simulation mismatch or solver errors.

Use progressive disclosure for detail but never hide a material correctness
warning solely inside developer diagnostics.

---

## 17. Responsive Behaviour

### Desktop

- persistent section navigation
- inputs and results visible simultaneously
- sticky or persistent primary FIRE result
- projection tables may scroll horizontally within their own region

### Tablet

- collapse the dedicated navigation column into a compact section bar
- retain a two-column input/results layout where practical
- results summary should remain visible and occupy roughly 40–45% of the viewport
- detailed results can move below the primary summary

### Mobile

Do not simply stack all inputs followed by all results.

Use:

- compact sticky FIRE summary below the app header
- top-level **Inputs** and **Results** views
- FIRE date/age remains visible while editing inputs
- one active input section at a time
- accessible section selector
- warnings and stale-result status near the sticky summary
- vertically structured projection views rather than forcing the full desktop projection table into the viewport

---

## 18. Visual System

Keep v1 deliberately restrained.

### Typography

Use the existing system font stack if suitable.

If no established application font exists, Inter is acceptable.

Approximate hierarchy:

- application/page title: 24–28 px
- primary FIRE result: 32–40 px
- section heading: 16–18 px
- labels / inputs / body: 14–16 px
- secondary/supporting text: 13–14 px

Avoid marketing-sized headings.

Use tabular numerals for financial and other aligned numeric data where supported, for example:

```css
font-variant-numeric: tabular-nums;
```

Apply this to monetary values, percentages, ages, key dates where alignment benefits scanning, result summaries, and numeric table columns rather than indiscriminately to all prose.

### Spacing

Use a 4 px base scale, primarily:

- 4
- 8
- 12
- 16
- 24
- 32
- 48 px

Most component spacing should fall between 8 and 24 px.

### Corner radii

Approximate starting point:

- controls: 6 px
- larger panels: 8 px

Not every section needs its own rounded container.

### Borders and elevation

Prefer subtle borders over shadows for structural separation.

Use shadows only when there is a clear interaction or layering reason.

### Colour

Start nearly monochrome:

- white or near-white background
- dark charcoal primary text
- muted grey secondary text
- light grey borders
- one restrained accent colour

Use a small explicit set of semantic colour roles:

- **accent** — interactive emphasis and selected states
- **error** — invalid inputs and calculation failures
- **warning** — important modelling limitations or warnings
- **neutral** — normal outcomes and information
- **muted** — secondary information
- **focus** — keyboard focus indication

Do not introduce a generic green "success" treatment simply because a FIRE result exists. A calculated FIRE outcome is primarily information, not a success badge.

A valid **No FIRE date found** result is not automatically an error. Its visual treatment should communicate importance without implying that the calculation failed.

Final colour values should be selected during the visual-foundation stage rather than fixed in this document before visual review. They must remain restrained rather than traffic-light-bright.

### Contrast

Target WCAG 2.2 AA contrast:

- at least **4.5:1** for normal body-sized text
- at least **3:1** for qualifying large text
- at least **3:1** for necessary non-text visual boundaries and states such as focus indicators and control boundaries where those boundaries are required to identify the component

Muted text must still meet the applicable text contrast requirement.

Decorative dividers and non-essential borders do not need to be artificially increased to 3:1 where they are not required to identify a control, state, or meaningful visual information.

---

## 19. Component Architecture

Keep the component system shallow and deliberate.

The following are sensible starting components, not permanent architectural requirements.

### Form primitives

- `FieldRow`
- `MoneyInput`
- `PercentInput`
- `NumberInput`
- `DateInput`
- `SelectField`
- `RadioGroup`
- `Disclosure`
- `InlineError`

### Workspace

- `AppShell`
- `InputNavigation`
- `InputWorkspace`
- `ResultsWorkspace`
- `CalculationStatus`

### Input features

- `HouseholdSection`
- `PeopleSection`
- `PersonFields`
- `InvestmentsSection`
- `ExpensesSection`
- `ExpenseEditor`
- `MortgageSection`
- `AssumptionsSection`

### Results

- `FireOutcome`
- `NoFireOutcome`
- `CapitalRequirementSummary`
- `SuperAccessSummary`
- `EndingBalanceSummary`
- `WarningsList`
- `ProjectionTable`
- `CalculationDetails`

A small calculation hook may coordinate validation, calculation, stale results, and exceptions.

It must call only the engine’s public API and must contain no financial logic.

Component names and exact file boundaries may evolve during implementation.

---

## 20. Frontend Dependencies

Do not introduce a large UI framework for v1.

Prefer:

- React state and memoisation
- native HTML form controls
- native `<details>` where appropriate
- `Intl.NumberFormat`
- `Intl.DateTimeFormat`
- plain CSS using the existing build setup

The two approved Secondary Results graphs — **Retirement assets** and
**Retirement funding** — materially improve comprehension and may justify a
charting dependency.

If a chart library is introduced, prefer a small mature dependency that supports
responsive line charts, accessible interaction, and event markers without
forcing a dashboard visual style. Do not add a broader UI/dashboard framework
solely for charting.

Frontend test dependencies may be added later where they materially improve interaction or accessibility testing.

---

## 21. Accessibility

The UI should support:

- full keyboard navigation
- logical focus order
- visible focus states
- persistent labels
- programmatic label/control association
- error messages associated with the relevant fields
- appropriate semantic HTML
- screen-reader-friendly section navigation
- responsive layouts without loss of critical information
- WCAG 2.2 AA contrast targets defined in the visual system

### Live recalculation and assistive technology

Dynamic recalculation must not cause the entire results workspace to be re-announced by assistive technology on each update.

Use a single concise polite status region, such as `role="status"` or an equivalent `aria-live="polite"` implementation, for meaningful calculation-state or result changes.

Announcements should:

- be concise
- not move keyboard focus
- avoid announcing the entire results panel
- avoid creating a backlog of repetitive messages during rapid editing
- coalesce or suppress low-value intermediate updates where appropriate

Examples of suitable messages include:

- `Calculating…`
- `Results updated.`
- `Results updated. FIRE date is March 2040.`

The exact content should reflect the importance of the change without becoming noisy during normal modelling.

Accessibility should be checked as each UI layer is implemented rather than added at the end.

---

## 22. Open Design Decisions

The following should remain explicit design decisions rather than being left for implementation code to decide implicitly:

- exact realistic example values used for the initial state
- exact no-FIRE messaging and which diagnostic should lead that state
- exact explanation and visual treatment of negative post-super funding gaps
- whether detailed projections ultimately use a table, chart, or both
- final ordering and default visibility of advanced assumptions
- exact mobile switching interaction between Inputs and Results
- exact empty/default structure of the expense list

These decisions should be resolved as the relevant screen is designed.

---

## 23. Local Persistence and Data Privacy

Persist calculator input drafts automatically and locally so users do not lose
their work when they refresh or return to the application on the same browser
profile.

For v1, use browser-local `localStorage` and clearly disclose that the scenario
is saved on the device.

Do not send calculator input data to a server merely to implement persistence.

### Persist

Persist user-editable calculator draft state required to restore the scenario,
including UI-only state that materially changes interpretation, such as expense
frequency.

Do not persist transient calculation status, worker state, stale flags, or
derived chart data where it can be recalculated.

The as-of date remains session-derived from the user's current local calendar
date rather than being restored as an old saved date.

### Versioning and hydration

Persist a schema/version identifier with the saved draft.

On load:

1. read the saved schema version;
2. migrate safely where an explicit migration exists;
3. otherwise fall back safely rather than feeding incompatible stale data into
   the engine;
4. hydrate/validate through the normal draft-to-domain boundary;
5. if the hydrated draft is domain-invalid, keep that draft visible and enter
   the normal invalid/stale result state;
6. never calculate example/fallback inputs while leaving different invalid
   hydrated values visible and labelling the fallback result **Model current**.

A safe full fallback is allowed only when both the visible draft and calculation
state fall back together.

### User communication and reset

Communicate succinctly that the scenario is:

**Saved on this device**

Provide an explicit **Reset / Clear saved data** action.

A destructive reset should require clear user intent and restore the current
default/example state.

### Security posture

Local persistence preserves the no-server-storage architecture but is not a
secure vault.

Browser-local data may be accessible to JavaScript running on the same origin
and to another person using the same browser profile.

Therefore:

- do not add third-party analytics/scripts that can access calculator state;
- maintain a restrictive Content Security Policy where practical;
- minimise runtime dependencies;
- do not log calculator input values unnecessarily;
- do not transmit persisted financial inputs to telemetry;
- avoid claiming local data is encrypted or inaccessible to other users of the
  device.

Do not add client-side encryption without a meaningful user-held secret merely
to create the appearance of stronger security.

---

## 24. Implementation Sequence

Implementation should proceed in small, visually reviewable stages.

### Stage 1 — Visual foundation

Implement only:

- application shell
- desktop split workspace
- typography
- base colour, spacing, borders, and focus states
- Household as one representative input section
- real primary FIRE age/date output using a fixed valid input state

The purpose of this stage is to establish and review the visual language before building the full calculator.

### Stage 2 — Input foundations

- money, percentage, date, select, radio, and number primitives
- UI draft-to-domain conversion
- structured inline validation

### Stage 3 — Core input sections

- People
- Investments
- Expenses
- Mortgage
- Assumptions
- progressive disclosure
- keyboard and screen-reader review

### Stage 4 — Live calculation lifecycle

- connect `validateInputs`
- connect `calculateFirePlan`
- handle incomplete inputs
- handle invalid inputs
- handle stale results
- handle valid results
- handle no-FIRE state
- handle model errors
- render material model/rule warnings
- ensure **Model current** always corresponds to the visible valid inputs
- verify deterministic recalculation and hydration behaviour

### Stage 5 — Secondary results

- capital decomposition
- super access
- mortgage and ring-fenced cash
- ending balances
- additional-work comparison

### Stage 6 — Detailed results

- projections
- assumptions and rule summaries
- detailed warning/provenance expansion
- validation diagnostics
- browser-print review

### Stage 7 — Responsive refinement

- tablet section navigation
- mobile Inputs / Results views
- sticky compact FIRE summary

### Stage 8 — Frontend testing and accessibility

- parsing and formatting tests
- validation mapping tests
- live recalculation interaction tests
- invalid persisted-draft hydration regression
- latest-result-wins rapid-edit regression
- warning/provenance rendering
- Results semantic ordering
- retirement-chart tooltip semantics
- both mortgage strategies with current offset/Emergency fund
- browser-print smoke test
- keyboard navigation
- focus order
- labels
- error association
- responsive checks at supported desktop/tablet widths

---

## 25. Implementation Guardrails

When implementing the UI:

- read this document before making design decisions
- read `MODEL.md` before mapping inputs or outputs
- do not modify calculation logic as part of UI work
- do not invent financial fields or outputs
- do not split Annual tax deductions into multiple user inputs in v1
- do not expose the national wage-growth proxy as a routine input
- do not state or imply ASIC approval/compliance
- render material engine warnings rather than leaving them only in diagnostics
- keep engine terminology where it is meaningful to users
- do not allow implementation convenience to override the results-first UX hierarchy
- prefer simple explicit components over premature abstraction
- review each stage visually before expanding the component system
