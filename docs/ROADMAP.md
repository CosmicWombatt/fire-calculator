# Roadmap

This file lists the milestones, what each must demonstrate before it is done, and the decisions still open. It says what to build and in what order. How the model behaves is defined by `MODEL.md`, `DEBT_RECYCLING.md`, `UI_DESIGN.md` and `STYLE.md`, in that order of authority.

Each milestone is one branch and one pull request. Start each by checking the current code against its "Done means" list, because some items may already be partly met.

## Status

| Milestone | Status |
| --- | --- |
| M1. Spec pass | Done (PR #2) |
| M2a. Accuracy pass: engine and rule fixes | In progress (branch `m2a/engine-fixes`) |
| M2b. Accuracy pass: verification | In progress (branch `m2b/verification`) |
| M2c. Accuracy pass: UI and saved drafts | Not started |
| M3. Privacy pass | Not started |
| M4. Ethical analytics | Not started (needs spec additions first) |
| M5. Verifiable output pass | Not started (needs spec additions first) |
| M6. Accessibility and responsive check | Proposed |
| M7. Release readiness | Not started (legal self-assessment, D9, starts now) |
| R. Rule refresh | Recurring |

M1 comes first because M2 checks the engine against the specs, so the specs need to be clear and correct before then. M3 and M4 don't depend on M1 or M2, so they can run earlier if analytics is more urgent. The legal self-assessment (D9) runs alongside M1, because its answers may change wording, disclaimers or features in M1, M5 and M7. M7 is the last milestone before public release.

## Decisions

Follow the default unless a different call is recorded here.

| # | Decision | Default |
| --- | --- | --- |
| D1 | The Cloudflare Web Analytics script in `index.html` breaks UI_DESIGN §23, because a third-party script on the page can read `localStorage`. | Keep it until M4 replaces it, so visit data isn't interrupted. M3's network test treats it as the one known exception. M4 removes it. |
| D2 | Analytics provider for M4. | Claude compares cookieless providers with an HTTP events API that our own code can call, for example Plausible, Umami or GoatCounter, against the M4 rules. You choose one at the start of M4. |
| D3 | Which events analytics may record. | Feature use only: page and calculator opened, results section opened, export, reset, errors (by code). No input values, no ranges or bands of values, and no household or strategy choices such as couple versus single or debt recycling on or off. |
| D4 | How to check accuracy when no hand-worked full-household examples exist. | Use the layered approach in M2 item 3, and record plainly which parts are checked independently and which only by internal consistency. |
| D5 | How far the Content Security Policy can go. This depends on whether the host lets us set response headers. | A `<meta>` Content Security Policy in `index.html` allowing only same-origin scripts, styles and connections. M4 adds the analytics endpoint to the allowed connections. |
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

## M1. Spec pass

**Goal.** MODEL.md and DEBT_RECYCLING.md, with the UI_DESIGN.md sections that depend on them, are clear, consistent and complete. A person or an agent can build, test and review against them without guessing.

**Spec.** All of MODEL.md and DEBT_RECYCLING.md. UI_DESIGN.md where it maps engine inputs or results (§3A, §5–10A, §13–16, §23).

**How the work is done.** Claude does the editing, at high effort, one group of sections at a time. Comparing the spec with the code can be given to Codex (Sol, High) as a report-only task: it reads a section and the matching code and lists the differences without changing files. Claude checks each difference before acting on it.

**Done means**
1. **Contradictions.** Each contradiction between MODEL.md, DEBT_RECYCLING.md and UI_DESIGN.md is resolved. MODEL.md wins, but the other document is corrected to match rather than left to disagree.
2. **One home per rule.** Each rule is defined in one place, and other mentions point to it. Repeated definitions that have drifted apart are merged.
3. **Spec matches code.** Each place where the shipped code differs from the spec is listed. Each one is either written into the spec with your approval, or recorded as a code defect for M2.
4. **Current behaviour only.** History in the body ("former", "legacy", "previously", the long dated status line at the top of MODEL.md) moves to a short change log at the end of each file. The body describes only what the model does now. Saved-draft migration rules stay, because they describe current behaviour.
5. **Clear requirement words.** Each "should", "may", "suggested" and "where practical" is either made a requirement or marked as optional.
6. **Testable.** Each invariant in MODEL §22, each required test in §23 and each test in DEBT_RECYCLING §26 names the section that defines it.
7. **Glossary.** One glossary defines each engine term, such as `financialIndependenceDate`, `strategyReadyDate`, `fireDate`, real and nominal, and accessible capital. It gives each term's user-facing name from MODEL §26.
8. **Navigation.** Each file opens with its purpose, what it covers and doesn't, and a contents list. Section numbers stay the same (D6).
9. **Open questions.** Questions the pass can't settle are listed for you to decide, and the answers are written into the spec.

**How to check.** Read the change log and the list of decisions you made. Then give a fresh session one feature, for example the Age Pension means test, and see that it can locate the full rule, its tests and its user-facing wording without asking.

**Work plan.** One group of sections per session and one commit per group. For each group, Codex (Sol, High) first writes a report-only comparison of the spec sections with the matching code; then Claude edits. After every group, `pnpm check:spec-refs` must pass (every § reference points at a heading that exists).

| Group | Sections | Status |
| --- | --- | --- |
| G0 | Navigation headers, change logs, glossary shell, § reference check | Done |
| G1 | MODEL §1–6; UI_DESIGN §3A input mapping, §5–10A | Done |
| G2 | MODEL §7–11, §27–28 | Done |
| G3 | MODEL §12–13; DEBT_RECYCLING §6–16, §22–23 | Done |
| G4 | MODEL §14–16 | Done |
| G5 | MODEL §17–19, §26; DEBT_RECYCLING §17–21, §27–28; UI_DESIGN §13–16, §14A, §18 | Done |
| G6 | MODEL §20–25, §29; DEBT_RECYCLING §1–5, §24–26, §29–31; UI_DESIGN §23 | Done |
| G7 | Finish the glossary and change logs, final pass on requirement words, "How to check" | Done |

**Open questions from M1.** Questions the pass can't settle are listed here until you decide them; each answer is then written into the spec.

Decided in G1 (24 November 2026), all written into the spec:
- Q1. No-mortgage households: Household asks **Your home** (Renting / Own with a mortgage / Own outright), which sets Age Pension homeownership and whether a mortgage exists (UI_DESIGN §5, §9; MODEL §5.1).
- Q2. Display precision: money as MODEL §4.8 (3 significant figures for headlines, $100 for detail); percentage inputs up to 2 decimal places.
- Q3. The ending-balance target counts all investable assets, including super not yet accessible at plan end, and excludes the Emergency fund (MODEL §6, §6.2.7).
- Q4. Drafts from schemas before v6 are not migrated; they fall back to the example with a notice (UI_DESIGN §23). The Division 293 per-person migration rules are removed (MODEL §9.4, UI_DESIGN §10A).
- Q5. Couple ownership: an editable current % split, plus Person A / Person B / Joint 50/50 for future direct investing; debt-recycled investments keep their own owner (MODEL §5.3, UI_DESIGN §7).
- Q6. A FIRE mortgage repayment must exceed the first month's modelled interest (MODEL §5.5).
- Q7. Prioritise offset and debt recycling are exclusive across the whole household (MODEL §5.5).
- Q8. Bonus growth follows the salary rule: inflation plus real salary growth, added, not compounded (MODEL §4.6).

Decided in G2 (24 November 2026):
- Q9. Standalone Debt Recycling CGT is progressive, as the spec says: a Stepped sale's gain is taxed on top of the baseline taxable income, and embedded CGT on top of $0 (MODEL §7.11.4A, §7.11.5). The code's flat rate is M2 defect 46.
- Q10. The `MLS_NOT_MODELLED` warning appears on every result; no MLS thresholds are modelled (MODEL §7.7).

Decided in G3 (24 November 2026):
- Q11. Under `continue_repayments`, offset cash retained above the Emergency fund at retirement keeps reducing interest and is released to non-super each month as principal falls, all of it by payoff; until released it is not accessible capital (MODEL §12.2, §12.3). The code never releases it: M2 defect 8.

Decided in G4 (24 November 2026):
- Q12. Extra trial capital the solvers add (MODEL §14.8 when `x > A` with debt recycling on, or `A = 0`; §14.4 when `x >= 0`) is ordinary holdings owned by the future-additions owner (§5.3). The code uses the current split: M2 defect 63.
- Q13. When first super access is after `projectionEndDate`, the analytical breakdown treats the whole horizon as pre-super, the post-super gap is 0, and the simulation adjustment absorbs the rest, including the ending-balance target (MODEL §14.1–14.7, §18). The code throws: M2 defect 55.

Decided in G5 (24 November 2026), all written into the spec:
- Q14. UI_DESIGN §18 (Visual System) is a pointer to `STYLE.md`; its rules STYLE.md lacked move there and the "Current cleanup direction" list is dropped.
- Q15. `NEGATIVE_INVESTABLE_SURPLUS` shows under **Needs attention** (UI_DESIGN §14A). The code filters it out: M2 defect 79.
- Q16. When a person's super access is after the plan end, Super access shows the date and **After plan end**, and the engine returns a `null` balance (MODEL §18, UI_DESIGN §15): M2 defect 67.
- Q17. The standalone badge reads **Highest projected** (UI_DESIGN §3A): M2 defect 80.

Decided in G6 (24 November 2026):
- Q18. A saved draft that exists but can't be restored (other than a pre-v6 FIRE draft) shows the labelled example with the notice **Your saved scenario couldn't be restored. The example scenario is shown instead.**, keeping the unreadable value until the user edits or resets (UI_DESIGN §23): M2 defect 84.

Decided in the D13 review (24 November 2026):
- Q19. Excess offset invested at model start is owned by the future-additions owner, with or without debt recycling (MODEL §5.3, §12.2, §13.1): part of M2 defect 26.

Decided in the T13 briefing (25 November 2026); Q23–Q25 written into MODEL §23.4:
- Q23. A §23.3 golden may take its expected values from a spec-only reference helper (`reference`) or from a spec-fixed equality or strict direction between two production runs (`relational`), as well as hand calculation, formula case or published example.
- Q24. A whole-household golden may observe internal calls inside a `calculateFirePlan` run to read state the results don't expose, without changing them.
- Q25. Rows whose state exists only inside capital-solver trials (23.3.78, 23.3.84) stay Partial for that reason.
- Q26. 23.3.27 "FIRE one month after preservation age": FIRE in the calendar month after the month super access begins. Correction (Claude, for the user to confirm): the question assumed access begins on the preservation-age date. Under §10.2, for someone aged 60–64 who is still working, access begins at retirement, so §18 `accessDate` equals `fireDate`. The test therefore puts FIRE in the calendar month after the preservation-age month (preservation age 15 September 2026, FIRE and access 1 October).

Decided in the F2 review (25 November 2026):
- Q20. `fireDate` must pass both the reserve-aware test and the reserve-free core simulation; a month that passes only the reserve-aware test is skipped, so `capitalSurplusAtFireReal` is never negative at `fireDate` (MODEL §14.11): M2 defect 104.

Decided in the G3 briefing (25 November 2026), written into DEBT_RECYCLING §16:
- Q21. In the standalone calculator, a person's tax change with no holding in that strategy (for example the partner's family Medicare levy) is paid from household strategy cash: the direct holdings in Offset and Invest directly, the eligible strategy cash in Debt recycle; in a Stepped carry, the carry's proceeds, which join the pool (DEBT_RECYCLING §15.4): M2 defects 41 and 46.
- Q22. Negative Debt recycle strategy cash comes from the recycling pool first, then as a capital withdrawal (market value and cost base down equally, no CGT, debt character unchanged) from direct holdings, then debt-recycled holdings: M2 defect 41.

