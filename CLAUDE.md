# CLAUDE.md

Australian FIRE calculator with a standalone Debt Recycling calculator, published as Ocker Calcs. React, TypeScript and Vite; everything runs in the browser and nothing is stored on a server.

## Source of truth

- `docs/MODEL.md` defines the financial model: inputs, rules, calculations, results, invariants (section 22) and tests (section 23).
- `docs/DEBT_RECYCLING.md` defines debt recycling: the standalone calculator and its FIRE integration.
- `docs/UI_DESIGN.md` defines screens, interaction, wording, persistence and privacy in the browser.
- `docs/STYLE.md` defines the visual style.
- `docs/ROADMAP.md` lists the milestones, what each must demonstrate, and the open decisions.

Where they differ, `MODEL.md` wins, then `DEBT_RECYCLING.md`, then `UI_DESIGN.md`, then `STYLE.md`. The roadmap says what to build next, never how the model behaves.

The specs are large (MODEL.md alone is over 5,000 lines). Don't read them whole. List the sections with `grep -n '^## ' docs/<file>.md` and read the ones the task needs. Cite section numbers in briefs so Codex can do the same.

When asked to work on a milestone, find it in `docs/ROADMAP.md` and build to its "Done means" list. Open decisions are in the roadmap's "Decisions" section: follow the stated default unless the user has recorded a different call there.

## Rules

1. The specs are the source of truth and `MODEL.md` wins. If behaviour must differ, change the spec in the same pull request.
2. One milestone per branch and pull request. Do not start the next until its "Done means" list is demonstrated.
3. Write the test before the code it tests. Golden and expected values change only when the user has approved the model change; the pull request names each rebaselined value and why.
4. The engine is plain TypeScript: no React, browser API or network (MODEL.md sections 22 and 29).
5. The UI never does financial maths. It maps drafts to engine inputs and displays engine results (UI_DESIGN.md section 25).
6. Every government value lives in a versioned rule file in `src/rules` with its source URL and effective date.
7. Calculations use unrounded values. Rounding happens only for display.
8. No financial data leaves the device: no network request during calculation, no third-party script that can read calculator state, nothing sensitive in URLs, no logging of inputs (MODEL.md section 25, UI_DESIGN.md section 23). Usage analytics sends only the events MODEL.md section 25 allows, from our own code, and never an input or result.
9. No new runtime dependency without a one-line reason in the pull request (UI_DESIGN.md section 20).
10. Prefer the plain option: no state library, no UI framework, no charting library, no framework swaps.
11. When the specs are silent, ask. Then write the answer into the right spec.
12. User-facing wording describes estimates, not advice: no "you should", "recommended", "guaranteed" or unexplained "safe", and no claim of ASIC approval (MODEL.md section 26).
13. FIRE and the standalone Debt Recycling calculator share one implementation of the debt-recycling mechanics (DEBT_RECYCLING.md section 23) and no other coupling.

## Working pattern per milestone

1. Propose a short plan and check it against the milestone's "Done means" list before writing code.
2. Write tests, then code, then run the tests. Coding is delegated to Codex (see Delegation).
3. Report which items are met and how the user can check each one in the browser.

## Delegation

Codex writes the code. Claude plans the work, writes the briefs, reviews the results and owns the pull request. The aim is to spend fewer Claude tokens without lowering quality.

**Overseer settings.**
- Run the Claude session on Opus 5.5 at medium effort.
- Keep the session on medium. Work that needs high effort (milestone planning, or a task Codex has failed review on twice) goes to a subagent spawned at high effort.
- Don't use Fable, max effort or fast mode for overseeing.
- Start a fresh session for each milestone. Long sessions cost more than any effort setting.

**Split and brief.** Break the milestone into small tasks, each small enough for Codex on Medium to finish with its final checks. Write one brief per task from `docs/codex-brief.md`, saved in the session scratchpad. For engine work, write the exact test cases and expected values into the brief, worked out from the spec, so the model writing the code never decides what "correct" means. `AGENTS.md` gives Codex the standing rules; don't repeat them in briefs.

