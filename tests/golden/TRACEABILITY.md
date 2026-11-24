# MODEL.md §23.3 golden-scenario traceability

This matrix treats focused financial tests as golden coverage where their
expected values are independently worked. `coreEngine.golden.test.ts` adds the
previously missing complete-engine household scenarios.

| # | Coverage |
|---:|---|
| 1 | `tests/golden/coreEngine.golden.test.ts` — single FIRE before 60 |
| 2 | `tests/golden/coreEngine.golden.test.ts` — couple FIRE before 60 |
| 3 | `tests/golden/coreEngine.golden.test.ts` — same super-access month |
| 4 | `tests/golden/coreEngine.golden.test.ts` — three-year age gap |
| 5 | `tests/unit/postSuperFundingGap.test.ts`, `tests/unit/candidateFireSearch.reference.test.ts` — materially later younger-spouse access |
| 6 | `tests/golden/coreEngine.golden.test.ts` — super accessible at retirement opening |
| 7 | `tests/golden/coreEngine.golden.test.ts`, `tests/unit/retirementSimulation.test.ts` — continued mortgage without offset |
| 8 | `tests/golden/coreEngine.golden.test.ts` — continued mortgage with material offset |
| 9 | `tests/unit/debt.test.ts` — independently worked offset-driven early repayment |
| 10 | Not representable: v1 inputs deliberately contain only `minimumRingfencedOffsetBalance`, not a separate actual/current offset balance. |
| 11 | `tests/unit/withdrawalPolicy.test.ts`, `tests/unit/calculateAgePension.test.ts` — offset excluded from spending but included in assessment/deeming |
| 12 | `tests/unit/preSuperCapital.test.ts`, `tests/unit/fireCapitalRequirement.test.ts` — payments spanning pre/post access |
| 13 | `tests/unit/fireCapitalRequirement.test.ts` — pre-access mortgage capital decomposition |
| 14 | `tests/unit/postSuperFundingGap.test.ts` — post-access mortgage in solver |
| 15 | `tests/unit/preSuperCapital.test.ts` — full payoff before access |
| 16 | `tests/golden/coreEngine.golden.test.ts`, `tests/unit/postSuperFundingGap.test.ts` — payoff using opening-accessible assets |
| 17 | `tests/golden/coreEngine.golden.test.ts`, `tests/unit/preSuperCapital.test.ts` — payoff preserves offset |
| 18 | `tests/golden/coreEngine.golden.test.ts`, `tests/unit/retirementSimulation.test.ts` — no later payoff-strategy payments |
| 19 | `tests/unit/accumulate.test.ts`, `tests/unit/calculateDivision293.test.ts` — high-income Division 293 |
| 20 | `tests/unit/accumulate.test.ts`, `tests/boundary/calculateContributions.boundary.test.ts` — concessional-cap breach |
| 21 | `tests/unit/calculateContributions.test.ts` — positive full-year headroom |
| 22 | `tests/unit/accessibilityPeriods.test.ts`, `tests/boundary/preservation.boundary.test.ts` — month before preservation age |
| 23 | `tests/unit/accessibilityPeriods.test.ts`, `tests/boundary/preservation.boundary.test.ts` — month after preservation age |
| 24 | `tests/unit/accessibilityPeriods.test.ts`, `tests/unit/retirementSimulation.test.ts` — birthday during month/end-of-month access |
| 25 | `tests/unit/postSuperFundingGap.test.ts`, `tests/unit/fireCapitalRequirement.test.ts` — positive signed gap |
| 26 | `tests/unit/postSuperFundingGap.test.ts`, `tests/unit/fireCapitalRequirement.test.ts` — zero signed gap |
| 27 | `tests/unit/fireCapitalRequirement.test.ts` — negative gap cannot reduce bridge |
| 28 | `tests/unit/postSuperFundingGap.test.ts` — intermediate liquidity failure before spouse access |
| 29 | `tests/unit/fireCapitalRequirement.test.ts` — positive gap discounted over 0, 1, and several periods |
| 30 | `tests/unit/retirementSimulation.test.ts`, `tests/unit/candidateFireSearch.reference.test.ts` — Age Pension begins later |
| 31 | `tests/unit/calculateAgePension.test.ts` — homeowner/non-homeowner comparison |
| 32 | `tests/unit/preSuperCapital.test.ts`, `tests/unit/candidateFireSearch.test.ts` — bridge test rejects inaccessible resources |
| 33 | `tests/unit/candidateFireSearch.test.ts` — assets $1 below bridge |
| 34 | `tests/unit/candidateFireSearch.test.ts` — assets exactly equal to bridge |
| 35 | `tests/unit/validateFireDate.test.ts`, `tests/unit/calculateFirePlan.test.ts` — defined FIRE date validates |
| 36 | `tests/unit/validateFireDate.test.ts`, `tests/unit/calculateFirePlan.test.ts` — explicit `AUTHORITATIVE_SIMULATION_INCONSISTENCY` |
| 37 | `tests/unit/calculateFirePlan.test.ts` — zero additional work |
| 38 | `tests/unit/calculateFirePlan.test.ts` — 12 additional working months, unchanged FIRE date |
| 39 | `tests/unit/accumulate.test.ts` — negative working savings flow |
| 40 | `tests/golden/coreEngine.golden.test.ts`, `tests/unit/postSuperFundingGap.test.ts` — positive ending legacy |
| 41 | `tests/unit/calculateFirePlan.test.ts` — youngest-person target-age end date |
| 42 | Not currently supported: the repository contains no multi-version legislated rule schedule. No future government value is invented. |
| 43 | Not currently supported: statutory indexation calculation is explicitly unimplemented. |
| 44 | `tests/unit/ruleRepository.test.ts` — unsupported indexation falls back to nominal hold with warning metadata |
| 45 | `tests/unit/calculateFirePlan.test.ts` — null FIRE result before projection end |
| 46 | `tests/unit/fireCapitalRequirement.test.ts`, `tests/unit/postSuperFundingGap.test.ts` — one-period within-month first access |
| 47 | `tests/golden/coreEngine.golden.test.ts`, `tests/unit/retirementSimulation.test.ts` — zero-period opening access/payoff |
| 48 | `tests/unit/candidateFireSearch.reference.test.ts` — production search versus exhaustive signed-gap oracle across eight scenarios |
| 49 | `tests/unit/candidateFireSearch.test.ts` — temporary early feasible window |