## M2. Accuracy pass

M2 is delivered as M2a, M2b and M2c (D15). M2a covers item 1 and the engine and Debt Recycling engine defects below. M2b covers items 2–5, including the reference code and official-calculator cases for item 3 (A2, A3; moved from M2a by the user, 25 November 2026), and the test defects (38, 73, 92–97). M2c covers the UI and saved-draft defects. Items 81–86 move to M3 (D14). Item 6 applies to all three.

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

**M2a progress (handoff, 25 November 2026).** Branch `m2a/engine-fixes`. Commits are one per task; their messages name the defects, the Codex tier and every rebaselined value.

- Done: item 1 (rule checks in `docs/CONFIDENCE.md`, September 2026 Age Pension version added); defects 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 16, 26 (engine side), 27, 28, 30, 31, 32, 33, 34, 35, 36, 37, 39, 40, 41, 42, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 87, 88, 89, 90, 98, 100, 101, 104; task B7 (MODEL §10.1 access ages).
- B7 and F5 were committed before their `model-reviewer` pass (usage limit) and reviewed afterwards; both passed, and B7's low finding is fixed in its own commit.
- Defect 102 decided by the user (25 November 2026): spec-only, MODEL §14.4 keeps the converted split.
- Moved to M2c: the engine side of 25 (with the **Your home** UI); 99 (new, Government values used per-value horizon); 103 (new, breakdown-only solver warning wording).
- G2, G3 and G4 done (25 November 2026); G3 and G4 decisions Q21 and Q22.
- Defects 100 and 101 (pre-existing, found in the E2 review) fixed in M2a at the user's request.
- M2a is complete; A2 and A3 moved to M2b.
- Conventions used so far: briefs follow `docs/codex-brief.md` and give hand-worked expected values; every engine task gets a `model-reviewer` pass before commit; spec gaps found while briefing are decided by the user and written into the spec in the same commit. Rule-value rebaselines from official sources need no separate approval; other rebaselines are named in the commit and the pull request.

**M2b progress (handoff, 25 November 2026).** Branch `m2b/verification`. One commit per task; messages name the defects, Codex tier, review result and any rebaselined value.

- Done:
  - T1–T3: `tests/golden/TRACEABILITY.md` maps MODEL §22, §23.1–23.3, §29 and DEBT_RECYCLING §26 to named tests; `tests/unit/traceabilityIntegrity.test.ts` fails on a missing file, title or spec item. No row is "not representable".
  - Defects 105 (zero DR pool keeps its linkage), 96 (purity scan covers `engine.ts`, `src/types`, clock, random, logging, URL and timers) and 97 (`performanceDiagnostics.sorRuns`).
  - T10a–c (item 3, official cases; defects 38 and 94 in part): ATO and Services Australia figures, plus formula cases at every §23.2 threshold neighbour, each labelled by source. Official pages are read with `curl` (WebFetch gets 403 from the ATO); the DSS Social Security Guide refuses both.
  - Medicare shade-out (user decision): MODEL §7.6 now follows the Act at the upper threshold; $35,013 gives $700.20 (was $700.26).
  - T11 (`investmentTaxInvariants.test.ts`, defect 94) and T12a (`debtRecyclingStructure.test.ts`, defect 95 in part: §26.9–26.11, 26.15, 26.17 and the Stepped and buy-and-hold rows).
  - T12b-1 to T12b-3: `debtRecyclingEconomicsAudit.test.ts` (defect 73 in part: hand-worked F73 and F73L decompositions, §20 breakeven trace, §21.4 terminal ledger), `debtRecyclingAcceptance.test.ts` (§26.2, 26.4, 26.5, 26.6, 26.16) and `fireDebtRecyclingOwnership.test.ts` (§26.19, 26.20). Defect 95 is closed; §26.3 and §26.21 are Covered. DEBT_RECYCLING §6.3 now pins the final-repayment timing (user decision; matches the engine).
  - T12c (Claude, no Codex): `tests/helpers/staggeredDebtRecyclingReference.ts`, a hand reference for staggered fixed and Stepped recycling, and the F73S trace in `debtRecyclingEconomicsAudit.test.ts` (900k loan, no opening offset, $3,000 a month). The engine matches the reference at every event and anniversary. $25k fixed ends $90,703.17 ahead of Stepped after tax: −43,862.68 interest, +259,779.38 growth, −3,117.22 interest benefit, +60,534.11 realised CGT, −182,630.41 embedded CGT. Defect 73 is closed.
  - T4 (Codex Sol Medium): `tests/helpers/fireScenarioRegistry.ts` lists the 29 complete-household scenarios (7 golden, 22 property) as `allFireScenarios`; the golden and property suites build from it with no assertion changed. The 22_027, 22_025 and 22_048 generators and the `simulateRetirement` property tests stay in place (not `calculateFirePlan` households).
  - T5 (Codex Sol Medium): `tests/unit/referenceSearchSweep.test.ts` runs production and exhaustive search over `allFireScenarios` plus two FIRE debt-recycling couples and compares FI date, examined months and every examined opening state; the reference now carries the non-super sub-ledger and debt character (`referenceRetirementOpeningState`). Golden `golden-h5` pins `pay_off` with retained excess offset ($491 from offset, $400 from accessible assets). Item 4 is met; 29.34, 29.H8 and 23.3.H5 are Covered. The reference state builder now mirrors production's, so it cannot catch a field both omit.
  - A2 (references by spec-only subagents under D19(a), tool calls audited; comparisons by Codex Sol Medium): `mortgageOffsetReference.ts` (H1), `preSuperBridgeReference.ts` (H2) and `retirementCashFlowReference.ts` (H3), each with its own hand-case test and a `*ReferenceComparison.test.ts` against the engine on hand and generated inputs. All agree to 1e-6; no engine change. 23.1.96 is Covered. User decisions written into MODEL: §10.1 exact-date access read at that month's end; §4.3 29 February reaches an age on 28 February; §12.1/§12.3 no fee in a start-of-month `pay_off` month; §12.1 DR split caps the baseline at principal paid and applies the private saving first; §7.9.4 retirement CGT drag at zero-income marginal rates; §7.9.10 drag subtracted before monthly conversion.
  - T9a (`warningCodes.test.ts`), T9b (`validationErrors.test.ts`; a non-finite future-additions share now reports `NON_FINITE_NUMBER` at its own path), T9c-1 (`contractInvariants.test.ts`, includes 29.39), T9c-2 (`strategyReserveInvariants.test.ts`) and T9c-3 (`taxOrderSolverInvariants.test.ts`). Left open: 23.1.121, the non-homeowner mortgage check, an `it.fails` test until defect 25 lands in M2c; and 22.76, where the deductions helper copy has no test (M2c).
