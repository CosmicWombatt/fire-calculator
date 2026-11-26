# Roadmap

This file lists the milestones, what each must demonstrate before it is done, and the decisions still open. It says what to build and in what order. How the model behaves is defined by `MODEL.md`, `DEBT_RECYCLING.md`, `UI_DESIGN.md` and `STYLE.md`, in that order of authority.

Each milestone is one branch and one pull request. Start each by checking the current code against its "Done means" list, because some items may already be partly met.

## Status

| Milestone | Status |
| --- | --- |
| M1. Spec pass | Done (PR #2) |
| M2a. Accuracy pass: engine and rule fixes | Done (PR #3) |
| M2b. Accuracy pass: verification | Done (PR #4) |
| M2c. Accuracy pass: UI and saved drafts | Done (PR #5) |
| M3. Privacy pass | Done (PR #6) |
| M4. Ethical analytics | Done (PR #7) |
| M5. Verifiable output pass | In progress: T0–T2 done, T3a next |
| M6. Accessibility and responsive check | Proposed |
| M7. Release readiness | Not started (legal self-assessment, D9, starts now) |
| R. Rule refresh | Recurring |

M1 comes first because M2 checks the engine against the specs, so the specs need to be clear and correct before then. M3 and M4 don't depend on M1 or M2, so they can run earlier if analytics is more urgent. The legal self-assessment (D9) runs alongside M1, because its answers may change wording, disclaimers or features in M1, M5 and M7. M7 is the last milestone before public release.

## Decisions

Follow the default unless a different call is recorded here.

| # | Decision | Default |
| --- | --- | --- |
| D1 | The Cloudflare Web Analytics script in `index.html` breaks UI_DESIGN §23, because a third-party script on the page can read `localStorage`. | Keep it until M4 replaces it, so visit data isn't interrupted. M3's network test treats it as the one known exception. M4 removes it. `CLAUDE.md` rule 8 and `AGENTS.md` ("no third-party scripts") are not changed to list this exception (decided 26 November 2026): the exception lives in UI_DESIGN §23 and here, and Codex briefs that touch `index.html` or the CSP state it. M4 removes the beacon (MODEL §25.1, UI_DESIGN §23), which brings them back into line. |
| D2 | Analytics provider for M4. | Decided 26 November 2026: GoatCounter, the free hosted service, with site code `ockercalcs` and sessions on. Our own code calls its `/count` endpoint, and event fields are carried in fixed event names (MODEL §25.1). Plausible was rejected because it isn't free. Aptabase, PostHog and Umami Cloud each need a client-side identifier or longer linking. A Pages Function would need a backend. |
| D3 | Which events analytics may record. | Feature use only: page and calculator opened, results section opened, export, reset, errors (by code). No input values, no ranges or bands of values, and no household or strategy choices such as couple versus single or debt recycling on or off. |
| D4 | How to check accuracy when no hand-worked full-household examples exist. | Use the layered approach in M2 item 3, and record plainly which parts are checked independently and which only by internal consistency. |
| D5 | How far the Content Security Policy can go. This depends on whether the host lets us set response headers. | A `<meta>` Content Security Policy in `index.html` allowing only same-origin scripts, styles and connections, plus connections to `https://ockercalcs.goatcounter.com/count` (M4; exact string in UI_DESIGN §23). |
| D6 | Whether to split the large spec files in M1. | Don't split them, and don't renumber sections, because code, tests and `tests/golden/TRACEABILITY.md` cite section numbers. Improve structure within each file. |
| D7 | Detail level of the projection table in M5. | One row per financial year in the UI. The CSV export has one row per month. |
| D8 | Scenario import in M5. | Export only. Import (MODEL §25: parsed locally) waits for a later milestone. |
| D9 | Legal position before public release. MODEL §2.7 says reliance on ASIC relief is "not established". The superannuation calculator instrument it cites (2022/603) is due to be repealed on 1 July 2027. The app is free, but that doesn't by itself settle whether it gives financial product advice or needs a licence. | No paid legal review. Start now with three steps:<br>1. Claude researches and writes a self-assessment against ASIC's published guidance: on licensing and financial product advice, on information versus general advice, RG 276 on superannuation forecasts, and ASIC's current relief instruments for generic and superannuation calculators, checked as current at the time.<br>2. The design takes the cautious choice wherever the self-assessment is unsure: factual and general information only, product-neutral, no recommendations, a prominent general-advice warning, the assumptions shown, and the user in control of every assumption.<br>3. Send the self-assessment to ASIC's Innovation Hub, which gives free informal guidance.<br>Record the result, and the risk you accept, in MODEL §2.7, and the required wording in UI_DESIGN.md. This is not legal advice. Its value depends on how cautious the design is. |
| D10 | Where M1 puts the new glossary and change logs without renumbering (D6). | Decided: the glossary is MODEL §30. Each spec ends with a change log: MODEL §31, DEBT_RECYCLING §32, UI_DESIGN §26. |
| D11 | Where M1 records code that differs from the spec (M1 item 3). | Decided: in "Defects found in M1" under M2 in this file. |
| D12 | Whether the D9 self-assessment is part of M1. | Decided: no. It runs on its own branch. Its wording reaches MODEL §2.7 and UI_DESIGN.md in a later pull request, so M1 doesn't wait for ASIC's reply. |
| D13 | Review of M1's spec changes. | Decided: before the M1 pull request, the `model-reviewer` agent reviews the whole spec diff for rules whose meaning changed by accident. |
| D14 | Where the privacy and persistence defects from M1 (items 81–86) are fixed. | Decided: in M3, under its items 1–7. M2 does not fix them. |
| D15 | Whether M2 is one pull request. | Decided: no. M2 is split into three sub-milestones, each with its own branch, pull request and session: M2a (rule values, independent reference code and official-calculator cases, engine and Debt Recycling engine defects), M2b (traceability, test gaps, golden scenarios, direction and reference tests, confidence record, MODEL §29), M2c (UI and saved-draft defects). M2 is done when all three are. |
| D16 | Where each rule file's check date and result are recorded (M2 item 1). | Decided: in a "Rule checks" table in `docs/CONFIDENCE.md` (the confidence record, M2 item 3), one row per rule file, and `retrievedAt` in the metadata is updated to the check date. The metadata type does not change. |
| D17 | Defect 77 overlaps M5 item 1. | Decided: M2c fixes **Government values used** to the current UI_DESIGN §14A. Source links wait for M5. |
| D18 | Rule-continuation questions raised while briefing defects 6, 32, 44, 60 and 87 (Q1–Q15). | Decided: the recommended defaults. No indexed value decreases under negative inflation (including the maximum-rate approximation); each value projects from after its own explicit `effectiveTo`; the maximum contribution base is derived as cap × 100 ÷ SG rate rounded down to $10; an optional unrounded statutory base is allowed, and the cap and transfer balance cap use the rounded figure until the index numbers are researched (a known limitation in `docs/CONFIDENCE.md`); current pension rounding increments stay until defect 45 is researched (researched in M2a: the Social Security Act s1191 bases now apply); a value held past its horizon still counts as projected; per-value provenance is added to `ruleSetSummary` alongside the family fields; moved goldens are listed with their cause. The spec text lands with the B3 and B4 commits. |
| D19 | How M2b runs its independent checks (asked while planning, 25 November 2026). | Decided: (a) A2 reference helpers are written by a subagent that reads only `docs/` and `tests/helpers`; its tool calls are audited for reads under `src/`; helpers may import `src/types` interfaces and rule-file data, never `src` functions; a separate spec-only review checks them. (b) A3 official cases use published worked examples (ATO, Services Australia, explanatory memoranda, DSS Social Security Guide) and formula cases from official pages, labelled by source type in `docs/CONFIDENCE.md`; the user can run the ATO or Services Australia calculators by hand where an example is missing. (c) Item 4's exhaustive reference search checks the core FI date only (MODEL §29 item 34). (d) A direction-test counterexample stops the work and goes to the user, with whether it is an engine bug or a real non-monotonic effect. |
| D20 | M2c questions raised while planning (26 November 2026). | Decided: the defaults. `NON_HOMEOWNER_MORTGAGE`; v6–v9 non-homeowner drafts with a mortgage become Renting with the mortgage kept but not modelled, with no notice; Own with a mortgage with no saved mortgage starts blank; the headline list, no-result copy, `SOLVER_FAILED_TO_BRACKET` details and Government values layout as written into UI_DESIGN §13, §14, §14A and §23; Claude drafts the assumption and reliance wording into UI_DESIGN §14A for the user's approval. |
| D21 | M3 questions raised while planning (26 November 2026). | Decided: the recommended defaults. The CSP allows `static.cloudflareinsights.com` (script) and `cloudflareinsights.com` (connect) until M4 (exact string in UI_DESIGN §23). An input change may make same-origin `GET`s of the app's own worker scripts, with no query or body (MODEL §25); the workers are not made persistent. An edited draft that can't be saved says **Not saved on this device**. Reset is the clear-saved-data action, with a confirmation that says it deletes that calculator's saved scenario (UI_DESIGN §23). The Cloudflare allowance ends in M4, superseded by D5. |
| D22 | What the page shows after a render error, now that M3's error handlers log nothing (asked 26 November 2026). | Decided: a top-level error boundary with the fixed message **Something went wrong. Reload the page to try again.**, no details and no logging (UI_DESIGN §23). Built in M3. |
| D23 | M4 questions raised while planning (26 November 2026). | Decided: only free providers are considered (D2). Provider-side linking of up to 24 hours is accepted; GoatCounter's is in memory for up to 8 hours. An error that follows an edit or a calculation is held in memory and sent with the next page view or when the page is hidden, once per name per page load. The site is hosted on Cloudflare Workers as static assets (`wrangler.jsonc`, no Worker script), so after deploy the Cloudflare Web Analytics site is removed and automatic injection is confirmed off. Claude's defaults, which the user can change: a page view on load; only result sections shown for every result count, so **Needs attention** and the sequence-risk disclosures send nothing; resets count after confirmation; the export event is defined now and wired in M5; the switch lives on About, on by default; if the switch can't be read, usage counts are off for that load; a pre-v6 FIRE draft reports `saved_draft_unreadable`, not a separate code, so no draft version is revealed; `storage_unavailable` is sent only for a failed save, not at load; `vite preview` builds send real events. The user asked for referrers: the load's page view carries only the referring site's origin, and only when it is another site. This relaxes M4 item 2's "no free text" for that one field. GoatCounter's data-collection settings: sessions, referrers and country on; everything else off. |
| D24 | M5 questions raised while planning (27 November 2026). | Decided: the recommended defaults. (1) The capital breakdown keeps its rows; a collapsed **How this total adds up** disclosure shows the analytical parts, **Adjustment from the full retirement projection** (signed, derived as the rounded total less the other rounded rows) and the total. (2) The engine keeps a monthly ledger for each account in future dollars, and opening + flows = closing is defined and tested in future dollars. The yearly table defaults to today's dollars with a **Today's dollars / Future dollars** switch, and an engine-computed **Inflation adjustment** line keeps today's-dollar rows adding up. The monthly CSV is in future dollars with a today's-dollar factor column. (3) Rows are financial years (July–June, labelled "2026–27"); partial first and last years say so; opening is the first month's opening, closing is the last month's closing, flows are summed. (4) The table is one collapsed **Projection by year** disclosure of topic tables (income and tax, super, investments and cash, mortgage, spending and Age Pension), scrolling sideways on narrow screens. (5) One `firstUnfundedMonth` covers working and retired months; its row is marked; later balances assume the shortfall stays unpaid. (6) One **Calculator version** (`MODEL_VERSION`) on both results, shown next to "As at" and in exports, bumped whenever a result for the same inputs and as-of date can change, including rule refreshes. (7) Reproducibility is promised in the same browser; a fingerprint test fails if the example result changes without a version bump. (8) Two downloads: the monthly CSV (one header row, labels matching the UI, amounts to the cent) and a JSON scenario summary (version, as-of date, rule versions, engine inputs, unrounded headline results, no timestamp); file names carry only the as-of date and version. (9) A privacy line next to the buttons says the files contain the figures entered, including dates of birth, and are made on the device. (10) Export is enabled only while Results are up to date; `export` is sent once per click after the file is made. (11) The method link is added at the foot of Results; **How the calculators have been checked** is on About, drafted from `docs/CONFIDENCE.md`, linked from both calculators' Results, and updated whenever the confidence record changes. (12) New analytics values: `section_opened` `projection_by_year` (FIRE) and `yearly_breakdown` (Debt Recycling); no event for the checks page. (13) Government values list every value in force at the as-of date in its stored units, with effective dates and a **Source** link (new tab, `rel="noopener noreferrer"`), then each later legislated version the projection uses. (14) Debt Recycling gets a yearly table per strategy, government values, the version, and a yearly CSV and JSON summary. (15) The summary holds engine inputs, not the draft. |

## M1. Spec pass

Done (PR #2). Its Done means list, work plan and the decided questions Q1–Q26 are in `docs/ROADMAP_HISTORY.md`; each answer is written into the specs.

## M2. Accuracy pass

M2 is delivered as M2a, M2b and M2c (D15). M2a (PR #3) covered item 1 and the engine and Debt Recycling engine defects. M2b (PR #4) covered items 2–5 and the test defects. M2c covers the UI and saved-draft defects listed below. Items 81–86 move to M3 (D14). Item 6 applies to all three. The M2a and M2b handoffs and the full defect list as recorded in M1 are in `docs/ROADMAP_HISTORY.md`.

**Goal.** Every number the engine produces matches the spec, every government value matches its official source as at the audit date, and the project says plainly how far each part has been independently checked.

**Spec.** MODEL §7–16 (rules and calculations), §20 (rule architecture), §22 (invariants), §23 (testing), §27–29 (rule snapshot, sources, definition of a working v1 engine); DEBT_RECYCLING §26 (acceptance and invariant tests).

**Done means**
1. **Rule values.** Every value in `src/rules` has been checked against its source URL. The check date and result are recorded for each rule file. Values that changed are fixed, test first. For example, check whether the Age Pension rule file (`2026-07.ts`) misses the September 2026 indexation.
2. **Traceability.** Every MODEL §22 invariant, every MODEL §23 required test and every DEBT_RECYCLING §26 test maps to a named test. `tests/golden/TRACEABILITY.md` is extended to hold the map (today it covers only the MODEL §23.3 golden scenarios). Each gap is either filled or recorded as not representable, with the reason.
3. **Independent checks (D4).** There are no hand-worked full-household examples, so use these layers instead:
   - **Official calculators.** Check the parts against official tools and published examples: income tax, LITO, Medicare levy, super contributions tax and caps, Division 293, Age Pension income and assets tests, and deeming. Use the ATO calculators, Services Australia's payment estimator and the worked examples the ATO and Services Australia publish.
   - **Formula cases.** Use scenarios simple enough to have an exact answer, for example zero returns, zero inflation, no tax, a single person with no mortgage, or a mortgage alone. The engine must match the formula.
   - **Separate reference code.** Claude writes small reference calculations in `tests/helpers` straight from the spec, without reading the production code, for the parts that matter most: retirement simulation cash flows, the pre-super bridge and the mortgage offset. Tests compare them with the engine on generated inputs.
   - **Direction tests.** Property tests check that results move the way they must. More spending never brings the retirement date earlier, and a higher return never pushes it later. Add others where the spec says something is monotonic (for example MODEL §22 invariant 29).
   - **Confidence record.** A short record lists each part of the model with the layers that check it. Parts checked only by internal consistency are named as such.
4. **Reference search.** The production FIRE search matches the exhaustive reference search on every golden and property scenario (MODEL §29 item 34).
5. **MODEL §29.** Each item is marked met, with the test that proves it, or recorded as a gap with a follow-up.
6. **Discrepancies.** Every discrepancy found, including code defects recorded in M1, is resolved one of two ways: the code is fixed (test first), or the spec is changed with your approval. The pull request lists every rebaselined golden value and why it changed.

**Left open after M2a and M2b.**
- Traceability rows still Partial: 23.3.78 and 23.3.84 (Q25); 29.35 (met by process); 26.22 (M3). Find a row with `grep '^| <id> ' tests/golden/TRACEABILITY.md`.
- For the user to decide: MODEL §18 does not define `failureDate` for a `target_ending_balance` stress failure (the engine gives `projectionEndDate`). With a zero net normal return the stressed index reaches 1.0 only through float rounding at month 120 (`sequenceOfReturns.ts` uses `index < 1` with no tolerance), so the spec may want a tolerance. Stressed runs report a positive `estimatedFutureCgtDragNominal` in negative-return months (reporting only; §7.9.4 gives zero drag there), not yet traced.
- Spec gaps: §23.2 has no boundary items for 29 February ages, a mid-month rule version deciding access at month-end, or the no-fee `pay_off` month; the spec does not define balances after the first unfunded month.
- Minor test gaps: §26.6 has no whole-scenario joint-CGT check with a gain large enough to tell the halves apart; §26.2 does not pin the post-payoff investment amount; the FIRE retirement allocator gives a zero-share person float residue (`retirementSimulation.ts` ~940); the `console.log` calls in `debtRecyclingEconomicsAudit.test.ts` could go (rule 8).
- `pnpm check:spec-refs` reports two unresolved references that predate M2b: DEBT_RECYCLING.md:1386 (§15.3A in MODEL) and MODEL.md:3633 (§14.12 in UI_DESIGN).

**Open defects for M2c.** Code differs from the spec and the spec stays as written (D11). Numbers are those recorded in M1 and M2a; each entry names the spec section and the code location found then. Fix each one test first.

12. Product return defaults have no version or metadata separate from the example object (MODEL §6, `src/features/calculator/exampleInputs.ts`).
14. Pre-v6 draft migrations (v1–v5) are still in the code, and they lose inputs anyway because they fail the newer return-field shape check. Remove them and show the fallback notice in UI_DESIGN §23 (decision Q4; `src/features/calculator/calculatorPersistence.ts`). Persist **Your home** and the future-investments owner (items 25–26) in a new schema version.
17. Excluded features (MODEL §3) are not all listed in the assumptions and limitations; neither are the WATO deduction approximation (§4.5) or the note that future published indexed values may differ (§4.7) (`src/App.tsx`).
18. Household does not show current ages or the projection end date (UI_DESIGN §5).
19. Missing helpers: super balance and salary (UI_DESIGN §6); the fuller deductions explanation (§6 Tax deductions); the working-versus-retired investment-tax distinction, the first partial retirement year, and the CGT commencement and minimum-rate notes (§10) (`src/features/calculator/PeopleSection.tsx`, `AssumptionsSection.tsx`).
20. The investment-ownership helper points to Mortgage for the debt-recycled owner, which is in Your plan (UI_DESIGN §7, `InvestmentsSection.tsx`).
21. The §10 methodology says gains already in today's balance are not modelled; the expense helpers say 50% "applies half" of inflation and 100% "keeps this expense unchanged in real terms". The copy must match the corrected UI_DESIGN §8 and §10 text (`AssumptionsSection.tsx`, `ExpensesSection.tsx`).
22. **Use maximum included amount** rounds to cents and can still exceed the limit; the mounted input does not pick up the new value (UI_DESIGN §10A, `YourPlanSection.tsx`, `NumericInput.tsx`).
23. Parse errors for the two debt-recycling opening amounts use flat paths (`debts[0].currentDeductibleDebt`), so the field never shows its inline error (UI_DESIGN §10A, `householdDraft.ts`).
24. **Extra time** shows no "months" unit and accepts fractions; **Retirement cash reserve** displays an invalid `1.5` as `2` (UI_DESIGN §10A, `YourPlanSection.tsx`, `NumericInput.tsx`).
25. **Your home** (Renting / Own with a mortgage / Own outright) replaces Homeownership, and Mortgage and its Your plan strategies appear only for Own with a mortgage. Today a household cannot model having no mortgage (Q1; UI_DESIGN §5, §9, §10A). The engine rejects a mortgage for a `nonHomeowner` household (MODEL §5.1). This engine check lands in M2c with the UI change, because the current UI sends a mortgage for a non-homeowner and would otherwise be blocked. When it lands, name the error code in MODEL §19 and turn the `it.fails` case in `tests/unit/validationErrors.test.ts` into a passing test that pins that code at `debts[i]`.
26. (Engine side done in M2a; the UI control and adapter remain.) Couples: the current split stays an editable percentage; a new `nonSuper.futureAdditionsOwnershipShareByPerson` (Person A / Person B / Joint 50/50) owns all later ordinary/direct additions, including excess offset invested at model start (Q19). Today one map does both (Q5; MODEL §5.3, UI_DESIGN §7).
29. Money display precision: headline projected amounts to 3 significant figures and detailed future amounts to the nearest $100; today whole dollars are shown (Q2; MODEL §4.8, §26; `src/App.tsx`, `fireResultView.ts`, `SecondaryFireResults.tsx`). The standalone Debt Recycling page also shows whole dollars (DEBT_RECYCLING §28; `DebtRecyclingPage.tsx`).
43. Missing disclosures: Medicare dependant, SAPTO and special-exemption cases (MODEL §7.6), the other tax items §7.8 excludes, the Division 293 income approximation (§9.4), the possible super overstatement under Division 296 (§9.6), and that no prior transfer-balance-cap use is modelled (§11) (`src/App.tsx`). Extends item 17.
62. Extends item 17: the results don't disclose that statutory minimum pension drawdowns are not modelled (MODEL §15.4; `src/App.tsx`).
74. Calculation lifecycle (UI_DESIGN §13): the initial or restored calculation runs synchronously during render on the main thread with no error path (`useFireCalculation.ts`); with no prior result the panel shows the invalid-input text for pending, calculating and error states, and the standalone empty panel always says **Check inputs**; a retained **No FIRE date found** result has no previous-result message; the announcement can claim a previous result when there is none (`App.tsx`, `DebtRecyclingPage.tsx`). An edit can also render one frame with the old result still marked current, because invalidation runs in a passive effect (inferred, not measured).
75. No-FIRE states (UI_DESIGN §14, §14A, §15): the third state says "the planned retirement date is outside the current plan horizon" instead of "no final planned retirement date is found within the current plan horizon"; every no-FIRE state omits Planning context and all three disclosures. The Planning-context helper omits "core" and "before any selected retirement cash reserve" (`App.tsx`).
76. Secondary results (UI_DESIGN §15): the living, mortgage and top-up row helpers and the later-retirement heading helper are missing; **Estimated surplus** does not say it does not replace the pre-super bridge (MODEL §26); the Sequence risk disclosure omits "stylised global-equity stress scenarios, not forecasts or probabilities"; no Mortgage paid off marker when payoff is in the first projected month; the whole secondary view (including the debt-recycling tax benefit, charts and Sequence risk) disappears when `capitalRequirementAtFire` is `null` (`SecondaryFireResults.tsx`, `fireResultView.ts`, `SequenceRisk.tsx`). Extends item 55.
77. **Government values used** lists only the `projectionEndDate` entries, shows **Known legislated value** for a missing entry, and omits source effective dates and the rounding method (UI_DESIGN §14A; `App.tsx`).
78. Results copy: the reliance paragraph does not say results are estimates or that they change with assumptions and future rules (UI_DESIGN §14A); the methodology text omits the month-by-month check of each retirement month and says savings are always invested outside super, ignoring the offset and debt-recycling strategies (MODEL §26); the assumptions list omits stressed-path tax treatment, the partial first retirement year, Emergency cash versus the reserve, no reserve replenishment and today's-dollar reporting (MODEL §26, UI_DESIGN §14A) (`App.tsx`). Extends items 17 and 43.
79. `NEGATIVE_INVESTABLE_SURPLUS` is filtered out of every Results list, so a negative working cash flow is never shown; under Q15 it belongs under **Needs attention** (UI_DESIGN §14A; `ImportantAssumptions` in `src/App.tsx`).
80. The standalone badge says **Best projected**; under Q17 it reads **Highest projected** (UI_DESIGN §3A; `DebtRecyclingPage.tsx`, and `tests/e2e/debtRecycling.spec.ts`, which asserts the old label three times).
91. The methodology disclosure omits that recycled borrowing is "used only for the modelled investments" (DEBT_RECYCLING §3.2; `DebtRecyclingPage.tsx`).
99. Government values used reads only the family-level rule fields, so it shows the Age Pension family as projected only after 2027-06-30, although the maximum rate is approximated from 2027-03-20. Read the per-value `explicitHorizonEnd` and status from `ruleSetSummary.values` (MODEL §18; `src/App.tsx`). M2c, with defect 77.
103. When only the analytical breakdown fails, `SOLVER_FAILED_TO_BRACKET` still shows "A reliable retirement funding requirement could not be found for these inputs." beside a valid authoritative total. Pick the wording from the result (`capitalRequirementAtFire` not null) with no new code (MODEL §14.7; `src/App.tsx`). Found in the F1a review. M2c.
106. The results never state that statutory minimum account-based pension drawdowns are not modelled and can require withdrawals above modelled spending, which MODEL §15.4 and §26 require. No warning code carries it, and `src/App.tsx` has no such limitation (MODEL §15.4, §26). Found in T17; pre-existing. M2c.

*Found while planning M2c (26 November 2026):*

107. The target ending balance is labelled "Target balance at the end of the plan"; UI_DESIGN §10 names it **Amount to leave at the end** (`AssumptionsSection.tsx`).
108. The deductions field is labelled "Expected deductible expenses per year"; UI_DESIGN §6 names it **Expected tax deductions per year** (`PeopleSection.tsx`).
109. The employer super field is labelled "Employer super rate"; UI_DESIGN §6 names it **Employer super rate, if different** (`PeopleSection.tsx`).
110. The extra contribution helper reads "Annual contribution in addition to employer super."; UI_DESIGN §10A says **Annual pre-tax contribution in addition to employer super.** (`YourPlanSection.tsx`).
111. Planning context shows the plan-through age as a bare number; UI_DESIGN §15 shows **Age X**.

**M2c tasks** (planned 26 November 2026; run in this order because several edit `App.tsx`). T0 spec edits (Claude). T2a drop v1–v5 migrations, pre-v6 notice, versioned return defaults (14, 12). T2b schema v10: **Your home** and future-investments owner in the draft, adapter and migration (25, 26). T1 engine `NON_HOMEOWNER_MORTGAGE` (25, row 23.1.121). T3 Your home UI: hide Mortgage and its Your plan groups (25; the radio and blank mortgage landed in T2b). T4 ownership helpers and owner control (20, 26). T5 current ages and plan end (18). T6 helper copy and labels (19, 21, 107–111, row 22.76). T7 Your plan input fixes (22, 23, 24). T8 display precision (29, rows 22.41, 29.30). T9a/T9b calculation lifecycle, FIRE then Debt Recycling (74). T10 no-FIRE states and secondary results (75, 76, 103). T11 assumptions and reliance copy (17, 43, 62, 78, 79, 106). T12 Government values used (77, 99). T13 standalone badge and methodology (80, 91; Claude). T14 records (Claude).

**M2c progress (handoff, 26 November 2026).** Branch `m2c/ui-drafts`, not pushed yet. One commit per task; messages name the defects, Codex tier and review result.

- Done: all tasks, T0 to T14, and a user decision that the Investments helper, Spending intro and reserve detail drop their mortgage wording without **Own with a mortgage**. Every defect listed above for M2c is fixed. Rows 23.1.121, 22.76, 22.41 and 29.30 are Covered, and CONFIDENCE records MODEL §29 item 30 as met.
- User decisions on 26 November 2026: the capital breakdown's first row stays unclamped even when display rounding makes it negative (UI_DESIGN §15 as written); the standalone Debt Recycling page calculates in a Web Worker like FIRE (UI_DESIGN §3A reworded); React Testing Library is not added in M2c (lifecycle behaviour is tested in Playwright; revisit in M3 if hook tests grow).
- For the PR: T8 rebaselined display strings only (`sequenceRiskUi` $12,345 → $12,300 and the Debt Recycling e2e strings, listed in the T8 commit); no `fireResultView.test.ts` value changed. T9a's no-result panel drops the eyebrow and As at date. Known low-severity gap: the status live region remounts when the first result arrives, in both calculators, so some screen readers may miss it.
- Next: open the pull request after the full local checks. T11 also changed UI_DESIGN §3 (the Home explanation now uses the MODEL §26 product explanation).
- Wording questions for the user, raised in T11 review and not changed: §14A line 6 could be read as applying the lost CGT-deferral benefit to the optional opening gain; line 8 says WATO is "applied to" the deductions total, whereas MODEL §7.5 uses the total to reduce net labour income before the offset is worked out.
- Every Codex task ran on Sol Medium with values pinned; T13 and T14 were done by Claude. Lessons: briefs for anything shown beside results must say it follows the §13 phase (T5 first showed a stale **Plan ends**); keep rounding and other arithmetic out of React handlers (T7); a float case like 0.29 × 100 needs round-then-step-down, not floor; Codex sometimes rewrites copy beyond the brief, so diff copy against the spec.

**How to check.** Read the confidence record. Pick one tax or Age Pension case, enter it into the official calculator and into this app, and compare the two.

## M3. Privacy pass

**Goal.** A user can trust that their financial details never leave their device, and the tests prove it.

**Spec.** MODEL §2.2 and §25 (privacy requirements), UI_DESIGN §23 (local persistence and data privacy).

**Done means**
1. **Network test.** A Playwright test against the production build records every browser request. It shows that loading the app and changing financial inputs in both calculators makes no request to another origin, apart from the D1 analytics script and its reporting endpoint (D21) until M4, and that an input change makes only same-origin `GET`s of the app's own worker scripts, with no query or body (D21, MODEL §25).
2. **Same-origin build.** Apart from that script, the production build (`dist/index.html` and its assets) loads only same-origin resources.
3. **Content Security Policy.** A policy is in place (D5), and a test confirms it is present in the build.
4. **No leaks.** Inputs and results never appear in URLs, console output, analytics or error reports. A test or a lint rule enforces this.
5. **Saved drafts.** Saved drafts for both calculators are versioned and validated on load. Every supported schema version (FIRE v6–v10, Debt Recycling v1–v2) has a migration test, and pre-v6 FIRE drafts have a fallback test (Q4). An invalid saved draft never shows a fallback result labelled as current (UI_DESIGN §23).
6. **As-of date.** The session as-of date is never restored from saved data (test).
7. **Clear saved data.** Both calculators say "Saved on this device" and offer an action that clears the saved data, not only resets the inputs. Reset is that action, and its confirmation says so (D21). A test confirms `localStorage` is empty afterwards.

**How to check.** Open the browser's network panel on the production build, change inputs in both calculators and see that the only requests are same-origin GETs of the worker scripts, with no query string. Clear saved data and reload, and see that the example figures return.

**M3 progress (handoff, 26 November 2026).** Branch `m3/privacy`, not pushed yet. One commit per task; messages name the items, tier and review result.

- Done: T0 spec edits (D21), T1 guarded storage and load status, T2 FIRE page states, T3 Debt Recycling page states, T4 fixed error messages and no-leak lint and scan, T5 CSP and the production-build Playwright project, T6 network and leak test, and the D22 error boundary. Defects 81–86 are fixed. TRACEABILITY row 26.22 is Covered.
- User decisions on 26 November 2026: D21 (CSP allows the beacon until M4, worker-script `GET`s allowed on input change, **Not saved on this device**, reset is the clear action), D22 (error boundary), and `CLAUDE.md` and `AGENTS.md` keep their unqualified third-party rule (D1).
- For the PR: no golden or expected engine value changed. Copy changed: both reset confirmations; the new notices and label are in UI_DESIGN §23. Behaviour changed: a saved v6 FIRE draft is no longer rewritten on mount; the dev server no longer serves the beacon or the CSP. `pnpm test:e2e` now builds and runs `vite preview` on port 4173 as well as the dev server. `pnpm test:performance` isn't needed (no solver or search change).
- Tiers: T1–T4 and T6 ran on Sol Medium; T5's config and tests ran on Sol Medium, and Claude finished it after Codex hit its usage limit; T4's `postMessage` fix and the error boundary were Claude's.
- Known gaps, accepted: the real beacon can read `localStorage` in production until M4 (D1); a reset with storage blocked shows the couldn't-delete notice even if nothing was saved; `/fire` and `/about` aren't restored on load (recorded under Later).
- Merged as PR #6.

**Defects carried from M1 (D14).** Fix each under the Done means item it belongs to.

81. **No browser network test.** MODEL §25 and DEBT_RECYCLING §26.22 require a browser test that records every request while each calculator loads and inputs change; only Node `fetch` traps exist (`tests/unit/engineArchitecture.test.ts`, `tests/unit/calculateFirePlan.test.ts`), and neither Playwright suite intercepts requests. M3 item 1.
82. **No Content Security Policy** in `index.html` or the build (UI_DESIGN §23, D5). M3 item 3.
83. **Input-derived values can reach the browser console.** An exception in the initial or restored FIRE calculation escapes render (`useFireCalculation.ts`), so React's default handler writes it to the console. Engine error messages can include input dates, person and mortgage IDs and amounts (`src/model/dates.ts`, `accumulate.ts`, `nonSuperLedger.ts`, and the standalone payoff error in `debtRecyclingComparison.ts`). Nothing is sent off the device. MODEL §25 forbids writing inputs or results to the console. Extends item 74; M3 item 4.
84. In both calculators, a saved draft that fails hydration (corrupt JSON, unknown version, or failing the field checks) falls back to the example with no notice and no example label: because the key exists, the page treats the example as the user's draft, says **Saved on this device** and overwrites the saved value with the example on mount (FIRE: `calculatorPersistence.ts`, `App.tsx`; Debt Recycling: `debtRecyclingPersistence.ts`, `DebtRecyclingPage.tsx`). Under Q18 (UI_DESIGN §12, §23) each calculator must show the example labelled **Example figures** with the notice **Your saved scenario couldn't be restored. The example scenario is shown instead.**, and keep the unreadable value in `localStorage` until the user edits or resets. The hydrators must report why they fell back.
85. FIRE Planner's footer says **Saved on this device** while the untouched example is shown and nothing is saved (`App.tsx`). UI_DESIGN §23 requires **Example figures** then, as Debt Recycling does. M3 item 7.
86. Storage calls are unguarded: `getItem`, `setItem` and `removeItem` run outside `try`, so an unavailable or throwing `localStorage` breaks the page (UI_DESIGN §23; both persistence modules). The v9 field check does not type-check `nonSuperOwnershipShareForPrimaryPerson` or `retirementCashReserveMonths`. M3 item 5.

## M4. Ethical analytics

**Goal.** You can see how the calculators are used: visits, which calculator, which result sections people open, exports, and errors. Users' financial details stay on their device, and UI_DESIGN §23 is not breached.

**Spec.** MODEL §2.2 and §25, UI_DESIGN §23. Analytics is defined in MODEL §25.1 and UI_DESIGN §23 (Usage counts), written in M4 T0 and approved before any code.

**Done means**
1. **Own code, no third-party script.** Events are sent by a small module in this codebase with no new dependency, calling the chosen provider's HTTP API (D2). No provider script runs on the page. The Cloudflare script is removed (D1).
2. **Fixed event list.** Each event has a name from a fixed list and only typed fields with no free text. Adding an event or a field needs a spec change. No event contains an input value, a result, a range or band of values, or a household or strategy choice (D3).
3. **When events are sent.** Events are sent only when the user navigates or uses a feature. Editing an input never sends one. The engine and the Web Worker never send any.
4. **No tracking.** No cookies, no identifier in `localStorage` or `sessionStorage`, no fingerprinting, and no ID that links one visit to another. The provider is cookieless and doesn't store IP addresses.
5. **User control.** Analytics is off when the browser sends Global Privacy Control or Do Not Track. An in-app switch turns it off, and that choice is remembered on the device. The privacy note says in plain words what is collected and what never is.
6. **Network test.** The M3 test is tightened. The only requests to another origin are allowed events to the allowed endpoint, and each payload matches the event schema. Changing inputs still sends nothing. With analytics switched off, or with Global Privacy Control on, there are no requests to another origin at all.
7. **Content Security Policy.** The policy allows connections only to the analytics endpoint, beyond same-origin.
8. **Dashboard.** The provider's dashboard shows visits, calculator use, result sections opened, exports and error counts.

**M4 tasks** (planned 26 November 2026). T0 spec edits (Claude): MODEL §2.2, §25, §25.1; UI_DESIGN §3, §23; D1, D2, D5, D21, D23. T1 remove the beacon and tighten the CSP (items 1, 7). T2 the `src/analytics` module and its unit tests and source scan (items 2–4). T3 page-view, section and reset events, and the event-sequence network tests (items 3, 6). T4 error events (item 2). T5 the About switch, the privacy note, and the Global Privacy Control, Do Not Track and switch-off network runs (items 5, 6). T6 records, full checks and the pull request (Claude). Item 8 is the user's check in the GoatCounter dashboard before merging.

**M4 progress (handoff, 26 November 2026).** Branch `m4/analytics`. One commit per task; messages name the items, tier and review result.

- Done: T0 spec (MODEL §25.1, UI_DESIGN §23 Usage counts, D1, D2, D5, D21, D23), T1 beacon removed and CSP tightened, T2 `src/analytics` module, T3 page-view, section and reset events, T4 error events, T5 About switch and privacy note. Items 1–7 are met and tested.
- Item 8 (dashboard): confirmed by the user on 26 November 2026 in Chrome. Firefox showed nothing, because its Global Privacy Control or tracking protection stops the counts, as intended. The check is run `pnpm build && pnpm preview`, use both calculators, and confirm visits and events appear in GoatCounter. After deploy, repeat on the live site, remove the Cloudflare Web Analytics site, confirm Web Analytics isn't enabled on the `ockercalcs` Worker, and check that the page source has no `cloudflareinsights`.
- Decisions made while building: `render_failed` takes its page from the URL path (MODEL §25.1); the checkbox shows the user's choice and the browser signal, and an explicit opt-in after an unreadable load turns counts on (UI_DESIGN §23); `/about` is now restored on load (Later updated).
- Tiers: T1 and T0 by Claude; T2–T5 on Sol Medium. Review fixes: T2's three referrer and test fixes by Claude; T4's two review rounds by Codex and Claude, with no jsdom added.

**How to check.** Use both calculators with the network panel open and see only the expected events, with no financial values in them. Switch analytics off and see nothing sent. Then check that the events appear in the dashboard. After deploy, check that the live page source has no `cloudflareinsights` script, in case Cloudflare adds it automatically.

## M5. Verifiable output pass

**Goal.** A user can see how each result was reached, check it against official sources and their own spreadsheet, and reproduce it.

**Spec.** UI_DESIGN §14A (assumptions, warnings and government values), §15–16 (secondary, detailed and diagnostic results), MODEL §18 (result model), §26 (user-facing interpretation), DEBT_RECYCLING §21 (results to expose). Items 2, 4, 5 and 8 below aren't fully specified yet. Write the additions into UI_DESIGN.md (and MODEL.md §18 if the result model changes) and get your approval before starting tasks.

**Done means**
1. **Government values used.** Results list each rule value the calculation used, with its value, effective date and a link to its source. These are read from the rule-file metadata, not copied into the UI.
2. **Projection table.** A table, one row per financial year (D7), shows income, tax, super contributions and balances for each person, spending, mortgage payments, Age Pension and non-super balances, and marks the first unfunded month. All of it comes from the engine projection, with no maths in React.
3. **Reconciliation.** The capital-requirement breakdown shows its parts and the simulation adjustment, and they add up to the headline figure (MODEL §29 item 20). In every row of the table, the opening balance plus the flows equals the closing balance, and a test asserts this.
4. **Local export.** A CSV of the monthly projection (D7), plus a scenario summary with the inputs, the app version, the rule versions and the as-of date. Both are generated in the browser and nothing is sent (MODEL §25).
5. **Reproducibility.** The same inputs, version and as-of date always give identical results. The version and as-of date appear in Results and in the export.
6. **Method and limits.** "How the calculator works" (MODEL §26), plus the known exclusions and approximations, can be reached from Results.
7. **Debt Recycling.** The standalone calculator gets the same treatment: its government values, a yearly breakdown for each strategy, and its assumptions.
8. **How it has been checked.** A plain summary of the M2 confidence record can be reached from Results: which parts are checked against official calculators and which are not.

**How to check.** Export a scenario, open the CSV in a spreadsheet, recompute one year's tax and one year's closing balance by hand, and compare both with the table and the official source links.

**M5 tasks** (planned 27 November 2026, D24). T0 spec edits (Claude): MODEL §17, §18, §22 (invariants 92–94), §23.1, §25, §25.1, §26, §31; UI_DESIGN §3, §3A, §14A, §15, §16, §26; DEBT_RECYCLING §21, §24, §32. T1 calculator version and determinism (item 5). T2 rule summary with values and versions used, for both calculators (items 1, 7). T3a working-month ledger and per-person income and tax fields (items 2, 3). T3b retirement-month and FIRE-date transition ledger, and `firstUnfundedMonth` across both phases (items 2, 3). T4 financial-year rows in the engine (item 2). T5 Debt Recycling yearly flows (item 7). T6 Government values with source links (items 1, 7). T7 reconciliation disclosure, version display and Results method link (items 3, 5, 6). T8 Projection by year table (item 2). T9 export (items 4, 5). T10 Debt Recycling yearly table and export (item 7). T11 How the calculators have been checked (Claude; item 8). T12 records, full checks including `pnpm test:performance`, and the pull request (Claude). No code task starts until the user approves T0.

**M5 progress (27 November 2026).** Branch `m5/verifiable-output`. T0 spec drafted, reviewed (one review per spec file; all findings applied) and approved by the user on 27 November 2026, including Claude's additional choices: whole-dollar reconciliation tables and cent CSVs; Debt Recycling rows on model-start anniversaries in today's dollars only, with a future-dollar CSV; sale purpose lines net of their CGT, with `retirementPortfolioWithdrawalsReal` still gross; a result-size budget set after measuring, never above 4 MB; `firstUnfundedMonthInProjection` always a working month or null. T1 (5110deb) and T2 (a66deb3) done 27 November 2026; MODEL_VERSION 2026.11.0 is unreleased, so fingerprints are refreshed within this branch without a bump until the pull request. Next: T3a. Possible engine defects found while reviewing, for T3b to confirm or rule out before any expected value moves (each goes to the user if confirmed): (1) when a person's super is accessible at `fireDate`, the reserve-sale tax shortfall can be paid from super (`retirementSimulation.ts` ~741–757), while MODEL §6.2.3 says the candidate fails if accessible non-super can't fund the target plus its tax; (2) in the first progressive-tax funding loop (`retirementSimulation.ts` ~1020–1037), a fallback non-super withdrawal may not be written back to the non-super balance, unlike the second loop (~1055–1060).

## M6. Accessibility and responsive check (proposed)

**Goal.** Confirm UI_DESIGN §24 Stage 7 is met, and fix what isn't.

**Spec.** UI_DESIGN §17 (responsive behaviour), §21 (accessibility), §24 Stage 7.

**Done means.** Keyboard order and focus are correct, help text and errors are linked to their fields, and layouts work at 1440, 1100, 1024, 768 and 390px without overflow. These are covered by Playwright tests and screenshots, and a print smoke test passes.

## M7. Release readiness

**Goal.** The calculators can be released to the public, free to use, with the legal position settled, clear limits shown to users, and a way to keep the rules current and fix problems.

**Spec.** MODEL §2.7 (regulatory posture), §3 (scope), §26 (user-facing interpretation); UI_DESIGN §14A, §16 and §23. Items 1 to 6 need wording or behaviour that isn't in the specs yet. Write it into UI_DESIGN.md (and MODEL.md §2.7 for the legal position) and get your approval before starting tasks.

**Done means**
1. **Legal position recorded (D9).** The self-assessment and your acceptance of the remaining risk are recorded in MODEL §2.7. Every display requirement and cautious design choice it calls for is in UI_DESIGN.md and built. Any reply from ASIC's Innovation Hub is recorded and acted on.
2. **Limits shown to users.** Both calculators say, close to the results:
   - that results are estimates and not financial advice;
   - who the calculator is for (Australian residents);
   - what it doesn't model, taken from MODEL §3 and UI_DESIGN §16;
   - the date the rules are current to;
   - that users should consider licensed advice.

   The wording follows D9 and MODEL §26.
3. **Terms of use and privacy page.** A short terms of use page in plain words: free to use, provided as is, estimates only, not advice, and liability limited "to the extent permitted by law" (Australian Consumer Law guarantees can't be excluded entirely). A privacy page in plain words: what is saved on the device, what analytics collects (M4) and how to turn it off. Both can be reached from every page.
4. **Rule currency.** Results show the date of the last confirmed rule refresh (R). When the session date is more than six months past that date, or past a known rule change that hasn't been refreshed, the app shows a "Needs attention" notice (UI_DESIGN §14A). A test covers both cases.
5. **Crash handling.** A React error boundary replaces a blank page with a short message, an option to clear saved data (in case a corrupt saved draft caused the crash), and an error code that M4 analytics can count. Nothing from inputs or state goes into the code or the event. Tests cover a render error and a corrupt saved draft.
6. **Feedback and changelog.** A way to report a problem that asks for no financial data, such as an email address or a form. A changelog page lists each release with its model version (M5 item 5), and says when a correction changed results.
7. **Hosting.** Production serves security headers as well as the Content Security Policy (D5): HSTS, `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy`. It is on a custom domain over HTTPS, with a written way to roll back a bad deploy. Confirm what is live now, including that Cloudflare Web Analytics automatic injection is off (D23).
8. **Devices and browsers.**
   - The FIRE search finishes in acceptable time on a slow mid-range phone (Playwright with CPU throttling, with a time budget written down).
   - The supported browsers are listed.
   - Private browsing works, and so does a browser where `localStorage` is unavailable. If Web Workers are unavailable, the app either works or explains why it can't.
9. **Testing with real people.** Three to five people use both calculators on their own figures while you watch. Note where they misread results (especially today's dollars against future dollars, and the date they become financially independent against the date they retire), and fix the wording or layout before release.
10. **Sharing and search.** Each page has a title and description, Open Graph tags and a share image, and `robots.txt`. The README describes the project instead of the Vite template.
11. **Name.** IP Australia's trade mark records have been searched for "Ocker Calcs" and nothing blocks its use.

**How to check.** Walk through both calculators as a new visitor on a phone and a desktop. Confirm you can find the limits, terms, privacy page, rule date and feedback link. Then load a deliberately corrupt saved draft and see the crash screen recover.

## R. Rule refresh (recurring)

Run at each government rule change: 1 July (tax, super caps, Medicare, Division 293), 20 March and 20 September (Age Pension rates and thresholds), deeming-rate changes, and any federal budget measure that becomes law. Each run is a small pull request: confirm the new values against their sources (this needs the web, so Claude does it), add a new versioned rule file with its effective date (test first), check the golden scenarios for unexpected movement, and update the M2 confidence record.

## Later

MODEL §29 says to wait until the v1 engine is complete before adding scenario management, Monte Carlo (random) return paths, a redesign of the sequence-risk stress scenarios that uses before-tax returns, or anything else that changes model behaviour.

**The FIRE route is not restored on load** (found in M3, 26 November 2026; `/about` is restored since M4 T5, for the usage-counts switch). Opening the FIRE Planner pushes `/fire` (`src/App.tsx`, the view-to-path map), but `viewFromPath` restores only `/debt-recycling` and `/about`. So loading, reloading or sharing `/fire` shows Home, and the dev e2e tests and `tests/e2e-build/csp.spec.ts` open the FIRE Planner from Home for this reason. UI_DESIGN.md doesn't define routes. Before fixing it, decide which paths are supported and what an unknown path shows, write that into UI_DESIGN.md, and add a test that loads each path directly. This needs no model change and can go in any later UI milestone, for example M6 or M7.
