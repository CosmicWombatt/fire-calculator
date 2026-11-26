# Codex task brief template

Claude copies this template into the session scratchpad for each task, fills it in, and passes it to Codex on stdin. Briefs are not committed.

Write it the way you'd brief a colleague who knows the project. Use plain sentences and no capitals for emphasis. Keep it to one screen. If it won't fit, split the task.

```markdown
# Task: <short name> (<milestone>, <spec sections, e.g. MODEL §7.4, UI_DESIGN §14A>)

## Outcome
<One or two sentences on what should be true when this is done, from the user's or the engine's point of view.>

## Context
- Spec sections to read: <file and section numbers; not whole files>
- Files to read first: <paths>
- Existing code to reuse: <functions, helpers, rule files, test helpers>
- Behaviour existing callers rely on: <anything that must not change, including golden values>

## Scope
- Change: <files or areas you expect to touch>
- Leave alone: <files or areas that are out of bounds>

## Tests (write these first)
<Either the exact test cases with expected values worked out from the spec (required for engine and rule work), or the behaviours the tests must cover. Name the test file and suite (unit, boundary, golden, property, acceptance, e2e).>

## Done means
- <milestone item 1>
- <milestone item 2>
- These checks pass: <commands, e.g. `pnpm test:run`, `pnpm typecheck:tests`, `pnpm lint`, `pnpm build`, `pnpm test:e2e`>

## When I review, I will check
- <for example: every invariant named has a test; no expected values changed; no maths in React; no inline rates>

## Decisions that come back to me
<Choices Codex must not make on its own. Everything else: make reasonable, reversible assumptions and list them.>
```

## Review round

When the review finds problems, send them back to the same Codex session rather than starting a new one. Number each finding and say what "fixed" looks like. Don't paste the brief again; the session still has it.

## Notes for the brief writer

For Claude when writing briefs, not for copying into one. These are lessons from M2a and M2b; the full handoffs are in `docs/ROADMAP_HISTORY.md`.

- Engine briefs give hand-worked expected values. Spec gaps found while briefing go to the user, and the answer is written into the spec in the same commit.
- Read official pages with `curl`; WebFetch gets 403 from the ATO, and the DSS Social Security Guide refuses both.
- New goldens use their own files with file-local builders (zero returns, as-of 2026-08-01, target age 61), not the scenario registry. Keep horizons short (people near 56+), or a FIRE search can pass the 5 s test timeout under full-suite load.
- Registry households nearly all reach FIRE in the first month, and one-year solver horizons put R at about a year's expenses. Direction and boundary tests need their own generators and an assertion that the boundary is reached.
- MODEL §18 `projectedBalanceAtAccessReal` is after the access month's withdrawals. A working 60–64-year-old gets access at retirement (§10.2). Retirement opening-gain CGT has a 30% floor (§7.9.4A).
- The $1,000 standard work deduction applies in 2026–27 too (§7.1), and 2027–28 adds WATO. Single Age Pension tapers are $0.50 and $3.00 (the rule file's per-person values are the couple ones).
- Post-access solver trials start retirement phase with less super than the real plan, so commencement assertions use min(eligible, cap).
- `accumulationPathOverride` is accepted only by `src/model/calculateFirePlan` (the `src/engine` wrapper drops options), and an overridden month needs `openingFireNonSuperState: undefined`, or the search reads the original balances.