- Next, in order:
  - T13: goldens for the Partial §23.3 rows (61 at the start of T13), with derivations for the "not recorded" ones (68). Done (25 November 2026): B0 (20 rows recorded or re-cited), B1 `householdGoldens.golden.test.ts` (35, 41, 72, 74, 80, 81), B2 `bridgeFormulaGoldens.golden.test.ts` (12, 13, 15, 16, 27, 31, 36, 54), B3 `accessFormulaGoldens.golden.test.ts` (4, 5, 32, 43, 53, 58), B4 `mortgageOffsetGoldens.golden.test.ts` (9, 19, 20, 70, 73, 76; `mortgageOffsetReference` against the projection and a spied working path), B5 `taxOwnershipGoldens.golden.test.ts` (23, 33, 46, 49, 51), B6 `pensionDebtRecyclingGoldens.golden.test.ts` (11, 77, 79, 83; spies `simulateRetirement`, `calculateAgePension`, `buildWorkingAccumulationPath`). Done (26 November 2026): B7 `sorStressGoldens.golden.test.ts` (59, 60, 61, 62, 63, 67; spies the stressed `simulateRetirement` run), B8 `searchAuthorityGoldens.golden.test.ts` (37, 38, 39, 56; core-search calls by position, the §14.9 rerun, `accumulationPathOverride` window), B9 `reserveRecoveryGainGoldens.golden.test.ts` (65, 66, 82). B10 `indexedRuleGoldens.golden.test.ts` (47, H1; a test-local recording repository maps spied rule objects to their transaction dates). T13 is done; 78 and 84 stay Partial (Q25). `accumulationPathOverride` is accepted only by `src/model/calculateFirePlan` (the `src/engine` wrapper drops options), and an overridden month needs `openingFireNonSuperState: undefined` or the search reads the original balances. Lessons for briefs: §18 `projectedBalanceAtAccessReal` is after the access month's withdrawals; a working 60–64-year-old gets access at retirement (§10.2); retirement opening-gain CGT has a 30% floor (§7.9.4A); new goldens use their own files with file-local builders (zero returns, as-of 2026-08-01, target age 61), not the registry; the $1,000 standard work deduction applies in 2026–27 too (§7.1), and 2027–28 adds WATO; single Age Pension tapers are $0.50 and $3.00 (the rule file's per-person values are the couple ones); keep horizons short (people near 56+) or a FIRE search can pass the 5 s test timeout under full-suite load. Post-access solver trials commence retirement phase with less super than the real plan, so commencement assertions use min(eligible, cap). Each batch ran on Codex Sol Medium with values pinned and passed `model-reviewer` at medium.
  - T15 (done 26 November 2026): `retirementTaxFormulaGoldens.golden.test.ts` (§7.9.6–7.9.7 progressive retirement tax with tax to pay, July reset; §7.10 retirement deductible interest) and `growthTbcFormulaGoldens.golden.test.ts` (§5.4 spending growth in as-of dollars and FIRE number today; §11/§15.2 TBC split and retirement-phase-first withdrawals). The T15 inventory found every other part of the model already has an exact-answer test; parts with no practical formula case (Stepped/staggered ladders, DR breakeven, the capital solver under progressive tax, unmodelled §15.4/§16.9/§7.7) rely on reference, relational or warning tests, for T17 to record. Row 22.76 cites case B, which has one owner and no ordinary deductions, so it stays Partial.
  - T16 (done 26 November 2026; no counterexample, no engine change): T16a `authoritativeFeasibilityMonotonicity.property.test.ts` (nine §14.8 boundary families; $1 neighbours at R, bracket width, reversal sweep; coverage assertions read the simulation at R; 22.29, 29.19, 23.1.105 Covered), T16b `returnScheduleBalanceIndependence.test.ts` (working and analytical schedule identical across balances; analytical = zero-income return function; 22.47, 23.1.39 Covered), T16c `fireDateDirection.property.test.ts` (item 3 direction tests: spending, non-super and super return, starting non-super, on the registry plus 16 generated mid-horizon households; for T17 to cite). Lesson for briefs: registry households nearly all reach FIRE in the first month, and one-year solver horizons put R at about a year's expenses, so direction and boundary tests need their own generators and an assertion that the boundary is reached. All three on Codex Sol Medium; T16a took two review rounds, T16c one.
  - T16 follow-ups (low, from `model-reviewer`): in T16a the DR reclassification changes deductible interest but not tax at R (income below the tax-free threshold over the 5-month horizon); the Medicare family reduction never binds with equal couple shares; partial-first-FY income stays below the tax-free threshold; withdrawal and super-access families sit exactly at 4 positive-R scenarios.
  - T17 and T18 (done 26 November 2026, Claude, docs only; fact-checked by a one-off reviewer): `docs/CONFIDENCE.md` gains the layer table by part of the model, the list of parts checked only by internal consistency, and the §29 checklist (29.30 a gap for M2c, 29.35 met by process). 29.15 and 22.37 re-cited to existing tests and marked Covered. Defect 106 (no §15.4 minimum-drawdown disclosure) found and moved to M2c.
  - M2b is complete. Rows left Partial: 23.3.78 and 23.3.84 (Q25), 22.41 and 29.30 (M2c), 22.76 and 23.1.121 (M2c), 29.35 (process), 26.22 (M3).
