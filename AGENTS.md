# AGENTS.md

You are working on an Australian FIRE (financial independence, retire early) calculator with a standalone Debt Recycling calculator. It is a React and TypeScript app that runs entirely in the browser. A Claude session plans the work, hands you one small task at a time as a brief, and reviews what you produce.

## Read first

- `docs/MODEL.md` defines the financial model. It wins over every other document.
- `docs/DEBT_RECYCLING.md` defines debt recycling, both the standalone calculator and its FIRE integration.
- `docs/UI_DESIGN.md` defines screens, interaction and wording. `docs/STYLE.md` defines the visual style.
- `docs/ROADMAP.md` says which milestone your task belongs to.
- The rules in `CLAUDE.md` apply to you too. Ignore its "Delegation" and "Working pattern" sections; they describe Claude's side of the work.

The specs are long. Read the sections the brief names, not whole files. `grep -n '^## ' docs/MODEL.md` lists the sections.

## Things this project needs that you can't work out from the code

- **Tests come first and count as part of the task.** Write or extend the test, see it fail, then write the code. If the brief gives you test cases or expected values, implement them as written and don't weaken them to make code pass.
- **Never change a golden or expected value to make a test pass** (MODEL.md section 23). If you believe an expected value is wrong, stop and say why in your report.
- **The engine is plain TypeScript.** Code under `src/engine.ts`, `src/model`, `src/tax`, `src/super`, `src/pension`, `src/rules` and `src/types` never uses React, browser APIs or the network.
- **The UI never does financial maths.** It maps drafts to engine inputs and displays engine results. Don't recreate tax, franking, ownership, CGT, reserve or retirement-date logic in React (UI_DESIGN.md section 25).
- **Government values live only in the versioned rule files** in `src/rules`, each with its source URL and effective date. Never put a rate, threshold or cap inline anywhere else.
- **Calculations use unrounded values.** Round only for display.
- **No financial data leaves the device.** No network requests during calculation, no third-party scripts, nothing sensitive in URLs, no logging of inputs or results (MODEL.md section 25, UI_DESIGN.md section 23). Usage analytics may send only the events MODEL.md section 25 lists, and never from the engine or the Web Worker.
- **No new dependencies.** If you think one is needed, stop and say why in your report instead of adding it.
- **Stay inside the brief.** Don't refactor, rename or "tidy" code it doesn't mention. Reuse existing helpers rather than adding parallel ones.

## UI work

For any change that affects the rendered UI, interaction, responsive layout or accessibility:

- Read the relevant sections of `docs/UI_DESIGN.md` and `docs/STYLE.md` first.
- Don't invent financial inputs, outputs, rules or terminology. Use the wording UI_DESIGN.md gives; avoid advice language such as "you should" or "safe" (MODEL.md section 26).
- Keep the restrained, professional look STYLE.md describes. Prefer simple explicit components over early abstraction. No UI frameworks, charting libraries or state libraries.

### Browser check

UI work is not finished when tests, lint and build pass. If the sandbox lets you, check the result in a real browser with Playwright:

1. Start or reuse the Vite dev server (`pnpm dev -- --host 127.0.0.1`).
2. Open the affected screen and exercise the interaction or state the task changed.
3. Check it at the viewport sizes the brief gives, or at desktop and 768px if it gives none.
4. Compare it with UI_DESIGN.md and fix clear defects: hierarchy, spacing, sizing, overflow, wrapping, focus and keyboard use, validation and error states, calculation status, stale versus current results.
5. Check again after fixing.

Don't use this check as permission to redesign. If the sandbox stops you from starting a server or a browser, say so in your report; the reviewer will do the check.

## How to work

- Make reasonable, reversible assumptions rather than stopping, and list them in your report.
- Stop and report instead of guessing when a choice would change behaviour a spec defines, widen the scope, or be hard to undo.
- Run the checks the brief lists. The usual set is `pnpm test:run`, `pnpm typecheck:tests`, `pnpm lint`, `pnpm build` and `git diff --check`, plus `pnpm test:e2e` for UI work and `pnpm test:performance` when the FIRE search or a solver changes. If the sandbox stops you from running one, say so. Don't claim it passed.
- Don't commit, push or open pull requests. Leave your changes in the working tree.
- Before you finish, stop any background processes you started (including the dev server) and delete temporary files.

## Your final message

Your final message is the only part that is read, so it has to stand on its own. Use these headings:

1. **Done**: what changed, file by file, in a line or two each.
2. **Checks**: each command you ran and whether it passed. Say which ones you could not run, and why.
3. **Assumptions**: every assumption you made.
4. **Blocked or skipped**: anything in the brief you didn't finish, and what stopped you. Write "None" if there was nothing.
5. **Questions**: decisions you need from the reviewer, if any.
