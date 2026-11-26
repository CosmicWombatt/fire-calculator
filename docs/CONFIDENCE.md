# Confidence record

This file records how far each part of the model has been checked, and by what (ROADMAP M2 item 3). M2b completes it. It also holds the rule checks for M2 item 1 (decision D16).

## Rule checks

Each rule file in `src/rules` was checked against its official source on the date shown. When a check passes, the file's `retrievedAt` is set to the check date. A value that has changed is fixed test first, in a new dated rule version where the change has its own effective date.

| Rule file | Checked | Sources read | Result |
| --- | --- | --- | --- |
| `tax/2026-27.ts` | 2026-11-24 | ATO: Australian resident tax rates (last updated 13 Aug 2026), Low income tax offset (8 Jun 2026), Working Australians tax offset, Standard deduction for work-related expenses (2 Nov 2026); Act C2026A00049 Schedules 3 and 4 | All values match. |
| `tax/2027-28.ts` | 2026-11-24 | ATO: Personal income tax – new tax cuts for every Australian taxpayer (13 May 2026); Treasury Laws Amendment (More Cost of Living Relief) Act 2025 (C2025A00028); Acts C2026A00049 and C2026A00050 | Values match. Sources fixed in M2a (defect 88): the rates cite C2025A00028, LITO the ATO LITO page, and WATO and the standard deduction C2026A00049 Schedules 3 and 4. |
| `medicare/2026-27.ts` | 2026-11-24 | ATO: Medicare levy reduction for low-income earners and Medicare levy reduction – family income (both 30 Jun 2026, 2025–26 figures); Act C2026A00058 Schedule 5 | Values match the 2025–26 thresholds, which the Act applies from 2025–26. 2026–27 thresholds are not published yet, so holding them follows MODEL §7.6. The ATO worked example confirms the 10% phase-in rate. |
| `super/2026-27.ts` | 2026-11-24 | ATO: Super guarantee (17 Apr 2026), Concessional contributions cap (2 Jul 2026), Division 293 (24 Aug 2026), Transfer balance cap (27 Apr 2026), Division 296 (3 Nov 2026), Super withdrawal options (10 Jul 2026); Act C2026A00008 | All values match. The ATO states the maximum contribution base is the concessional cap × 100 ÷ SG rate, rounded down to $10, and the cap rises with AWOTE in $2,500 increments (relevant to defect 32). Division 296 rounding ($150,000 and $500,000 increments) is confirmed. Preservation age 60 from 1 July 1964 matches the inline value (defect 1). |
| `pension/2026-07.ts` | 2026-11-24 | Services Australia: How much Age Pension you can get, Deeming (Age Pension), Income test, Assets test (all last updated 20 Sep 2026), Who can get Age Pension | Out of date from 20 September 2026. Maximum rates rose to $1,237.70 single and $933.00 each for a couple (the file's $1,200.90 and $905.20 are the 20 March 2026 rates). Deeming rates rose to 1.75% and 3.75%, with the thresholds unchanged. The income test, the assets test, the tapers and Age Pension age 67 match. |
| Pension indexation increments (`continuation.ts`, `pension/2026-09.ts`) | 2026-11-25 | Social Security Act 1991, compilation 20 September 2026: s1191 CPI Indexation Table items 14, 18–20, 35–36; s1194 rounding; s1203 | Deeming thresholds round to $200 and assets thresholds to $250 (the files had $100 and $500; fixed in M2a). The income free area rounds to $52 a year, which is the $2 a fortnight already used. Halfway values round up, as `roundToIncrement` does. The single non-homeowner assets threshold is derived in the Act (s1203), not indexed; the model indexes it directly (MODEL §16.10). |
| `pension/2026-09.ts` | 2026-11-24 | Services Australia pages as above (all last updated 20 Sep 2026) | Added in M2a B4 from these pages: maximum rates $1,237.70 single and $933.00 each for a couple from 20 September 2026, deeming 1.75% / 3.75%. Other values carried over unchanged. `2026-07.ts` now ends on 19 September 2026, with its maximum rate dated from 20 March 2026. The exact start date of the 1.75% / 3.75% deeming rates isn't shown on the page; 20 September 2026 is taken from the page update date and secondary sources. |

## Known limitations in rule projection

- The concessional cap and transfer balance cap are projected from their rounded published figures ($32,500 and $2.1 million), not from the unrounded statutory base amounts, because the ABS index numbers have not yet been researched (MODEL §4.7, decision D18). Later steps may come one year later than the statute would give. The Division 296 threshold is exact: its base quarter is December 2025, so its 2026–27 base is the published $3 million.
- The single non-homeowner Age Pension assets threshold is indexed directly instead of being derived under s1203, so a projected value can differ from the Act's by up to $250 (MODEL §16.10).

## Independent checks by part of the model

ROADMAP M2 item 3 names five layers. This table says which of the four test layers check each part of the model; the fifth layer is this table. Test files are under `tests/`; `tests/golden/TRACEABILITY.md` maps each spec item to the named tests.

- **Official**: figures from ATO or Services Australia pages, worked examples or Acts, each labelled by source in the test.
- **Formula**: a scenario simple enough to have an exact answer (zero returns, no tax, one person, a mortgage alone), worked out by hand from the spec.
- **Reference**: separate code in `tests/helpers`, written from the spec without reading the engine (decision D19(a)), compared with the engine on hand and generated inputs.
- **Direction**: property tests that results move the way the spec says they must.

"—" means the layer does not check that part. A part with only unit, invariant or reconciliation tests is named in the next section.

| Part | MODEL | Official | Formula | Reference | Direction |
| --- | --- | --- | --- | --- | --- |
| Income tax, LITO, WATO, standard work deduction | §7.1–7.5 | `unit/officialTaxCases` (ATO schedule, WATO, work deduction); `boundary/calculateIncomeTax` (every threshold neighbour, Act and ATO formulas) | `golden/taxOwnershipGoldens` 23.3.46 (July 2027 schedule switch and WATO) | — | `property/authoritativeFeasibilityMonotonicity` (tax thresholds) |
| Medicare levy and family reduction | §7.6 | `unit/officialTaxCases` (ATO low-income example) | `boundary/calculateIncomeTax` (single and couple shade-in from the §7.6 formula) | — | `property/authoritativeFeasibilityMonotonicity` (Medicare) |
| Working investment tax: owner returns, franking, future-CGT drag | §7.9.1–7.9.5 | — | `golden/taxOwnershipGoldens` 23.3.49, 23.3.51 | `unit/retirementCashFlowReferenceComparison` (drag at zero-income rates, retirement only) | `property/authoritativeFeasibilityMonotonicity` (ownership mixtures); `unit/returnScheduleBalanceIndependence` checks the schedule is the same across balances |
| Progressive retirement tax and retirement deductible interest | §7.9.6–7.9.7, §7.10 | — | `golden/retirementTaxFormulaGoldens` | — (H3 holds settlement at zero) | `property/authoritativeFeasibilityMonotonicity` (tax thresholds, partial first year) |
| Opening embedded gain | §7.9.4A | — | `golden/reserveRecoveryGainGoldens` 23.3.82; `golden/pensionDebtRecyclingGoldens` 23.3.83 (23.3.80 checks omitted, undefined and zero agree) | — | `golden/householdGoldens` 23.3.81 (higher gain needs more capital) |
| Employment cash flow | §8 | — | `golden/accessFormulaGoldens` 23.3.43 | — | — |
| Super guarantee, maximum contribution base, caps, contributions tax | §9.1–9.3 | `unit/officialSuperCases` (ATO SG example 5, 2026–27 MCB, 15% tax) | `golden/indexedRuleGoldens` 23.3.47 | — | — |
| Division 293 | §9.4 | `unit/officialSuperCases` (ATO worked example) | `golden/taxOwnershipGoldens` 23.3.23 | — | — |
| Division 296 (warning only) | §9.6 | `boundary/division296Warning` (Act C2026A00008 threshold) | `unit/warningCodes` (crossing month, ordinary return continues) | — | — |
| Preservation age and super access | §10 | Rule check of preservation age (table above) | `golden/accessFormulaGoldens`; `golden/bridgeFormulaGoldens` 23.3.27 | `unit/preSuperBridgeReferenceComparison` (access dates, leap-day birthday) | `property/authoritativeFeasibilityMonotonicity` (super access) |
| Retirement phase and transfer balance cap | §11 | — | `golden/growthTbcFormulaGoldens`; `golden/indexedRuleGoldens` 23.3.47 | `unit/retirementCashFlowReferenceComparison` (commencement at max(FIRE, access)) | — |
| Mortgage and offset (one mortgage) | §5.5, §12.1–12.5, §13.4 | — | `golden/mortgageOffsetGoldens`; `golden/bridgeFormulaGoldens` 23.3.12–16 | `unit/mortgageOffsetReferenceComparison` (H1) | `property/authoritativeFeasibilityMonotonicity` (mortgage states) |
| Debt recycling inside FIRE | §12.1, §13.1, §13.5 | — | `golden/mortgageOffsetGoldens` 23.3.70, 23.3.73, 23.3.76; `golden/pensionDebtRecyclingGoldens` 23.3.77, 23.3.79, 23.3.83 | `unit/mortgageOffsetReferenceComparison` (opening split only) | `property/authoritativeFeasibilityMonotonicity` (debt recycling) |
| Standalone Debt Recycling: fixed, Ladder, Offset and Direct | DEBT_RECYCLING §6–21 | — | `unit/debtRecyclingEconomicsAudit` (F73 and F73L decompositions, F73 zero-return gaps, F73 after-tax breakeven return) | — | — |
| Standalone Debt Recycling: staggered fixed and Stepped | DEBT_RECYCLING §6–16, §21.4 | — | — | `unit/debtRecyclingEconomicsAudit` F73S against `helpers/staggeredDebtRecyclingReference` | — |
| Spending growth and real conversion | §4.4, §5.4 | — | `golden/growthTbcFormulaGoldens` (as-of dollars, FIRE number today) | — | `property/fireDateDirection` (more spending) |
| Pre-super bridge and analytical capital | §14.1–14.4 | — | `golden/bridgeFormulaGoldens` | `unit/preSuperBridgeReferenceComparison` (H2, analytical and month by month) | — |
| Post-super funding gap | §14.5–14.7 | — | `golden/taxOwnershipGoldens` 23.3.33; `golden/bridgeFormulaGoldens` 23.3.31; `golden/accessFormulaGoldens` 23.3.5 | — | `unit/postSuperFundingGap` (monotonic across transitions) |
| Authoritative capital solver | §14.8 | — | `unit/authoritativeCapitalRequirement` (fine scan finds the hand-known boundary) | — | `property/authoritativeFeasibilityMonotonicity` (nine boundary families); `property/engineInvariants` (feasibility in added capital) |
| FIRE candidate search and rerun | §14.9 | — | `golden/searchAuthorityGoldens` | `unit/referenceSearchSweep` (exhaustive search on every registry scenario; search order only, as candidates use the engine simulation) | `property/fireDateDirection` (spending, returns, starting non-super) |
| Strategy reserve, readiness, additional work | §6.2, §14.11 | — | `golden/householdGoldens` 23.3.41; `golden/accessFormulaGoldens` 23.3.58 | `unit/retirementCashFlowReferenceComparison` (reserve held outside returns) | `property/engineInvariants` (additional work shifts FIRE only) |
| Sequence-of-returns stress | §6.1 | — | `golden/sorStressGoldens`; `golden/reserveRecoveryGainGoldens` 23.3.65, 23.3.66 | — | — |
| Retirement cash flows and withdrawal order | §14.10, §15.1–15.3 | — | `golden/growthTbcFormulaGoldens`; `golden/accessFormulaGoldens` 23.3.4, 23.3.53 | `unit/retirementCashFlowReferenceComparison` (H3) | `property/authoritativeFeasibilityMonotonicity` (withdrawal transitions) |
| Age Pension income and assets tests, deeming | §16.1–16.8 | `unit/officialAgePensionCases` (Services Australia tests and deeming) | `golden/householdGoldens` 23.3.35; `golden/pensionDebtRecyclingGoldens` 23.3.11 | — | `property/authoritativeFeasibilityMonotonicity` (Age Pension thresholds) |
| Rule continuation and indexation | §4.7, §16.10, §20 | Rule checks above (Act s1191 rounding) | `golden/indexedRuleGoldens` 23.3.47, 23.3.H1; `boundary/ruleContinuation` | — | — |

## Checked only by internal consistency

These parts have no official, formula or reference check. Their tests assert invariants, reconciliations or agreement between two engine paths.

- **Couple retirement allocation and asymmetric owner settlement** (§5.3, §7.9.5–7.9.6). The formula goldens and H3 use one owner or equal shares; `unit/retirementProgressiveTaxMode` checks that owner amounts reconcile to the household. The zero-share float residue in the allocator is an open follow-up.
- **Multiple mortgages over many months** (§5.5, §12). H1 and the formula goldens hold one mortgage. `unit/multiMortgageDrOwnership` has one-month formula checks of per-debt interest and offset, and otherwise checks linkage by reconciliation.
- **The authoritative capital solver under progressive tax** (§14.8). The fine-scan check uses a simple boundary; under progressive tax the solver is checked only by monotonicity (T16a) and by the subtotal reconciliation in `unit/milestone2OutputAudit`.
- **Continuous debt recycling after model start** (§13.1). H1 leaves it out, and the formula goldens check only the opening split and §13.5 reclassification events (23.3.76, 23.3.77, 23.3.83; `unit/retirementDebtRecycling` hand-works the release fractions).

Not modelled, so checked only by their disclosures: the Medicare Levy Surcharge (§7.7), HELP (§7.8) and tax on the Age Pension (§16.9) by their warnings in `unit/warningCodes`. Minimum pension withdrawals (§15.4) have no warning code, and the results do not yet state the limitation §15.4 and §26 require (defect 106, M2c). Sequence-of-returns stress (§6.1) has formula goldens but no reference or direction test.

## MODEL §29 checklist

ROADMAP M2 item 5. The MODEL §29 section of `tests/golden/TRACEABILITY.md` names the tests for each item; this list gives the result (26 November 2026, branch `m2b/verification`).

- **Met, with the tests named in TRACEABILITY**: items 1–29, 31–34 and 36–41, and the hardening conditions H1–H9. Item 15 was re-cited in T18: each mechanic is tested in the authoritative simulation, though no single fixture combines them all.
- **Item 35, met by process.** The golden suite passes, and every golden or expected value changed in M2 is named with its reason in the commit and the pull request (CLAUDE.md rule 3). A test cannot show that a change was approved, so the row stays Partial.
- **Item 30, gap (M2c).** Solvers and comparisons use unrounded values, and display rounding is tested separately, but no test shows that a rounded display value cannot feed back into the model. Follow-up: the display-rounding work in M2c, with MODEL §22 invariant 41.