- Briefs live in the session scratchpad and are lost between sessions; regenerate them from this list. Test-fill tasks so far have run on Codex Sol Medium with the expected values pinned in the brief. Find a row's status with `grep '^| <id> ' tests/golden/TRACEABILITY.md`.
- A2 follow-ups: §23.2 has no boundary items yet for 29 February ages, a mid-month rule version deciding access at month-end, or the no-fee `pay_off` month (the A2 comparisons exercise the first and last); the spec does not define balances after the first unfunded month (the references keep going but comparisons stop there).
- T13 follow-ups for the user (26 November 2026): MODEL §18 does not define `failureDate` for a `target_ending_balance` stress failure (the engine gives `projectionEndDate`); with a zero net normal return (G = 1) the stressed index meets 1.0 only through float rounding at month 120 (`sequenceOfReturns.ts` uses `index < 1` with no tolerance; a 1 − ε result would keep protection on forever), so the spec may want a tolerance; stressed runs report a positive `estimatedFutureCgtDragNominal` in negative-return months (reporting only, not deducted; §7.9.4 gives zero drag when the return does not exceed inflation), not yet traced.
- Minor follow-ups for T13 or later: §26.6 has no whole-scenario joint-CGT check with a gain large enough to tell the halves apart; §26.2 does not pin the post-payoff investment amount; the FIRE retirement allocator gives a zero-share person float residue (last-person remainder, `retirementSimulation.ts` ~940); the pre-existing `console.log` calls in `debtRecyclingEconomicsAudit.test.ts` could go (rule 8).
- Out of M2b: 22.41 and 29.30 (display rounding, M2c); the 26.22 browser request check (M3). 29.35 is met by process.
- `pnpm check:spec-refs` reports two unresolved references that predate M2b: DEBT_RECYCLING.md:1384 (§15.3A in MODEL) and MODEL.md:3629 (§14.12 in UI_DESIGN).

**Defects found in M1.** Places where the shipped code differs from the spec and the spec stays as written (D11). M2 fixes each one, test first. Each entry names the spec section and the code location found in M1.

*From G1 (MODEL §1–6, UI_DESIGN §3A inputs, §5–10A):*

Engine and rules
1. Government values outside `src/rules` (MODEL §2.3): preservation-age cohorts and the age-65 threshold (`src/super/preservation.ts`), the minimum CGT rate and super investment-tax rates (`src/model/investmentTax.ts`), and the 1.2% wage proxy repeated inline (`src/model/calculateFirePlan.ts`, instead of `NATIONAL_REAL_WAGE_GROWTH`).
2. Missing validation errors (MODEL §2.4, §5, §6): expense start date after end date; negative tax deductions (reaches a `RangeError`), salary sacrifice or employer super rate; negative `retirementMultiplier`; duplicate person or mortgage IDs; fractional `targetAge` or `additionalWorkAfterFireMonths`, negative `additionalWorkAfterFireMonths`, `inflation <= -100%` (all throw later); a `targetAge` reached before the first projection month (`src/model/validateInputs.ts`).
3. A direct `calculateFirePlan` call accepts a current-year voluntary contribution above the included headroom and only warns (MODEL §3, §19 require an error). The UI adapter blocks it.
4. Retirement month ordering (MODEL §4.2): the scheduled principal payment updates debt state before the progressive-tax settlement, so a tax-funded sale of debt-recycled investments sees post-payment debt (`src/model/retirementSimulation.ts`).
5. Reported tax (MODEL §4.5): `householdTaxReal` and `monthlyEmploymentTaxNominal` use gross income tax plus Medicare without LITO/WATO. Net employment cash is correct.
6. Rule continuation (MODEL §4.7): policy is resolved per family, not per value; CPI-linked values have no non-decrease floor (negative inflation lowers the transfer balance cap); super indexation steps from the rounded snapshot rather than the statutory base quarter; the built-in path never emits `UNSUPPORTED_RULE_INDEXATION`; `ruleSetSummary` lacks member-level policies and horizons; `AGE_PENSION_RATE_INDEXATION_APPROXIMATED` fires for an explicit rule value as well as a projected one (`src/rules/repository.ts`, `src/rules/continuation.ts`).
7. Negative return inputs produce negative cash income and franking in the shared effective-return decomposition (MODEL §6 and §7.9.1 floor them at zero); retirement-phase super gets −10.595% from a −10% input (`src/model/investmentTax.ts`).
8. Under `continue_repayments`, retained excess offset is never released in retirement, even after the principal reaches zero; it stays outside the withdrawal accounts and ending assets and is still reported as offset cash. MODEL §12.2–12.3 (made explicit in G3) release it to non-super as principal falls (`src/model/retirementSimulation.ts`). (Q11.)
9. Engine boundary types are looser than §5.5 and §6: `prioritiseOffsetDuringAccumulation` and `retirementCashReserveMonths` are optional, and a missing `currentOffsetBalance` falls back to the Emergency fund (`src/types/inputs.ts`, `src/model/accumulate.ts`).
10. An unexpected `expected` SOR failure is reported like a stressed-path failure, with no consistency diagnostic (MODEL §6.1.5, `src/model/runSequenceOfReturns.ts`).
11. `retirementCashReserveShortfallAtFire` subtracts the raw opening reserve, which can exceed the target by floating-point noise, giving a tiny negative shortfall (MODEL §6.2.3, `src/model/runSequenceOfReturns.ts`).
12. Product return defaults have no version or metadata separate from the example object (MODEL §6, `src/features/calculator/exampleInputs.ts`).
13. The public `FireResult.projection` carries month-level `CONCESSIONAL_CAP_EXCEEDED` warnings for projected future excesses (MODEL §2.4, §9.3, UI_DESIGN §10A).

Persistence
14. Pre-v6 draft migrations (v1–v5) are still in the code, and they lose inputs anyway because they fail the newer return-field shape check. Remove them and show the fallback notice in UI_DESIGN §23 (decision Q4; `src/features/calculator/calculatorPersistence.ts`). Persist **Your home** and the future-investments owner (items 25–26) in a new schema version.

Standalone Debt Recycling UI
15. Changing only the interest rate can move the payoff month by one because of floating-point residue, which also moves the comparison horizon (UI_DESIGN §3A; `src/model/debt.ts`, `src/model/debtRecyclingComparison.ts`).
16. After a manual edit makes the loan briefly non-amortising, the term anchor stays cleared and later rate-only edits stop updating the repayment (UI_DESIGN §3A, `src/features/debt-recycling/debtRecyclingDraft.ts`).

FIRE UI
17. Excluded features (MODEL §3) are not all listed in the assumptions and limitations; neither are the WATO deduction approximation (§4.5) or the note that future published indexed values may differ (§4.7) (`src/App.tsx`).
18. Household does not show current ages or the projection end date (UI_DESIGN §5).
19. Missing helpers: super balance and salary (UI_DESIGN §6); the fuller deductions explanation (§6 Tax deductions); the working-versus-retired investment-tax distinction, the first partial retirement year, and the CGT commencement and minimum-rate notes (§10) (`src/features/calculator/PeopleSection.tsx`, `AssumptionsSection.tsx`).
20. The investment-ownership helper points to Mortgage for the debt-recycled owner, which is in Your plan (UI_DESIGN §7, `InvestmentsSection.tsx`).
21. The §10 methodology says gains already in today's balance are not modelled; the expense helpers say 50% "applies half" of inflation and 100% "keeps this expense unchanged in real terms". The copy must match the corrected UI_DESIGN §8 and §10 text (`AssumptionsSection.tsx`, `ExpensesSection.tsx`).
22. **Use maximum included amount** rounds to cents and can still exceed the limit; the mounted input does not pick up the new value (UI_DESIGN §10A, `YourPlanSection.tsx`, `NumericInput.tsx`).
23. Parse errors for the two debt-recycling opening amounts use flat paths (`debts[0].currentDeductibleDebt`), so the field never shows its inline error (UI_DESIGN §10A, `householdDraft.ts`).
24. **Extra time** shows no "months" unit and accepts fractions; **Retirement cash reserve** displays an invalid `1.5` as `2` (UI_DESIGN §10A, `YourPlanSection.tsx`, `NumericInput.tsx`).

*From G1 decisions (spec changed in M1; the code must follow):*

