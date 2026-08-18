## UI development

For any change that affects the rendered UI, interaction behaviour, responsive layout, or accessibility:

- Read `docs/UI_DESIGN.md` before making changes.
- Treat `docs/UI_DESIGN.md` as the source of truth for UX and visual behaviour.
- Treat `MODEL.md` and the calculation engine as the source of truth for financial behaviour.
- Do not modify financial calculation logic to make UI implementation easier.
- Do not invent financial inputs, outputs, rules, or terminology in the UI.
- Preserve the restrained, professional visual direction defined in `docs/UI_DESIGN.md`.
- Prefer simple explicit components over premature abstraction.
- Do not add UI frameworks, charting libraries, state libraries, or other runtime dependencies unless the task clearly requires them.

### Browser verification

UI work is not complete after tests, lint, and build pass.

Use Playwright to inspect the rendered application in a real browser after making UI changes.

For each relevant UI task:

1. Start or reuse the Vite development server.
2. Open the affected UI with Playwright.
3. Exercise the interaction or state changed by the task.
4. Inspect the result at appropriate desktop and/or responsive viewport sizes.
5. Compare the implementation against `docs/UI_DESIGN.md`.
6. Fix concrete layout, interaction, accessibility, overflow, wrapping, or visual-hierarchy defects found during inspection.
7. Re-run browser inspection after corrections.

Do not use browser self-review as permission to redesign the application or introduce new visual patterns. Make only changes required by the task or necessary to correct clear defects.

When relevant, check for:

- visual hierarchy
- spacing and alignment
- text and control sizing
- overflow and unintended wrapping
- responsive behaviour
- focus states and keyboard operation
- validation and error states
- calculation status states
- stale versus current results
- unnecessary cards, shadows, decoration, or excessive whitespace

Task-specific prompts may specify exact viewport sizes and interactions. Follow those when provided.

### Verification

Before completing a UI task, run the relevant project checks, normally:

```bash
pnpm test:run
pnpm lint
pnpm build
git diff --check