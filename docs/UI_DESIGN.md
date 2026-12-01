# UI Design

**Status:** Authoritative product and UX specification. Changes are recorded in [§26 Change log](#26-change-log).

**Purpose.** This file defines the screens, interaction, wording, persistence and in-browser privacy of the product and its calculators, FIRE Planner and Debt Recycling. §1 sets out its role.

**Covers.** The product shell; the Debt Recycling calculator UI (§3A); the FIRE inputs and how they map to engine inputs (§4–12); the calculation lifecycle (§13); results, assumptions and warnings (§14–16); responsive behaviour; component architecture and frontend dependencies (§19–20); accessibility; open design decisions (§22); local persistence and data privacy (§23); implementation sequence and guardrails (§24–25).

**Doesn't cover.** Financial logic and calculations (`MODEL.md`, `DEBT_RECYCLING.md`); this file maps drafts to engine inputs and displays engine results. The detailed visual style (`STYLE.md`).

**Precedence.** `MODEL.md` wins, then `DEBT_RECYCLING.md`, then this file, then `STYLE.md`. Where this file disagrees with a model spec it is corrected to match. Section numbers are stable because code and tests cite them; new sections are added at the end.

**Requirement words.** *Must* and *must not* state requirements. *May* marks something permitted but optional. *Can* states what is possible. Quoted user-facing copy keeps its own wording.

**Terms.** Engine and UI terms, with their user-facing names, are defined in the `MODEL.md` §30 Glossary.

**Contents**

- [1. Purpose](#1-purpose)
- [2. Product Principles](#2-product-principles)
- [3. Product Shell and Application Structure](#3-product-shell-and-application-structure)
- [3A. Debt Recycling Calculator](#3a-debt-recycling-calculator)
- [4. Input Information Architecture](#4-input-information-architecture)
- [5. Household](#5-household)
- [6. Income & super](#6-income--super)
- [7. Investments](#7-investments)
- [8. Spending](#8-spending)
- [9. Mortgage](#9-mortgage)
- [10. Returns & horizon](#10-returns--horizon)
- [10A. Your plan](#10a-your-plan)
- [11. Input Design Rules](#11-input-design-rules)
- [12. Initial State](#12-initial-state)
- [13. Calculation Lifecycle](#13-calculation-lifecycle)
- [14. Results Information Architecture](#14-results-information-architecture)
- [14A. Assumptions, warnings and government-rule detail](#14a-assumptions-warnings-and-government-rule-detail)
- [15. Secondary Results](#15-secondary-results)
- [16. Detailed and Diagnostic Results](#16-detailed-and-diagnostic-results)
- [17. Responsive Behaviour](#17-responsive-behaviour)
- [18. Visual System](#18-visual-system)
- [19. Component Architecture](#19-component-architecture)
- [20. Frontend Dependencies](#20-frontend-dependencies)
- [21. Accessibility](#21-accessibility)
- [22. Open Design Decisions](#22-open-design-decisions)
- [23. Local Persistence and Data Privacy](#23-local-persistence-and-data-privacy)
- [24. Implementation Sequence](#24-implementation-sequence)
- [25. Implementation Guardrails](#25-implementation-guardrails)
- [26. Change log](#26-change-log)

---

## 1. Purpose

This document defines the UX, information architecture, interaction model, and visual direction for the product and its calculator UIs, including FIRE Planner and Debt Recycling.

It is the frontend source of truth for product and design decisions.

The financial model and calculation behaviour remain defined by the engine, `MODEL.md`, and calculator-specific model specifications such as `DEBT_RECYCLING.md`. This document must not override or duplicate financial logic.

---

## 2. Product Principles

The application must read as a serious financial modelling tool.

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

The interface must make the FIRE outcome immediately understandable while still allowing users to inspect the assumptions and calculations behind it.

### Sequence-risk principle

Sequence risk is a deterministic stress test, not a forecast, probability, Monte Carlo simulation, safe-withdrawal score or historical backtest.

The selected retirement cash reserve can delay the Estimated retirement date because it is a strategy requirement. The stressed scenario outcomes themselves never move the date.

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

Use:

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

### User-facing copy style

User-facing copy must sound like a well-written financial tool rather than implementation documentation or marketing copy.

Use:

- short declarative sentences,
- familiar household and FIRE terminology,
- labels that describe what to enter or what a result means,
- one concise helper sentence where a good label still leaves ambiguity,
- detail on demand for methodology and government-rule provenance.

Avoid:

- model property names as labels,
- raw warning codes,
- implementation terms,
- slogan-like reversals or formulaic contrast phrasing such as “not X, but Y”,
- “more than X” / “it’s not just X” constructions,
- conversational filler,
- long explanatory paragraphs under routine fields,
- technical precision that belongs in expanded methodology.

When explaining a model limitation or methodology choice, state the relevant fact directly. Use positive definitions rather than corrective phrases such as “This is not your shortfall” when the value can be defined clearly in one sentence.

Sequence-risk copy must avoid probability-like severity language such as **likely**, **unlikely**, **1-in-X**, success percentages or aggregate scenario pass counts.

Public copy must not expose development-stage language. In particular, rendered UI, accessible announcements and public warning detail must not contain:

- `v1` / `V1`,
- “outside v1”,
- “v1 simplification”,
- “current model” where **calculation** or **estimate** is the real user concept,
- raw solver/PV/candidate/repository language,
- raw engine warning messages.

Every warning that can reach the normal UI must have an explicit public-facing title and detail mapping. A code without a mapping falls back to the title **Calculation issue** and a detail beginning **Part of this result could not be calculated reliably.** Diagnostic codes and raw engine messages belong in development/test diagnostics, not ordinary product copy.


### Regulatory and projection posture

Use ASIC RG 276 and the current superannuation-calculator framework as a
consumer-protection/design benchmark, not as a public compliance claim.

The UI must:

- stay numerical and product-neutral,
- present outputs as estimates based on assumptions,
- make material assumptions and limitations easy to find,
- explain today's-dollar presentation,
- surface model/rule warnings,
- avoid implying certainty or product suitability.

Do not remove useful FIRE features merely to imitate a narrower standard
retirement calculator.

The legal position is in `MODEL.md` §2.7, from `docs/LEGAL_SELF_ASSESSMENT.md`.
Debt Recycling is designed to meet ASIC Instrument 2026/41 s8; FIRE does not
claim Instrument 2022/603 but meets its disclosure conditions where it can. The
wording that follows from this is in §3 (Terms of use, Privacy, Support Ocker
Calcs), §3A, §14A (About these estimates) and §23.

Never state or imply ASIC approval, legal compliance or reliance on any relief
instrument, anywhere on the site, in the Terms or in the README. No financial
product, fund, investment platform, lender or adviser is named or linked, other
than government sources and Moneysmart, and there are no ads, affiliate links,
sponsorship, referral fees or commissions. The **Support Ocker Calcs** link to
Ko-fi and the service providers named on the Privacy page (GoatCounter and
Ko-fi) are not financial products and are exempt. No lender or loan product is named,
and nothing suggests applying for, increasing or keeping a loan or split with
any provider. The site never offers tax help.

## 3. Product Shell and Application Structure

The product must support more than one calculator without making each calculator feel like a separate website.

The product identity and calculator identity are separate layers.

### Product identity

Preserve the existing product/site name and brand treatment in this revision. Do not rename or rebrand the product.

The global product identity and the active calculator identity must nevertheless be separate structural layers so another calculator can be added later without redesigning the FIRE workspace.


### Product-level navigation

For the near-term product with one to three calculators, use direct text navigation in the global header:

```text
[Product]     Home     FIRE Planner     About
```

When a second calculator is available:

```text
[Product]     Home     FIRE Planner     Debt Recycling     About
```

Do not show unavailable calculator placeholders.

Calculator destinations are product navigation, not segmented controls. Style them as navigation links/tabs with an active state that is visually distinct from strategy controls such as Off/On.

If the calculator suite later becomes too large for direct navigation, calculator links may collapse into a **Calculators** menu. Do not introduce that indirection before it is needed.

At narrow widths, collapse product navigation into one compact menu. Do not use horizontally scrolling product-level calculator tabs.

Terms of use, Privacy and Changes are not in the product header. They are reached from the site footer.

### Routes

Each view has one path. Every path loads directly, including on reload, from a shared link or from the browser's Back and Forward buttons, and shows its view without passing through Home:

| Path | View | `page` (`MODEL.md` §25.1) | Title | Description |
| --- | --- | --- | --- | --- |
| `/` | Home | `home` | Ocker Calcs \| Australian FIRE and debt recycling calculators | Free Australian calculators for exploring retirement and debt recycling with your own figures. Everything runs in your browser. |
| `/fire` | FIRE Planner | `fire` | FIRE Planner \| Ocker Calcs | Estimate when your household could retire, using Australian tax, super, Age Pension and mortgage rules. Free, and your figures stay on your device. |
| `/debt-recycling` | Debt Recycling | `debt_recycling` | Debt Recycling \| Ocker Calcs | Compare prioritising your offset, investing directly and debt recycling under the same mortgage and investment assumptions. Free, and your figures stay on your device. |
| `/about` | About | `about` | About \| Ocker Calcs | What Ocker Calcs is, how its calculators work and how they have been checked. |
| `/terms` | Terms of use | `terms` | Terms of use \| Ocker Calcs | The terms for using Ocker Calcs, a free website of Australian financial calculators. |
| `/privacy` | Privacy | `privacy` | Privacy \| Ocker Calcs | What Ocker Calcs saves on your device, what its usage counts send, and how to turn them off. |
| `/changes` | Changes | `changes` | Changes \| Ocker Calcs | Each release of Ocker Calcs, its calculator version, and whether it changed any results. |

The title and description are fixed strings (each `\|` in the table is a plain `|` in the title). They never contain an input, a result, a date or anything from the URL. Each route's HTML file carries them in its `<title>`, its `description` meta tag and its Open Graph and Twitter tags (§23, Sharing and hosting), and the app sets `document.title` to the same title when the view changes.

On load, the app reads only `location.pathname`. A path in the table, with or without a trailing slash (`/fire/`), shows that view; any other path shows Home and its page view counts as `home`. The address is then always replaced, with `history.replaceState`, by the view's path from the table, so a trailing slash, an unknown path, and any query string or fragment are dropped without being read, and Back doesn't return to them. Every change of view pushes its path, whether from the navigation, the footer or a link in the content (such as the Terms page's links, the Home and About Privacy links, the Results foot links and the methodology link). A view's path never carries a query string or fragment, and nothing about the calculator's figures is ever put in the address (`MODEL.md` §25).

A test loads each path in the table directly, in development and in the production build, and checks the view shown, the title, and the address; and loads `/unknown`, `/fire/`, `/fire?x=1` and `/?x=1#y` and checks that they show Home, FIRE Planner, FIRE Planner and Home with the addresses `/`, `/fire`, `/fire` and `/`.

### Site footer

Every view, including Home, ends with one site footer (`<footer>`, the page's one `contentinfo` landmark), after the view's content:

```text
Terms · Privacy · Changes · Report a problem
```

**Terms**, **Privacy** and **Changes** go to `/terms`, `/privacy` and `/changes`. **Report a problem** is a plain link to `mailto:ockercalcs@gmail.com?subject=Ocker%20Calcs%20problem%20report`, which opens the visitor's email app with the subject **Ocker Calcs problem report** and no body. The footer has no other wording about what to include (roadmap D28 (5)). Replies cover how the calculators work and problems with them only, never what to do with anyone's money, super, loan or tax (self-assessment requirement 20).

The site footer is separate from each calculator's own footer (**Saved on this device** and the reset action). It is hidden in print (§14A).

### Home / landing page

Home is the primary product landing page and calculator-discovery surface.

Keep it restrained. It must contain:

- the existing product identity;
- a short product purpose statement;
- an **Available calculators** list;
- one entry for each calculator that actually exists;
- a clear open action for each calculator;
- a short local-storage/privacy note where accurate;
- low-prominence access to About and methodology information.

Do not use:

- a marketing hero;
- testimonials;
- feature-grid marketing;
- decorative illustrations;
- unavailable calculator placeholders;
- financial result summaries.

Product purpose copy:

> **Australian calculators for exploring retirement, debt and investment decisions using your own figures.**

For the FIRE calculator entry:

> **FIRE Planner**
>
> Estimate when your household could retire using income, spending, investments, super and mortgage.
>
> **Open FIRE Planner**

For the standalone debt-recycling calculator entry:

> **Debt Recycling**
>
> Compare using cash available in your offset and monthly excess cash for offset, direct investing or debt recycling under the same mortgage and investment assumptions.
>
> **Open Debt Recycling**

### FIRE explanation on Home

The detailed FIRE explanation belongs on Home rather than permanently above the working calculator.

Use:

> **How the FIRE calculation works**
>
> The calculator projects your household month by month using the income, spending, investments, super, mortgage and assumptions you enter. It tracks the period before each person can access super, then continues through retirement to the plan-through age and ending balance you choose.
>
> For each possible retirement month, it runs the retirement plan forward and checks whether accessible investments can cover every required month through the planning horizon, including Australian tax and Age Pension rules where relevant. The result comes from that projection, with no fixed safe-withdrawal-rate or 25× expenses shortcut.
>
> Results are estimates and will change with the assumptions you use.

The body is the `MODEL.md` §26 product explanation; the heading names the FIRE Planner because Home lists more than one calculator.

The FIRE Planner's card on Home links to this section with **How the FIRE calculation works**, the heading it opens (roadmap D33 (14)).

Do not place this multi-paragraph explanation above the active FIRE workspace.

### FIRE Planner working screen

Opening **FIRE Planner** from Home or global navigation opens the calculator directly.

Do not add a separate intermediate FIRE landing page.

The active calculator screen begins with:

```text
FIRE Planner
Estimate when your household could retire.      How the calculation works
```

The one-line description may be omitted if the calculator identity is already obvious at the target viewport.

If the built-in example values are still active, show a compact notice:

> **Example figures are shown. Edit any field to start your plan.** [About the example figures]

**About the example figures** is a link. It opens the **Returns & horizon** section, opens the **About the example figures** disclosure there (§10) and moves focus to its summary.

Do not repeat the detailed FIRE explanation in the workspace.

### Desktop structure

At 1101px and wider (§17), use a three-region FIRE workspace:

```text
┌──────────────┬───────────────────────┬───────────────────────────┐
│ FIRE local   │ Active input section  │ Results                   │
│ navigation   │                       │                           │
│              │ Compact form rows     │ Retirement outcome        │
│ Household    │                       │ Calculation status        │
│ Income &     │                       │ Capital summary           │
│ super        │                       │ Sequence risk              │
│ Investments  │                       │ Assumptions / warnings    │
│ Mortgage     │                       │ Charts and detail         │
│ Spending     │                       │                           │
│ Returns &    │                       │                           │
│ horizon      │                       │                           │
│ Your plan    │                       │                           │
└──────────────┴───────────────────────┴───────────────────────────┘
```

The FIRE-local navigation and form occupy roughly 45% of the available workspace and Results roughly 55%.

The primary retirement result must remain visible while the user edits inputs.

Short input sections may leave blank space beside long Results. Do not fill this space with unnecessary copy or controls.

### Calculator-local navigation

The existing FIRE section navigation is calculator-local navigation.

It must sit visually beneath the global product header and clearly belong to FIRE Planner.

Retain the grouped and numbered structure defined in §4.

Numbers are visually secondary and show a first-use order without turning the calculator into a wizard.

The active local section must use an accessible selected state, such as `aria-current="step"`.

Future calculators use their own local navigation while the global product header remains unchanged.

### Result/status metadata

The calculation date, calculator version and freshness state are result metadata, not global product navigation.

Do not place these in the global product header.

Show them in or immediately above the Results region:

```text
As at 20 Aug 2026 · Calculator version 2026.12.0
● Results up to date
```

**Calculator version** shows the result's `modelVersion` (`MODEL.md` §18.1). Both calculators show it next to the as-of date (Debt Recycling: directly under the Results subtitle), read from the result, never from a UI constant. Before the first result there is no version, as §13 **With no result to show**. The Results foot (§3, Results foot links) carries its helper: **The same inputs give the same results in the same browser, on the same calculator version and as-at date.**

The as-of date is established once from the user's local calendar date when a calculator session begins. It is not a routine editable input.

Use **Results up to date** for a result that corresponds to the current visible valid inputs.

In both calculators the status line sits directly under the **As at** line, as shown above, not beside the Results heading (roadmap M8 item 5).

Never expose **Model current**, including in screen-reader-only announcements.

`Results up to date` describes input/result freshness only. It does not imply that all future government values are officially published.

### Multi-calculator state

Each calculator owns an independent, versioned browser-local draft (§23).

FIRE Planner and Debt Recycling must use separate draft schemas/keys. Navigating between calculators must not reset, overwrite, or reinterpret another calculator's draft.

Returning to FIRE Planner restores its saved draft. It may also restore the last active FIRE section.

Home may show a restrained **Saved on this device** indicator for a calculator. Do not expose financial values or result summaries on Home.

Site navigation must never silently clear calculator data.

### About and methodology

Use **About** for product-level information, in this order:

- what the product is;
- the reliance statement from §14A (About these estimates), with the date read from the engine's exported `RULE_REFRESH.lastConfirmedRefresh` (`MODEL.md` §20), followed by the Moneysmart link;
- privacy/local-processing posture, in one short paragraph, the same as Home's local-data note (**Your calculator figures are processed and saved in this browser. No account is required.**), followed by a link, **Privacy and usage counts**, to the Privacy page (`/privacy`), which holds the usage-counts switch (§23, Usage counts);
- **How the calculators have been checked** (below);
- the **Support Ocker Calcs** panel (below), last.

The earlier About line "Results are estimates and should not be relied on alone for financial-product or tax decisions." is replaced by the reliance statement.

Keep calculator methodology calculator-specific.

#### How the calculators have been checked

A plain summary of `docs/CONFIDENCE.md`. Links to it move to About and put focus on this section, with no URL fragment. It says, in a few short lists:

- which parts are checked against worked examples or formulas from the ATO, Services Australia and the legislation (tax, Medicare, super contributions, Division 293, Age Pension);
- which parts are checked against separately written reference code;
- which parts are checked only for internal consistency: the FIRE search and retirement simulation as a whole, and all of the standalone Debt Recycling calculator;
- when the government values were last checked, from the confidence record's rule checks.

It describes the checks, not their outcome for any household, and uses no wording that implies approval or a guarantee (`MODEL.md` §26). Whenever `docs/CONFIDENCE.md` changes, this copy is updated in the same pull request.

> **Checked against official examples and formulas**
>
> - ATO and legislation examples and formulas for income tax, tax offsets, the standard work deduction and Medicare levy reductions.
> - ATO examples and figures for employer super contributions, contribution limits and contributions tax, plus a worked Division 293 example.
> - Services Australia figures for the Age Pension income and assets tests and deeming, and legislated rounding rules for Age Pension indexation.
> - Official rules for super preservation age and the Division 296 warning threshold.
>
> **Checked against separately written reference code**
>
> - A single mortgage with an offset, and the opening debt recycling split inside FIRE.
> - Super access dates and the funding needed before super is available.
> - Retirement cash flows and withdrawal order in selected cases, including when retirement phase starts, how the cash reserve is held and the effect of future capital gains tax at zero-income tax rates.
> - The order in which FIRE checks possible retirement months.
> - Staggered fixed and Stepped loan split cases in standalone Debt Recycling.
>
> **Checked only for internal consistency**
>
> - The FIRE search and retirement simulation as a whole, and the standalone Debt Recycling calculator as a whole.
> - Retirement allocations between partners with unequal investment shares, and how their individual amounts add up to the household total.
> - Multiple mortgages tracked over many months, the amount needed at retirement under progressive tax, and ongoing debt recycling after the FIRE projection starts.
>
> **Government values last checked**
>
> 25 November 2026
>
> These checks describe how the calculators are tested. They don't confirm the result for any household.

#### Results foot links

The foot of FIRE Results, after the disclosure group (§15 order), shows one low-prominence link: **How the calculators have been checked** (to About). **How this is calculated** was removed in M8 (roadmap D33). The Debt Recycling Results show **How the calculators have been checked** last in **Details**, after **Export**. Export sits inside **Details** in Debt Recycling deliberately, to keep its Results short.

The FIRE Planner's heading has a low-prominence **How the calculation works** link to **How the FIRE calculation works** on Home, sending `methodology` (`MODEL.md` §25.1; roadmap D33 (14)).

Detailed tax, super, Age Pension, projection and rule-source material belongs there or in the existing progressive disclosures, not in the global product header.

### Terms of use page

`/terms`. Plain text from our own code, with the site footer. The date in **Government rules** is read from `RULE_REFRESH.lastConfirmedRefresh` (`MODEL.md` §20). When this text changes, its **Last updated** date changes with it and the Changes page says so. Exact text:

> **Terms of use**
>
> Last updated 30 November 2026.
>
> Ocker Calcs is a free website with two calculators, the FIRE Planner and Debt Recycling. By using it, you agree to these terms.
>
> **Free to use**
>
> Ocker Calcs is free. There are no accounts, ads or paid features. It is provided as is, and it can change or stop at any time.
>
> **Estimates, not advice**
>
> The calculators give estimates based only on the figures and assumptions you enter. Actual results will differ. They're estimates, not personal financial, tax or credit advice. They don't recommend any strategy or financial product, and they don't consider your wider objectives, financial situation or needs.
>
> These calculators aren't intended to be relied on when making a decision about a financial product. Before making a financial decision, consider getting advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent.
>
> The calculators are for Australian residents for tax purposes.
>
> **Government rules**
>
> The tax, super and Age Pension rules are current to {rule refresh date}. Rules change, and a change may not be included straight away. The results show this date, and say so when the rules may be out of date.
>
> **Your figures and decisions**
>
> You're responsible for the figures you enter and for the decisions you make.
>
> **Mistakes and liability**
>
> The calculators are tested, as described in [How the calculators have been checked], but they can still contain mistakes. Corrections that change results are listed on the [Changes] page.
>
> To the extent permitted by law, the person who runs Ocker Calcs isn't liable for any loss or damage arising from your use of the site or its results.
>
> Nothing in these terms excludes, restricts or changes any right you have under the Australian Consumer Law or the ASIC Act that can't lawfully be excluded, restricted or changed.
>
> **Donations**
>
> Donations through Ko-fi are optional gifts. They don't buy advice, support or features, and they aren't tax deductible. Ko-fi's own terms apply on its website.
>
> **Who runs Ocker Calcs**
>
> Ocker Calcs is run by an individual, not a company. Contact: [ockercalcs@gmail.com]. Replies cover how the calculators work and problems with them. They never cover what to do with your money, super, loan or tax.
>
> **Changes to these terms**
>
> These terms can change. The date at the top shows when they last changed.

The two bracketed page names link to About's **How the calculators have been checked** (focus as in §21) and to `/changes`. The address is a plain link to `mailto:ockercalcs@gmail.com`, with no subject. The page never says "no warranties of any kind" or claims to exclude rights that can't be excluded (Australian Consumer Law s29(1)(m); self-assessment requirement 16).

### Privacy page

`/privacy`. Plain text from our own code, with the usage-counts switch (§23, Usage counts) and the site footer. Exact text:

> **Privacy**
>
> Last updated *(the M8b release date, roadmap D33 (22))*.
>
> **Your figures stay on your device**
>
> The calculators run entirely in your browser. The figures you enter and your results are never sent to Ocker Calcs or anyone else, and nobody who runs the site can see them.
>
> **What is saved on this device**
>
> After your first edit, each calculator saves your figures in this browser's local storage, so they're still there next time. The calculator then says **Saved on this device**.
>
> Your saved figures stay until you reset that calculator or clear this site's data in your browser. Each calculator's reset deletes its saved figures.
>
> Saved figures aren't encrypted. Anyone using this browser profile can see them.
>
> If you turn usage counts off, that choice is saved on this device too. It holds no identifier.
>
> No cookies are used.
>
> Files you download from a calculator are made on this device. They contain the figures you entered and aren't sent anywhere.
>
> **Usage counts**
>
> *(The Usage counts note, the **Send usage counts** checkbox and its messages, exactly as in §23, Usage counts.)*
>
> **Donations through Ko-fi**
>
> The **Donate on Ko-fi** link opens Ko-fi, a separate website run by Ko-fi Labs Limited in the United Kingdom. Nothing from the calculators is sent with the link. If you donate, Ko-fi's privacy policy applies. Ko-fi collects your payment details and identifiers, IP address, device data and cookies, including advertising cookies, keeps purchase records for 7 years, and may transfer data outside the UK and EEA. Ko-fi may share your name, email address, the amount and any message you write with the person who runs Ocker Calcs.

Ko-fi is named here only to say whose privacy policy applies; it isn't linked. The page doesn't describe hosting or the feedback inbox (roadmap D32 (3)).

### Changes page

`/changes`. The list of public releases, newest first, starting at the first public release (roadmap D28 (16)). Its entries are a fixed list in our own code, updated in the pull request that makes the release. Each entry shows the following (the values here are an example):

```text
5 December 2026                          (the release date, which the tag name also uses)
Release release-2026-12-05 · Calculator version 2026.12.0
Results changed: No
First public release.
```

- **Release** is the git tag of that merge to `main` (§23, Sharing and hosting).
- **Calculator version** is the `MODEL_VERSION` of that release (`MODEL.md` §18.1), as shown with results.
- **Results changed** is **Yes** when the release can change a result for the same inputs and as-at date, which is exactly when its `MODEL_VERSION` differs from the previous listed release's; otherwise **No**. The first entry shows **No**, because there is no earlier listed release. Its calculator version is the one after the M7b bump (`MODEL.md` §18.1), shown in the example as `2026.12.0`.
- Then one to three short sentences in plain words. When results changed, they say which results and why, for example **Corrected the Age Pension assets test for couples. FIRE Planner results with Age Pension can change.** or **Updated government values to the 1 July 2027 rules. Results in both calculators can change.**

A merge that changes nothing a visitor sees or downloads (documentation only) is tagged but not listed. The page opens with one line: **Each release of Ocker Calcs, newest first. A release that changes results has a new calculator version.**

### Support Ocker Calcs

A small panel, the same in both calculators and on About. It is plain text and one link from our own code: no Ko-fi widget, script, iframe or image, and no change to the Content Security Policy (roadmap D25 as amended, M7 item 12).

**Placement.** FIRE Planner: last in the Results region, after the Results foot links (§15 order). Debt Recycling: last in Results, after **Details**. About: last, after **How the calculators have been checked**. In the calculators it shows only while Results show a result, current or retained, including a **No FIRE date found** result, exactly when **About these estimates** shows (§14A), so it never appears before a result. It is never inside the inputs, never above or between results, and never blocks or delays anything. It is hidden in print.

**Copy:**

> **Help keep Ocker Calcs free**
>
> Ocker Calcs is free for every Australian, with no ads, and your figures never leave your device. If it's been useful, consider supporting it: a gift of $10, $20 or $50 helps keep the tax, super and Age Pension rules up to date and the calculators free for everyone. Donations are optional gifts made through Ko-fi. They aren't tax deductible and don't buy advice, support or features. Thanks for using Ocker Calcs, whether you donate or not.
>
> [Donate on Ko-fi]

The ask is tied to the real work of keeping the rules current, because hosting costs about nothing (roadmap D28 (8), D30); no dollar figure is claimed. The panel's heading is **Help keep Ocker Calcs free**; "Support Ocker Calcs" remains its name in this spec. The copy doesn't say the calculators helped anyone make decisions, because they aren't intended to be relied on for a decision about a financial product (§14A). If a real running cost arises later, a cost claim must state the actual figure.

**Link.** **Donate on Ko-fi** is an `<a>` styled as our own secondary button, with `href="https://ko-fi.com/ockercalcs"`, a fixed address with no query string or fragment, `target="_blank"` and `rel="noopener noreferrer"`, and a visually hidden **(opens in a new tab)**. Nothing from inputs, results or the page goes into the link. It sends no usage count (`MODEL.md` §25.1). The Ko-fi page itself takes one-off donations only, with memberships, shop and commissions off, Contributor status off, no rewards, and its text within this panel's wording rules (self-assessment requirements 18 and 19).

Ko-fi fees confirmed: 30 November 2026, 0% Ko-fi fee on one-off donations (Contributor status off; memberships, shop and commissions off), confirmed by the person who runs the site in their Ko-fi dashboard. Stripe's card processing fee still applies to each donation.

**Wording rules.** The panel leads with what the visitor got, makes one specific ask with the $10, $20 and $50 anchors, and has one action. It uses no "you should", guilt, pressure, countdown or progress bar, and nothing links a donation to any result or input.

**Tests.** The panel appears in the three places above and nowhere else, not before a result; the link's `href` is exactly `https://ko-fi.com/ockercalcs` with `target="_blank"` and `rel="noopener noreferrer"`; nothing is requested from `ko-fi.com` while either calculator loads and calculates; and the `MODEL.md` §25 network test passes unchanged.

## 3A. Debt Recycling Calculator

The standalone Debt Recycling calculator is a separate calculator workspace under the same product shell.

Route:

```text
/debt-recycling
```

It must use the existing brand, visual system, form primitives, calculation-state conventions and local-only privacy posture.

Do not make it look like a separate microsite or generic dashboard.

### Calculator purpose

Use one concise introduction:

> **Debt Recycling**
>
> Compare prioritising your offset, investing directly, and debt recycling using cash available now and each month.

Do not repeat the comparison date or methodology here.

If the page opens with prefilled defaults, identify them unobtrusively as **Example figures**, followed by a link, **About the example figures**, which opens the **Investment assumptions** disclosure and the **About the example figures** disclosure inside it and moves focus to its summary.

Do not use recommendation language such as **Recommended strategy**, **Best strategy for you**, or **You should debt recycle**.

### Workspace structure

Do not show redundant eyebrow labels such as **SCENARIO INPUTS** or **SCENARIO COMPARISON** above already-clear headings.

Structure:

```text
Debt Recycling

Inputs and strategy settings

Results
  Prioritise offset
  Invest directly
  Debt recycle
  Highest estimate sentence
  Compared at
  Projected after-tax wealth over time
  About these estimates
  Details ▸
    Outcome
    Tax effects
    Compare loan split strategies ▸
    Year by year ▸
    Government values used ▸
    Assumptions and limitations
    Export
  Support Ocker Calcs
```

On wide desktop, inputs and Results sit side by side. At narrower widths, stack inputs above Results.

### Strategy names

Use:

```text
Prioritise offset
Invest directly
Debt recycle
```

Use **Debt recycling** for the calculator/concept and **offset account** for the actual account.

Use **Projected after-tax wealth** for the main metric when a full label is needed.

### Inputs

The standalone calculator opens with a prefilled example scenario, following the §12 rules for example data. Its values, including the example ownership and loan-split choices, are demonstration inputs set in code; this section doesn't fix them. Field bounds are in `DEBT_RECYCLING.md` §27.

#### Household

Support:

```text
Single
Couple
```

For a single household show **Your annual taxable income**.

For a couple also show **Partner annual taxable income**.

Helper:

**Excludes income from the investments modelled here.**

#### Mortgage and cash available now

Show:

- **Current home loan balance**
- **Annual mortgage interest rate**
- **Required monthly mortgage repayment**
- **Offset cash available to allocate**
- **Monthly excess cash**

Helper for **Offset cash available to allocate**:

**Cash in your offset that you are willing to use in this comparison. Exclude cash you want to keep aside.**

Helper for **Monthly excess cash**:

**What you can consistently allocate each month after normal spending and your required mortgage repayment.**

Interest-rate sensitivity: when the user changes only **Annual mortgage interest rate**, **Required monthly mortgage repayment** updates so the scheduled payoff month stays the same, and **Monthly excess cash** does not change. Editing **Current home loan balance** or **Required monthly mortgage repayment** sets a new term anchor. `DEBT_RECYCLING.md` §5.1 defines the anchor, its formulas and the shared helpers the page must call; React does no mortgage algebra.

Show concise helper copy with the repayment field:

**Changing the interest rate updates this repayment to keep the scheduled loan end month the same. Editing the repayment sets a new end month.**

Do not ask for original/remaining loan term, loan end date, interest-only status, physical lender account IDs, current deductible debt or a separate emergency-fund amount in this standalone tool.

#### Investment assumptions

Show these inside a disclosure that starts closed, in FIRE's order and with FIRE's labels and helpers (§10; roadmap D33 (21)), except that the single return is labelled **Investment return**, because Debt Recycling has no super (the user's call, 1 December 2026):

**Returns are entered after investment fees and before investment tax.**

- **Inflation**
  - Helper: **Expected average annual increase in prices and living costs.**
- **Investment return**
  - Helper: **Expected annual return before personal investment tax and inflation.**
- **Income share of investment return**
  - Helper: **Share of the return paid as income; the remainder is capital growth.**
- **Franking credits relative to distributions**
  - Helper: **Estimated franking credits as a percentage of cash investment income.**

The interest rate field (Mortgage) shows two decimal places when not focused, as in FIRE (§11).

After these fields, a collapsed **About the example figures** disclosure, always present (self-assessment requirement 5; ASIC Instrument 2026/41 s8(1)(d)). It sends no usage count. The date is read from `RULE_REFRESH.lastConfirmedRefresh` (`MODEL.md` §20), so it shows before the first result too. Exact text:

> - **Inflation 2.5%** is the middle of the Reserve Bank of Australia's 2–3% inflation target. It is also the default inflation rate ASIC sets for financial calculators.
> - **Investment return of 8.0% a year** is based on index returns over the 30 years to 30 June 2026: Australian shares 9.0% a year and international shares 8.6%, before fees, while inflation averaged 2.7%. A mix of 40% Australian and 60% international shares, rebalanced each year, returned about 6.1% a year above inflation. Adding the 2.5% Inflation assumption and allowing 0.3% a year for fees gives about 8.4%, rounded down to the nearest 0.5%. Past returns aren't a forecast. **35%** paid as income and franking credits of **17%** of income are estimates for the same mix. They don't describe any particular fund or product.
> - **Interest rate 6.20%** is the Reserve Bank's average variable rate on owner-occupier home loans for September 2026 (RBA Table F6, published 6 November 2026). Your own rate may differ; replace it with your own. The repayment is an example.
> - Tax rates and the Medicare levy come from the official sources listed under **Government values used**, current to {rule refresh date}.
> - The incomes, loan balance, offset cash and monthly excess cash are made up to show how the calculator works. Replace them with your own figures.
>
> Every example figure can be changed.

The return, income share and franking defaults, and the index figures in the text, come from the return assumptions rule file (`src/rules/returnAssumptions`, `MODEL.md` §6; roadmap D33 (7)), and a test fails if they differ from this text.

The bold values are the defaults in `src/features/debt-recycling/debtRecyclingDraft.ts` (`defaultDebtRecyclingDraft`). A test fails if a default changes without this text.

### Ownership

For couples show:

#### Owner of direct investments

```text
You
Partner
Joint 50/50
```

Keep helper concise:

**Used for direct and other non-borrowed investments.**

This includes Invest directly, excess cash invested under Prioritise offset, and later non-borrowed investments.

#### Owner of debt-recycled investments

```text
You
Partner
Joint 50/50
```

Helper:

**Used for investments bought with recycled borrowing and their deductible-interest tax effect.**

For singles, ownership is implicitly 100% You and selectors are hidden.

### Loan split strategy

This input must make clear that the amounts refer to **investment-purpose loan split sizes**, not investment parcel sizes or arbitrary transaction amounts.

Use heading:

> **Loan split strategy**

Use user-facing choices:

```text
$25k splits
$50k splits
$100k splits
$200k splits
Stepped
```

Do not show `fixed` or `Ladder` in the user-facing UI.

For a fixed option, context-sensitive helper text must be consistent with:

> **Each time enough cash is available, $25,000 of home-loan debt is converted into a separate investment-purpose loan split.**

Substitute the selected amount.

For **Stepped**:

> **Uses one planned loan split at each standard size: $25k, $50k, $100k, $200k, $400k and so on, plus a final remainder if needed. As you save each additional $25k, eligible lower-rung investments can be consolidated to recycle the next larger split.**

The final remainder is an edge-case cleanup split used to make the planned loan structure equal the actual loan balance without duplicate standard split sizes or artificial `$1` debt. It can require more than `$25k` of fresh cash at the end of the strategy.

There is no reset after `$200k`.

If more detailed Stepped sale behaviour is explained, keep it inside **Details → Assumptions and limitations**, not beside the input.

### Calculation lifecycle

Use the same current/debouncing/calculating/stale/invalid/error lifecycle as FIRE Planner.

The calculation runs in a Web Worker, including the first calculation on load, as in §13. Before the first result the panel shows the §13 no-result states, so the untouched example shows **Calculating results** briefly and then its result (decided 26 November 2026). Do not show **Showing the previous valid result while inputs update** merely because the component mounted or before any result exists.

Normal recalculation starts after a genuine input change or other real recalculation trigger.

The standalone UI does not show Breakeven investment return.

### Results

Under **Results**, one concise subtitle establishes the measure and defines today's dollars (self-assessment requirement 6; Instrument 2026/41 s8(1)(e)(iv)):

> **Projected after-tax wealth in today's dollars. Today's dollars are future amounts converted back to today's value using your Inflation assumption.**

Do not render any heading, region or summary block outside the cards that names the highest strategy (such as **Highest estimate**, **Highest projected outcome** or a best-strategy summary); the badge on the card and the caveat sentence are the only places it appears. A test checks that no heading or landmark region named **Highest projected outcome** or **Highest estimate** exists in Results.

Show the three scenario cards immediately in this fixed order:

```text
Prioritise offset
Invest directly
Debt recycle
```

Never dynamically reorder them.

Mark the highest of these three currently displayed scenarios with a **Highest estimate** badge on that card (`DEBT_RECYCLING.md` §18; roadmap D29 B).

Do not use hidden ownership or loan-split configurations to determine this badge.

If scenarios tie within the existing tolerance, every tied card shows the badge.

Accent styling (roadmap D32 (1)): the marked card has a `--brand-orange-hover` border and a 3px inset top bar in the same colour; the other cards keep the neutral border. Tied cards all get the accent. The badge is the existing neutral pill (subtle surface, navy text) and its words are the non-colour cue. Nothing else on the card changes. The badge and the caveat below never use "best", "winner", "recommended" or "optimal" (`MODEL.md` §26).

Directly after the three cards, before **Compared at**, one sentence in normal body text, shown whenever the cards are:

> **Which strategy has the highest estimate depends on the assumptions entered, especially the investment return and interest rate. It isn't a recommendation of a strategy or financial product.**

#### Prioritise offset card

Prioritise:

- strategy name;
- projected after-tax wealth;
- difference from Prioritise offset is omitted because it is the baseline; and
- where ownership is relevant, use:

```text
Excess investments owner    Joint 50/50
```

Do not show **Direct owner** on this card.

#### Invest directly card

Use concise configuration wording such as:

```text
Owner                       Joint 50/50
```

#### Debt recycle card

Do not compress the configuration into one dense sentence.

Use a vertically aligned label/value layout with three rows:

```text
Loan split strategy         $25k splits
Direct investments          Joint 50/50
Debt-recycled investments   Joint 50/50
```

For Stepped:

```text
Loan split strategy         Stepped
```

Keep these rows visually subordinate to the projected wealth amount.

For Invest directly and Debt recycle, show a signed difference versus **Prioritise offset** where useful.

Do not use **matched Offset**, **matched direct investing**, `DR ownership`, `NDD`, or `DD` in primary Results.

### Compared at

Place immediately after the **Highest estimate** sentence:

```text
Compared at
August 2056
```

One concise helper explains that all three strategies use the same comparison date: the first 12-month anniversary on or after the baseline scheduled mortgage payoff month. This avoids a partial final year in the annual chart.

Do not repeat the explanation elsewhere.

### Projected after-tax wealth over time

Place immediately after **Compared at**.

Show exactly:

```text
Prioritise offset
Invest directly
Debt recycle
```

using the selected Debt recycle configuration.

Title:

> **Projected after-tax wealth over time**

Because Results already establishes today's-dollar treatment, chart helper copy focuses only on the non-obvious interpretation:

> **Home value is excluded, so wealth may start below zero while mortgage debt remains.**

Do not repeat full ownership/configuration around the chart.

Retain exact-value inspection, mobile usability, accessible chart naming/description and non-colour line differentiation. The inspection slider follows the FIRE graphs' rules (§15): `aria-valuetext` is the same date text the readout shows (such as **1 Mar 2040**), and the readout is live only while the slider has keyboard focus.

Plot the annual series at 12-month anniversaries from the model start through the common comparison date. Do not append a shorter partial-year terminal interval. The final chart point must reconcile to each terminal scenario result.

### About these estimates

Place immediately after the chart, before **Details** (roadmap D33 (17)). The block defined in §14A (About these estimates), with the Debt Recycling limits line. It is not inside **Details**.

### Details disclosure

Use one collapsed **Details** disclosure after **About these estimates**.

It must look unmistakably interactive rather than like an ordinary section heading.

Use a full-width clickable summary row with:

- the native disclosure marker before the label, the same as the FIRE Results disclosures (§11, Disclosure marker) (roadmap D33 (16)), also used by the nested **Compare loan split strategies**, **Year by year** and **Government values used**;
- clear hover/focus treatment; and
- suitable top/bottom boundary or equivalent visual affordance.

Do not create a separate **Selected setup** group. The controls and Debt recycle card already show those settings.

#### Outcome

Show only useful selected Debt recycle outcome information.

Rows:

- **Projected investment balance**
  - helper/secondary text: **Gross before estimated CGT**
- **Home-loan debt recycled**
- **Loan splits required**

Do not repeat the comparison date here unless a later UX need clearly requires it.

Do not show **Mortgage balance at comparison: $0** when zero is structurally implied because the baseline scheduled mortgage payoff occurs on or before the comparison date.

**Loan splits required** means the number of modelled purpose-specific loan splits implied by the selected strategy for the opening home-loan balance.

Provide concise explanatory text where appropriate:

> **A modelled loan-structure count only. Actual lender limits, minimum split sizes, fees and account administration vary.**

This split-count result is important and must not be replaced with a generic recycling-event count.

#### Tax effects

Use:

- **Total deductible interest**
- **Total estimated tax benefit**
- **Estimated CGT on investments still held**

Use `Total` where the amount is cumulative across the full projection.

Do not use a large warning-style CGT callout.

Immediately under the estimated CGT row, use muted helper text consistent with:

> **Assumes these investments are eventually sold after employment income has ceased. This is an estimated liability, not tax already paid.**

The distinct tax treatment of an actual Stepped sale may be explained in Assumptions and limitations instead of repeating it here.

#### Compare loan split strategies

Do not show the previous broad **Explore alternatives** dashboard or ownership-sensitivity matrices in the normal standalone Results UI.

Users can change ownership controls directly and observe the selected result.

Instead provide one secondary nested disclosure:

> **Compare loan split strategies**

Its purpose is to make the practical trade-off clear:

> **Smaller fixed splits can recycle cash sooner but may require many lender splits. Stepped uses one split at each standard rung and normally progresses with each additional $25k of fresh cash.**

Compare exactly:

```text
$25k splits
$50k splits
$100k splits
$200k splits
Stepped
```

For each show:

- **Projected after-tax wealth**
- **Loan splits required**

Mark the currently selected strategy clearly.

Do not mark the highest projected wealth in this comparison (self-assessment requirement 8). Only the selected strategy is marked.

Do not show generic recycling-event counts or `from best` sublines unless a later user test demonstrates they materially improve comprehension.

#### Assumptions and limitations

Keep this materially shorter than the previous methodology dump. The **All assumptions and limits** link in **About these estimates** (§14A) opens **Details** and moves focus to this heading.

A concise set must cover:

- all three strategies start with the same allocatable cash and monthly excess cash and use the same comparison date;
- returns are deterministic assumptions, home value is excluded, and lender split fees/brokerage/admin effort are not modelled;
- Debt recycling assumes separate investment-purpose loan splits and does not determine whether interest on the user's actual loan is legally deductible;
- fixed strategies partition the loan into repeated equal-sized splits; Stepped uses at most one `$25k`, `$50k`, `$100k`, `$200k`, `$400k`, etc. split plus a final remainder where needed;
- normal Stepped progression uses another `$25k` of fresh cash plus eligible lower-rung sale proceeds to carry into the next higher planned split; if required holdings are not more than 12 months old or funding is insufficient, cash waits rather than creating a duplicate split;
- ordinary investment income and deductible-interest effects use the entered annual taxable income and progressive tax rules, so a growing portfolio can move an owner through supported tax thresholds; fund tax composition is still simplified to the entered income share and franking assumption rather than separate FITO, distributed fund gains or AMIT adjustments;
- projected CGT on investments still held assumes eventual sale after employment income has ceased, while an actual Stepped sale during the projection uses the entered taxable income for that owner; and
- loan splits required is a structural model indicator, not a guarantee of lender product limits, minimum split sizes or account administration.

It ends with the fixed assumptions, with their values (self-assessment requirement 4; `DEBT_RECYCLING.md` §21.3), under the line **These assumptions are fixed and can't be changed in the calculator:**

- **Estimated CGT** on investments still held assumes they are sold after employment income has stopped.
- **Loan split sizes** are $25k, $50k, $100k and $200k for the fixed strategies, and $25k, $50k, $100k, $200k, $400k and so on for Stepped.
- **Loan splits** all have the same interest rate and the same maturity date.
- **Fees:** no lender, split, brokerage, refinance or account fees.
- **Borrowing:** no borrowing other than the recycled home loan.
- **Taxable income:** each person's entered taxable income is the same every year, and all of it is treated as labour income for the Working Australians Tax Offset (WATO).
- **Returns and interest:** the same investment return, income share, franking and interest rate every month.
- **Compared at:** the first 12-month anniversary on or after the scheduled mortgage payoff.

Do not repeat the exact target sequence in multiple places if it is already clear from the input/strategy comparison.

#### Year by year

A collapsed **Year by year** disclosure inside **Details** (`yearly_breakdown`, `MODEL.md` §25.1). It shows one table for each strategy shown (Prioritise offset, Invest directly and the selected Debt recycle), from `buildDebtRecyclingYears` in today's dollars (`DEBT_RECYCLING.md` §21.3). Each row is a 12-month period, labelled by its last month, the month before `periodEnd` (`DEBT_RECYCLING.md` §21.3), as **Year to March 2028**. Columns, in order: **Opening wealth**, **Cash put in**, **Investment return before tax**, **Investment income tax**, **Interest tax benefit**, **Interest charged**, **CGT on sales**, **Change in estimated CGT on investments still held**, **Inflation adjustment**, **Closing wealth**, then the closing balances **Cash in offset** (Debt recycle: **Recycling cash**), **Investments**, **Estimated CGT on investments still held**, **Mortgage** (`closing.privateDebt`; Debt recycle: **Private debt** and **Deductible debt**). Flows are signed by their effect on wealth (`DEBT_RECYCLING.md` §24), and decreases show with a minus sign; **Investment income tax** is after franking credits and shows as an increase when franking exceeds the tax. A column that is zero in every row is left out. Amounts are whole dollars. Helper: **Each row adds up: opening wealth plus the flows equals closing wealth. Cash put in is the scheduled mortgage repayments plus monthly excess cash. Inflation adjustment shows the effect of valuing each month in today's dollars. Home value is excluded.**

#### Government values used

The same layout as FIRE (§14A), for tax and Medicare, from the result's `ruleSetSummary`.

#### Export

The same controls and enabled state as FIRE (§16 **Export**): **Download yearly breakdown (CSV)** and **Download scenario summary**, with the line **These files contain the figures you entered, including taxable income. They're created on this device and aren't sent anywhere.** The CSV has one row per period per strategy, in future dollars, in the FIRE CSV's format (§16), with columns **Strategy**, **Period start**, **Period end** (`YYYY-MM-DD`), the table's columns in the order above (without **Inflation adjustment**), then **Investment purchases**, **Deductible interest**, **Franking credits** and **Today's-dollar factor at period end**. Rows are grouped by strategy in card order, then by period. The one header row holds both sets of balance columns (**Cash in offset** and **Mortgage**, then **Recycling cash**, **Private debt** and **Deductible debt**), and a cell is left blank where its column doesn't apply to the row's strategy. **Strategy** is the card name, with the loan-split name for Debt recycle (**Debt recycle ($25k splits)**). The factor converts the closing balances only, because each month's flow converts at its own month (`DEBT_RECYCLING.md` §21.3). File names: `ocker-calcs-debt-recycling-yearly-<asOf>-v<version>.csv` and `ocker-calcs-debt-recycling-summary-<asOf>-v<version>.json`.

### Breakeven

Do not show **Breakeven investment return** anywhere in the standalone Debt Recycling UI.

The breakeven solver stays in the engine (`DEBT_RECYCLING.md` §20).

### Repetition and copy discipline

Review the final page against these rules:

- no separate Highest estimate summary, and the caveat sentence appears once, after the cards;
- no redundant scenario eyebrow labels;
- today's-dollar treatment established once near Results;
- comparison timing explained once beside Compared at;
- Debt recycle configuration shown as aligned rows, not a dense sentence;
- Prioritise offset uses **Excess investments owner** where ownership is shown;
- loan-split terminology is explicit whenever split-size options/results are shown, and Stepped copy makes clear there is only one split at each standard rung;
- no user-facing `fixed`/`Ladder` terminology;
- no generic recycling-event count in the main UI;
- no duplicated Selected setup section;
- CGT explanation remains low prominence;
- secondary loan-split comparison remains collapsed until requested.

### Validation

Use the engine/domain validation boundary. At minimum handle invalid loan balance, repayment, interest rate, allocatable offset cash, monthly excess cash, taxable income, investment assumptions, and non-amortising repayments.

Do not expose raw internal validation codes.

### Local persistence

Debt Recycling has its own versioned browser-local draft, separate from FIRE Planner (§23). Financial values are never stored server-side or in the URL.

### Responsive behaviour

Use the shared breakpoints and visual language.

At wide desktop, inputs and Results remain visible together. At compact desktop/tablet, stack rather than squeeze. At narrow mobile widths use one vertical flow with no document-level horizontal overflow. The **Year by year** tables scroll sideways inside their own region, as in §17.

The standalone Debt Recycling calculator does not require a calculator-local horizontal section navigator.

### Accessibility

Apply the existing accessibility rules (§21). Ownership and DR approach choices require proper grouped semantics, with each group's helper tied to its fieldset by `aria-describedby`; result meaning must not depend only on colour; methodology/detail must be keyboard accessible; recalculation uses one concise polite status region. The **Compare loan split strategies** table has a caption, column headers with `scope`, and, because it may scroll sideways on narrow layouts, a focusable region named by its caption (§17). In print, an expanded **Year by year** follows the **Projection by year** print rules (§14A).

### No FIRE integration in the standalone UI

The standalone Debt Recycling page remains independent of FIRE Planner. Do not alter FIRE inputs merely to support this page. FIRE debt-recycling integration is a separate implementation stage.

## 4. Input Information Architecture

Use persistent section navigation with the following user-facing structure:

```text
Your situation
1. Household
2. Income & super
3. Investments
4. Mortgage
5. Spending

Future assumptions
6. Returns & horizon

Your plan
7. Your plan
```

The grouping labels may be visually subtle; the seven sections remain the primary navigation targets.

The sections serve different purposes:

- **Your situation** records the household's current position and known obligations.
- **Future assumptions** contains uncertain future rates and the plan horizon.
- **Your plan** contains deliberate strategy choices that users change repeatedly to compare outcomes.

Technical engine fields must not be exposed unless users need to edit them.

Derived values must be displayed as context rather than editable inputs.

A control must stay beside the field it modifies when it is contextual rather than a strategy. Expense frequency is one example. Do not create controls for behaviour the calculator can derive or applies automatically.

Do not centralise switches merely because they are switches.

## 5. Household

### Frequently used

- Relationship status
- **Your home**: **Renting**, **Own with a mortgage** or **Own outright**

**Your home** maps to the engine as:

```text
Renting               -> homeownership = 'nonHomeowner', no mortgage
Own with a mortgage   -> homeownership = 'homeowner', the Mortgage section's loan
Own outright          -> homeownership = 'homeowner', no mortgage
```

Choosing **Own with a mortgage** when the draft holds no mortgage creates a blank mortgage (decided 26 November 2026): the ID and name as in the example scenario; every number field blank (balance, repayment, interest rate, annual fees, Cash currently in offset, Emergency cash, Current deductible debt and Current debt-recycled investments); Prioritise offset and Debt recycling Off; the debt-recycling owner **You**; and **At retirement** as in the example scenario. The draft is then invalid until the required mortgage fields are filled.

"No mortgage" means an empty `debts` list (`MODEL.md` §5.1). Switching away from **Own with a mortgage** keeps the mortgage fields in the draft, excluded from calculation, so switching back restores them.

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

## 6. Income & super

Render once or twice based on relationship status, using **You** and **Partner**.

### Frequently used

- **Date of birth**
- **Current super balance**
  - Helper: **Your current total balance across this person's super accounts.**
- **Salary before tax, excluding super**
  - Helper: **Gross annual salary before tax, excluding employer super.**
- **Expected annual bonus before tax**
  - Helper: **Enter 0 if you do not expect a regular bonus.**
- **Does your employer pay super on bonuses?**
  - Helper: **Include the entered bonus when calculating employer super. The maximum contribution base still applies.**

`bonusQualifiesForSuper` is a supported **per-person public input** and must remain person-specific in the UI, draft state, persistence and draft-to-domain mapping.

When Off, the entered bonus remains employment income but is excluded from employer-super qualifying earnings. When On, the entered bonus is included in qualifying earnings subject to the maximum contribution base defined by `MODEL.md`.

Do not infer this setting from salary, bonus amount or the maximum contribution base. A high-income scenario can legitimately produce the same employer SG with the control Off or On because the maximum contribution base is already binding.

Extra voluntary concessional contributions are a strategy choice and belong in **Your plan**, not this section.

### Advanced

- **Expected tax deductions per year**
  - Helper: **Expected total deductions for the year. The statutory minimum is applied where eligible.**
- **Employer super rate, if different**
  - Helper: **Leave blank to use the legislated super guarantee rate.**
- **Pay growth above inflation**
  - Helper: **Use 0% if you expect pay to broadly keep pace with inflation.**

Division 293 payment source is a strategy choice and belongs in **Your plan**, shown only when relevant.

### Pay growth context

**Pay growth above inflation** represents annual salary growth above the calculator's Inflation assumption.

For user-facing explanation and projected nominal salary growth, use the model's deliberately simplified additive relationship:

**nominal salary growth = inflation + pay growth above inflation**

Do not require the user to understand the term “nominal” to operate the field.

Show concise read-only context derived from the same current Inflation assumption used by the calculator.

When the pay-growth field is blank or zero, for example:

**Inflation 2.5% + pay growth 0.0% → total pay growth 2.5%**

When a value is entered, for example:

**Inflation 2.5% + pay growth 1.0% → total pay growth 3.5%**

The percentages above are examples only. The displayed Inflation value and derived total pay growth must come from the calculator's current shared assumption state.

When Inflation changes in **Returns & horizon**, this context must update automatically.

If the Inflation draft is temporarily invalid, do not present a derived total pay-growth figure based on that invalid draft.

### Employer super rate

Employer super rate is an optional override. Blank means use the model SG rate.

Where helpful, supporting context may show the applicable legislated rate, but it must come from the engine/rule API rather than duplicated UI constants.

### Tax deductions

Keep one deductions field. Do not split work-related and other deductions in v1.

The primary helper stays concise:

**Expected total deductions for the year. The statutory minimum is applied where eligible.**

Provide the fuller rule detail through accessible help or methodology:

**Enter your expected total deductible expenses. From 2026–27 the calculation applies the available minimum work deduction where eligible. If your expected total is higher, enter that total.**

The amount of the minimum deduction comes from the rule files (`MODEL.md` §7.1, §27) and is not written into this copy.

The UI does not ask users to classify deductions for WATO. The engine uses the same effective deduction as a deliberate v1 approximation.

When FIRE Debt recycling is enabled, add concise contextual help:

**Do not include mortgage interest here when the calculator is modelling that debt-recycling deduction separately.**

Do not add:

- a work-related deductions field,
- an other-deductions field,
- a standard-deduction toggle,
- a WATO input,
- a deduction-classification migration prompt.

## 7. Investments

### Frequently used

- **Investments outside super**
  - Helper: **Current investable assets outside super, excluding offset cash and your Emergency cash kept aside.** Without **Own with a mortgage**, the helper ends after **super** (decided 26 November 2026).

For couples also show:

- **Your share of investments outside super**
  - Helper: **How your current investments outside super are split today.**
- **Owner of future investments outside super** — **You / Partner / Joint 50/50**
  - Helper: **Used for new investments from here on. Debt-recycled investments use the separate owner in Your plan.**

Show the partner's share as derived read-only context:

```text
Your share       60%
Partner share    40%
```

Only one percentage is editable. Require 0–100%; Partner is always `100% - Your share`. The built-in couple example uses 50/50 for the current split and Joint 50/50 for future investments, unless the example scenario specifies otherwise.

For single-person households, ownership is always 100% and both controls are hidden.

The current split maps to `nonSuper.ownershipShareByPerson` and the future-investments owner to `nonSuper.futureAdditionsOwnershipShareByPerson` (`MODEL.md` §5.3). When Debt recycling is on, the current split applies to the opening ordinary/direct portion only; the current and future DR pool uses the separate DR owner from Your plan.

The ring-fenced offset is not part of Investments because it belongs to the mortgage and has materially different withdrawal treatment.

### Advanced — existing capital gain

When **Investments outside super** is positive, or the field below already holds a value (so the user can see and clear it), allow one optional field:

- **Current unrealised capital gain**
  - Helper: **Approximate capital gain already included in your current investments. Leave blank if unknown.**

Blank maps to `$0` for calculation.

Require:

```text
0 <= Current unrealised capital gain <= Investments outside super
```

This is one aggregate household estimate. Do not ask for cost base, purchase dates, tax parcels, separate owner gains or a separate DR gain. When DR is enabled, the engine allocates this opening gain across the current ordinary/direct and debt-recycled pools internally.

This input exists to improve near-retirement modelling where a material gain is already embedded in the current portfolio. `MODEL.md` §5.3 defines how the engine uses it. Future projected capital growth uses the FIRE future-CGT methodology in `MODEL.md` §7.9.

## 8. Spending

Use a compact editable list based on the `ExpenseItem` fields (`MODEL.md` §5.4).

The UI collects an expense amount at a user-selected frequency for convenience, while the engine continues to receive the annual amount required by `ExpenseItem`.

### Section guidance

Show concise guidance near the top:

**Enter your living costs in today's dollars. Enter mortgage repayments separately under Mortgage.** Without **Own with a mortgage**, show only the first sentence (decided 26 November 2026).

Do not broaden this statement to imply that every type of loan repayment is modelled elsewhere unless the engine actually supports that debt.

### Core fields

- **Expense name**
- **Amount**
- **Frequency**
- **Category (optional)**
  - Helper: **For organising expenses only; it does not change the calculation.**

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

This conversion is a UI/domain-adapter convenience only. Frequency is UI draft state (persisted under §23), not an `ExpenseItem` field.

Changing Frequency changes the meaning of the currently entered Amount.

For example, changing `$300 Weekly` to `$300 Monthly` means `$300 per month`; do not silently alter the entered amount in an attempt to preserve the previous annual equivalent.

For Weekly, Fortnightly, and Monthly expenses, show a concise read-only annual equivalent, for example:

```text
$300 Weekly
Equivalent to $15,600/year
```

The annual equivalent must be derived from the same current Amount and Frequency draft state used to build the engine input.

For Annual frequency, the annual-equivalent note may be omitted.

### Advanced per-expense fields

Expose these in user representations rather than raw engine multipliers:

#### How this expense changes over time

Choices:

```text
Keeps pace with inflation
Stays at the same dollar amount
Custom
```

Adapter mapping:

```text
Keeps pace with inflation       -> inflationMultiplier = 1
Stays at same dollar amount     -> inflationMultiplier = 0
Custom                          -> user enters Inflation applied (%)
                                   inflationMultiplier = percent / 100
```

For Custom, label the percentage field:

**Inflation applied**

Helper:

**100% follows inflation fully; 50% grows at about half the inflation rate.**

Do not expose a raw `Inflation multiplier` field to normal users.

#### Spending in retirement

Present as:

```text
Spending in retirement       [ 80 ] % of current
```

Adapter mapping:

```text
retirementMultiplier = displayedPercentage / 100
```

Helper:

**100% keeps this expense as it was before retirement; 80% models 20% less in retirement.**

Do not ask users to type raw factors such as `0.8`.

#### Starts

Helper:

**Leave blank if this expense applies from today.**

#### Ends

Helper:

**Leave blank if this expense continues for the rest of the plan.**

Avoid making every expense a large card.

## 9. Mortgage

The current model supports mortgage debt only.

### Visibility

Show the Mortgage section only when **Your home** is **Own with a mortgage** (§5). Otherwise the section is not shown and no mortgage, offset, Emergency cash or mortgage strategy input is sent to the engine.

Do not use a generic SaaS-style “Add mortgage” interaction for the primary mortgage.

### Frequently used

- **Current mortgage balance**
  - Helper: **Amount currently owing before allowing for offset cash.**
- **Monthly repayment, excluding fees**
  - Helper: **Your required repayment, excluding voluntary extra repayments.**
- **Interest rate**
  - Shows two decimal places when not focused, for example **6.20%** (§11).
- **Mortgage fees per year**
  - Helper: **Yearly fees charged on the loan, such as a package fee.**

**Mortgage fees per year** is always shown; there is no **Advanced mortgage assumptions** disclosure (roadmap M8 item 4).

The retirement mortgage choice is a strategy lever and belongs in **Your plan**.

### Frequently used — offset and protected cash

Keep these visible by default when a mortgage is present:

- **Cash currently in offset**
  - Helper: **Actual offset cash today. Keep this separate from Investments outside super.**
- **Emergency cash kept aside**
  - Helper: **Minimum offset cash permanently protected from retirement spending and mortgage payoff.**

These values materially affect mortgage interest, accessible retirement capital and the retirement payoff strategy. Do not hide them behind **Advanced** merely to reduce form length.

Engine field names (`currentOffsetBalance`, `minimumRingfencedOffsetBalance`, `MODEL.md` §5.5) are not shown to users. Use the user-facing labels **Cash currently in offset** and **Emergency cash kept aside** in normal forms.

**Cash currently in offset** means the actual cash held in the mortgage offset today.

Supporting text:

**Actual offset cash today. Keep this separate from Investments outside super.**

**Emergency cash kept aside** means the minimum part of that offset balance that must remain ring-fenced.

Supporting text:

**Minimum offset cash permanently protected from retirement spending and mortgage payoff.**

Require:

```text
Cash currently in offset >= Emergency cash kept aside
```

The Investments outside super input must exclude the entire Cash currently in offset balance.

The Mortgage section contains current mortgage and offset facts only. Strategy controls belong in **Your plan**.

Do not show **While working**, **Prioritise offset**, **Debt recycling**, **At retirement**, **Continue repayments**, or **Pay off** in this section.

The current DR fields are kept with the **Debt recycling** strategy in **Your plan → While working** so the toggle and its required conditional inputs remain together.

### Mortgage payoff presentation

Do not imply that the Emergency fund is used to pay the mortgage.

Where useful, show:

```text
Mortgage balance at retirement       $500,000
Offset balance at retirement             $500,000
Emergency cash kept aside                $100,000
Offset cash available for payoff          $400,000
Mortgage still payable from investments   $100,000
```

Use:

```text
Offset balance at retirement =
  Emergency cash kept aside
  + Offset cash available for payoff
```

and:

```text
Mortgage still payable from investments =
  Mortgage balance at retirement
  - Offset cash available for payoff
```

The Emergency fund remains after payoff.

Use **Offset cash available for payoff** in user-facing results, not an
engine-oriented label such as `Mortgage payoff reserve`.

### Derived / hidden engine values

Where v1 fixes values such as mortgage type or repayment type, derive them in the UI layer rather than exposing unnecessary controls.

---

## 10. Returns & horizon

### Frequently used

Show one shared line near the return inputs:

**Returns are entered after investment fees and before investment tax.**

Then use:

- **Inflation**
  - Helper: **Expected average annual increase in prices and living costs.**
- **Investment return outside super**
  - Helper: **Expected annual return before personal investment tax and inflation.**
- **Super investment return**
  - Helper: **Expected annual return before super investment tax and inflation.**
- **Plan runs until age**
  - Helper: **The calculation continues until the younger person reaches this age.**
- **Amount to leave at the end**
  - Helper: **Assets you want remaining at the plan-through age, in today's dollars.**

Directly after the shared returns line and before **Inflation**, one help line: **The example returns are based on share index returns over the 30 years to 30 June 2026. See About the example figures.** (roadmap D32 (2), D33 (6)).

### Advanced

The **Advanced** disclosure in **Returns & horizon**, closed by default, holds, in this order (roadmap M8 item 4):

- **Income share of investment return**
  - Helper: **Share of the return paid as income; the remainder is capital growth.**
- **Franking credits relative to distributions** (below)

Show concise derived context beneath **Income share of investment return**:

```text
Income                     25%
Capital growth             75%
```

Only Income is editable; Capital growth is `100% - Income`.

### About the example figures

At the end of **Returns & horizon**, a collapsed **About the example figures** disclosure, always present (self-assessment requirement 5). The Example figures notice links to it (§3). It sends no usage count. The date is read from `RULE_REFRESH.lastConfirmedRefresh` (`MODEL.md` §20), so it shows before the first result too. Exact text:

> - **Inflation 2.5%** is the middle of the Reserve Bank of Australia's 2–3% inflation target.
> - **Investment returns of 8.0% a year outside super and in super** are based on index returns over the 30 years to 30 June 2026: Australian shares 9.0% a year and international shares 8.6%, before fees, while inflation averaged 2.7%. A mix of 40% Australian and 60% international shares, rebalanced each year, returned about 6.1% a year above inflation. Adding the 2.5% Inflation assumption and allowing 0.3% a year for fees gives about 8.4%, rounded down to the nearest 0.5%. Both returns are before tax: the calculator works out tax inside and outside super itself. Past returns aren't a forecast. **35%** paid as income and franking credits of **17%** of income are estimates for the same mix. They don't describe any particular fund or product.
> - Tax, Medicare, super and Age Pension values come from the official sources listed under **Government values used**, current to {rule refresh date}.
> - The household's ages, incomes, super, investments, spending, mortgage and the **$100,000** to leave at the end are made up to show how the calculator works. Replace them with your own figures.
>
> Every example figure can be changed.

The bold values are the defaults in `src/features/calculator/exampleInputs.ts` and `returnDefaults.ts`, which reads the return assumptions rule file (`src/rules/returnAssumptions`, `MODEL.md` §6). The index returns, inflation, mix and the about-8.4% figure in the text must match that rule file. The text is exact for the current rule file, and a test fails if a default or rule-file figure changes without this text. No product or publisher is named: the source stays in the rule file and `MODEL.md` §28 (roadmap D33 (6)). The plan-through age (92, the age ASIC uses for super calculators) has no bullet (roadmap D32 (5), D33 (18)).

### Advanced investment-tax assumption

In the **Advanced** disclosure, after **Income share of investment return**:

- **Franking credits relative to distributions**
  - Helper: **Estimated franking credits as a percentage of cash investment income.**

The return fields are **after fees and before investment tax**. Franking credits are modelled separately, so the return field excludes franking-credit value; the field helpers say so.

The UI does not ask for after-tax returns. The engine derives the tax treatment for non-super, super accumulation and retirement-phase super from the same before-tax assumptions and the rules in `MODEL.md`.

Provide deeper methodology on demand:

**The calculator estimates tax on investment income and future capital gains rather than asking you to guess an after-tax return. While you are working, ordinary non-super investment tax uses a simplified person-specific return adjustment. In the normal retirement projection, modelled investment income and franking are taxed progressively for each owner as the portfolio changes. Future CGT remains simplified and does not track purchase parcels. Capital gains already embedded in today's balance are included only through the optional Current unrealised capital gain estimate.**

The first partial financial year after retirement includes only investment income and franking generated from the modelled retirement date onward. The calculator does not reconstruct salary or tax already earned/paid earlier in that financial year.

Expanded methodology must explain that, for simplicity, the FIRE engine uses the **future CGT methodology for all capital growth generated by the projection**, including projected gains before the legislation's 1 July 2027 commencement date. It estimates tax on capital growth above inflation and applies the minimum 30% income-tax rate where relevant. It must make clear that this is a prospective modelling assumption, that actual pre-commencement legal treatment differs, and that actual CGT is normally deferred until sale while the FIRE engine reserves the estimated tax drag as returns accrue.

The standalone Debt Recycling calculator is different: it keeps gross buy-and-hold investment state and calculates explicit embedded CGT for reporting. For those unsold holdings, assume eventual disposal after employment/baseline labour income has ceased. Actual Stepped sales during the standalone projection use the entered taxable-income context.

Built-in example return values come from long-run share index history (`MODEL.md` §6, §28; roadmap D32 (2), D33 (4)). Keep those defaults editable and identify them as assumptions, not recommendations. Do not name a fund, ETF or publisher in the UI.

Do not imply that the Retirement funding graph separately calculates a transaction-level tax gross-up when moving from non-super to super.

### Government-rule projection

Do not add routine CPI-indexation or national-wage inputs.

The engine projects CPI-indexed government values from the **Inflation** assumption and AWOTE/wage-indexed super values from an internal national wage-growth proxy, as `MODEL.md` §4.7 defines. The wage proxy is separate from the person's **Pay growth above inflation**.

The normal UI exposes this only as concise methodology/assumption context:

**Known legislated values are used where available. Some later government values are projected using your inflation assumption or a separate national wage-growth assumption.**

Do not add a user-facing national-wage-growth input.

## 10A. Your plan

This section contains deliberate choices that users are likely to switch repeatedly while comparing retirement outcomes.

Keep the section compact and designed for quick what-if changes.

### Extra super contributions

Use one household-level strategy control:

```text
Extra super contributions        Off / On
```

When **Off**:

- pass zero voluntary salary-sacrifice contribution to the engine for each person;
- retain each person's previously entered contribution amount in UI draft state;
- make it visually clear that the retained value is currently excluded from the calculation.

When switched **On**, restore/use the retained per-person values.

For each person show:

```text
You

Maximum extra contribution included     $14,280 / year
Extra pre-tax super contribution         $10,000 / year
```

Use the engine/rule-derived current-year full-financial-year headroom.

Primary helper for the headroom:

**Based on current earnings, employer super and the general concessional cap.**

Show the full-year/carry-forward explanation once for the household, not once beneath each person's figures:

**How this estimate works**

**Calculated for a full financial year using the current inputs. Carry-forward concessional cap amounts and contributions already made this year are not included.**

For couples, do not duplicate this disclosure beneath both people.

Primary helper for the contribution input:

**Annual pre-tax contribution in addition to employer super.**

For couples, keep independent amounts and independent headroom for **You** and **Partner**.

#### Max super

Under the household **On**, each person has a two-option choice (roadmap D32 (4), D33 (10)):

```text
You

Contribution                    Amount / Max super
```

**Amount** is the behaviour above. With **Max super**, the amount field is hidden (its draft value is kept, as with Off) and the person's rows read:

```text
Max super                        $15,100 this year
```

Helper: **Each year's amount is the general concessional cap less expected employer super, so it changes as pay and the cap change. Carry-forward cap amounts aren't included.**

The amount shown is the engine's `maxSuperContributionThisYear` (`MODEL.md` §9.3, Max super): the current-year headroom used for **Maximum extra contribution included**, limited to the person's current salary plus bonus. The engine recalculates it each month (`MODEL.md` §9.3, Max super); the UI does no maths. The above-headroom validation doesn't apply to a person in **Max super**. The draft value `maxSuper` maps to the engine's `'max_super'`, and the adapter sends `annualSalarySacrifice` 0 for that person. **Maximum extra contribution included** isn't shown for a person in **Max super**; the amount is whole dollars rounded down, as that row (§14). **Off** still sends zero, and `extraContributionMode` as `amount`, for everyone, and keeps each person's choice. A saved draft from before this choice existed loads as **Amount** (§23).

#### Above-headroom input

The displayed headroom is the **maximum extra contribution included by this calculator**, not a recommendation or statement of the person's legal maximum.

Allow the user to type a draft above the displayed amount so normal editing remains easy, but treat that draft as invalid for calculation.

Show an immediate inline validation message:

**Enter up to $X per year. Carry-forward concessional cap amounts are not included.**

Offer a secondary action such as:

**Use maximum included amount**

Do not silently clamp the user's draft.

Do not calculate while the current entered voluntary contribution is above the current-year included general-cap headroom.

Future projected changes in salary, bonus, employer super and indexed caps do not create a public concessional-cap warning under the current model contract. Current-year input validation is based on the full-financial-year headroom derived from the current scenario inputs.

Do not present projected future cap headroom or projected future excesses as warnings or legal contribution limits unless `MODEL.md` is revised to support that behaviour.

### While working

Show **While working** and **At retirement** only when **Your home** is **Own with a mortgage** (§5).

Keep the working-period mortgage strategy choices in **Your plan**, because these are deliberate what-if choices rather than current mortgage facts.

Show:

```text
Prioritise offset        Off / On
Debt recycling           Off / On
```

They are mutually exclusive because they are alternative uses of the same working-period cash. While either is On, disable the other's On option. Do not silently switch the other control off. While an On option is disabled, show its reason as visible text below that control, tied by `aria-describedby` to the radiogroup and to the disabled option (§21):

- Prioritise offset, while Debt recycling is On: **Turn off Debt recycling to use Prioritise offset.**
- Debt recycling, while Prioritise offset is On: **Turn off Prioritise offset to use Debt recycling.**

The text is not shown while the option is enabled. Each toggle's helper is tied to its radiogroup by `aria-describedby`. If both arrive On, for example from a restored draft, show an inline validation state and do not calculate until the combination is valid. The validation message is tied to both radiogroups by `aria-describedby`.

Helper for **Prioritise offset**:

**Directs cash that would otherwise be invested outside super into the offset first while you are working.**

Helper for **Debt recycling**:

**Models cash that would otherwise be invested outside super as being recycled through the private part of your home loan first.**

When **Debt recycling** is On, reveal the required current DR inputs directly beneath that strategy in **Your plan → While working**:

- **Current deductible debt**
  - Helper: **Part of your current mortgage already treated as investment-purpose debt. It is not an additional loan.**
- **Current debt-recycled investments**
  - Helper: **Current market value of investments linked to that recycled debt. Include this amount within Investments outside super, not in addition to it.**

For couples also show:

- **Debt-recycled investments owner** — **You / Partner / Joint 50/50**
  - Helper: **Used for current and future debt-recycled investments and the related deductible-interest tax effect.**

For a single person the owner is implicit and hidden.

Show the debt-recycling validation errors in `MODEL.md` §19 inline against these fields: deductible debt between zero and the mortgage balance, debt-recycled investments between zero and Investments outside super, and positive debt-recycled investments whenever deductible debt is positive.

When Debt recycling is Off, pass zero current deductible debt and zero current debt-recycled investments to the model. The UI keeps prior draft values so toggling the strategy back on does not require re-entry.

Do not add loan-split sizes, deductible percentages, redraw history, interest-only inputs, transaction tracing or cost-base fields to FIRE.

Working-period allocation under each strategy, including how current excess offset is treated and the offset ordering between private and deductible debt, is defined in `MODEL.md` §5.5, §12.1, §13.1 and §13.4. The UI does not restate those rules.

### At retirement

Keep the retirement mortgage strategy in **Your plan**, separate from the working-period choices:

```text
Continue repayments
Pay off
```

Helper:

**Applied at the estimated retirement date.**

This choice controls only the retirement transition. It does not change the working-period allocation (`MODEL.md` §5.5). Debt recycling with Pay off is valid.

The mortgage balances, offset and repayment facts remain in the Mortgage section.

### Work longer after reaching financial independence

Present as:

```text
Work longer after reaching financial independence       Off / On
```

When Off:

```text
additionalWorkAfterFireMonths = 0
```

When On, show:

```text
Extra time       [ 12 ] months
```

Retain the entered duration while Off so users can switch the strategy on and off without re-entering it.

Helper:

**Minimum extra time worked after the plan first reaches core financial independence.**

If the selected retirement cash reserve takes longer to become fully fundable, that later strategy-ready date can determine actual retirement. `MODEL.md` §14.11 defines how the extra-work minimum and reserve readiness combine.

### Retirement cash reserve

Use:

```text
Retirement cash reserve

[ 24 ] months of retirement spending
```

The value is a planning input, not a prescribed default or recommendation.

Rules:

- whole months in the public UI,
- minimum 0,
- `0` means no dedicated retirement cash reserve,
- SOR scenarios still run when the value is 0,
- no separate Off/On toggle,
- persist the value in the calculator draft.

Helper:

**Held in cash from retirement. A larger reserve may delay retirement.**

Provide the mechanics through one low-prominence disclosure rather than visible paragraphs:

**How the reserve works**

**The full reserve is set aside at retirement once the remaining investments can still fund the plan. Emergency cash stays protected. Sequence-risk scenarios may draw on the reserve while the stressed market remains below its retirement starting level.** Without **Own with a mortgage**, omit **Emergency cash stays protected.** (decided 26 November 2026).

Do not repeat the candidate-search or reserve-readiness mechanics elsewhere in the active form.

Do not label this merely **Cash buffer**, which would be ambiguous with Emergency cash.

Once a valid reserve-aware result exists, show the full reserve expected at retirement where useful:

```text
Retirement cash reserve				      $120,000
```

Do not show a partially funded reserve as a successful strategy state.

Where useful, show:

```text
Retirement plan ready from                 Aug 2035
```

Helper:

**The first month your core retirement plan and selected cash reserve are both fully funded.**

Do not imply the product progressively moves investments into a real cash account before retirement.

### Division 293 payment source

When Division 293 is relevant, expose one household-level control directly in **Your plan** with subdued visual weight. Do not hide the payment-source choice inside a generic Advanced disclosure.

Use:

**Division 293 tax**

**Pay Division 293 tax from**

- **Household cash**
- **Each affected person's super**

Helper:

**This choice applies to both people. If super is selected, each affected person's Division 293 tax is deducted from their own super balance.**

For a single-person household, **Each affected person's super** may be shortened to **Super** if that is clearer in the rendered control.

Do not label the option **This person's super** when the same dropdown applies to both household members.

Do not describe the calculator as “paying” the tax.

Do not show this strategy control prominently for households where Division 293 is irrelevant.

#### Division 293 draft and persistence semantics

This is a **household-level public planning choice**, even though the engine retains a person-level field for calculating each person's liability.

The UI draft must store one shared value, conceptually:

```text
division293PaymentSource: 'cash' | 'super'
```

The draft-to-domain adapter applies that shared value to each `PersonInputs.division293PaymentSource` before calculation. The public UI must not expose or persist different payment sources for You and Partner.

Per-person payment sources existed only in draft schemas before v6, which are not migrated (§23).

Keep low-level engine support for person-specific attribution. The UI constraint does not require removing engine tests that exercise different per-person values directly.

### Controls that stay contextual

Do not move these to Your plan:

- employer super rate override,
- expense frequency,
- expense inflation behaviour,
- expense retirement-spending percentage,
- expense dates.

The Age Pension residence assumption is not a user control (§5).

Age Pension is modelled when eligible under the supported assumptions. It is not a strategy toggle.


## 11. Input Design Rules

Inputs must be compact and consistent.

Use:

```text
Annual retirement expenses       $ 80,000
```

over a large card containing a label, oversized input, and explanatory paragraph.

Requirements:

- persistent labels,
- units visually associated with the field,
- users must not have to type `$` or `%`,
- sensible numeric formatting,
- inline validation,
- keyboard and tab navigation,
- supporting help only where needed,
- advanced settings progressively disclosed.

### Control geometry and hit targets

Routine form controls must use a consistent 40px visual height on desktop. Interactive summaries, text actions and important secondary actions must provide at least a 40px effective hit area; target approximately 44px on narrow/touch layouts.

Segmented/radio-card controls must share one row height even when option labels wrap. The selected background/highlight must fill the available segment height and align with the outer control border. Child backgrounds must respect the outer 6px clipping/radius rather than leaving internal white gaps. Wrapping one option must not make the selected fill shorter than its neighbour.

Use the same geometry for hover, selected and keyboard-focus states. Keyboard focus must remain distinguishable from selection.

Text-only actions such as **Remove**, **How the calculation works** and disclosure summaries must not rely on a tiny text glyph as the entire pointer/touch target. This covers the Government values **Show values** summaries, the Debt Recycling **Investment assumptions** summary and the expense behaviour options. Inline links inside a sentence, such as a Government values **Source** link, are exempt as WCAG 2.2 allows, but each has a target at least 24px high, or a 24px-diameter circle centred on it that intersects no other target (WCAG 2.5.8). Range sliders, such as **Inspect month**, have a hit area at least 24px high.

### Helper-text rule

Improve the label before adding explanatory copy.

Add one short visible helper sentence when a financially literate FIRE user could reasonably ask what to enter, what the amount includes, what it excludes, or what changing it does.

Keep it to roughly 8–20 words.

Important meaning must not exist only in a hover tooltip. Longer methodology belongs in accessible expanded detail rather than under routine fields.

Do not add an info icon beside every label.

Do not repeat identical explanatory prose under both **You** and **Partner** when one shared section-level sentence or disclosure communicates the same rule. Keep person-specific helpers only where the meaning actually differs by person.

Routine section introductions that merely restate the section heading must be omitted. Preserve section guidance when it defines scope, exclusions or a non-obvious assumption.


Money and percentage inputs may format displayed values, but must not pass rounded values to the engine. Couple investment ownership is one editable percentage with the partner share derived exactly as `100% - entered share`; do not independently round and store both shares.


Numeric parsing accepts familiar pasted presentation values. Money fields
accept a leading `$`, valid grouping commas or spaces,
and surrounding whitespace. Percentage fields accept a trailing `%`.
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
- render units such as `$` and `%` separately from the editable string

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

Exception: an interest rate (FIRE **Interest rate**, Debt Recycling's **Annual mortgage interest rate**) always shows exactly 2 decimal places when not focused, so **6.2** shows **6.20%** and **6** shows **6.00%** (roadmap D33 (15)). Editing is unchanged.

#### Disclosure marker

Every `<details>` disclosure in both calculators' Results, and Debt Recycling's **Details** and its nested disclosures, shows the browser's native disclosure marker (a triangle pointing right, ▸, pointing down when open) before its label (roadmap D33 (16)). No summary hides it (for example with `display: flex` on the summary) or replaces it with a custom chevron. A summary that needs flex layout for a count or badge keeps `display: list-item` and puts the extra content in an inner span.

This is display formatting only. Do not round or truncate the value passed to the engine merely to match the visual presentation.


When a percentage field enters edit mode, use a clean canonical decimal string.
For example, a floating-point value equivalent to `5.740000000000001%` must
enter edit mode as `5.74`, not expose the floating-point artefact.

---

## 12. Initial State

The calculator opens with a **realistic prefilled example state** rather than an entirely blank form.

Immediately identify it as example data.

Show concise onboarding near the product introduction or top of the input workspace:

> **Example scenario**
>
> Example values are pre-filled so you can see how the calculator works. Replace them with your own figures and the results will update automatically.

The initial result is calculated from those values on load (§13).

The UI must never imply that untouched example values belong to the user.

Once the current draft differs from the built-in example state, remove the **Example scenario** context. Do not leave copy such as **Based on the complete example assumptions** attached to a customised scenario.

`Reset calculator` restores the built-in example state and therefore restores the Example scenario context.

The Example scenario context follows the saved-draft state in §23: it shows while the example is displayed because there is no restorable draft (nothing saved yet, after reset, or a draft that can't be restored) and is removed at the first edit. It is UI state, not financial state.

The initial example values are demonstration inputs, not recommendations. Why the example assumptions are reasonable is shown in **About the example figures** (§10 for FIRE Planner, §3A for Debt Recycling), linked from each calculator's Example figures notice. The index-history source for the investment-return defaults (`src/rules/returnAssumptions`, `MODEL.md` §6 and §28) is default metadata only; the UI names the index types and period, not the publisher (roadmap D33 (6)), and nothing implies a product recommendation.

For a saved draft created before the retirement cash reserve existed, migrate:

```text
missing retirementCashReserveMonths -> 0
```

This is a compatibility default, not a recommended reserve size. Do not alter Emergency cash during this migration.

Do not persist user data to a server as part of this behaviour.

## 13. Calculation Lifecycle

Use live recalculation.

### Calculation states

The UI distinguishes these phases:

- **current** — the displayed result corresponds to the current valid inputs
- **debouncing** — a valid edit has been received but calculation has not started yet
- **calculating** — a calculation is currently in progress
- **stale** — the displayed result belongs to an earlier valid input state
- **invalid** — the current draft inputs cannot produce a valid calculation
- **error** — the calculation failed unexpectedly

Stale is not a separate phase: a result retained during debouncing, calculating, invalid or error is stale. The status labels are **Results up to date**, **Update pending**, **Calculating**, **Check inputs** and **Calculation error**. The Results status area shows non-idle states without dominating the interface.

### Behaviour

A result labelled **Results up to date** must always have been calculated from the
currently visible valid domain inputs.

Hard invariant:

```text
visible inputs != inputs used for displayed result
→ result cannot be Results up to date
```

On hydration:

- restore the saved draft,
- migrate it if an explicit migration exists,
- validate it through the normal draft-to-domain boundary,
- if invalid, keep the restored draft visible and show the normal invalid/stale
  state,
- do **not** calculate fallback/example inputs while leaving the invalid saved
  values visible.

`Results up to date` means calculation freshness only. It does not imply that every future government rule is an officially published value.


1. Preserve editable numeric values as UI draft strings.
2. Convert them into engine input values only when parseable.
3. Run `validateInputs`.
4. Calculate only when validation succeeds.
5. Retain the last valid result while the current edit is temporarily incomplete, invalid, debouncing, or calculating.
6. Mark that retained result as stale whenever it no longer corresponds to the current input state.
7. Replace the displayed result only when the latest relevant valid calculation completes.
8. Older or superseded calculations must never overwrite a result from newer inputs.

### With no result to show

Before the first result, or after a reset, there is no retained result. Each calculator's Results panel then shows (decided 26 November 2026; with no retained result, debouncing shows **Calculating** instead of **Update pending**):

```text
debouncing or calculating   heading "Calculating results"; status Calculating
invalid                     heading "Results unavailable"; status Check inputs; "Correct the highlighted inputs to see results."; the input errors are shown at the fields
error                       heading "Results unavailable"; status Calculation error; "The calculation couldn't be completed. Check your inputs or reset to the example figures."
no workers                  heading "Results unavailable"; status Calculation error; "This browser can't run the calculation. The calculators need Web Workers, which this browser doesn't support or has turned off. They work in current versions of Chrome, Edge, Firefox and Safari."
```

**No workers** applies when `Worker` isn't a function, or when constructing the module worker throws. It is checked when a calculation would start, so it replaces the error state; any other worker failure keeps the error wording. The calculation never falls back to the main thread. Inputs stay editable and are saved as normal, and the `worker_failed` error count applies (`MODEL.md` §25.1). A test removes `Worker` before the page loads and checks this state in both calculators.

The previous-result messages and announcements (for example **Update pending — showing the previous result.**) appear only when a result is retained, and appear for a retained **No FIRE date found** result too. With no result they never mention one. The phase comes from comparing the current draft with the draft of the displayed result during render, so no frame shows **Results up to date** for inputs the result was not calculated from.

Latest-result-wins: each calculation request has an identifier and responses from superseded requests are discarded; starting a new worker calculation terminates the previous worker. Outdated calculations never replace newer results.

### Recalculation timing

A valid edit starts a calculation after a **220 ms** debounce.

This debounce controls **when a calculation starts** after editing. It is not a target or assumption for how long the calculation itself takes.

There is no Calculate button.

Do not wait for blur before updating unless a specific control requires it.

### Calculation performance

Do not assume that all valid FIRE calculations complete near-instantly.

The UI must remain understandable while a longer calculation is in progress, including retaining the prior result as stale where one exists.

Calculation runs in a Web Worker so it never blocks input, including the first calculation after the page loads or a draft is restored.

The base calculation includes reserve-aware retirement-date feasibility and, once a final retirement date exists, four deterministic SOR retirement runs. The current/stale/calculating semantics apply throughout.

The debounce and the calculation duration are separate and are measured separately.

**Slow-phone budget** (roadmap D28 (11), M7 item 8). A Playwright test in the production-build project opens `/fire` with no saved draft, in Chromium with CPU throttling at 4× (`Emulation.setCPUThrottlingRate` with rate 4), and measures the time from navigation start to the status **Results up to date** for the example result. The budget is set once, in M7b, from Claude's measurement on the build: the median of 5 runs, times 1.5, rounded up to the next half second. A budget over 15 seconds goes back to the user before it is recorded. The test fails when the time is over the budget: **2.5 seconds**. Measured 30 November 2026 on the production build (`vite preview`) in Playwright Chromium on an AMD Ryzen 7 9800X3D under WSL2: `/fire` runs of 1.594, 1.560, 1.558, 1.563 and 1.563 seconds, median 1.563, times 1.5 is 2.34, rounded up to 2.5 (`/debt-recycling` median 0.616). The same test runs `/debt-recycling` and fails when its time is over the same budget.

---

## 14. Results Information Architecture

Results have three levels of importance.

Use visibly different rhythm for those levels rather than giving every section the same top border, margin and heading treatment:

- **Primary** — Estimated retirement date and immediate retirement timing. Strongest typography and spacing.
- **Secondary** — capital requirement, later-retirement funding, graphs and Sequence risk. Clear section headings with moderate separation.
- **Tertiary** — Super access, later-life outlook, Planning context and final disclosures. Tighter spacing and quieter separators.

Do not introduce a card around every tier. Use typography, whitespace and selective dividers. Avoid identical full-width top borders before every Results section.

### Display precision of results

`MODEL.md` §4.8 sets the precision; this list says which amounts are which (decided 26 November 2026).

- **Headline, 3 significant figures:** **Total investments needed at retirement**, **Investments needed to retire today**, and each strategy card's **Projected after-tax wealth** in the standalone Debt Recycling calculator (§3A). A card's signed difference from **Prioritise offset** is detail: it is calculated from the unrounded values and shown to $100. The **Highest estimate** badge follows the unrounded values, even when two cards display the same amount, and uses the accent styling of §3A (roadmap D32 (1)), with the caveat sentence after the cards.
- **Detail, nearest $100:** every other projected amount in the results, charts and tables of both calculators.
- **Whole dollars:** inputs, current balances, and **Maximum extra contribution included** (§10A), which is shown rounded down so it never exceeds the limit.
- **Yearly tables, whole dollars:** the FIRE **Projection by year** summary (§16) and the Debt Recycling **Year by year** reconciliation tables (§3A), whose rows a user can add up. The CSV exports are to the cent, and the FIRE monthly CSV is where every FIRE account reconciles (§16).

Rounding is half away from zero, and an amount that rounds to zero shows as $0 with no minus sign or plus sign. A headline amount under $100 shows to the nearest $1, because three significant figures never go finer than whole dollars. Rows that add to a headline total (§15) show the total at 3 significant figures and the other rows to $100; the derived row (the first row of the main breakdown) is the displayed total less the other displayed rows, so the displayed rows add exactly. Rounded values are display only and never feed back into the calculation or the draft.

### Level 1 — Primary outcome

The primary retirement result must be understandable within a few seconds.

Use **Financial independence** as the section context where useful, but make the headline user-facing output:

- **Estimated retirement date**
- FIRE age for each household member
- **Retire in [years/months]**

For couples, do not collapse two different ages into one household retirement age.

### Estimated retirement date, core FI and strategy readiness

The main user-facing **Estimated retirement date** is the engine-provided final `fireDate` after applying both:

- the selected retirement cash-reserve requirement, and
- the minimum extra-work duration measured from core financial independence.

If `financialIndependenceDate` is earlier than the final retirement date, show quietly:

**Financially independent from — [date]**

Helper:

**The core retirement plan first becomes financially independent from this date.**

If a positive selected reserve makes `strategyReadyDate` later than core FI, also show:

**Retirement plan ready from — [date]**

Helper:

**The core plan and your selected retirement cash reserve are both fully funded from this date.**

If extra work delays actual retirement beyond strategy readiness, the headline Estimated retirement date reflects the later final `fireDate`.

Do not calculate these dates in React and do not imply that extra-work months are added again after strategy readiness.

Ages, years/months to retirement, capital values, mortgage values, super values, charts and all other **at retirement** statistics must use the same final `fireDate`.

Use natural time-to-retirement wording:

**Retire in 13 years 10 months**

### Investments needed to retire today

Show a compact result answering:

> How much accessible investable capital would be required today for employment to stop immediately under the current scenario?

Use the user-facing label:

**Investments needed to retire today**

Helper:

**Core accessible investments required if retirement began today, before any selected retirement cash reserve.**

Place it in the **Planning context** block near the bottom of Results, after later-life detail and before assumptions/warnings/government-rule disclosures. Do not render it inside the primary retirement-outcome block.

This is the total accessible investable capital requirement for immediate retirement.

It is calculated using the current scenario's:

- super balances,
- mortgage state and retirement treatment,
- living expenses,
- Emergency cash kept aside,
- after-fee-before-tax investment-return assumptions,
- investment income/capital-growth split and franking assumption,
- couple ownership split where applicable,
- tax and Age Pension rules,
- target ending balance,
- other retirement assumptions.

Current investments outside super are not subtracted from this value.

Future employment income and future employment-driven contributions must not be assumed after immediate retirement, except where the model explicitly defines a same-period treatment.

Use the engine's immediate-retirement capital calculation. Do not derive this value by deflating the future retirement-date requirement.

The selected retirement cash reserve is a separate strategy requirement. Do not silently add it to **Investments needed to retire today**.

### No-FIRE state

If no final retirement date is found before the plan-through horizon, show a clear valid state using engine-provided dates rather than inferring financial feasibility in React.

#### Core financial independence not reached

```text
financialIndependenceDate === null
```

Use the ordinary no-FIRE result. Do not attribute the outcome to the retirement cash reserve or extra-work strategy.

#### Core FI reached, retirement strategy not ready

```text
financialIndependenceDate !== null
strategyReadyDate === null
fireDate === null
```

For a positive reserve, use wording equivalent to:

```text
Core financial independence is reached in December 2033,
but the selected retirement cash reserve is not fully funded
within the current plan horizon.
```

Do not show reserve-not-funded wording for a zero-reserve scenario.

#### Retirement strategy ready, but no final retirement date

```text
financialIndependenceDate !== null
strategyReadyDate !== null
fireDate === null
```

Use wording equivalent to:

```text
Your retirement strategy is ready from August 2035,
but no final planned retirement date is found within the current plan horizon.
```

This can occur because the selected extra-work duration extends beyond the horizon or because no later reserve-aware candidate remains feasible. Do not infer which reason applies unless the engine exposes it explicitly, and do not falsely attribute this state to reserve funding.

Do not style any valid no-retirement state as though the calculator itself crashed.

## 14A. Assumptions, warnings and government-rule detail

Material limitations must be accessible from Results without presenting routine modelling notes as errors.

Use three distinct levels.

### Needs attention

Show only items that require the user's attention or materially undermine the current calculation. These warnings (`MODEL.md` §19) appear here:

- `AUTHORITATIVE_SIMULATION_INCONSISTENCY` — the retirement simulation could not be verified;
- `SOLVER_FAILED_TO_BRACKET` — a capital requirement could not be calculated;
- `UNSUPPORTED_RULE_INDEXATION` — a required future government value could not be estimated;
- `NEGATIVE_INVESTABLE_SURPLUS` — working cash flow is negative, so accessible investments fall while working (`MODEL.md` §13.4);
- `RULES_REFRESH_OVERDUE` — the government rules may be out of date (`MODEL.md` §20). It is shown as the **Government rules may be out of date** notice inside **About these estimates** (below), near the top of Results, and is not repeated in this list. Debt Recycling shows the same notice from `ruleCurrency.overdue`.

Use restrained but noticeable warning styling. The title is plain language, never the raw code. Its summary shows the native disclosure marker (§11, Disclosure marker), with the count in the label (roadmap D33 (16)).

`SOLVER_FAILED_TO_BRACKET` takes its detail from the result (`MODEL.md` §14.7; decided 26 November 2026):

- `fireDate` set and `capitalRequirementAtFire` null: **A reliable retirement funding requirement could not be found for these inputs.**
- `capitalRequirementAtFire` set (only the breakdown failed): **The breakdown of this amount couldn't be calculated. The total comes from the full retirement projection.** The capital breakdown (§15) then shows only **Total investments needed at retirement**.
- `fireNumberTodayReal` null: **Investments needed to retire today couldn't be calculated for these inputs.**

When more than one applies, each line is shown.

Input problems, such as an extra super contribution above the maximum included or a repayment that does not exceed the first month's interest, are validation errors shown at the input (§10A, §13), not Results warnings.

### Important assumptions

Show applicable limitations and assumptions in a compact, collapsed disclosure. Its summary shows the native disclosure marker (§11, Disclosure marker; roadmap M8 item 2). It lists these warnings from `MODEL.md` §19 when the result carries them: `DIV293_APPLIES`, `DIV296_NOT_MODELLED`, `MLS_NOT_MODELLED`, `HELP_NOT_MODELLED`, `AGE_PENSION_TAX_APPROXIMATED`, `AGE_PENSION_RATE_INDEXATION_APPROXIMATED`, `AGE_PENSION_RESIDENCE_ASSUMED` and `CGT_MINIMUM_RATE_EXEMPTION_NOT_MODELLED`. `RULES_PROJECTED_BEYOND_KNOWN_HORIZON` is covered by **Government values used**. It then gives these notes where relevant:

- the base retirement estimate uses the normal deterministic return assumptions and progressive ordinary investment tax after retirement,
- Sequence risk uses fixed deterministic stress paths rather than probabilities; stressed paths retain their effective-return tax treatment and are not progressively taxed a second time,
- the selected retirement cash reserve can delay final retirement without moving core financial independence,
- Emergency cash remains protected and separate from the retirement reserve,
- progressive ordinary investment tax in the normal retirement projection, with simplified franking/future-CGT treatment rather than tax-lot accounting,
- the first partial retirement financial year models only post-retirement investment income/franking and does not reconstruct earlier YTD employment tax,
- capital gains already embedded in the opening non-super balance are included only through the optional Current unrealised capital gain estimate,
- today's-dollar reporting,
- Division 296 not separately calculated where relevant,
- Age Pension residence eligibility assumed,
- MLS/HELP excluded where relevant,
- Age Pension tax simplification,
- future Age Pension rate approximation,
- super-access condition-of-release assumption,
- standard-deduction/WATO simplification.

Use this return-language sentence:

> The main retirement estimate uses your return assumptions. Sequence risk uses fixed stress scenarios and is not a probability estimate.

#### Wording

**Important assumptions** shows these lines after any warnings the result carries, including on a result with no FIRE date (decided 26 November 2026). Every line shows on every result except: line 3 only when a retirement cash reserve is selected, line 4 only for **Own with a mortgage**, and line 16 only when Debt recycling is on. Lines 17 to 20 follow the line **These assumptions are fixed and can't be changed in the calculator:** (self-assessment requirement 4). The **All assumptions and limits** link in **About these estimates** opens this disclosure and moves focus to its summary. A line stays even when a warning above covers the same topic in more detail, so that results without that warning still disclose it.

1. The main retirement estimate uses your return assumptions. Sequence risk uses fixed stress scenarios and is not a probability estimate.
2. Sequence risk scenarios keep the tax built into their returns and are not taxed again under the progressive retirement tax.
3. Core financial independence is calculated separately from the selected retirement cash reserve. A reserve may delay the estimated retirement date, while Sequence risk outcomes do not move it. Once used, the reserve is not topped up again.
4. Emergency cash is kept aside and is never used for retirement spending or the retirement cash reserve.
5. Amounts are in today's dollars, meaning future amounts converted back to today's value using your Inflation assumption, and are rounded for display. This is FIRE's definition of today's dollars (self-assessment requirement 6; roadmap D34).
6. Investment tax uses simplified franking and future capital gains estimates, not tax-lot accounting. Gains already in your current investments count only through Current unrealised capital gain, if entered, and the benefit of deferring capital gains tax is not captured.
7. The first part-year of retirement counts only investment income earned after you retire. It does not rebuild tax on salary earned earlier that year.
8. Your deductions are one yearly total. The minimum work deduction and the Working Australians Tax Offset (WATO) are applied to it as an approximation.
9. Income tax covers the Low Income Tax Offset (LITO), WATO, the minimum work deduction and the ordinary Medicare levy. It does not cover Medicare dependant or special exemptions, SAPTO, private health adjustments, foreign, business or rental income, or other specialist offsets, so it is not a tax-return estimate.
10. Division 293 tax uses an approximation of the income it applies to. Tax on large super balances (Division 296) is not calculated, so very large super balances may be overstated.
11. The transfer balance cap assumes none of it has been used before.
12. Minimum yearly pension drawdowns from super are not modelled. They can require withdrawals above your modelled spending.
13. Legislated values are used where known. Later, CPI-linked values are projected with Inflation and wage-linked caps with a national wage-growth proxy; other values are held at their last known amount. Published future values may differ.
14. Not modelled: HELP/HECS, Medicare Levy Surcharge, the private health insurance rebate, Family Tax Benefit and childcare subsidy, Rent Assistance, DVA pensions, the Home Equity Access Scheme, Age Pension transitional rates and overseas agreements, defined-benefit super, transition to retirement, one partner retiring before the other, early release of super, non-concessional, downsizer and carry-forward contributions, investment property, other debts, carrying forward capital losses, tax-loss harvesting, foreign tax offsets, estate outcomes, and spending cuts after market falls.
15. Tax on Age Pension payments is simplified, and future maximum Age Pension rates are estimated using Inflation.
16. Debt recycling assumes the recycled borrowing is kept in separate loan splits used only for the modelled investments. The offset reduces interest on private debt first, and on deductible debt only once private debt is fully offset.
17. **National wage growth:** wage-linked caps, such as the concessional cap, are projected to rise with Inflation plus 1.2% a year.
18. **Sequence risk scenarios:** Early downturn is −10% then 0%; Market crash is −40%; Extended downturn is −13%, −17% then −20%. Each starts in the first year of retirement, later returns bring the first 10 years back to the normal average, and the normal return applies after that.
19. **Super access:** stopping work is assumed to meet the retirement condition of release once a person reaches preservation age, and super is available to everyone from age 65.
20. **Age Pension residence:** each person is assumed to meet the Age Pension residence requirements.

Do not repeat detailed reserve trigger, recovery, replenishment or candidate-search mechanics in **Important assumptions** when they are already available in **Your plan**.

Do not count every routine note as an “active warning”.

Warning titles are plain language, for example:

- **Tax on large super balances is not included**
- **Future capital gains tax is estimated**
- **Some minimum-rate CGT exemptions are not modelled**
- **Medicare Levy Surcharge is not included**
- **Student loan repayments are not included**
- **Future Age Pension rates are estimated**

### Government values used

Provide a separate deeper disclosure for rule provenance and continuation.

Translate engine policies into user language:

```text
legislated_schedule   -> Known legislated value
statutory_indexation  -> Projected using the applicable indexation method
hold_nominal          -> Held at the current dollar value
```

Where relevant, say whether projection uses:

- the user's Inflation assumption,
- the internal national wage-growth assumption,
- a known legislated future value.

Source names, links, dates, values and detailed rounding methodology belong in this expanded view.

Layout: for each rule family, list every version in its `versionsUsed` (`MODEL.md` §18), in date order. For each version show its source name as a **Source** link to `sourceUrl` (new tab, `rel="noopener noreferrer"`), its effective dates, **Source checked** with its `retrievedAt` date, and when the projection uses it (**Used from Jul 2027 to Jun 2028**). Under the version in force at the as-of date, list each value with its name as in `MODEL.md` §27 and its `value` in the units of its rule file: dollar amounts to the cent with their period (**$1,178.70 a fortnight**), rates as percentages at the stored precision, ages in years and months, and a schedule such as tax brackets or pension thresholds by relationship as a small table. Each later version shows its own `values` (`MODEL.md` §18) under a collapsed **Show values**. Values are formatted only; nothing is converted, indexed or totalled in the UI (§25). Under the versions, one line for each value that is not a known legislated value at the projection end, read from that value's own status and `explicitHorizonEnd` in `ruleSetSummary` (`MODEL.md` §18): the value's name as in `MODEL.md` §27, how it is projected (the translations above, with `approximated` shown as **Estimated using an approximation**), **from** the day after its `explicitHorizonEnd`, the proxy used and the rounding method. A family with no version in force at the as-of date shows **Not available** in place of its values, never **Known legislated value**.

Value formats (M5 T6). Dollar amounts show to the cent (**$32,500.00**). **a year** follows income thresholds, caps on yearly amounts and yearly offsets (tax, Medicare, the concessional cap, the maximum contribution base, the Division 293 threshold); balance thresholds (transfer balance cap, Division 296 threshold, deeming and assets thresholds) carry no period; Age Pension amounts stored per fortnight say **a fortnight**. Rates show as percentages with only the digits stored (**1.75%**, **12%**). An offset or deduction with a maximum shows **Up to $250.00 a year**, followed by **(not in effect)** when its version has it switched off. The tax schedule is a table (**Taxable income over**, **Tax on income up to that amount**, **Rate above that amount**); LITO lists its maximum, full-offset limit, taper ends and taper rates; preservation age shows only the age of the newest cohort in the rule file, **60**, because everyone born before that cohort's start date has already reached their preservation age (roadmap D33 (19)); the older cohorts stay in the rule file and the engine; pension values by relationship are a small table (**Single**, **Couple combined** or **Couple, each**; assets thresholds add **Homeowner** and **Not a homeowner** rows). The Age Pension tapers follow Services Australia's wording for the stored per-partner values: **Income taper for each age-eligible partner in a couple**: **$0.25 for each $1 over the income free area**; **Assets taper for each age-eligible partner in a couple**: **$1.50 a fortnight for each $1,000 over the threshold**. A value the UI has no format for shows under **Other government value** with its stored numbers unformatted, and a test fails if any current rule-file value lacks a format. The Debt Recycling disclosure sends no usage count.

Raw internal identifiers such as `RULES_PROJECTED_BEYOND_KNOWN_HORIZON`, `DIV296_NOT_MODELLED`, `statutory_indexation` or repository family keys must not be the primary text shown to ordinary users.

### About these estimates

Both calculators show an **About these estimates** block in Results (self-assessment requirements 1, 3, 6, 13 and 22; Instrument 2026/41 s8(1)(e); Instrument 2022/603 s7(1)(f)). It replaces the 26 November 2026 reliance wording, which was inside **Important assumptions**.

**Placement.** FIRE Planner: directly after the primary retirement outcome and before **Investments needed when you retire** (§15 order), on every result, including a No-FIRE result. Debt Recycling: directly after the chart, before **Details** (§3A; roadmap D33 (17)). It shows whenever Results show a result, current or retained, including the example figures. It isn't shown in the no-result states of §13, where there is no estimate. It is never collapsed, uses text at full contrast, has no warning styling except the notice below, and prints (Printing, below). It is compact so the results come first (roadmap M8 item 2, D33 (12)): body text 14px, heading 16px, and a 16px top margin.

**Contents, in this order:**

1. The heading **About these estimates**, one level below the Results heading.
2. FIRE Planner, whenever the capital summary's note isn't shown (a result with no FIRE date, or one whose capital requirement couldn't be calculated, §14A Needs attention), the today's-dollars sentence, in plain text. Otherwise it is the note under **Investments needed when you retire** instead (§15; roadmap D33 (13)). It doesn't define today's dollars; **Important assumptions** line 5 does (roadmap D34). Debt Recycling's subtitle carries the full definition (§3A).

   > Amounts are in today's dollars.

3. The reliance statement, the same in both calculators:

   > These results are estimates based only on the figures and assumptions you enter. They don't consider your wider objectives, financial situation or needs, and they aren't a recommendation of any strategy or financial product. This calculator isn't intended to be relied on when making a decision about a financial product. Before making a financial decision, consider getting advice from a licensed financial adviser (an Australian financial services licensee), and for tax, a registered tax agent. For Australian residents for tax purposes. Government rules current to {rule refresh date}.

   `{rule refresh date}` is the result's `ruleCurrency.lastConfirmedRefresh` (`MODEL.md` §18, §20), formatted as **25 November 2026**. It is read from the result, never from a UI constant. About repeats the statement with the date from `RULE_REFRESH.lastConfirmedRefresh` (§3, About and methodology).

4. The limits line (self-assessment requirement 3), ending with a link, **All assumptions and limits**:

   - FIRE Planner:

     > **Main limits:** The estimate uses the same investment return every year, but real returns rise and fall, so actual results will differ. It doesn't model HELP/HECS, the Medicare Levy Surcharge, one partner retiring before the other, or minimum pension drawdowns from super. [All assumptions and limits]

     The link opens **Important assumptions** and moves focus to its summary.

   - Debt Recycling:

     > **Main limits:** The estimate uses the same investment return and interest rate every year, but real returns and rates change, so actual results will differ. It doesn't include lender or split fees, and it doesn't decide whether interest on your loan is tax deductible. [All assumptions and limits]

     The link opens **Details** and moves focus to **Assumptions and limitations** (§3A).

   Opening a disclosure this way counts as opening it (`MODEL.md` §25.1).

5. On the same line as the limits line's **All assumptions and limits** link, separated by " · " (roadmap D33 (12)), a plain link, **Choosing a financial adviser (Moneysmart)**, to `https://moneysmart.gov.au/financial-advice/choosing-a-financial-adviser`, opening in a new tab with `rel="noopener noreferrer"` and a visually hidden **(opens in a new tab)** (self-assessment requirement 22; RG 276.98). About shows the same link after its copy of the statement. It sends no usage count.

6. When the result's `ruleCurrency.overdue` is true, the **Needs attention** notice for rule currency (self-assessment requirement 13; RG 276.218–RG 276.222; M7 item 4), with the restrained warning styling of **Needs attention**:

   - FIRE Planner:

     > **Government rules may be out of date**
     >
     > The government rules were last checked on {rule refresh date}. Tax, super or Age Pension rules may have changed since then, so these results may not match the rules now in force.

   - Debt Recycling:

     > **Government rules may be out of date**
     >
     > The government rules were last checked on {rule refresh date}. Tax or Medicare rules may have changed since then, so these results may not match the rules now in force.

   The UI never compares dates: it shows the notice only from `ruleCurrency.overdue` (`MODEL.md` §20; §25). The message doesn't depend on the reason: the six-month case is always covered by an earlier change date (`MODEL.md` §20), so in practice the notice first appears on the first known change date after the refresh. The notice is static text, not a live region (§21). A test sets the session date to the day before and the day of the first known change date after the shipped refresh (19 and 20 March 2027 for the 25 November 2026 refresh) and checks that the notice is absent and then present in both calculators, and that the statement's date is unchanged.

The statement and the limits line are wording rules as well as copy: they say what is true, use only the one "consider getting advice" sentence that `MODEL.md` §26 allows, and never say **Not financial advice** on its own as the only disclosure. Do not state or imply ASIC approval, compliance with a relief instrument, or reliance on one.

### Printing

The normal browser print flow must remain usable and produce an intelligible result/assumptions summary.

There is no dedicated PDF export or compliance-retention store. The CSV and JSON exports (§16) are the way to keep a result outside the browser. In print, an expanded **Projection by year** (FIRE) or **Year by year** (Debt Recycling) shows its tables at full width with no scrolling region, in smaller text so they fit the page width, with each header row repeated on each page. Print hides at least the product header, the calculator header, section navigation, the Example scenario notice, the chart inspector, the calculator footer, the site footer (§3), the **Support Ocker Calcs** panel and calculation status, and in FIRE the input panel; Results stay visible. **About these estimates**, with the reliance statement, its rule date, the limits line and any **Government rules may be out of date** notice, always prints (self-assessment requirement 14), and the print smoke test checks it in both calculators. Disclosures print as they are on screen: a closed one stays closed. A print smoke test emulates print for both calculators with the yearly tables open, checks these rules, and makes an A4 PDF (§21).

Do not introduce server-side storage of user financial data to support printing/version retention.

## 15. Secondary Results

Secondary results explain what the retirement plan requires without exposing engine-oriented terminology.

UI labels differ from engine field names where `MODEL.md` §26 says so. Do not rename engine fields for presentation.

### Investments needed when you retire

Present one clear capital breakdown beneath the primary outcome. The numbers shown to the user must add exactly to the one authoritative headline total.

The explanations are written for readers new to FIRE (roadmap M8 item 2). The two "To cover" row labels say that each row is an amount invested at retirement, not a cost (roadmap D34). Intro under the heading:

**Super generally can't be withdrawn until age 60. Retiring before then means living mostly on money held outside super until super can be withdrawn. This is how much of that money the plan needs on your retirement date.**

Use:

- **To cover living costs until super is available**
- **To cover mortgage costs until super is available**
- **Extra capital needed after super access**
- **Total investments needed at retirement**

Do **not** show `Projection and tax adjustment` as a row of this breakdown, or anywhere else. **How this total adds up** was removed in M8 (roadmap D33, superseding D24 (1)).

Representative structure:

```text
Investments needed when you retire

To cover living costs until super is available      $642,000
To cover mortgage costs until super is available     $180,000
Extra capital needed after super access              $140,000
                                                    ─────────
Total investments needed at retirement               $962,000

Emergency cash kept aside                             $80,000
Kept separately and never used for retirement spending.
```

Note under the total, in plain text, shown whenever the total is shown, including when only the total row is shown (§14A):

**Amounts are in today's dollars.**

It is the today's-dollars sentence of §14A, About these estimates (roadmap D34).

The engine still retains the analytical living/mortgage/post-super components and internal `simulationAdjustmentReal` for diagnostics. For presentation only, absorb the entire simulation adjustment into the first displayed row while keeping its existing label:

```text
displayedLivingCostsBeforeSuper =
  preSuperLivingCapitalAtFireReal
  + simulationAdjustmentReal
```

Equivalently:

```text
displayedLivingCostsBeforeSuper =
  totalRequiredAccessibleCapitalAtFireReal
  - preSuperMortgageCapitalAtFireReal
  - positivePostSuperGapCapitalAtFireReal
```

Do not clamp the adjustment or show it in the main breakdown. It is not a tax bill and must not appear as one.

At display precision (§14 **Display precision of results**) the rendered rows must also add exactly: round the total to 3 significant figures and the mortgage and after-super rows to $100, then derive the displayed first row as the displayed total less the other displayed rows. A mortgage row or after-super row that rounds to zero is not shown. When only the breakdown failed, only the total row is shown (§14A).

The protected Emergency fund / Emergency cash kept aside is shown separately and is not added to `totalRequiredAccessibleCapitalAtFireReal`.

Use the engine's authoritative total and analytical component outputs as the source of truth. Presentation code combines those outputs only as specified above; it must not independently re-solve FIRE capital.

### To cover living costs until super is available

This is the first presentation component of the authoritative retirement-date capital requirement. It includes the internal simulation reconciliation so the user-facing breakdown adds exactly to the full retirement result.

Helper:

**Covers your living costs from your retirement date until super can be withdrawn. It includes the effect of tax, investment returns, timing, any Age Pension and the amount to leave at the end, from the full month-by-month projection.**

### To cover mortgage costs until super is available

This is the modelled mortgage capital requirement before first super access under the selected mortgage plan.

Helper:

**Covers your mortgage repayments, or paying off the loan, from your retirement date until super can be withdrawn.**

### Extra capital needed after super access

When the analytical signed later-retirement funding gap is positive, include its FIRE-date capital value as the **Extra capital needed after super access** explanatory row above.

Helper:

**Super isn't projected to cover all later spending on its own, so this extra amount is needed at retirement for those later years.**

Do not label this as a contribution recommendation.

### Emergency cash kept aside

Show the protected Emergency fund separately from the investment total.

Helper:

**This cash remains set aside throughout the calculation.**

### Retirement funding after super becomes available

Use this heading for the household-level later-retirement funding position. It covers the later years as super becomes accessible for drawdown.

Helper beneath the heading:

**Once super can be withdrawn, it adds to your other investments to pay for retirement. This shows whether the projection has more than the later years need, or needs extra at retirement.**

Only the household-level later-retirement funding position sits above the Retirement assets graph.

Do not move person-specific Super access/balance detail with it.

This block is never nested beneath You or Partner.

#### Positive result

Where a later-retirement top-up is required, show a compact confirmation:

```text
Retirement funding after super becomes available

Extra capital needed              $6,100
Already included in Investments needed when you retire.
```

The amount is the displayed **Extra capital needed after super access** row.

#### Zero result

The block is not shown.

#### Negative result

Show:

```text
Retirement funding after super becomes available

Estimated surplus                 $65,000
Projected super and other investments are more than the later years need.
This surplus can't be spent before super can be withdrawn, so it doesn't reduce the investments needed when you retire.
```

Use the absolute value of `postSuperFundingGapAtFirstAccessReal`.

Do not describe this as a simple “super account surplus”. This result covers the later retirement period as each person's super becomes available for withdrawals.

### Debt recycling tax benefit

When FIRE **Debt recycling** is enabled and a final retirement date exists, show one compact supporting metric:

```text
Estimated tax benefit from deductible interest      $X
```

Helper:

**Estimated reduction in household tax from modelled deductible mortgage interest between now and your retirement date.**

Use the engine-provided cumulative today's-dollar value. Do not label it **interest refunded** and do not include ordinary investment-tax refunds or CGT in this metric.

Omit the row when Debt recycling is Off or there is no final `fireDate`.

Keep this as a supporting result, not a new headline card or dashboard.

### Sequence risk

Show **Sequence risk** after both retirement graphs and before person-specific **Super access** detail.

Intro copy:

**Stress-tests your retirement date against poor returns early in retirement. The returns in brackets apply from the first year of retirement; later returns bring the first 10 years back to your expected average. These are fixed scenarios, not forecasts or probabilities.**

Show exactly four rows in this order, each scenario's fixed early returns in brackets after its name (roadmap M8 item 3), with a typographic minus:

```text
Expected returns
Early downturn (−10%, 0%)
Market crash (−40%)
Extended downturn (−13%, −17%, −20%)
```

Each row's accessible name uses the same label.

Status wording:

- successful scenario: **Pass**,
- first unfunded month: **Runs short at age 81** for a single person, **Runs short Mar 2078** for a couple,
- all monthly spending funded but ending target missed: **Below ending-balance target**.

Do not show an aggregate pass count, success percentage, confidence score, probability or pass-count-based risk grade.

If a positive reserve is configured and a valid retirement date exists, show:

```text
Retirement cash reserve       $120,000
```

This is the full selected reserve. Never include Emergency cash and never present a partial target as successful.

Each scenario row expands to show its diagnostics (`MODEL.md` §6.1.6; roadmap D33 (2), (3)). All amounts are in today's dollars.

A scenario that runs short:

```text
First funding shortfall       Jun 2043
Spending not covered          $395,000 over 46 months
Retirement cash used          $82,000
Cash reserve exhausted        Yes
```

A scenario where every month is funded (**Pass** or **Below ending-balance target**):

```text
Lowest assets available to spend   $10,800 (Oct 2044)
Projected ending assets            $530,000
Target ending balance              $600,000
Retirement cash used               $82,000
Cash reserve exhausted             No
```

- **First funding shortfall** is `failureDate`, as month and year.
- **Spending not covered** is `unfundedSpendingReal` with `unfundedMonthCount` (**over 1 month** in the singular).
- **Lowest assets available to spend** shows only when every month is funded. It is `minimumAccessibleAssetsReal` with `minimumAccessibleAssetsMonth`: money that can be reached at that date (outside super, the retirement cash reserve, and super of each person who can access it), never locked super.
- **Projected ending assets** isn't shown for a scenario that runs short, because it assumes unpaid spending stays unpaid.
- **Target ending balance** (the **Amount to leave at the end** input, in today's dollars) shows only for **Below ending-balance target**.
- **Retirement cash used** and **Cash reserve exhausted** show only when a retirement cash reserve is selected.
- **Lowest invested balance** is removed.

There is no **How these stress tests work** disclosure (removed in M8). The reserve's behaviour is explained in **Your plan** (§10A, Retirement cash reserve) and **Important assumptions**, and the fixed paths are in the row labels.

Do not expose internal `referenceMarketIndex` state or calculated recovery-rate arithmetic.

A failed stress scenario remains informational. It does not move or invalidate the base Estimated retirement date and does not trigger a generic calculation-error banner.

### Capital surplus / shortfall at the retirement date

Do not show a routine capital surplus/shortfall metric alongside a valid retirement result.

At the selected retirement date the model has, by definition, found a qualifying candidate. Any small positive excess can reflect monthly search granularity and is not a useful headline planning result.

If no retirement date is found, use the dedicated No-FIRE state and relevant failure/shortfall diagnostics.

### Secondary-results order

Use this order:

```text
Primary retirement outcome
About these estimates (§14A)
Investments needed when you retire
Retirement funding after super becomes available — household result only
Retirement assets
Retirement funding
Sequence risk
Super access — person-specific access dates and balances
Later-life outlook / Age Pension
Planning context
  Investments needed to retire today
Projection by year
Export
Assumptions / warnings / government-rule detail
Results foot links (§3)
Support Ocker Calcs (§3)
```

The final disclosure group contains **Needs attention** (where a current valid result still exists), **Important assumptions** and **Government values used**. Hard invalid-input and calculation-error states remain surfaced through the calculation-status/error treatment and are not deferred merely because routine result disclosures sit at the bottom.

The household-level later-retirement funding position must never be nested beneath You or Partner.

### No standalone mortgage-at-retirement Results section

Do not show a separate **Mortgage when you retire** Results section.

The retirement mortgage strategy remains a control under **Your plan**. Mortgage effects appear only where they help explain the retirement result:

- the mortgage component within **Investments needed when you retire** where applicable;
- mortgage spending in the **Retirement funding** chart while repayments continue;
- a mortgage-paid-off event marker where relevant;
- the selected strategy in **Your plan** itself.

Do not add a separate Results block for projected mortgage balance, projected offset balance, offset available for payoff, remaining payoff from investments, or retirement treatment. Those are implementation/decomposition details unless already required to explain another approved result.

### Retirement graphs

Secondary Results include two restrained time-series graphs placed after
**Investments needed when you retire** and the household-level **Retirement funding after super becomes available** result, and before **Sequence risk**.

**Sequence risk** follows both graphs. Person-specific **Super access** and later-life detail follow Sequence risk.

The two graphs have distinct jobs:

1. **Retirement assets** — where retirement capital sits and when it becomes accessible.
2. **Retirement funding** — how much the household spends and how much the invested portfolio must actually provide.

Do not combine these into one overloaded chart.

#### Retirement assets

Title: **Retirement assets**

Show:

- **Assets available to spend** as the primary series.
- **Investments outside super** as a visually subordinate secondary series.
- **Cash reserves** as an additional restrained series where the model exposes
  ring-fenced cash.

Before super access, inaccessible super must not be included in **Assets available to spend** merely because it exists.

When a person's super becomes accessible, the accessible-assets series steps up by that newly available capital. A couple can show a separate step for each person.

The non-super series follows the modelled projection: it shows the bridge drawdown and does not step up when super becomes accessible.

**Cash reserves** shows the modelled mortgage-offset and cash-reserve state separately from ordinary investments. From `fireDate` onward it also includes the dedicated retirement cash reserve.

Cash-reserve behaviour before retirement follows the working-period strategy, not the retirement mortgage choice.

When **Prioritise offset** is On:

- Cash reserves includes the Emergency fund plus retained useful excess offset;
- future working surplus can increase Cash reserves until useful offset capacity is full;
- principal reduction can release excess offset to ordinary/direct non-super;
- the Emergency fund remains separately protected.

When **Debt recycling** is On, or when both working strategies are Off:

- current excess offset is reallocated at model start under the selected rule;
- Cash reserves therefore shows the Emergency fund only until any retirement cash reserve is created.

If **Pay off when you retire** is selected, any offset cash above the Emergency fund that still exists at `fireDate` is applied to the opening mortgage payoff and Cash reserves falls accordingly. The Emergency fund remains.

Use the series label **Cash reserves**.

The chart inspector decomposes it into:

- **Retirement cash reserve**
- **Emergency cash kept aside**
- **Excess offset**

Do not label the whole series **Emergency fund** and do not imply it is ordinary spendable non-super wealth.

The dedicated retirement cash reserve joins this series only from the final `fireDate`; do not model a pre-retirement cash buildup in chart code.

If the selected mortgage treatment pays the mortgage off at retirement, the
capital impact shows in the modelled asset balances. Do not add
a fake annual-spending spike for a lump-sum mortgage payoff.

Use existing modelled projection/accessibility data. Do not reimplement
preservation-age or super-access rules in chart code.

Event markers, where applicable:

- FIRE
- You — super accessible
- Partner — super accessible
- Mortgage paid off
- Estimated first Age Pension payment

Do not add separate super-balance lines; the Super access section gives person-specific balances at access.

#### Retirement funding

Title: **Retirement funding**

Context: **Annual amounts in today's dollars**

Begin this graph at the effective user-facing **FIRE date**, not the as-of date.
Before retirement, salary is funding the household and a zero
portfolio-withdrawal line adds little useful information.

If Work longer after reaching FI is enabled, begin this graph at the later planned
FIRE date used by the rest of the headline results.

Show two series:

1. **Total household spending**
2. **Withdrawn from investments**

##### Total household spending

Total household spending represents the household's modelled cash spending burden.

Include:

- modelled living expenses;
- scheduled mortgage repayments while applicable;
- mortgage fees while applicable.

Do not include tax itself in Total household spending.

Do not include a lump-sum mortgage payoff as an annual spending spike. A payoff
at retirement is a capital event.

Mortgage repayments appear in this graph, and the Spending input section tells users not to enter mortgage repayments there. The graph combines
the separately modelled Spending and Mortgage cash flows for presentation.

This gives a visible drop in Total household spending when a continuing
mortgage is fully repaid.

##### Withdrawn from investments

Show:

**Withdrawn from investments**

This is the regular amount actually withdrawn from investable retirement assets
to fund the household cash shortfall after modelled non-portfolio income such as
Age Pension.

Use the engine's actual retirement-withdrawal output.

The calculator does **not** separately gross-up each non-super withdrawal for CGT or another generic investment tax. Investment tax is estimated through the derived return treatment in `MODEL.md`, including the simplified future-CGT drag. The one exception is a sale of opening holdings that carry the optional opening embedded gain: that sale is grossed up for its tax as `MODEL.md` §7.9.4A defines.

Therefore Total household spending and Withdrawn from investments can legitimately be the same while there is no Age Pension or other modelled non-portfolio cash income.

Do not manufacture a difference merely because super becomes accessible.

The tax benefit of the super environment is represented through the engine-derived effective returns for non-super, super accumulation and retirement phase and appears in the **Retirement assets** trajectory, not through a fake funding gross-up.

Withdrawn from investments falls below Total household spending when actual modelled
non-portfolio income, such as Age Pension, supplies part of the household cash
requirement.

Exclude the start-of-retirement lump-sum mortgage payoff from this regular
funding line. That is a capital transition shown through the FIRE capital
decomposition and Retirement assets graph.

##### Real-dollar presentation

The Retirement funding graph is in today's dollars so ordinary inflation does not obscure meaningful changes.

An expense item that tracks inflation with no real multiplier change stays flat in today's dollars.

A fixed **nominal** mortgage repayment is different: its real burden
gradually declines over time before dropping away when the mortgage ends. Do not
"correct" this economically valid decline into a flat real line.

To make that shape understandable, the chart inspector decomposes Total household spending:

```text
Total household spending   $164,959
  Living expenses          $121,000
  Mortgage                  $43,959

Withdrawn from investments $164,959
```

The chart uses the engine's real projection values (`MODEL.md` §17), annualised by multiplying the monthly amount by 12. Chart code never deflates nominal values or applies its own inflation model.

##### Event markers

Use major retirement events where applicable:

- FIRE
- Mortgage paid off
- You — super accessible
- Partner — super accessible
- Estimated first Age Pension payment

Events in the same month share one marker and are listed together in the inspector.

#### Graph interaction and styling

Both graphs are calm, analytical and subordinate to the primary retirement date and the **Total investments needed at retirement**.

Use:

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

The inspector shows the date, each visible series value and the events in that month. It omits decomposition rows that are zero for the selected point.

If a range/zoom slider is present, style it as a subordinate chart control rather than with the same visual weight as the primary data series. At approximately 1280px and below, allow legends to wrap or reposition cleanly instead of compressing the plot or forcing heading collisions.

Each graph has a keyboard-operable **Inspect month** slider over every monthly point, with a readout and a screen-reader summary of the range and events. The graph's `svg` has `role="img"` and an accessible name from the graph title, with the summary as its description. The slider's `aria-valuetext` is the same date text the readout shows, such as **1 Mar 2040**. The readout is a live region (`aria-live="polite"`) only while its slider has keyboard focus, and `aria-live="off"` otherwise, so a recalculation never announces it (§21).

Both graphs plot every projected month, so super-access, mortgage-payoff and first Age Pension events are never sampled away.

### Planning context

Keep low-priority scenario context near the bottom of Results, after later-life detail and immediately before the final assumptions/warnings/government-value disclosures.

Use a compact tertiary block:

```text
Planning context

Investments needed to retire today                 $X
```

**Plan runs until the younger person reaches** was removed in M8; the plan-through age is an input (§10).

Do not show **Amount to leave at the end** as a standalone Results row. The target remains an input and part of FIRE and Sequence-risk feasibility, and appears in the detail of a **Below ending-balance target** scenario result.

Do not duplicate the Planning-context value in the primary retirement outcome.

### Person-specific Super access detail

Keep the person-specific **Super access** section below the two retirement graphs:

```text
Super access

You
Expected super access             Mar 2049
Estimated balance at access     $1,087,729

Partner
Expected super access             Jan 2052
Estimated balance at access       $700,874
```

Do not display the predictable access age alongside the date. When a person's access date is on or before `fireDate`, show **Already accessible** instead of the date. When it is after the plan end (`projectedBalanceAtAccessReal` is `null`), show the access date and **After plan end** in place of the balance. A person whose super was accessible before the plan starts shows **Already accessible** and the balance the engine gives for the first projection month.

Do not place the household-level top-up/surplus result under You or Partner.


### Other secondary context

Show additional context only where it materially helps explain the FIRE result:

- the person-specific **Super access** section below the graphs
- each person's super access date
- each person's projected super balance at access
- estimated first Age Pension payment
- target ending balance
- projected ending balance
- planned-retirement information when additional work after FIRE applies

#### Estimated first Age Pension payment

Show **Estimated first Age Pension payment** in **Later-life outlook**, with the helper **Subject to eligibility and future rules.**

It is the first projected month in which the household's modelled Age Pension (`agePensionReal`) is above zero, not the statutory Age Pension age. `ProjectionMonth` exposes Age Pension at household level only, so the result is household-level; UI code never allocates it to a person.

States:

- first positive payment in a later month → that month, for example **Mar 2063**;
- positive payment in the first projected month → **Already receiving**;
- no positive payment within the projection → **Not projected** (not **Never**, because the model only covers the projection horizon).

Derive it from the projection rows only. Do not reimplement Age Pension eligibility, means testing or payment rules in frontend code.

Do not give these values equal visual weight to **Total investments needed at retirement** or the
primary Estimated retirement date.

Detailed engine-oriented values such as accessible non-super at FIRE, raw
pre-super capital components, signed post-super gap values, and candidate search
surpluses belong in detailed/diagnostic views unless needed to explain an
exceptional state.

---

## 16. Detailed and Diagnostic Results

Detail is progressively disclosed and never competes visually with the primary outcome. Results provide it through:

- the **Inspect month** readout on both retirement graphs (§15), which gives every month's series values and their decompositions;
- the expandable Sequence risk rows (§15);
- **Needs attention**, **Important assumptions** and **Government values used** (§14A).

- **Projection by year** and **Export** (below).
There is no developer diagnostics view in Results. The engine's other returned detail (other `PersonProjection` fields such as concessional headroom, `ruleSetSummary` beyond §14A, `assumptionsSummary`, `validation`, search and performance diagnostics) is not shown.

### Projection by year

One collapsed **Projection by year** disclosure (`projection_by_year`, `MODEL.md` §25.1), shown for every result, including a result with no FIRE date. It displays the rows of `buildProjectionYears` (`MODEL.md` §17.2) and does no arithmetic (§25).

At its top, a two-option segmented control, a labelled radio group, **Today's dollars** (default) and **Future dollars**, chooses the basis. The choice is not saved. Switching changes the amounts but never the rows. Helper text:

> **Each row is a financial year, July to June, and balances are at its end. Future dollars are the amounts in the year they happen, which is how tax thresholds are set. Employment income after tax includes any tax benefit from deductible interest. The monthly projection export has every account and line.**

Each row is labelled by financial year (**2026–27**). A partial first or last row adds its months (**2026–27 (from Dec 2026)**, **2089–90 (to Aug 2089)**). The row with `retiredFromMonth` shows **Estimated retirement: Mar 2041**. The row with `firstUnfundedMonth` is marked **First unfunded month: Aug 2058**, with the helper **From this month, the projection can't fund every cost. Later rows assume the shortfall stays unpaid.** Each row shows each person's age at its end in whole completed years, from `exactAgeAtEndByPerson`.

The disclosure holds one table (decided 27 November 2026, replacing the per-topic and per-account tables), caption **Projection by year**, one row per financial year, with these columns in order:

| Column | Field (`MODEL.md` §17.2) |
| --- | --- |
| **Year** (the row label above, with ages and markers) | — |
| **Employment income after tax** | `household.employmentIncome` |
| **Age Pension** | `household.agePension` |
| **Total household spending** | `household.householdSpending` |
| **Withdrawn from investments and super** | `household.retirementPortfolioWithdrawals` |
| **Investments outside super** | `closingTotals.outsideSuper` |
| **Super** | `closingTotals.super` |
| **Cash** | `closingTotals.cash` |
| **Mortgage debt** | `closingTotals.mortgageDebt` |

A column is left out when its field is zero in every row (unrounded); **Year** is always shown. The column labels match the retirement graphs' **Inspect month** labels where they overlap (§15).

The monthly projection CSV (below) names each ledger line as follows; this table is no longer used on screen:

| Ledger line (`MODEL.md` §17.1) | Label |
| --- | --- |
| `investmentReturn` | Investment return |
| `surplusInvested` | Savings invested |
| `excessOffsetReleased` | Released from offset |
| `investmentTax` | Investment tax or refund |
| `soldForSpending` | Sold to fund spending |
| `soldForMortgagePayoff` | Sold to pay off mortgage |
| `soldForReserve` | Moved to retirement cash reserve |
| `contributions` | Contributions |
| `contributionsTax` | Contributions tax |
| `division293` | Division 293 tax paid from super |
| `withdrawnForSpending` | Withdrawn for spending |
| `withdrawnForMortgagePayoff` | Withdrawn to pay off mortgage |
| `withdrawnForTax` | Withdrawn to pay tax |
| `phaseTransfer` | Moved to retirement phase (accumulation) / Moved from accumulation (retirement phase) |
| `surplusRetained` | Savings kept in offset |
| `released` | Released to investments |
| `usedForMortgagePayoff` | Used to pay off mortgage |
| `carved` | Set aside from investments |
| `interest` | Interest charged |
| `repayment` | Repayments |
| `recycled` | Converted to deductible (private) / Converted from private (deductible) |
| `reclassified` | Converted from deductible (private) / Converted back to private (deductible) |
| `paidOffFromOffset` | Paid off from offset |
| `paidOffFromAssets` | Paid off from investments and super |

Amounts are whole dollars, an exception to the $100 detail rounding (§14, `MODEL.md` §26). Decreases show with a minus sign. The table uses `<th scope>` headers. It scrolls sideways inside its own region when it is wider than the screen, with the year column fixed (§17); the region is focusable (`tabindex="0"`) and named after its table so a keyboard user can scroll it. The disclosure follows the calculation phase like the rest of Results (§13).

### Export

An **Export** group, after **Projection by year** and before the assumptions disclosure group (§15 order), holds two buttons and one line of text:

- **Download monthly projection (CSV)** saves `ocker-calcs-fire-projection-<asOf>-v<version>.csv`;
- **Download scenario summary** saves `ocker-calcs-fire-summary-<asOf>-v<version>.json`;
- **These files contain the figures you entered, including dates of birth. They're created on this device and aren't sent anywhere.**

`<asOf>` is the as-of date as `YYYY-MM-DD` and `<version>` is `modelVersion`. The buttons are enabled only while Results are up to date (§13), including a result with no FIRE date; otherwise they are disabled, with the visible text **Available when results are up to date.** tied to them by `aria-describedby`. Each click makes the file in the page, saves it through an object URL that is revoked after the click handler returns, and then sends one `export` event (`MODEL.md` §25, §25.1). Nothing else is sent, and nothing about the export is saved.

**Monthly projection CSV.** RFC 4180: comma-separated, CRLF line endings, UTF-8 without a byte-order mark, fields quoted only when they contain a comma, quote or line break. One header row, then one row per `buildProjectionExport` row (`MODEL.md` §17.2), in future dollars. Amounts are to the cent with a `.` decimal point, no thousands separator and no currency sign; decreases are negative. Columns, in order:

1. **Month** (`YYYY-MM`), **Retired** (`yes` or `no`, from `hasRetired`), **Today's-dollar factor** (to 10 decimal places);
2. for each person in `inputs.people` order, **<Person>: age** (completed years at the month's transaction date, as the engine's `exactAge`);
3. for each person, **<Person>: gross employment income**, **income tax**, **Medicare levy**, **net employment income**, **contributions**, **contributions tax**, **Division 293 tax**;
4. for each ledger account, in this order: for each person in `inputs.people` order, **Investments outside super**, **Super (accumulation)** and **Super (retirement phase)**; then **Emergency cash kept aside**, **Excess offset**, **Retirement cash reserve**, **Mortgage: private debt** and **Mortgage: deductible debt**: **<Account>: opening**, one column per ledger line it uses in the order of the line-label table, and **<Account>: closing**. Person accounts are headed **<Person>: <Account>**, for example `You: Investments outside super: investment return`;
5. **Household: employment income** (net employment income plus the deductible-interest tax benefit, so it can exceed the people's total), **tax**, **investment tax in retirement**, **living expenses**, **mortgage**, **Age Pension**, **total household spending**, **withdrawn from investments and super**, **unfunded**.

Line labels are those of the line-label table above, in sentence case after the first word. An account or line column is included only when it is present with a value other than 0 in some engine row. A spreadsheet total of a row's flows can differ from the closing balance by a few cents from rounding.

**Scenario summary JSON.** `JSON.stringify(summary, null, 2)` of an object built with keys in this order, with no trailing newline; dates are the engine's ISO date strings and absent optional fields are left out:

```json
{
  "format": "ocker-calcs-scenario-summary",
  "formatVersion": 1,
  "calculator": "fire",
  "modelVersion": "2026.12.0",
  "asOfDate": "2026-11-27",
  "ruleVersions": { "tax": [], "medicare": [], "super": [], "pension": [] },
  "inputs": {},
  "results": {}
}
```

`ruleVersions` is each family's `versionsUsed`. `inputs` is the engine input exactly as it was calculated, not the draft. `results` holds the unrounded headline fields: `financialIndependenceDate`, `strategyReadyDate`, `fireDate`, `fireAgeByPerson`, `fireNumberTodayReal`, `capitalRequirementAtFire`, `projectedEndingBalanceAtFireReal`, `firstUnfundedMonthInProjection`. There is no export timestamp, so the same result always gives the same file. The Debt Recycling summary has the same shape with `"calculator": "debt_recycling"`, its tax and Medicare versions, and `results` holding `comparisonDate`, the selected loan-split strategy, and for each card its projected after-tax wealth (nominal and today's dollars) and its difference from Prioritise offset, using the result's field names (`DEBT_RECYCLING.md` §21.1). Import is a later milestone (`ROADMAP.md` D8).

Warnings must be rendered, not merely returned by the engine, through the §14A levels. Raw warning codes are never primary user-facing copy. A material correctness warning (`AUTHORITATIVE_SIMULATION_INCONSISTENCY`, `SOLVER_FAILED_TO_BRACKET`, `UNSUPPORTED_RULE_INDEXATION`) is always shown under **Needs attention** when a result is displayed.

---

## 17. Responsive Behaviour

Product-level navigation and calculator-local navigation are different systems and can respond differently.

### Wide desktop — 1101px and wider

Use:

- full product header with direct calculator links;
- persistent FIRE-local section navigation;
- active input section and Results visible simultaneously;
- Results as the widest workspace region (just above 1100px the two columns are close to equal width, and Results becomes the wider one from about 1180px);
- sticky or persistent primary retirement result where useful;
- projection tables scrolling only within their own region when required.

There is no permanent FIRE explanation above the workspace, so the workspace starts high in the first viewport.

### Compact desktop / tablet — 801px to 1100px

Do not preserve the desktop side-by-side form/Results layout by shrinking both columns.

Use:

- full product header where `Home`, available calculator links and `About` still fit comfortably;
- FIRE-local navigation beside or above the active input;
- the active input section at a comfortable reading width;
- Results below the input workspace at full available width;
- Results must follow the active input content naturally; do not preserve a desktop workspace `min-height` that creates a large blank gap before stacked Results;
- charts wide enough for readable labels and tooltips.

Do not introduce Inputs/Results tabs merely to preserve simultaneous access. The stacked flow is simpler at this width.

### Narrow layouts — 800px and narrower

Use:

- existing product identity plus one compact product-navigation menu;
- no horizontally scrolling product-level calculator tabs;
- FIRE-local sections as an accessible horizontal section bar or compact selector;
- when the local section bar scrolls horizontally, provide a visible overflow/continuation affordance so hidden sections are discoverable;
- one active input section at a time;
- Results stacked below inputs;
- calculation status in the Results region rather than the product header;
- **Sequence risk** scenario summary rows stacked in one column;
- vertically structured projections rather than compressed desktop tables; the yearly tables (**Projection by year**, §16, and Debt Recycling **Year by year**, §3A) are the exception: each scrolls sideways inside its own region with the year column fixed, and the page itself never scrolls sideways.

Within the narrow layout, spacing tightens further at 560px and narrower (FIRE) and 650px and narrower (Debt Recycling). These are the existing breakpoints in `src/App.css`, kept as `STYLE.md` §27 asks.

### No sideways page scrolling

At every width the page never scrolls sideways. With every disclosure open (other than the narrow product **Menu**), `document.documentElement.scrollWidth` is no greater than its `clientWidth`, and no visible element extends past the right edge of the viewport by more than 1px, except inside these regions, which scroll sideways on their own:

- the FIRE section bar on narrow layouts;
- **Projection by year** (§16);
- Debt Recycling **Year by year** and **Compare loan split strategies** (§3A).

Each region that scrolls sideways is named, and is focusable or contains focusable controls (§21).

### Checked widths

Layouts are checked at 1440×900, 1100×900, 1024×800, 768×1024 and 390×844 (§21, How accessibility is checked).

The application remains desktop-first. Narrow layouts must remain understandable and operable, not merely free of document-level overflow.

Sequence-risk rows must remain readable at compact widths. On narrow layouts stack scenario name and status vertically rather than forcing a horizontally scrolling SOR table. Expanded scenario detail must stack below the selected row.

### Supported browsers

Supported (roadmap D28 (12)): the current and previous major versions of Chrome, Edge, Firefox and Safari, on macOS and iOS for Safari. These are the browsers the site is checked in before each release.

Minimum versions. The calculations run in module workers (`new Worker(url, { type: 'module' })`), first supported in Chrome 80, Edge 80, Firefox 114 and Safari 15. The production build targets Vite 8's default, `baseline-widely-available`, which is Chrome 111, Edge 111, Firefox 114 and Safari 16.4 (macOS and iOS), so the minimum versions are:

| Browser | Minimum version |
| --- | --- |
| Chrome | 111 |
| Edge | 111 |
| Firefox | 114 |
| Safari (macOS) | 16.4 |
| Safari (iOS and iPadOS) | 16.4 |

Older browsers aren't supported and may not load the page. A browser without Web Workers shows the **No workers** state (§13). Private browsing works: a private window gives the site its own `localStorage` for the session, so drafts save until the window closes and are then gone. A browser where `localStorage` is unavailable or throws also works, without saving and with **Not saved on this device** after an edit (§23). M7b tests both: a fresh Playwright browser context with no stored state (the private-window case), and a page where every `localStorage` access throws. The minimums are rechecked when Vite's build target changes. Automated tests run in Chromium only (§21); the user checks the others by hand in M7c.

### Future calculator navigation

With one to three available calculators, expose them directly in desktop product navigation.

If the suite later becomes too wide for a stable header, move calculator discovery into a **Calculators** menu while keeping Home and About stable.

This future collapse must not change each calculator's local navigation or saved draft.

## 18. Visual System

`STYLE.md` is the only home of the visual system: palette and semantic colour roles, typography and tabular numerals, spacing, corner radii, borders and shadows, contrast and focus. This file defines screens, interaction, wording, persistence and privacy. Where a section of this file mentions appearance, the matching rule in `STYLE.md` applies.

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

Conceptual user-facing sections:

- Household
- Income & super
- Investments
- Mortgage
- Spending
- Returns & horizon
- Your plan

Existing internal component/file names such as `PeopleSection` or `ExpensesSection` may remain where renaming adds no value. Internal names must not determine user-facing terminology.

### Results

- `FireOutcome`
- `NoFireOutcome`
- `CapitalRequirementSummary`
- `SuperAccessSummary`
- `EndingBalanceSummary`
- `WarningsList`
- `ProjectionTable`
- `CalculationDetails`

- `SequenceRiskSummary`
- `SequenceRiskScenarioRow`
- `SequenceRiskDetails`

The UI layer must consume the engine's SOR result contract. It must not generate scenario return paths, solve recovery rates, calculate reserve targets/readiness, or recreate reserve-withdrawal logic.

A small calculation hook may coordinate validation, calculation, stale results, and exceptions.

It must call only the engine’s public API and must contain no financial logic.

Component names and exact file boundaries may evolve during implementation.

---

## 20. Frontend Dependencies

Do not introduce a large UI framework solely for this interface.

Use:

- React state and memoisation
- native HTML form controls
- native `<details>` where appropriate
- `Intl.NumberFormat`
- `Intl.DateTimeFormat`
- plain CSS using the existing build setup

The runtime dependencies are React and React DOM only. Charts, including the
**Retirement assets** and **Retirement funding** graphs and the standalone wealth
chart, are drawn as SVG in React components, with no charting library. Any new
runtime dependency needs a one-line reason in its pull request.

Frontend test dependencies may be added later where they materially improve interaction or accessibility testing.

---

## 21. Accessibility

The UI must support:

- full keyboard navigation
- logical focus order
- visible focus states
- persistent labels
- programmatic label/control association
- error messages associated with the relevant fields
- appropriate semantic HTML
- screen-reader-friendly section navigation
- responsive layouts without loss of critical information
- sufficiently large effective hit areas for text actions and disclosure summaries, especially on touch layouts
- WCAG 2.2 AA contrast targets defined in the visual system
- table headers with `scope`, and a focusable, named region for any table that scrolls sideways (§16)
- a disabled control's reason given as visible text tied to it with `aria-describedby`, not a tooltip
- every visible helper, unit, note and error inside a field row or fieldset tied to its control or group by `aria-describedby`
- one `banner`, one `main` and one `contentinfo` (the site footer, §3) landmark per view; the calculator header is not a second `banner` landmark (it is not a `<header>` element), and a calculator's own footer sits inside `main`, so it isn't a `contentinfo` landmark
- no animation or transition under `prefers-reduced-motion: reduce`

### Focus indicator

Every focusable element shows the same solid 2px Ocker Navy focus ring with a 2px offset (`STYLE.md` §12, §28). A visually hidden radio shows it on its visible option, and a number input shows it on its wrapper.

### Focus management

Focus moves only where the user expects:

| Action | Focus afterwards |
| --- | --- |
| A section-navigation button | Stays on the button, which becomes `aria-current="step"`. |
| Choosing a calculator or page from the product navigation | `#main-content`. On narrow layouts the **Menu** closes first. |
| Escape while the narrow **Menu** is open | The **Menu** closes and focus returns to its summary. |
| **Reset**, confirmed or cancelled | Stays on **Reset**. |
| **Dismiss** on a notice | `#main-content`. |
| **Use maximum included amount** | The extra contribution input it changed. |
| **+ Add expense** | The new expense's name field. |
| **Remove** on an expense | The name field of the expense that takes its place, or of the previous one if it was at the bottom; **+ Add expense** when none remain (as now). |
| **How the FIRE calculation works**, **How the calculation works**, **How the calculators have been checked** | The target section (`#fire-methodology`, `#calculator-checks`), or its heading from the Results foot link, as now. |
| A site footer link to **Terms**, **Privacy** or **Changes**; **Privacy and usage counts** on Home or About | `#main-content` of the new view. |
| **About the example figures** (the Example figures link) | The summary of the **About the example figures** disclosure, now open (§10, §3A). |
| The Terms page's **Changes** link | `#main-content` of the Changes view. Its **How the calculators have been checked** link moves focus as in the **How the calculators have been checked** row. |
| The crash screen appearing (§23) | The **Something went wrong** heading, which has `tabindex="-1"`. |
| **All assumptions and limits** | FIRE: the summary of **Important assumptions**, now open. Debt Recycling: the **Assumptions and limitations** heading inside **Details**, now open. |

Tab order follows the visual order and the DOM order. No element has a positive `tabindex`. There is no skip link: the header has six or fewer tab stops before the calculator, and the landmarks let screen-reader users jump to `main`.

### Units for screen readers

A number input whose visible `$` or `%` adornment is hidden from assistive technology has a visually hidden unit, **dollars** or **percent**, as the first item in its `aria-describedby` (§11).


### Live recalculation and assistive technology

Dynamic recalculation must not cause the entire results workspace to be re-announced by assistive technology on each update.

Use a single concise polite status region, such as `role="status"` or an equivalent `aria-live="polite"` implementation, for meaningful calculation-state or result changes. No other polite or assertive region on the page changes on a recalculation. A chart readout is an `<output>`, which is a status region by default, so it has `aria-live="off"` except while its slider has keyboard focus (§15).

Announcements must:

- be concise
- not move keyboard focus
- avoid announcing the entire results panel
- avoid creating a backlog of repetitive messages during rapid editing
- coalesce or suppress low-value intermediate updates where appropriate

Examples of suitable messages include:

- `Calculating…`
- `Results updated.`
- `Results updated. FIRE date is March 2040.`

Do not announce all four SOR results on every keystroke. Scenario name and status must be programmatically understandable together, for example `Market crash: Runs short at age 81.` Expanded scenario detail must use keyboard-accessible disclosure semantics.

The exact content must reflect the importance of the change without becoming noisy during normal modelling.

Accessibility must be checked as each UI layer is implemented rather than added at the end.

### How accessibility is checked

Playwright, in Chromium, checks:

- **Tab walk.** On Home, About, Terms of use, Privacy, Changes, FIRE Planner and Debt Recycling at 1440px and 390px, Tab moves forward through the page in document order, every stop is visible and shows the focus ring, the walk reaches **Reset** in each calculator, and on every page it reaches the site footer's last link.
- **Focus management.** Each row of the table above.
- **Descriptions.** An audit finds no visible helper, unit, note or error text (`.field-help`, `.field-error` and the other helper, unit and note classes the T2 brief lists) inside a field row or fieldset that is not referenced by `aria-describedby`, and no `aria-describedby` or `aria-labelledby` that points to a missing id. It runs on valid and invalid drafts of both calculators.
- **Widths.** Every page at each width in §17, with every disclosure open except the narrow product **Menu**, passes the no-sideways-scrolling rule, and its layout matches §17. A full-page screenshot of each page at each width is saved as a test artifact for review. Screenshots are not committed as baselines.
- **Targets and live regions.** Hit areas meet §11, and after an edit each calculator has exactly one active polite live region. An element counts when its `aria-live` is `polite`, or when it has `role="status"` (an `<output>` counts as `role="status"`) and no `aria-live="off"`.
- **Print.** The print smoke test in §14A.

A unit test checks the colour-token contrast pairs (`STYLE.md` §28). Automated accessibility engines such as axe-core are not a dependency; they may be run by hand as a discovery pass.

---

## 22. Open Design Decisions

The following remain implementation-detail choices rather than unresolved product semantics:

- whether the compact-width layout uses a simple stack or an Inputs/Results view switch;
- exact visual treatment of the Example scenario notice;
- exact accessible affordance used for deeper field methodology.

The following decisions are **closed for v1**:

- use **Your plan** for strategy controls;
- Extra super contributions has one household On/Off control with independent per-person values;
- Off retains draft values but passes zero to the engine;
- current-year extra contribution above modelled headroom is invalid for calculation and is never silently clamped;
- mortgage-at-retirement and extra-work choices belong in Your plan;
- Age Pension is not a strategy toggle;
- retirement-spending multipliers are presented as percentages;
- expense inflation is set by plain-language choices plus an optional custom percentage, not raw multipliers;
- items needing attention, important assumptions and government-value detail are presented as separate levels;
- retirement cash reserve belongs in **Your plan** and is expressed in whole months;
- zero months means no dedicated reserve;
- Emergency cash and retirement cash reserve remain separate;
- SOR is deterministic scenario testing, not Monte Carlo;
- the selected reserve can delay strategy readiness/final retirement while SOR scenario outcomes themselves never move the date;
- no pre-retirement zero-return reserve accumulation is modelled;
- a valid reserve-aware retirement date requires the full selected reserve;
- Expected returns plus three fixed stress scenarios are shown with no aggregate pass probability;
- reserve protection uses the underwater non-super reference-market trigger, including zero/positive recovery periods;
- reserve protection ends permanently on first recovery and is not automatically replenished;
- no SOR-specific chart is added in this release;
- SOR scenario definitions are not user-editable.

## 23. Local Persistence and Data Privacy

Each calculator saves its input draft automatically in browser `localStorage`, so a refresh or a later visit on the same browser profile restores it. Nothing is sent to a server to implement persistence. This section implements the browser side of `MODEL.md` §25.

### Storage

| Calculator | `localStorage` key | Schema version written | Versions restored |
| --- | --- | --- | --- |
| FIRE Planner | `fire-calculator:scenario` | 10 | 6–10 |
| Debt Recycling | `fire-calculator:debt-recycling-scenario` | 2 | 1–2 |

Each key holds JSON `{ version, draft }`. The FIRE value also holds `uiMeta.investmentReturnMigrationAcknowledged` for the notice below.

One other key, `fire-calculator:analytics`, holds the string `off` while the user has turned usage counts off (Usage counts, below; `MODEL.md` §25.1). Otherwise it is absent. It holds no identifier, and its value is the same for everyone who turns usage counts off. Neither reset nor the crash screen's **Clear saved data** removes it.

Nothing else is stored, and nothing is stored in `sessionStorage`, cookies or IndexedDB.

A calculator saves its draft on every draft change once the user has edited it. While the untouched example is shown, nothing is saved. A calculator with a saved draft restores it on load instead of the example.

Tabs are not synchronised: each tab keeps its own draft in memory and saves it on change, so the last save wins.

If `localStorage` is unavailable or a read or write throws, the calculator still loads and calculates from the example or the in-memory draft; it does not save and does not say **Saved on this device**. Every storage access is guarded, including reading the `localStorage` property itself, which throws when the browser blocks site data. If reset can't remove the saved draft, it still restores the example in memory and says **Example figures**, with a restrained notice: **Your saved scenario couldn't be deleted from this device.**

### Persist

Persist the user-editable draft state needed to restore the scenario, including UI-only state that changes interpretation:

- FIRE Planner: **Your home**, the owner of future investments outside super, expense frequency, the household-level Division 293 payment-source choice, `retirementCashReserveMonths`, the optional Current unrealised capital gain, Prioritise offset, Debt recycling, Current deductible debt, Current debt-recycled investments and the DR owner choice. Separate Division 293 choices for each person are not persisted.
- Debt Recycling: every input in §3A, the two ownership choices and the loan-split strategy. The interest-rate term anchor (`DEBT_RECYCLING.md` §5.1) is not saved; it is derived again from the restored balance, rate and repayment.

When Debt recycling is Off, its conditional values stay in the draft and are saved, so turning it back on restores them. While it is Off, the draft-to-domain adapter passes zero deductible debt and zero current debt-recycled investments to the engine.

Do not persist calculation status, worker state, stale flags or derived chart data.

The as-of date is derived from the user's local calendar date for each session and is never restored from a saved draft.

### Versioning and hydration

On load, each calculator:

1. reads the saved schema version;
2. migrates the draft where this section defines a migration for that version;
3. otherwise falls back to the example rather than passing incompatible data to the engine;
4. hydrates and validates through the normal draft-to-domain boundary;
5. if the hydrated draft is domain-invalid, keeps that draft visible and enters the normal invalid result state;
6. never calculates example or fallback inputs while different hydrated values are visible, and never labels such a result **Results up to date**.

A full fallback is allowed only when the visible draft and the calculation state fall back together.

FIRE Planner versions:

- **v11:** restored as saved. v11 adds each person's extra contribution choice (`extraContributionMode`: `amount` or `maxSuper`, §10A Max super; roadmap D33 (10)). A v11 person without a valid choice fails the field checks.
- **v10:** otherwise restored as saved; each person's extra contribution choice becomes `amount`, so the result doesn't change. v10 adds **Your home** (`yourHome`: `renting`, `ownWithMortgage` or `ownOutright`) in place of Homeownership, and the owner of future investments outside super.
- **v6–v9:** **Your home** is set from the saved Homeownership and mortgage: homeowner with a mortgage becomes **Own with a mortgage**; homeowner with no mortgage becomes **Own outright**; non-homeowner becomes **Renting**, with or without a saved mortgage (decided 26 November 2026). A saved mortgage is kept in the draft in every case, so choosing **Own with a mortgage** restores it. A non-homeowner draft that held a mortgage therefore no longer models it; no notice is shown. A missing future-investments owner becomes Joint 50/50, as below.
- **v9:** otherwise restored as saved.
- **v7–v8:** otherwise restored. Fields added since then take their defaults: Prioritise offset and Debt recycling Off, Current deductible debt, Current debt-recycled investments and Current unrealised capital gain blank, and the DR owner Person A.
- **v6:** otherwise the investment-return migration below.
- **Before v6:** not migrated. The draft falls back in full to the example scenario, labelled as **Example figures** (§12), with a restrained notice:

**Your saved scenario is from an earlier version of the calculator and can't be restored. The example scenario is shown instead.**

Every restore from v10 or earlier sets each person's extra contribution choice to `amount`. A restored draft of any version keeps the return assumptions and plan-through age it holds, including the earlier defaults (5.5% and 6.5%, age 95, or Debt Recycling's 5.5%), with no notice (roadmap D33 (9)).

The pre-v6 value stays in `localStorage` until the user edits a field or resets, as for any draft that can't be restored (below); nothing is saved before the first edit.

In every FIRE version restored, `nonSuperOwnershipShareForPrimaryPerson` and `assumptions.retirementCashReserveMonths`, when present, are strings; a draft where either holds another type fails the field checks.

For any restored FIRE draft, a missing `retirementCashReserveMonths` becomes 0, a missing current ownership split takes the example's split, and, in a v6–v9 draft, the missing owner of future investments outside super becomes Joint 50/50 for a couple, whatever the current split; a v10 draft without it can't be restored (decided 25 November 2026). Zero is a compatibility default, not a recommendation; Emergency cash and other strategy values are left unchanged.

Debt Recycling versions: v1 and v2 are restored. Only the fields of the current draft are restored; any other key, including v1's obsolete realisation-strategy field and any `asOfDate`, is dropped. A draft of any other version, or one that fails the field checks, falls back to the example.

In either calculator, when a saved draft exists but can't be restored, other than a pre-v6 FIRE draft (corrupt JSON, an unknown version, or a draft that fails its field checks), the calculator shows the example scenario, labelled as **Example figures** (§12), with a restrained notice:

**Your saved scenario couldn't be restored. The example scenario is shown instead.**

The unreadable saved value stays in `localStorage` until the user edits a field, which saves the new draft over it, or resets.

The pre-v6 notice and this notice appear under the calculator header, as the investment-return notice does, with a **Dismiss** button. Each stays until the user dismisses it or resets, including after the first edit. Once the new draft is saved, a reload restores it and shows no notice.

### Schema v6 investment-return migration

Schema v6 stored three effective after-tax return assumptions. They cannot be inverted into the after-fee, before-tax return, income-share and franking inputs, so the migration:

- keeps the household, mortgage, spending, super and strategy inputs;
- discards the three after-tax return fields;
- sets the return fields from the current versioned defaults, without implying that they were derived from the old values;
- for a couple, resets the current ownership split to the example's split;
- shows this notice until the user dismisses it, including after a reload:

> **Investment return assumptions updated**
>
> Review Returns & horizon. Investment tax is now estimated separately from the return you enter.

The notice state is UI-only and never becomes an engine input.

### User communication and reset

Each calculator says **Saved on this device** while the draft shown is the one held in `localStorage`, whether restored on load or saved since. While the example is shown because there is no restorable draft (§12), it says **Example figures** instead. After the first edit the draft counts as the user's, even if its values match the example. When the user has edited the draft but it couldn't be saved (storage unavailable or the write threw), it says **Not saved on this device**.

Each calculator has a reset action: **Reset calculator to example figures** (FIRE Planner) and **Reset Debt Recycling calculator**. Reset is also the action that clears saved data: it asks for confirmation, removes that calculator's saved draft from `localStorage` and restores the example. The confirmation reads:

- FIRE Planner: **Reset the calculator to the example figures? This deletes the FIRE Planner scenario saved on this device.**
- Debt Recycling: **Reset the Debt Recycling calculator to the example figures? This deletes the Debt Recycling scenario saved on this device.**

Reset removes only its own calculator's key.

### Usage counts

The Privacy page (`/privacy`, §3) has a section headed **Usage counts**. It holds this note:

**This site counts page visits, the website that linked to it (if any), which result sections are opened, exports, resets and errors, to see how the calculators are used. The figures you enter, your results and your household details are never sent. No cookies are used, and nothing that identifies you is stored on this device. The counts go to GoatCounter, which stores them in Finland and Germany. GoatCounter records the visitor's country, but doesn't store IP addresses, and it forgets which browser sent a count after 8 hours.**

Below the note is a checkbox, **Send usage counts**. It shows the user's choice and the browser's signal, not whether this build sends counts (the development server never does, and nor does any origin other than `https://ockercalcs.pages.dev`, such as a Pages preview deployment or `vite preview`; `MODEL.md` §25.1, Off). It is checked unless the browser sends Global Privacy Control or Do Not Track, the user has turned usage counts off, or the choice can't be read:

- When the browser sends Global Privacy Control or Do Not Track, the checkbox is unchecked and disabled, and the section says **Usage counts are off because your browser asks sites not to track you.** That text is tied to the checkbox with `aria-describedby`, as §21 requires for a disabled control's reason.
- Unchecking it saves `fire-calculator:analytics` as `off` and stops sending at once. Checking it removes the key.
- If the choice can't be saved or removed, it still applies until the page is reloaded, and the section says **This choice couldn't be saved on this device.**
- If `fire-calculator:analytics` can't be read on load, usage counts are off for that page load and the checkbox is unchecked, because an earlier choice can't be checked. Checking it then turns usage counts on for that page load, as a new choice, and the couldn't-save rule above applies.

Home's local-data note reads **Your calculator figures are processed and saved in this browser. No account is required.** It is followed by a link, **Privacy and usage counts**, to the Privacy page. About has the same link (§3). Each goes to `/privacy` like any view change (focus as in §21), with no URL fragment.

### Tests

Each rule in this section has a test: every FIRE version row (v11 as saved, v10 with `amount`, each v6–v9 **Your home** mapping, v9 as saved apart from that mapping, v7–v8 with their defaults, the v6 return migration and its notice) and both Debt Recycling versions; the pre-v6 fallback and its notice; in each calculator, a corrupt, unknown-version or field-check-failing draft falling back with the notice above while the saved value is kept; no save before the first edit; unavailable or throwing storage, including the **Not saved on this device** label and the notice when reset can't delete; the as-of date never restored; and reset leaving `localStorage` without that calculator's key. The browser network test is in `MODEL.md` §25.

The privacy browser tests (the network test, the Content Security Policy check and the console, URL and title checks) run against the production build served by `vite preview`, in their own Playwright project with its own web server, because the development server serves no Content Security Policy. Every production-build test answers requests to the analytics endpoint locally, with status 200 and an empty body, and records them for the wire-format check. Analytics sends only from the origin `https://ockercalcs.pages.dev` (`MODEL.md` §25.1, Off; this supersedes roadmap D23's "`vite preview` builds send real events"), so the tests that check sending load the build at that origin by answering its requests from the built files through Playwright routing, and one test at the `vite preview` origin checks that nothing is sent. Nothing reaches the provider from a test run. Any other cross-origin request is recorded and aborted. A lint rule rejects `console` in `src`, and a source scan rejects URL query and fragment access, `document.title` writes, other browser storage and network APIs in UI code. The only exceptions are the two analytics files named in `MODEL.md` §25.1 (Tests); the export download module, `src/features/calculator/downloadFile.ts`, which alone may use `Blob`, `URL.createObjectURL` and `URL.revokeObjectURL` (§16); and the route module that holds the §3 Routes table, which alone may write `document.title`, and only as one assignment from that table's fixed title strings for the view shown. The scan checks that the file has exactly one `document.title` assignment and that its value is read from the table; nothing else in it reads an input, a result or the URL beyond `location.pathname`. The route module may also call `history.replaceState` and `history.pushState` with a path from the table, and nothing else.

### Security posture

Local persistence keeps the no-server-storage architecture but is not a secure vault. Browser-local data can be read by JavaScript running on the same origin and by another person using the same browser profile.

Therefore:

- no third-party analytics or script that can read calculator state runs on the page. Usage analytics is the page's own code (`MODEL.md` §25.1);
- a Content Security Policy allows only same-origin scripts, styles and connections, plus connections to the analytics endpoint. It is a `<meta http-equiv="Content-Security-Policy">` element in `index.html`, placed directly after the charset element, with exactly this content:

  `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' https://ockercalcs.goatcounter.com/count; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'`

  A Vite plugin (`transformIndexHtml`, `apply: 'serve'`) removes the element in development, because Vite's development client needs inline scripts and styles. The development server sends no usage counts (`MODEL.md` §25.1, Off). `frame-ancestors` has no effect in a `<meta>` policy, so production also sends the same policy with `frame-ancestors 'none'` as a response header (Sharing and hosting, below). Every route's HTML file carries the identical `<meta>` policy;
- runtime dependencies follow §20;
- calculator inputs and results must never be logged;
- a top-level error boundary catches any render error and shows the crash screen (below) in place of the page, with no error details; it writes nothing to the console, and writes to storage only when the user confirms **Clear saved data**;
- persisted financial inputs must never be sent to telemetry;
- the UI must not claim that local data is encrypted or inaccessible to other users of the device.

Do not add client-side encryption without a meaningful user-held secret merely to create the appearance of stronger security.

### Crash screen

Shown by the top-level error boundary in place of the whole page after a render error (roadmap M7 item 5, D28 (10)). It replaces the D22 message. It is built from fixed strings only: nothing from inputs, state, the error or the URL appears on it or in its count. It is a plain page with the product name, then:

> **Something went wrong**
>
> This page couldn't be shown. Reload the page to try again.
>
> If it happens again, saved figures on this device may be causing it. Clearing saved data deletes the scenarios saved by both calculators, and they open with the example figures.
>
> [Reload page] [Clear saved data]
>
> Error code: render-failed
>
> [Report a problem]

- **Reload page** reloads the current address.
- **Clear saved data** asks, with the same confirmation dialog as reset (§23, User communication and reset): **Clear saved data? This deletes the FIRE Planner and Debt Recycling scenarios saved on this device. Your usage counts choice is kept.** On confirm it removes `fire-calculator:scenario` and `fire-calculator:debt-recycling-scenario` with the guarded storage helpers, never `fire-calculator:analytics`, and then reloads the page. Cancelling changes nothing. If either removal fails (the guarded storage helpers report it rather than throw), it doesn't reload and shows, below the buttons: **Saved data couldn't be deleted from this device. You can clear this site's data in your browser's settings.**
- **Error code: render-failed** is fixed text. The same failure is counted as `render_failed` (`MODEL.md` §25.1); clearing saved data sends no event.
- **Report a problem** is the site footer's mailto link (§3).
- Focus moves to the **Something went wrong** heading when the screen appears.

The screen's container keeps `role="alert"`.

Tests (in `tests/e2e/errorBoundary.spec.ts`, against the development server). The seam is the one that file already uses: Playwright `page.route` replaces a view's module, with a stub that throws on render: `**/src/features/debt-recycling/DebtRecyclingPage.tsx` for Debt Recycling, and `**/src/App.tsx` (whose default export the error boundary wraps in `src/main.tsx`) for a crash at `/fire`. No test-only code ships in `src`.

- **Render error.** With the stub in place, loading `/debt-recycling` and `/fire` shows this screen with the code `render-failed`, no text from the thrown error, nothing written to the console, and `render_failed` held for the right page (`MODEL.md` §25.1).
- **Clear saved data.** Before loading, `localStorage` holds a valid FIRE draft and a valid Debt Recycling draft that both pass hydration, plus `fire-calculator:analytics` = `off`. With the stub in place, the screen appears. Cancelling the confirmation removes nothing. Confirming removes both drafts and keeps `fire-calculator:analytics`; the test removes the stub (`page.unroute`) before confirming, so the reload shows the calculator with **Example figures**.
- **Couldn't delete.** With `Storage.prototype.removeItem` made to throw, confirming shows the couldn't-delete line and doesn't reload.
- **Corrupt draft, separately.** A corrupt or field-check-failing saved draft doesn't crash the page: it falls back to the example with the existing **Your saved scenario couldn't be restored.** notice (Versioning and hydration, above), and the crash screen doesn't appear. This is the existing hydration test, kept.

### Sharing and hosting

Production is Cloudflare Pages at `https://ockercalcs.pages.dev`, with no custom domain (roadmap D28). Production deploys automatically from GitHub when a pull request merges to `main` (Pages Git integration); other branches get preview deployments.

**Per-route HTML.** The build writes one HTML file for each path in §3 Routes: `index.html` (`/`), `fire.html`, `debt-recycling.html`, `about.html`, `terms.html`, `privacy.html` and `changes.html`, which Pages serves at `/fire` and so on. There is no `404.html`, so Pages serves `index.html` for any other path and the app shows Home (§3 Routes). Each file is the same app shell, with the identical Content Security Policy `<meta>` element (Security posture, above) directly after the charset element, and differs only in these head tags, all from that route's row of the §3 table:

```html
<title>{title}</title>
<meta name="description" content="{description}" />
<link rel="canonical" href="https://ockercalcs.pages.dev{path}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Ocker Calcs" />
<meta property="og:locale" content="en_AU" />
<meta property="og:title" content="{title}" />
<meta property="og:description" content="{description}" />
<meta property="og:url" content="https://ockercalcs.pages.dev{path}" />
<meta property="og:image" content="https://ockercalcs.pages.dev/og-image.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="Ocker Calcs: Australian FIRE and debt recycling calculators" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="{title}" />
<meta name="twitter:description" content="{description}" />
<meta name="twitter:image" content="https://ockercalcs.pages.dev/og-image.png" />
```

`{path}` is the route's path (`/` for Home). `public/og-image.png` is 1200 × 630 pixels, made from the logo and approved by the user (roadmap D28 (13)). A production-build test checks each file's CSP against the one in `index.html`, and its tags against the §3 table. The image uses the `STYLE.md` colours.

**`public/robots.txt`**, exactly:

```text
User-agent: *
Allow: /
```

**`public/_headers`**, exactly (the `Content-Security-Policy` value is the `<meta>` policy above with `; frame-ancestors 'none'` added):

```text
/*
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: accelerometer=(), autoplay=(), browsing-topics=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(), geolocation=(), gyroscope=(), hid=(), magnetometer=(), microphone=(), midi=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), screen-wake-lock=(), serial=(), usb=(), xr-spatial-tracking=()
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self' https://ockercalcs.goatcounter.com/count; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

HSTS has no `preload` (roadmap D28 (15)). A unit test checks that the header policy is the `<meta>` policy plus `frame-ancestors 'none'`. After the first deploy (M7c), the live site is checked for these headers on `/` and `/fire`, and for no Permissions-Policy warning in Chrome's console; a feature Chrome doesn't recognise is removed from the list.

**Pages settings.** The Pages project's Web Analytics setting is off, so Cloudflare injects no beacon (roadmap D23); this is confirmed on the live site in M7c and after any change to the project. The Workers static-assets setup (`wrangler.jsonc`) is replaced by Pages (M7b).

**Release tags and keeping a copy** (self-assessment requirement 15; Instrument 2026/41 s8(1)(g), 2022/603 s7(1)(i)). Every merge to `main` is a production deploy and gets an annotated git tag, `release-YYYY-MM-DD` (with `-2`, `-3` for a second or third release that day), whose message gives `MODEL_VERSION`, pushed to GitHub after the merge. The date is the one in that release's Changes entry (§3) when it has one. The repository, with its tags and lockfile, is kept for at least 7 years after the site is last available, or an archive that can be built from the lockfile is kept for that time.

**Rollback.** A bad deploy is rolled back in the Cloudflare dashboard: Workers & Pages, the Pages project, Deployments, then **Rollback to this deployment** on the last good production deployment. The fix then follows as a normal pull request, and the merge that ships it deploys over the rollback.

---

## 24. Implementation Sequence

Implement this new-user UX revision in small, reviewable stages without changing financial-model calculations.

### Stage 1 — Product framing and navigation

- add the generic product shell, Home and calculator-level navigation;
- add explicit Example scenario onboarding;
- rename navigation to the approved information architecture;
- add **Your plan**;
- preserve the existing live Results workspace on wide desktop.

### Stage 2 — Input terminology and helper text

- apply approved user-facing labels;
- replace the three after-tax return inputs with the approved after-fee-before-tax return, income-share and franking inputs;
- add the couple non-super ownership percentage and derived partner share;
- add short helper text only where specified/needed;
- keep deeper methodology progressively disclosed;
- convert raw expense multipliers to the approved percentage/choice representations;
- map the revised return/ownership drafts to the engine contract without recreating tax formulas in React.

### Stage 3 — Your plan controls

- move Extra super contributions;
- implement Off/On draft semantics;
- expose person-specific maximum extra contribution included;
- block calculation for current entered contribution above the supported headroom;
- move mortgage-at-retirement strategy;
- move extra-work strategy;
- add Retirement cash reserve and its local persistence migration;
- move Division 293 payment source when relevant;
- keep genuine contextual controls with their source inputs; retain the person-specific employer-super-on-bonus choice and map/persist it exactly as defined by `MODEL.md`.

### Stage 4 — Results language and warning hierarchy

- rename the primary and secondary result labels;
- clarify immediate-retirement versus future-retirement capital;
- present Emergency cash separately from the accessible investment total;
- rename the later-retirement funding position;
- consume engine-provided `strategyReadyDate` and show core FI / strategy readiness / final retirement consistently;
- add Sequence risk with exactly four scenario rows and their diagnostics (§15);
- split Needs attention / Important assumptions / government-value detail;
- remove raw warning-code titles from normal UI.

### Stage 5 — Chart and detail terminology

- apply the approved chart labels;
- include the engine-provided retirement reserve in the base Cash reserves series from `fireDate` onward while keeping cash components separate;
- keep charts on the base projection; do not add or switch to an SOR-specific chart;
- preserve source data and financial semantics;
- update tooltips and person-specific Super access labels;
- update mortgage-at-retirement and later-life result wording.

### Stage 6 — Responsive comprehension

- retain the split workspace at 1101px and wider (§17);
- stop squeezing full form and Results into narrow side-by-side columns below that point;
- implement the approved stacked or Inputs/Results compact treatment;
- verify 1024px and 768px comprehension as well as overflow.

### Stage 7 — Browser, accessibility and regression verification

- keyboard navigation and focus order;
- helper/error association;
- strategy toggle semantics;
- invalid extra-contribution drafts;
- example-state behaviour;
- result freshness wording;
- Results ordering;
- no-FIRE branching for core FI / strategy readiness / final retirement;
- 0-month and positive retirement-reserve persistence/results;
- four SOR scenario statuses, failure wording and no aggregate score/probability;
- 96-month-reserve regression through the public result;
- Emergency cash never appearing as retirement reserve;
- chart tooltip semantics;
- warning/provenance disclosure;
- responsive screenshots;
- print smoke test;
- existing financial/golden/reference suites unchanged.

## 25. Implementation Guardrails

When implementing the UI:

- read this document before making design decisions
- read `MODEL.md` before mapping inputs or outputs
- do not modify calculation logic as part of UI work
- do not invent financial fields or outputs
- do not calculate `strategyReadyDate`, reserve targets, SOR paths, recovery rates, reference-market recovery, or scenario pass/fail in React
- do not recreate investment-tax, franking, ownership weighting or future-CGT formulas in React; use the engine/domain boundary
- do not split Annual tax deductions into multiple user inputs in v1
- do not remove, household-merge or auto-force `bonusQualifiesForSuper`; it is a supported per-person public input under `MODEL.md`
- do not expose the national wage-growth proxy as a routine input
- do not state or imply ASIC approval/compliance
- render material engine warnings rather than leaving them only in diagnostics
- keep engine terminology where it is meaningful to users
- do not allow implementation convenience to override the results-first UX hierarchy
- do not merge Emergency cash and the retirement reserve
- do not model pre-retirement reserve accumulation in UI/chart code
- do not alter the Estimated retirement date based on SOR scenario outcomes
- do not show partial-reserve success states
- do not add editable SOR crash percentages, probability language or an SOR-specific chart

- use simple explicit components rather than premature abstraction
- review each stage visually before expanding the component system

---

React does no arithmetic on engine values except the §15 display derivations (the displayed total less the other displayed rows) and choosing which columns or tables to show. A column or table is shown when an engine row has that line with a value other than 0; the engine leaves out lines that are exactly 0 (`MODEL.md` §17.1), so React applies no tolerance.

## 26. Change log

This log records how the specification changed. The body describes only current behaviour; history belongs here. Newest entries first.

- **1 December 2026 (M8b wording review, user decision D34).** §14A and §15: the today's-dollars sentence is shortened to **Amounts are in today's dollars.**, and the capital summary's second note sentence is removed; the definition moves into Important assumptions line 5; the first two capital rows are **To cover living costs until super is available** and **To cover mortgage costs until super is available**.
- **1 December 2026 (M8a, user decisions D32 and D33).** §2: the Privacy page names GoatCounter and Ko-fi only. §3: Home links to **How the FIRE calculation works**; the FIRE header link is **How the calculation works**; the Results foot drops **How this is calculated**; the Privacy page drops **Hosting**, **Emails** and **How these details are used**; the Support anchors are $10, $20 and $50; the status line sits under the **As at** line in both calculators. §3A: the investment assumptions use FIRE's order, labels and helpers; the 8.0% default return explained from index history; the **Highest estimate** card has its accent back; the chart comes before **About these estimates**; **Details** uses the native disclosure marker. §9: **Mortgage fees per year** always shown, with a helper; the interest rate shows two decimals. §10: income share moves to **Advanced**; the returns help line; About the example figures explains the 8.0% return and drops the plan-through bullet. §10A: **Max super**. §11: interest rates show two decimals. §14: the badge uses the accent. §14A: **About these estimates** is compact, its present-value sentence moves to the capital summary except on a no-FIRE result, and the Moneysmart link joins the limits line; **Needs attention** and **Important assumptions** show the native marker; preservation age shows **60** only. §15: explanations rewritten for readers new to FIRE; **How this total adds up** and **Plan runs until the younger person reaches** removed; Export before the assumptions disclosures; Sequence risk labels carry their returns, the methodology disclosure is removed and the diagnostics use reachable money (`MODEL.md` §6.1.6). §23: FIRE draft v11.
- **30 November 2026 (M7b T10).** §13: the slow-phone budget is 2.5 seconds, from the measured `/fire` median of 1.563 seconds.
- **30 November 2026 (M7b T7b, user decision).** §3 About and §23 Usage counts: About's privacy paragraph is Home's local-data note; that note drops "Usage counts never include your figures."
- **30 November 2026 (M7a, user decisions D28 and D29; `docs/LEGAL_SELF_ASSESSMENT.md`).** §2: the regulatory posture follows `MODEL.md` §2.7 (product-neutral, no credit assistance, no tax help, no compliance claims). In `UI_DESIGN.md`, §3: new Routes table (seven paths, each loading directly, with a fixed title and description; an unknown path shows Home with the address replaced by `/`), a site footer (Terms · Privacy · Changes · Report a problem, a `mailto:ockercalcs@gmail.com` link with a fixed subject), the Terms of use, Privacy and Changes pages with their full text and format, and the **Support Ocker Calcs** panel (Ko-fi link `https://ko-fi.com/ockercalcs`, the ask tied to the yearly rule updates, and the confirmed Ko-fi fee); About repeats the reliance statement and links to Privacy, and the usage-counts switch moves to Privacy; the Example figures notice links to **About the example figures**. §3A: **Highest projected** becomes **Highest estimate** with neutral styling and a caveat sentence after the cards (D29 B); the loan-split table never marks the highest; the subtitle defines today's dollars; **About these estimates** after **Compared at**; **About the example figures** in Investment assumptions; the fixed assumptions listed with their values. §10 and §12: **About the example figures** for FIRE. §13: the **No workers** state and the slow-phone budget method (`{SLOW_PHONE_BUDGET}` filled in M7b). §14: the badge line. §14A: the Purpose / reliance wording subsection is renamed **About these estimates** and holds the block (the present-value sentence, the reliance statement replacing the 26 November 2026 wording, the limits line, the Moneysmart link and the **Government rules may be out of date** notice); `RULES_REFRESH_OVERDUE` under **Needs attention**; Important assumptions: the residence line moves under a new fixed-assumptions line, so old lines 15–17 become 14–16 and lines 17–20 state the fixed wage proxy, the stress paths, the condition of release and residence; print rules for the new blocks. §15: Results order. §17: supported browsers and minimum versions. §21: the `contentinfo` landmark, focus rows for the new links, the tab walk covers the new pages. §23: usage counts on the Privacy page; **Clear saved data** keeps the usage-counts choice; the `document.title` source-scan exception for the route module; analytics sends only from `https://ockercalcs.pages.dev`, superseding D23's "`vite preview` builds send real events"; the crash screen (replacing the D22 text) with **Clear saved data**, the code `render-failed` and its tests through the existing `page.route` module-stub seam; Sharing and hosting (per-route HTML with the same CSP and Open Graph and Twitter tags, `robots.txt`, `_headers`, the Pages Web Analytics setting off, release tags and keeping a copy for 7 years, rollback). Approval (D30): the Support panel heading is **Help keep Ocker Calcs free**, with the copy reworded; the Debt Recycling About the example figures line gives the 6.2% RBA rate (Table F6, September 2026), and both calculators' example home-loan rates change from 5.8% to 6.2% in M7b.
- **30 November 2026 (M6 T3).** `STYLE.md` §12: the focus ring is drawn 2px inside where an ancestor would clip it (segmented options, the scrolling section bar).
- **30 November 2026 (M6 T0, user decisions D27).** §17: exact breakpoints (wide 1101px and wider, compact 801–1100px, narrow 800px and narrower, plus the existing 560px and 650px tightenings), Sequence risk rows stack on narrow layouts, the no-sideways-scrolling rule and its allowed regions, and the checked widths; the breakpoint item leaves §22. §21: helpers, units, notes and errors tied to their controls; one banner and one main landmark; reduced motion; the focus indicator; a focus-management table; units for screen readers; chart readouts live only while their slider has focus; How accessibility is checked. §10A: the disabled strategy option's reason. §11: hit areas for summaries, expense options, inline links and sliders. §15 and §3A: chart names, slider `aria-valuetext` and readout live regions. §3A: the loan-split table's caption, `scope` and focusable region, and Year by year print. §14A: print rules for both calculators and the print smoke test. `STYLE.md` §5, §6, §7, §9, §11, §12, §20 and §28: `--border-control` for control boundaries, `--brand-orange-hover` for state indicators, one solid navy focus ring, the contrast-token test and reduced motion.
- **27 November 2026 (M5, user decision).** §16: **Projection by year** shows one high-level table (net employment income, Age Pension, total household spending, withdrawals, and closing totals for investments outside super, super, cash and mortgage debt) instead of the Income and tax, Spending and per-account balance tables; the line-label table now serves only the CSV, which keeps every account and line. §14 and §14A wording follows.
- **27 November 2026 (M5 T0, user decisions D24).** §3: **Calculator version** next to the as-of date; **How the calculators have been checked** on About; the Results foot links. §3A: Debt Recycling **Year by year**, **Government values used** and **Export** inside **Details**. §14A: Government values list every version used with **Source** links, checked dates, use dates and values; Printing mentions the exports. §15: the **How this total adds up** disclosure shows the simulation adjustment; the order adds **Projection by year**, **Export** and the foot links. §16: **Projection by year** (financial-year tables with a today's or future dollars switch, whole dollars) and **Export** (monthly CSV and JSON scenario summary), replacing "no monthly projection table".
- **26 November 2026 (M4 T5).** §23 Usage counts: the checkbox shows the user's choice and the browser's signal, not whether this build sends counts. Checking it after an unreadable load turns usage counts on for that page load.
- **26 November 2026 (M4 T0, user decisions D2 and D23).** §23: the Cloudflare beacon is gone. Usage analytics is the page's own code (`MODEL.md` §25.1). The Content Security Policy drops the Cloudflare origins and allows connections to `https://ockercalcs.goatcounter.com/count`. New **Usage counts** subsection: the About page's **Privacy and usage counts** note and its **Send usage counts** checkbox, the `fire-calculator:analytics` key, the Global Privacy Control and Do Not Track notice, the couldn't-save and couldn't-read behaviour, and the added Home note and link (with no URL fragment). The production-build tests answer analytics requests locally. §3: About holds the usage-counts section.
- **26 November 2026 (M3 T5).** §23 Security posture: the development server also removes the analytics beacon, so local runs and development-server tests never report to Cloudflare.
- **26 November 2026 (M3, user decision).** §23 Security posture: a top-level error boundary shows a fixed message in place of a blank page after a render error, with no details and no logging.
- **26 November 2026 (M3 T0, user decisions).** §23: every storage access is guarded, and a reset whose removal throws still restores the example. An edited draft that can't be saved says **Not saved on this device**. In every FIRE version, `nonSuperOwnershipShareForPrimaryPerson` and `retirementCashReserveMonths` must be strings when present (both have been typed as strings since they were added, so no saved draft changes meaning). A reset that can't delete shows a notice. Debt Recycling restores only current draft fields, so a saved `asOfDate` is dropped. Placement and lifetime of the pre-v6 and couldn't-be-restored notices. Reset is the clear-saved-data action, and its confirmation says it deletes that calculator's saved scenario. **Saved on this device** covers a draft restored on load. The privacy browser tests run against the production build and stub the analytics script; a lint rule and a source scan enforce no leaks. Security posture: the Cloudflare beacon is the known exception until M4, and the exact `<meta>` Content Security Policy is given, stripped by the development server.
- **26 November 2026 (M2c T11).** §3: the FIRE explanation on Home now uses the `MODEL.md` §26 product explanation, which wins over the earlier text that said working savings are always invested outside super and omitted the month-by-month check (roadmap defect 78).
- **26 November 2026 (M2c, user decision).** §7, §8 and §10A: the Investments helper, the Spending intro and the reserve detail drop their offset, Emergency cash and Mortgage wording unless **Your home** is **Own with a mortgage**.
- **26 November 2026 (M2c T0, user decisions).** §5: choosing **Own with a mortgage** with no saved mortgage creates a blank one. §13: Results with no retained result, and previous-result messages only when one exists. §14: which amounts are headlines and how rows that add to a total are rounded; §15 applies it to the capital breakdown. §14A: `SOLVER_FAILED_TO_BRACKET` detail chosen from the result; exact Important assumptions and reliance wording; Government values used layout. §23: schema v10 adds **Your home** and the future-investments owner; v6–v9 map to **Your home** (non-homeowner becomes Renting, mortgage kept but not modelled); a pre-v6 fallback is labelled **Example figures** and keeps the saved value until the first edit.
- **25 November 2026 (M2a F1b, decided by the user).** §15: a person whose super was accessible before the plan starts shows **Already accessible** with the engine's first-projection-month balance.
- **24 November 2026 (M1 G7: whole file).** Added the requirement-words convention to the header. The remaining "should", "prefer", "where practical" and possibility "may" in §2–3, §3A, §4, §6, §8–12, §14–15, §17, §20–22 and §25 became requirement words or *can*; optional items keep *may*. Quoted copy is unchanged. In §2 the warning fallback copy matches the code. In §12 the Example scenario context follows the saved-draft state and is removed at the first edit. §20 states that React and React DOM are the only runtime dependencies and that charts are SVG with no charting library, as `CLAUDE.md` rule 10 requires. §23 lists the persistence tests. The DHHF defaults in §10 and §12 cite `MODEL.md` §28, and the header points to its §30 Glossary.
- **24 November 2026 (M1 G6: §23, §3A).** §23 now covers both calculators: storage keys and schema versions, save timing (only after the first edit), no tab synchronisation, behaviour when storage is unavailable, what each saves, the FIRE versions restored (v6–v9, with the defaults applied to v7–v8 and the v6 return migration) and the Debt Recycling v1–v2 restore. The retirement-reserve default and the v6 return migration are described by version; drafts before v6 are not migrated. **Saved on this device** shows only once a draft is saved, and **Example figures** before then. The reset actions are named as shipped and clear the saved draft. The security posture uses requirement words; the Content Security Policy is required. §3A's interest-rate anchor bullets are now a pointer to `DEBT_RECYCLING.md` §5.1, and its local-persistence note points to §23. Decided Q18: a saved draft that exists but can't be restored, other than a pre-v6 FIRE draft, shows the example, labelled as such, with the notice **Your saved scenario couldn't be restored. The example scenario is shown instead.**, and the unreadable value is kept until the user edits or resets.
- **24 November 2026 (M1 G5: §13–16, §14A, §18).** Decided Q15: `NEGATIVE_INVESTABLE_SURPLUS` shows under **Needs attention** (§14A). Decided Q16: a super access after the plan end shows **After plan end** in place of the balance (§15). Decided Q17: the standalone badge reads **Highest projected** (§3A). §14A now lists which warning codes appear under **Needs attention** and **Important assumptions**; input problems are validation errors, not Results warnings. §16 describes the detail Results actually provide (chart inspectors, Sequence risk rows and the §14A disclosures); there is no monthly table or diagnostics view. Clarified, matching the code: the 220 ms debounce, phase labels, stale flag and request-identifier cancellation (§13); capital-row rounding and hidden zero rows, the positive later-retirement wording, the couple Runs short wording, Cash reserves inspector labels, event markers, **Estimated first Age Pension payment** at household level, the **Inspect month** slider and **Already accessible** (§15). §13 requires the first calculation to run off the main thread. The Estimated surplus must say it does not reduce the investments needed before super (`MODEL.md` §26). Permissive and history wording removed from §13–16. §18 is now a pointer (Q14), and its rules that the style guide lacked moved to `STYLE.md`: the semantic colour roles and the accent, focus and no-success-styling rules (Recommended tokens), the tabular-numeral scope (Typography) and the contrast ratios (Accessibility). Its typography sizes, spacing scale, radii and border rules were already in STYLE.md, which wins where they differed; the "Current cleanup direction" list was dropped as history.
- **24 November 2026 (M1 G2: §14A, §15).** §14A says opening gains are included only through the optional estimate. §15 notes the one withdrawal gross-up, for opening holdings that carry the optional embedded gain (`MODEL.md` §7.9.4A).
- **24 November 2026 (M1 G1: §3A inputs, §5–10A).** Decisions: Q1 (§5, §9, §10A), Q4 (§10A, §23), Q5 (§7) and Q7 (§10A). Household asks **Your home** (Renting / Own with a mortgage / Own outright); Mortgage and its strategies show only with a mortgage (§5, §9, §10A). Investments adds **Owner of future investments outside super** (§7). Drafts before schema v6 are no longer migrated and fall back with a notice (§23); the per-person Division 293 migration is removed (§10A). Corrected the expense helpers (§8) and the embedded-gain methodology copy (§10). Prioritise offset / Debt recycling now disables the other option instead of showing an error (§10A). The standalone calculator's example values and the closed investment-assumptions disclosure are documented (§3A). The Age Pension residence assumption is not listed as a control (§10A). Working-period allocation, debt-recycling validation, the wage proxy and the extra-work rule now point to `MODEL.md` instead of restating it.
- **24 November 2026 (M1 G0).** Added the navigation header and this change log. Moved the dated status history from the top of the file to this log.
- **3 September 2026.** Returned the FIRE mortgage strategy controls to Your plan.
- **1 September 2026.** Revised simplified FIRE Debt Recycling, the opening embedded-CGT input and the reconciled capital-breakdown presentation.
- **31 August 2026.** Clarified the standalone ownership-tax assumptions, the annual-anniversary comparison horizon and the interest-rate sensitivity interaction. Specified the FIRE UX for progressive retirement tax and simulation-authoritative capital results.
- **Up to 30 August 2026.** Revised the standalone Debt Recycling calculator UX.
- **26 August 2026.** Added deterministic sequence-risk and the reserve-aware retirement strategy.
- **25 August 2026.** Revised the investment-return and ownership inputs.