25. **Your home** (Renting / Own with a mortgage / Own outright) replaces Homeownership, and Mortgage and its Your plan strategies appear only for Own with a mortgage. Today a household cannot model having no mortgage (Q1; UI_DESIGN §5, §9, §10A). The engine rejects a mortgage for a `nonHomeowner` household (MODEL §5.1). This engine check lands in M2c with the UI change, because the current UI sends a mortgage for a non-homeowner and would otherwise be blocked. When it lands, name the error code in MODEL §19 and turn the `it.fails` case in `tests/unit/validationErrors.test.ts` into a passing test that pins that code at `debts[i]`.
26. Couples: the current split stays an editable percentage; a new `nonSuper.futureAdditionsOwnershipShareByPerson` (Person A / Person B / Joint 50/50) owns all later ordinary/direct additions, including excess offset invested at model start (Q19). Today one map does both (Q5; MODEL §5.3, UI_DESIGN §7).
27. A repayment equal to the first month's interest must be rejected; FIRE accepts it today (Q6; MODEL §5.5, `src/model/validateInputs.ts`).
28. Prioritise offset on any mortgage excludes debt recycling on every mortgage; today the check is per mortgage (Q7; MODEL §5.5).
29. Money display precision: headline projected amounts to 3 significant figures and detailed future amounts to the nearest $100; today whole dollars are shown (Q2; MODEL §4.8, §26; `src/App.tsx`, `fireResultView.ts`, `SecondaryFireResults.tsx`). The standalone Debt Recycling page also shows whole dollars (DEBT_RECYCLING §28; `DebtRecyclingPage.tsx`).
30. Bonus growth must use `inflation + realSalaryGrowth`, as salary does; the code compounds the two (Q8; MODEL §4.6, `src/model/accumulate.ts` `nominalEmploymentInputs`). Any golden value that moves is rebaselined in M2 with this reason.

*From G2 (MODEL §7–11, §27–28):*

Engine and rules
31. The Medicare phase-in rate (10%) is inline in `src/tax/calculateMedicareLevy.ts`, not in the Medicare rule file (MODEL §2.3, §7.6).
32. Super continuation rebuilds the concessional cap, maximum contribution base, transfer balance cap and Division 296 threshold from hard-coded 2026–27 amounts and would override an explicit later rule version; the dated rule file marks those values `hold_nominal` although they are indexed (MODEL §4.7, §9.5, §11; `src/rules/continuation.ts`, `src/rules/super/2026-27.ts`). Extends item 6.
33. For couples, progressive tax sums signed post-deduction incomes into the Medicare household total, so one person's excess deductions lower the partner's levy (MODEL §7.6 floors each income at zero; §7.10, §7.11.4A; `src/model/progressiveInvestmentTax.ts`).
34. Working accumulation applies one household non-super return, fixed from the ordinary ownership map, to the whole balance including debt-recycled holdings. MODEL §5.3 and §7.9.5 require each person's own return on that person's attributed balance, so a different debt-recycled owner changes the working return (`src/model/nonSuperReturnSchedule.ts`, `src/model/accumulate.ts`).
35. Super accumulation applies the 10% CGT drag to a negative capital return, creating a credit (MODEL §7.9.8 floors it at zero; `src/model/investmentTax.ts`). Same root cause as item 7.
36. Medicare rule-continuation warnings can be missing: retirement passes only the super and pension resolutions to the warning path, and working accumulation keeps one message per code (MODEL §7.6; `src/model/retirementSimulation.ts`, `src/model/accumulate.ts`).
37. Public monthly projection: retirement rows omit `nonSuperOrdinaryInvestmentTaxReal` and report `householdTaxReal` as zero (MODEL §7.9.6, §17); working rows report `additionalConcessionalContributionHeadroomReal` as 0 (§9.3) and `canAccessSuper: false` for a person aged 65 or over (§10.2) (`src/model/calculateFirePlan.ts`).
38. No independent WATO test below the cap (MODEL §7.5; `tests/unit/projectedRules.test.ts` checks only the capped $250 case).

Standalone Debt Recycling engine
39. The opening Debt Recycle snapshot leaves opening cash that remains after private debt reaches zero in the pool; it is invested only in the first month (MODEL §7.11.1, DEBT_RECYCLING §13.4; `src/model/debtRecyclingComparison.ts`).
40. Fixed approaches recycle `min(split size, total private debt)` rather than the next planned split's remaining private balance, and record no split ID, so after amortisation recycling waits longer than the plan requires (MODEL §7.11.3, DEBT_RECYCLING §14.2; `debtRecyclingComparison.ts`).
41. For a couple, one owner's investment income can raise the partner's family Medicare levy, and Offset and Direct Invest then fail with "Missing investment state" for the partner. A negative net strategy cash in Debt Recycle has no debit path (MODEL §7.11.4A; `debtRecyclingComparison.ts`, `src/model/aggregateInvestmentCostBase.ts`).
42. Comparison validation accepts a `couple` with one or more than two people (MODEL §7.11.2, DEBT_RECYCLING §5.5; `debtRecyclingComparison.ts`).

FIRE UI
43. Missing disclosures: Medicare dependant, SAPTO and special-exemption cases (MODEL §7.6), the other tax items §7.8 excludes, the Division 293 income approximation (§9.4), the possible super overstatement under Division 296 (§9.6), and that no prior transfer-balance-cap use is modelled (§11) (`src/App.tsx`). Extends item 17.

Rule values and sources (checked against official sources under M2 item 1)
44. Sources differ between MODEL §28 and `src/rules`: WATO and the standard deduction cite Acts C2026A00049/C2026A00050 rather than the ATO pages; Medicare cites C2026A00058 and Division 296 cites C2026A00008, neither in §28; §28 lists C2026A00050 `/asmade` for the minimum CGT rate while the 2027–28 tax module cites `/latest`. Preservation age and the CGT method have no rule entry or source (item 1). The pension module dates its maximum rates from 1 July 2026, while §16.8 calls them 20 March 2026 rates, and continuation starts the March/September proxy on 20 September 2026 inside that window.
45. Rule-file values that §27 does not list: Medicare thresholds, 2027–28 bracket base amounts, the Division 296 threshold and its increment, and the continuation rounding increments (including the Age Pension $500, $2 and $100 increments, §16.10). Check each against its source, then add them to §27.
46. Standalone Debt Recycling CGT uses one flat rate on the whole gain (the higher of the marginal rate and 30%, plus Medicare on sales only), so large gains never reach higher brackets and embedded CGT has no Medicare. MODEL §7.11.4A and §7.11.5 require progressive tax on top of the baseline income (sales) or $0 (embedded) (Q9; `src/model/debtRecyclingComparison.ts`, `src/model/aggregateInvestmentCostBase.ts`). Standalone values change; rebaseline in M2 with this reason.

*From G3 (MODEL §12–13, DEBT_RECYCLING §6–16, §22–23):*

FIRE engine
47. A missing `prioritiseOffsetDuringAccumulation` is treated as true when `mortgageAtRetirement` is `pay_off` (opening retention, release and surplus allocation), while first-month validation treats it as false. MODEL §5.5 and §13.4: the retirement choice never sets the working strategy (`src/model/accumulate.ts`, `src/model/validateInputs.ts`). Extends item 9.
48. The analytical pre-super mortgage cash flows under `continue_repayments` ignore retained excess offset and project with the Emergency fund alone, overstating payments (MODEL §12.4, §14.3; `src/model/preSuperCapital.ts`, `src/model/fireCapitalRequirement.ts`).
49. When first super access is after the retirement start, the analytical handoff passes only debt ID and gross principal, so the resumed simulation drops retained excess offset and rebuilds the private/deductible split from the original inputs (MODEL §12.4, §14.4; `src/model/postSuperFundingGap.ts`, `src/model/retirementSimulation.ts`).
50. Under `pay_off`, the payoff sale and the reserve carve reclassify deductible debt on the mortgage being paid off before its debt state is cleared later in the month; MODEL §13.5 needs no intermediate reclassification. Visible in the monthly debt-character rows (`src/model/retirementSimulation.ts`).

Shared implementation
51. The private-to-deductible conversion is implemented more than once: FIRE uses `recycleEligibleWorkingCash` (`src/model/fireInfrastructureState.ts`) instead of `debtRecycling.ts`, the standalone Stepped carry does its debt arithmetic inline (`src/model/debtRecyclingComparison.ts`), and FIRE does not use the shared zero-debt tolerance (DEBT_RECYCLING §23.1).
52. Investment cash income and franking are built from the return decomposition in two places (`src/model/aggregateInvestmentCostBase.ts` for standalone, `src/model/retirementInvestmentTaxShadow.ts` for FIRE). Only FIRE floors income at zero, so a negative standalone return gives negative distributions and an ordinary-tax reduction (DEBT_RECYCLING §23.1, MODEL §7.9.1). Same root cause as item 7.
53. `src/model/recyclingTrancheStrategy.ts` still implements an old $25k-doubling target and has only test callers (DEBT_RECYCLING §14, §23.1). Remove it and its test.

