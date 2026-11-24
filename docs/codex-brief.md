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