Codex runs without network access. Anything that needs the web, such as checking a rule value against the ATO or Services Australia, is Claude's job: do the research, then put the confirmed values and source URLs in the brief.

**Run.** One Codex task at a time, from the repo root:

```
codex exec -m gpt-6.2-sol -c model_reasoning_effort=medium -s workspace-write \
  -o <scratchpad>/<task>-report.md - < <scratchpad>/<task>-brief.md
```

Read only the report file and `git diff`, not Codex's event stream. Send review findings to the same session with `codex exec resume --last -o <report> "<numbered findings>"`.

**Effort tiers.** Pass the model and effort explicitly every time; don't rely on the global Codex config. Choose the tier after the brief is written, from what the brief pins down. A tier in the roadmap or a handoff is an estimate made before the brief: check it against the table, and if the brief gives the change and its expected values, drop to Medium.

| Tier | Use for |
| --- | --- |
| Sol, Medium (default) | Everything not listed below |
| Sol, High | Tasks where Codex must work out the logic itself in: tax, Medicare, super, Division 293, Age Pension and rule continuation; the FIRE candidate search, capital solvers and retirement simulation; debt-recycling loan-split and Stepped ladder logic; saved-draft migration and hydration. Also a task that failed review twice on Medium. A task in these areas stays on Medium when the brief pins down the change and its expected values, or the change is small or mechanical (moving values, encoding given test cases, reporting-only fields). |
| Astra (`gpt-6.2-astra`), High | A bug that spans several parts (engine, worker, UI), or a task that failed review twice on Sol High |
| Claude does it | Fails on Astra; changes of a few lines; docs and spec edits; rule-value research; anything where the brief would cost more than the change |

Don't use Ultra or ask Codex to spawn subagents. The pull request lists the tier each task ran at, and gives a reason for anything above Sol Medium.

**Review.** Every task: read the report and the diff, then run the checks yourself. Codex's report is not evidence that checks passed; these models are known to leave out obstacles that blocked them. Check the diff against `AGENTS.md`: scope, no financial maths in React, no inline government values, no changed expected values, no new dependencies, no network or logging. For UI tasks, do the browser check in `AGENTS.md` yourself if Codex reports it couldn't.

Also spawn the `model-reviewer` subagent (`.claude/agents/model-reviewer.md`; Opus, high effort by default) for any code change to:
- `src/engine.ts`, `src/model`, `src/tax`, `src/super`, `src/pension` or `src/rules`
- the debt-recycling engine or its comparison logic
- golden, acceptance, property or boundary tests, or any expected value
- saved-draft persistence, migration and hydration
- `index.html`, anything that makes a network request, analytics, or anything else that touches privacy

Give it the brief, the diff, and the summary of the checks you ran (pass/fail counts and any failure output). It reads the summary and doesn't rerun the suites.

Pick its effort by the same rule as the Codex tiers. Pass `effort: "medium"` when the brief pins down the change and its expected values, or the change is small or mechanical. Keep the default high when the code had to work out logic in one of the Sol High areas, or the task failed review before.

Don't use `model-reviewer` for spec-only or docs-only reviews. For those, write a one-off review prompt scoped to the changed sections, and run one review per spec file when the diff is large.

Commit only after the review passes.

**Before merging.** Run the full local checks and paste the summary into the pull request; this replaces CI:

```
pnpm test:run && pnpm typecheck:tests && pnpm lint && pnpm build && pnpm test:e2e && git diff --check
```

Add `pnpm test:performance` when the FIRE search, a solver or the retirement simulation changed. Never add `push`, `pull_request` or `schedule` triggers to GitHub Actions workflows. Workflows run only by hand.

## Stack

React 19 · TypeScript · Vite · the calculation runs in a Web Worker · browser `localStorage` for drafts · Vitest (unit, boundary, golden, property, acceptance and performance suites) · Playwright for end-to-end and browser checks · Oxlint · pnpm. No backend and no runtime dependencies beyond React.