Standalone Debt Recycling engine
54. The baseline payoff count can overrun an exact 12-month anniversary through floating-point residue with no rate edit: a zero-rate $10,513.80 loan at $876.15 a month gives 13 months and a 24-month horizon (DEBT_RECYCLING §6.2; `calculateBaselineMortgagePayoff` in `src/model/debtRecyclingComparison.ts`). Extends item 15.

*From G4 (MODEL §14–16):*

FIRE engine
55. A failure in the analytical decomposition blocks the authoritative result. When first super access is after `projectionEndDate`, the analytical post-super bridge throws; `validateFireDate` runs the analytical and authoritative calculations in one `try`, so `capitalRequirementAtFire` is `null` (and `fireNumberTodayReal` too when `fireDate` is `projectionStartDate`) although the authoritative solve succeeds. MODEL §14.7, §14.8 and §14.12 require the authoritative result whenever its solver succeeds. Under Q13 the analytical breakdown for this case runs the pre-super components through `projectionEndDate`, sets the post-super gap to 0 and leaves the rest, including the ending-balance target, to the simulation adjustment (MODEL §14.1–14.7; `src/model/validateFireDate.ts`, `fireCapitalRequirement.ts`, `preSuperCapital.ts`, `postSuperFundingGap.ts`, `calculateFirePlan.ts`).
56. At a reserve-aware `fireDate`, the reserve-aware simulation is passed to the reserve-free capital solver as the known feasible result at the actual balance, so the solver never tests that amount without the reserve and can understate the requirement (a negative-return case gave $1,320 against $1,332.89 solved independently). MODEL §14.8: solver trials hold no reserve (`src/model/validateFireDate.ts`, `authoritativeCapitalRequirement.ts`).
57. The consistency check after the search reuses the search's own simulation (`canReuseKnownCandidateSimulation`), so it can never fail. MODEL §14.9 requires a fresh deterministic rerun (`src/model/calculateFirePlan.ts`, `validateFireDate.ts`, `candidateFireSearch.ts`).
58. Extends item 49: the later-access analytical handoff also drops the FIRE non-super sub-ledger, and the resumed simulation rebuilds it from the original inputs. A zero-baseline trial then holds the model-start debt-recycled pool against negative ordinary holdings, or inherits the opening embedded gain and pays tax on it. MODEL §14.4: the normalised state has zero non-super (`src/model/postSuperFundingGap.ts`; `createFireNonSuperState` in `src/model/fireInfrastructureState.ts`).
59. Age Pension warnings (`AGE_PENSION_TAX_APPROXIMATED`, `AGE_PENSION_RATE_INDEXATION_APPROXIMATED`, `AGE_PENSION_RESIDENCE_ASSUMED`) from the `fireNumberTodayReal` solve are not added to the result, so a no-FIRE result that relies on Age Pension carries none of them (MODEL §16.2, §16.9, §4.7; `src/model/calculateFirePlan.ts`).
60. Extends item 32 to Age Pension: continuation applies the July and March/September factors from fixed 2026 anchors to whichever version resolves, so an explicit later pension rule version would be projected again from its own effective date; the 2026–07 pension rule file marks the free areas, thresholds and maximum rates `hold_nominal` although they are projected (MODEL §4.7, §16.10; `src/rules/continuation.ts`, `src/rules/indexation.ts`, `src/rules/pension/2026-07.ts`).
61. Extends item 26: the retirement-month surplus is added under `nonSuper.ownershipShareByPerson`, not the future-additions owner (MODEL §15.1, §5.3; `src/model/retirementSimulation.ts`).

FIRE UI
62. Extends item 17: the results don't disclose that statutory minimum pension drawdowns are not modelled (MODEL §15.4; `src/App.tsx`).

*From G4 decisions (spec changed in M1; the code must follow):*

63. Extra trial capital the solvers add is held under `nonSuper.ownershipShareByPerson` (the current split): in the authoritative solver when `x > A` with debt recycling on or when `A = 0`, and in the analytical post-super gap when `x >= 0`. Under Q12 it is owned by the future-additions owner (MODEL §14.4, §14.8, §5.3; `src/model/authoritativeCapitalTrialState.ts`, `src/model/postSuperFundingGap.ts`). Couple values change; rebaseline in M2 with this reason.

*From G5 (MODEL §17–19, §26; DEBT_RECYCLING §17–21, §27–28; UI_DESIGN §13–16, §14A):*

FIRE engine and result
64. The calculation-consistency warning is emitted as `PV_SIMULATION_MISMATCH`; MODEL §19 and §23.3 case 40 name it `AUTHORITATIVE_SIMULATION_INCONSISTENCY`. Rename it in `src/types/warnings.ts`, `src/model/validateFireDate.ts`, the `src/App.tsx` copy, the tests and `tests/golden/TRACEABILITY.md`.
65. Warning codes that are never emitted are still declared and have UI copy: `INSUFFICIENT_PRE_SUPER_LIQUIDITY`, `TRANSFER_BALANCE_HISTORY_REQUIRED`, and `MORTGAGE_NEGATIVE_AMORTISATION` as a warning (it stays an input-validation code). MODEL §19 lists none of them; remove them from `ModelWarningCode` and `src/App.tsx`. `CONCESSIONAL_CAP_EXCEEDED` goes with items 3 and 13; its current-year check also tests total concessional contributions, so employer super alone can raise it (`calculateFirePlan.ts`).
66. Result fields MODEL §17–18 require are missing: `ProjectionMonth.nonSuperBalanceRealByPerson` and `nonSuperOrdinaryInvestmentTaxReal` (absent from the type, extending item 37), `PersonProjection.nonSuperBalanceReal` and `retirementOrdinaryInvestmentTaxReal`, and `balancesAtFire.nonSuperRealByPerson` (`src/types/projection.ts`, `src/types/result.ts`, `calculateFirePlan.ts`). The retirement simulation already holds the per-person values.
67. `superAccessByPerson.projectedBalanceAtAccessReal` falls back to the as-of input super balance, deflated to the access date, when the access month is not in the final retirement simulation (no `fireDate`, or access after `projectionEndDate`) (MODEL §18; `buildSuperAccessSummary` in `calculateFirePlan.ts`). Under Q16 the balance is `null` when access is after `projectionEndDate`, so `projectedBalanceAtAccessReal` becomes `number | null` (`src/types/result.ts`) and Super access shows **After plan end** in place of the balance (UI_DESIGN §15, `SecondaryFireResults.tsx`); with no `fireDate`, the balance comes from the working projection.
68. In the branches where core FI exists but there is no `fireDate`, the core-FI validation status and its warnings are dropped from the result (MODEL §18, §19; `calculateFirePlan.ts` no-strategy-ready and no-final-date builders).
69. Input validation gaps beyond item 2: no independent check of a negative `currentOffsetBalance` (a missing one is treated as the Emergency fund), and the first-month interest check uses gross principal less the capped offset or the Emergency fund rather than the opening state after the model-start offset allocation (MODEL §5.5, §12.1, §19; `validateInputs.ts`). Extends items 9 and 27.

Standalone Debt Recycling engine
70. The breakeven solver returns `found` when either endpoint is within $0.01, before the sign and monotonicity checks; it does not reject a non-finite interior sample; and it can return `found` on interval width or the iteration cap with a material wealth residual (DEBT_RECYCLING §20, §26.21; `src/model/debtRecyclingBreakeven.ts`).
71. The baseline payoff loop checks only that principal paid is positive, not that the stored balance falls, and has no iteration limit, so some finite inputs (zero rate, very large principal, tiny repayment) never end (DEBT_RECYCLING §27; `debtRecyclingComparison.ts`). Extends item 54.
72. Terminal and annual real values use `monthsSimulated / 12` from the model start; FIRE converts by calendar months from the as-of month, so on a mid-month as-of date the standalone values are deflated one month less (DEBT_RECYCLING §17.1, `MODEL.md` §4.4; `debtRecyclingComparison.ts`).
73. No test reconciles the economics as DEBT_RECYCLING §20 and §21.4 require: `tests/unit/debtRecyclingEconomicsAudit.test.ts` checks roots and terminal values but has no hand-worked net-borrowing-cost / net-investment-benefit decomposition and no yearly checkpoint reconciliation.

FIRE UI
74. Calculation lifecycle (UI_DESIGN §13): the initial or restored calculation runs synchronously during render on the main thread with no error path (`useFireCalculation.ts`); with no prior result the panel shows the invalid-input text for pending, calculating and error states, and the standalone empty panel always says **Check inputs**; a retained **No FIRE date found** result has no previous-result message; the announcement can claim a previous result when there is none (`App.tsx`, `DebtRecyclingPage.tsx`). An edit can also render one frame with the old result still marked current, because invalidation runs in a passive effect (inferred, not measured).
75. No-FIRE states (UI_DESIGN §14, §14A, §15): the third state says "the planned retirement date is outside the current plan horizon" instead of "no final planned retirement date is found within the current plan horizon"; every no-FIRE state omits Planning context and all three disclosures. The Planning-context helper omits "core" and "before any selected retirement cash reserve" (`App.tsx`).
76. Secondary results (UI_DESIGN §15): the living, mortgage and top-up row helpers and the later-retirement heading helper are missing; **Estimated surplus** does not say it does not replace the pre-super bridge (MODEL §26); the Sequence risk disclosure omits "stylised global-equity stress scenarios, not forecasts or probabilities"; no Mortgage paid off marker when payoff is in the first projected month; the whole secondary view (including the debt-recycling tax benefit, charts and Sequence risk) disappears when `capitalRequirementAtFire` is `null` (`SecondaryFireResults.tsx`, `fireResultView.ts`, `SequenceRisk.tsx`). Extends item 55.
77. **Government values used** lists only the `projectionEndDate` entries, shows **Known legislated value** for a missing entry, and omits source effective dates and the rounding method (UI_DESIGN §14A; `App.tsx`).
78. Results copy: the reliance paragraph does not say results are estimates or that they change with assumptions and future rules (UI_DESIGN §14A); the methodology text omits the month-by-month check of each retirement month and says savings are always invested outside super, ignoring the offset and debt-recycling strategies (MODEL §26); the assumptions list omits stressed-path tax treatment, the partial first retirement year, Emergency cash versus the reserve, no reserve replenishment and today's-dollar reporting (MODEL §26, UI_DESIGN §14A) (`App.tsx`). Extends items 17 and 43.
79. `NEGATIVE_INVESTABLE_SURPLUS` is filtered out of every Results list, so a negative working cash flow is never shown; under Q15 it belongs under **Needs attention** (UI_DESIGN §14A; `ImportantAssumptions` in `src/App.tsx`).
80. The standalone badge says **Best projected**; under Q17 it reads **Highest projected** (UI_DESIGN §3A; `DebtRecyclingPage.tsx`, and `tests/e2e/debtRecycling.spec.ts`, which asserts the old label three times).

*From G6 (MODEL §20–25, §29; DEBT_RECYCLING §1–5, §24–26, §29–31; UI_DESIGN §23):*

Privacy
81. **No browser network test.** MODEL §25 and DEBT_RECYCLING §26.22 require a browser test that records every request while each calculator loads and inputs change; only Node `fetch` traps exist (`tests/unit/engineArchitecture.test.ts`, `tests/unit/calculateFirePlan.test.ts`), and neither Playwright suite intercepts requests. M3 item 1.
82. **No Content Security Policy** in `index.html` or the build (UI_DESIGN §23, D5). M3 item 3.
83. **Input-derived values can reach the browser console.** An exception in the initial or restored FIRE calculation escapes render (`useFireCalculation.ts`), so React's default handler writes it to the console. Engine error messages can include input dates, person and mortgage IDs and amounts (`src/model/dates.ts`, `accumulate.ts`, `nonSuperLedger.ts`, and the standalone payoff error in `debtRecyclingComparison.ts`). Nothing is sent off the device. MODEL §25 forbids writing inputs or results to the console. Extends item 74; M3 item 4.

Persistence
84. In both calculators, a saved draft that fails hydration (corrupt JSON, unknown version, or failing the field checks) falls back to the example with no notice and no example label: because the key exists, the page treats the example as the user's draft, says **Saved on this device** and overwrites the saved value with the example on mount (FIRE: `calculatorPersistence.ts`, `App.tsx`; Debt Recycling: `debtRecyclingPersistence.ts`, `DebtRecyclingPage.tsx`). Under Q18 (UI_DESIGN §12, §23) each calculator must show the example labelled **Example figures** with the notice **Your saved scenario couldn't be restored. The example scenario is shown instead.**, and keep the unreadable value in `localStorage` until the user edits or resets. The hydrators must report why they fell back.
85. FIRE Planner's footer says **Saved on this device** while the untouched example is shown and nothing is saved (`App.tsx`). UI_DESIGN §23 requires **Example figures** then, as Debt Recycling does. M3 item 7.
86. Storage calls are unguarded: `getItem`, `setItem` and `removeItem` run outside `try`, so an unavailable or throwing `localStorage` breaks the page (UI_DESIGN §23; both persistence modules). The v9 field check does not type-check `nonSuperOwnershipShareForPrimaryPerson` or `retirementCashReserveMonths`. M3 item 5.

Engine and rules
87. Missing-rule errors misname the family (MODEL §19): a missing Medicare version is reported as `tax` (`ProjectionRuleGapError('tax', …)` in `accumulate.ts`), the investment-tax gap as a combined family (`nonSuperReturnSchedule.ts`, `debtRecyclingComparison.ts`), and the as-of super error omits the date (`calculateFirePlan.ts`).
88. The 2027–28 tax rule file reuses the 2026–27 LITO value under the 2027–28 amendment's metadata, so LITO loses its own source (MODEL §20, §28; `src/rules/tax/2027-28.ts`). Extends item 44.

Standalone Debt Recycling
89. The draft adapter computes first-month interest (`loan × rate / 12`) itself to check the repayment, instead of calling the shared `debt.ts` helper (DEBT_RECYCLING §5.1, UI_DESIGN §25; `debtRecyclingDraft.ts`).
90. The engine does not check the return, income-share and franking ranges in DEBT_RECYCLING §27; only the draft adapter does (`validateInput` in `debtRecyclingComparison.ts`).
91. The methodology disclosure omits that recycled borrowing is "used only for the modelled investments" (DEBT_RECYCLING §3.2; `DebtRecyclingPage.tsx`).

Tests (MODEL §22–24, DEBT_RECYCLING §26; M2 item 2)
92. Golden scenarios: `tests/golden/coreEngine.golden.test.ts` has six full-engine tests, so most MODEL §23.3 cases and all five hardening scenarios have no full-engine golden. `tests/golden/TRACEABILITY.md` follows an older numbering (it matches only through case 18), counts focused unit tests as golden, says current offset is unrepresentable (row 10), cites `PV_SIMULATION_MISMATCH`, and records no expected-value derivation (§23.4).
93. Warning and validation tests (§19, §23.1): no test asserts `AGE_PENSION_RATE_INDEXATION_APPROXIMATED`, `AGE_PENSION_RESIDENCE_ASSUMED`, `RULES_PROJECTED_BEYOND_KNOWN_HORIZON`, `AUTHORITATIVE_SIMULATION_INCONSISTENCY`, `SOLVER_FAILED_TO_BRACKET`, `UNSUPPORTED_RULE_INDEXATION`, `INVALID_RETURN_COMPOSITION` or `INVALID_RETURN_ASSUMPTION`; nor a failed `expected` SOR scenario, a fresh production rerun of the core FI winner, a cross-mortgage strategy conflict, the household-wide debt-recycled total, or a missing-rule error through `calculateFirePlan`. The validation errors the code lacks are items 2 and 69.
94. Unit and boundary gaps (§23.1, §23.2): no below/at/above tests for each LITO threshold, the standard deduction cases, the Division 296 threshold before and after indexation, the 2027–28 brackets, or the Medicare and couple deeming neighbours; no dated pre-July-2027 FIRE CGT test, no cutover test with non-zero return and tax, no full-engine month-120 terminal-balance check for every stress path, no Age Pension assessment with both ownership streams, and no three-rate franking benchmark. Extends item 38.
95. DEBT_RECYCLING §26 gaps: no fixture for §26.2 (zero excess cash), §26.3 (zero return, positive rate), §26.4 (both zero savings and zero benefit), §26.5 (owner symmetry), §26.9 (paired tranche timing), §26.10 per split, or §26.19 (one B-direct/A-DR fixture checking tax, accessible balance and Age Pension together); §26.21 lacks a same-sign near-zero endpoint and a reversal between sample points. Extends items 70 and 73.
96. The engine-purity test scans five directories but not `src/engine.ts` or `src/types`, and does not check URL, clock, randomness or logging APIs (MODEL §21; `tests/unit/engineArchitecture.test.ts`).
97. The performance test records no separate SOR run count (MODEL §24; `tests/performance/calculationEngine.performance.test.ts`).

*From M2a:*

98. The super investment-tax rates, preservation cohorts and unrestricted access age (`src/model/investmentTax.ts`, `src/super/preservation.ts`), and the continuous-drag minimum CGT rate (`calculateFutureCgtTaxRate`), are read from the 2026-27 rule files directly rather than the version in force at the date. A later explicit super or tax version would be ignored by those paths while the repository returns it elsewhere (MODEL §20). Pass the resolved rules through.
99. Government values used reads only the family-level rule fields, so it shows the Age Pension family as projected only after 2027-06-30, although the maximum rate is approximated from 2027-03-20. Read the per-value `explicitHorizonEnd` and status from `ruleSetSummary.values` (MODEL §18; `src/App.tsx`). M2c, with defect 77.
100. In the first retired month with `requireFullRetirementCashReserve` and no `pay_off` mortgage, the reserve carve runs before linked deductible principal is synced to the debt states, so a starting state whose non-super linkage disagrees with the supplied debts reclassifies against the unsynced linkage (MODEL §13.5; `src/model/retirementSimulation.ts`, reserve carve before the settlement sync). Found in the E2 review; pre-existing.
101. In the final repayment month, floating-point differences between opening gross debt and the split components can leave a residual principal of about 1e-13, which charges one more month's fee (MODEL §12.1, §22 invariant 4; `src/model/debt.ts`). Seen in a JavaScript copy of the split in the E2 review, not yet confirmed in the engine; pre-existing.
102. The analytical bridge to a later first access starts with zero non-super, so at the end of its first month the linked deductible debt is reclassified to private (8,000/2,000 opens September at 9,000/0 in the E4 fixture) although nothing was sold. Only the private/deductible split of interest is affected, which the analytical tax does not use, so no gap changes. Decided by the user (25 November 2026): MODEL §14.4 now states the converted split and where the deductible-interest benefit is counted; no code change (`src/model/postSuperFundingGap.ts`, `src/model/retirementSimulation.ts`). Found in the E4 review; pre-existing.
103. When only the analytical breakdown fails, `SOLVER_FAILED_TO_BRACKET` still shows "A reliable retirement funding requirement could not be found for these inputs." beside a valid authoritative total. Pick the wording from the result (`capitalRequirementAtFire` not null) with no new code (MODEL §14.7; `src/App.tsx`). Found in the F1a review. M2c.
104. With a retirement cash reserve, `fireDate` can be a month where the reserve-aware plan is feasible but the reserve-free core plan is not (with negative returns, cash held in the reserve loses less than invested assets). §14.8 then gives a requirement above the actual balance, and `capitalSurplusAtFireReal` is negative on a valid `fireDate`. §14.11 says the base plan must remain feasible without using the reserve. Decided by the user (25 November 2026, Q20): `fireDate` requires both to pass; MODEL §14.11 updated (`src/model/reserveAwareRetirementSearch.ts`, MODEL §14.8, §14.11). Found in the F2 review; the F2 fixture in `tests/unit/calculateFirePlan.test.ts` shows it.
105. When an owner has linked deductible principal but a zero debt-recycled pool, `reconcileFireNonSuperStateToLedger` sets the linked fraction remaining to 0, so any sale by that owner releases all their linkage, and `planGrossFireRetirementNonSuperSale` spreads it across their debts. MODEL §13.5 gives a fraction of 0 when V = 0, so nothing should be released (`src/model/fireInfrastructureState.ts`, `src/model/fireRetirementSale.ts`). Found in the D100 review; not yet confirmed with a fixture. M2b.
106. The results never state that statutory minimum account-based pension drawdowns are not modelled and can require withdrawals above modelled spending, which MODEL §15.4 and §26 require. No warning code carries it, and `src/App.tsx` has no such limitation (MODEL §15.4, §26). Found in T17; pre-existing. M2c.

**How to check.** Read the confidence record. Pick one tax or Age Pension case, enter it into the official calculator and into this app, and compare the two.

## M3. Privacy pass

**Goal.** A user can trust that their financial details never leave their device, and the tests prove it.

**Spec.** MODEL §2.2 and §25 (privacy requirements), UI_DESIGN §23 (local persistence and data privacy).

**Done means**
1. **Network test.** A Playwright test records every browser request. It shows that loading the app and changing financial inputs in both calculators makes no request to another origin, apart from the analytics script D1 allows until M4, and no request at all when an input changes.
2. **Same-origin build.** Apart from that script, the production build (`dist/index.html` and its assets) loads only same-origin resources.
3. **Content Security Policy.** A policy is in place (D5), and a test confirms it is present in the build.
4. **No leaks.** Inputs and results never appear in URLs, console output, analytics or error reports. A test or a lint rule enforces this.
5. **Saved drafts.** Saved drafts for both calculators are versioned and validated on load. Every supported schema version (FIRE v6–v9, Debt Recycling v1–v2) has a migration test, and pre-v6 FIRE drafts have a fallback test (Q4). An invalid saved draft never shows a fallback result labelled as current (UI_DESIGN §23).
6. **As-of date.** The session as-of date is never restored from saved data (test).
7. **Clear saved data.** Both calculators say "Saved on this device" and offer an action that clears the saved data, not only resets the inputs. A test confirms `localStorage` is empty afterwards.

**How to check.** Open the browser's network panel, change inputs in both calculators and see that no requests appear. Clear saved data and reload, and see that the example figures return.

## M4. Ethical analytics

**Goal.** You can see how the calculators are used: visits, which calculator, which result sections people open, exports, and errors. Users' financial details stay on their device, and UI_DESIGN §23 is not breached.

**Spec.** MODEL §2.2 and §25, UI_DESIGN §23. Neither defines analytics yet. Before any code, write an analytics subsection into MODEL §25, with matching rules in UI_DESIGN §23, covering the event list, the fields each event carries, what is never sent, and opt-out. Get your approval of it first.

**Done means**
1. **Own code, no third-party script.** Events are sent by a small module in this codebase with no new dependency, calling the chosen provider's HTTP API (D2). No provider script runs on the page. The Cloudflare script is removed (D1).
2. **Fixed event list.** Each event has a name from a fixed list and only typed fields with no free text. Adding an event or a field needs a spec change. No event contains an input value, a result, a range or band of values, or a household or strategy choice (D3).
3. **When events are sent.** Events are sent only when the user navigates or uses a feature. Editing an input never sends one. The engine and the Web Worker never send any.
4. **No tracking.** No cookies, no identifier in `localStorage` or `sessionStorage`, no fingerprinting, and no ID that links one visit to another. The provider is cookieless and doesn't store IP addresses.
5. **User control.** Analytics is off when the browser sends Global Privacy Control or Do Not Track. An in-app switch turns it off, and that choice is remembered on the device. The privacy note says in plain words what is collected and what never is.
6. **Network test.** The M3 test is tightened. The only requests to another origin are allowed events to the allowed endpoint, and each payload matches the event schema. Changing inputs still sends nothing. With analytics switched off, or with Global Privacy Control on, there are no requests to another origin at all.
7. **Content Security Policy.** The policy allows connections only to the analytics endpoint, beyond same-origin.
8. **Dashboard.** The provider's dashboard shows visits, calculator use, result sections opened, exports and error counts.

**How to check.** Use both calculators with the network panel open and see only the expected events, with no financial values in them. Switch analytics off and see nothing sent. Then check that the events appear in the dashboard.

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
7. **Hosting.** Production serves security headers as well as the Content Security Policy (D5): HSTS, `Referrer-Policy: no-referrer` and a restrictive `Permissions-Policy`. It is on a custom domain over HTTPS, with a written way to roll back a bad deploy. Confirm what is live now, since `index.html` already carries an analytics token.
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
