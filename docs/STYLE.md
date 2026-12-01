# Ocker Calcs — UI Style Guide

**Status:** Production visual direction  
**Applies to:** Existing FIRE Planner UI and future Ocker Calcs calculators

**Brand assets**

```text
src/assets/brand/
  ocker-calcs-logo.png
  ocker-calcs-mark.png

public/
  favicon.ico
  favicon-32x32.png
  apple-touch-icon.png
```

---

# 1. Core design direction

Ocker Calcs should look **more serious than the name sounds**.

The logo supplies personality. The calculator earns trust.

The interface should feel:

- professional
- precise
- calm
- Australian without being themed
- data-dense without feeling cluttered
- warmer than a conventional bank or institutional finance product

The existing FIRE Planner information architecture is a strong fit and should be preserved.

> **Do not redesign the application into a generic card-based fintech dashboard.**

---

# 2. Preserve the existing application structure

The current desktop FIRE Planner uses a strong three-pane structure:

```text
┌──────────────────────────────────────────────────────────────┐
│ Header / primary navigation                                  │
├──────────────────────────────────────────────────────────────┤
│ Page title / description / methodology link                  │
├──────────────┬──────────────────────────┬─────────────────────┤
│ Section nav  │ Current input section    │ Retirement outcome  │
│              │                          │ and results          │
│              │                          │                     │
└──────────────┴──────────────────────────┴─────────────────────┘
```

This structure should remain.

### Desktop

Retain:

- narrow left-side step navigation
- medium-width input workspace
- widest results workspace
- vertical separators between panes
- sticky or stable navigation/results behaviour if already implemented
- results visible while inputs are being edited where current behaviour permits

### Tablet and mobile

Preserve the existing responsive transformation.

Do not introduce a new information architecture purely for branding.

---

# 3. Flat layout, not card soup

The current design benefits from large flat work areas separated by lines and whitespace.

Do **not** wrap the three primary panes in individual floating cards.

Use cards only for components that genuinely need visual containment, such as:

- a high-priority callout
- a warning
- a scenario comparison
- an isolated summary block
- an empty state

Prefer this:

```css
.workspace-panel {
  background: var(--surface);
  border-right: 1px solid var(--border);
}
```

over:

```css
/* Avoid for the main panes */
.workspace-panel {
  border-radius: 16px;
  box-shadow: ...;
  margin: 16px;
}
```

The interface should retain its current **professional modelling-tool** character.

---

# 4. Brand palette

## Ocker Navy

Primary application colour.

```css
--brand-navy: #002149;
--brand-navy-hover: #0B315E;
--brand-navy-soft: #EAF0F6;
```

Use for:

- headings
- selected text
- primary actions
- primary chart series
- links where stronger emphasis is useful
- navigation emphasis

---

## Ocker Orange

Primary brand accent.

```css
--brand-orange: #FD6C00;
--brand-orange-hover: #E85E00;
--brand-orange-soft: #FFF1E7;
```

Use sparingly for:

- active navigation underline
- key result accent
- selected scenario emphasis
- occasional primary marketing CTA
- chart emphasis

Orange should generally occupy **less than 5% of the calculator UI**.

Do not use orange for:

- warnings
- validation errors
- every button
- large background regions

---

## Ocker Gold

```css
--brand-gold: #F9A506;
--brand-gold-soft: #FFF5D8;
```

Use mainly in:

- logo
- marketing pages
- small secondary highlights

Do not use gold for body text.

---

## Eucalyptus

```css
--positive: #557C55;
--positive-dark: #456746;
--positive-soft: #EDF5ED;
```

Use only for meaningful positive states:

- funded
- surplus
- on track
- current/up-to-date status where appropriate

---

# 5. Neutral palette

The current UI is already mostly neutral. Keep that strength.

```css
--page-bg: #F7F8F7;
--surface: #FFFFFF;
--surface-warm: #FDFBF6;
--surface-subtle: #F8FAFC;

--text: #172033;
--text-strong: #101827;
--text-muted: #64748B;

--border: #E2E8F0;
--border-strong: #CBD5E1;
--border-control: #7C8A9E;

--danger: #B42318;
--danger-soft: #FEF3F2;

--warning: #9A5B00;
--warning-soft: #FFF7E6;

--info: #2563EB;
--info-soft: #EFF6FF;
```

### Important

The warm sand colour should be subtle.

Do **not** turn every white work surface cream.

Recommended:

- overall browser/application background → `--page-bg`
- header → white
- input pane → white
- results pane → white or extremely subtle warm surface
- occasional highlighted result → warm surface

---

# 6. Recommended tokens

```css
:root {
  --brand-navy: #002149;
  --brand-navy-hover: #0B315E;
  --brand-navy-soft: #EAF0F6;

  --brand-orange: #FD6C00;
  --brand-orange-hover: #E85E00;
  --brand-orange-soft: #FFF1E7;

  --brand-gold: #F9A506;
  --brand-gold-soft: #FFF5D8;

  --positive: #557C55;
  --positive-dark: #456746;
  --positive-soft: #EDF5ED;

  --page-bg: #F7F8F7;
  --surface: #FFFFFF;
  --surface-warm: #FDFBF6;
  --surface-subtle: #F8FAFC;

  --text: #172033;
  --text-strong: #101827;
  --text-muted: #64748B;

  --border: #E2E8F0;
  --border-strong: #CBD5E1;
  --border-control: #7C8A9E;

  --danger: #B42318;
  --danger-soft: #FEF3F2;

  --warning: #9A5B00;
  --warning-soft: #FFF7E6;

  --info: #2563EB;
  --info-soft: #EFF6FF;

  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;

  --shadow-sm: 0 1px 2px rgba(0, 33, 73, 0.04);
}
```

Shadows should be rare.

### Semantic colour roles

Each colour has one job:

- **accent** (navy and orange, section 4) — interactive emphasis, selected states and active navigation;
- **error** (`--danger`) — invalid inputs and calculation failures;
- **warning** (`--warning`) — important modelling limitations and warnings;
- **positive** (`--positive`) — the meaningful positive states listed under Eucalyptus;
- **neutral** and **muted** (`--text`, `--text-muted`) — normal outcomes, information and secondary text;
- **focus** — keyboard focus indication (section 12).

Apply the existing palette consistently. Do not add theme colours. `--border-control` is a neutral boundary shade, not a theme colour: it gives control boundaries the 3:1 contrast section 28 needs, where `--border-strong` (1.48:1 on white) does not. `--border` and `--border-strong` stay for decorative dividers and panel edges.

State indicators that identify a selected or active control (the active navigation underline, the current-step left border and the selected segmented inset) use `--brand-orange-hover`, which is 3.48:1 on white and 3.03:1 on `--brand-navy-soft`. `--brand-orange` (2.87:1) stays for decorative emphasis, such as the primary-result accent and chart emphasis.

Use the same accent family (state indicators in `--brand-orange-hover`, decoration in `--brand-orange`) for the Debt Recycling **Highest estimate** card's border and 3px inset top bar (`--brand-orange-hover`; `UI_DESIGN.md` §3A, roadmap D32 (1)), active product navigation, active calculator navigation, selected segmented and radio-card controls, interactive disclosure affordances, primary text links and actions, and restrained chart emphasis and event markers. Use the same focus ring for keyboard focus on inputs, segmented controls, links, menu items and disclosure summaries.

Do not spread accent colour onto whole Results panels, routine helper text, every divider or large section backgrounds. Large result areas stay mostly neutral.

A calculated FIRE result is information, not success: do not give it a green success treatment. The green status dot (section 14) means the results are up to date, not that the plan succeeds. A valid **No FIRE date found** result is not an error: show its importance without error styling.

---

# 7. Header

The current thin header is appropriate.

Replace the text-only identity:

```text
AUSTRALIAN RETIREMENT MODELLING
```

with the production Ocker Calcs horizontal logo.

Use:

```text
src/assets/brand/ocker-calcs-logo.png
```

Recommended desktop logo height:

```css
height: 44px;
width: auto;
```

Allow approximately `40–52px` depending on the existing header height.

The header should remain:

```css
background: var(--surface);
border-bottom: 1px solid var(--border);
```

Primary navigation remains on the right.

### Active navigation

Retain the existing understated underline treatment, but use the brand accent:

```css
.nav-link[aria-current="page"] {
  color: var(--brand-navy);
  border-bottom: 2px solid var(--brand-orange-hover);
}
```

Inactive nav:

```css
color: var(--text-muted);
```

Do not make the entire header navy or orange.

---

# 8. Page intro row

The current page title and description layout works well:

```text
FIRE Planner
Estimate when your household could retire.
```

Retain it.

Use:

- title → strong text or navy
- description → muted text
- methodology link → navy
- hover/active state → orange accent

Do not turn this row into a hero banner.

This is a working application, not a landing page.

---

# 9. Left section navigation

The existing numbered step navigation is one of the strongest parts of the layout.

Keep:

- section grouping labels
- step numbers
- compact vertical rhythm
- current section highlight
- narrow width

### Group headings

Examples:

```text
YOUR SITUATION
FUTURE ASSUMPTIONS
YOUR PLAN
```

Use:

```css
color: var(--text-muted);
font-size: 0.75rem;
font-weight: 700;
letter-spacing: 0.06em;
```

### Current step

Replace the existing blue-grey active state with a subtle brand treatment:

```css
background: var(--brand-navy-soft);
color: var(--brand-navy);
```

Optionally add a restrained accent:

```css
border-left: 3px solid var(--brand-orange-hover);
```

Do not make active steps solid navy or orange.

Inactive steps should remain visually quiet.

---

# 10. Input workspace

The middle pane should remain mostly white and functional.

Preserve the current structure:

```text
YOUR SITUATION
Household
Tell us who this retirement plan covers.

----------------------------

Household type      [Single] [Couple]

----------------------------

Home ownership      [...]
```

This works well because it has:

- clear hierarchy
- generous horizontal rules
- simple grouped controls
- no unnecessary cards

### Section eyebrow

```css
color: var(--text-muted);
font-size: 0.75rem;
font-weight: 700;
letter-spacing: 0.05em;
```

### Section title

Use navy or strong neutral:

```css
color: var(--brand-navy);
```

### Dividers

Keep the current divider-based grouping:

```css
border-color: var(--border);
```

Do not replace each row with an individual card.

---

# 11. Segmented controls

The current Single/Couple and Homeowner/Not homeowner controls suit the interface.

Style them as restrained segmented controls.

Container:

```css
border: 1px solid var(--border-control);
border-radius: var(--radius-sm);
background: white;
```

Selected:

```css
background: var(--brand-navy-soft);
color: var(--brand-navy);
```

Optional selected inset accent:

```css
box-shadow: inset 0 -2px 0 var(--brand-orange-hover);
```

Do not use solid orange selected states.

---

# 12. Form inputs

Maintain conventional form styling.

```css
input,
select,
textarea {
  background: white;
  color: var(--text);
  border: 1px solid var(--border-control);
  border-radius: var(--radius-sm);
}
```

Focus:

```css
input:focus-visible,
select:focus-visible,
textarea:focus-visible,
button:focus-visible,
a:focus-visible,
summary:focus-visible,
[tabindex="0"]:focus-visible {
  outline: 2px solid var(--brand-navy);
  outline-offset: 2px;
}
```

This one ring is used for every focusable element: inputs, selects, buttons, links, menu items, disclosure summaries, segmented and radio-card options and focusable table regions. A visually hidden radio shows the ring on its visible option. An input inside a wrapper, such as a number field with a `$` or `%` adornment, shows the ring on the wrapper, and the input itself has no outline. Where an ancestor would clip an outer ring (segmented options, and the section bar while it scrolls sideways on narrow layouts), the ring is drawn 2px inside instead (`outline-offset: -2px`). Do not use a translucent ring or an orange ring: `--brand-navy` is 15.98:1 on white and passes on every surface. Selection stays shown by background and inset accent, so focus and selection remain distinguishable (`UI_DESIGN.md` §11).

Error:

```css
border-color: var(--danger);
```

Never use orange for errors.

---

# 13. Results pane

The current right-hand results pane should remain the visual anchor of the page.

Do **not** wrap the entire result pane in a rounded card.

Retain:

- flat white/light surface
- strong section hierarchy
- horizontal dividers
- right-aligned values
- generous result width

---

# 14. Retirement outcome header

The existing hierarchy is good:

```text
RETIREMENT OUTCOME
As at 20 Aug 2026  • Results up to date
Financial independence

Estimated retirement date
1 July 2040
Retire in 13 years 11 months
```

Refine rather than redesign.

### Eyebrow

Muted uppercase.

### Status dot

Use eucalyptus green for genuinely current/valid results.

### Main date

Use:

```css
color: var(--text-strong);
font-weight: 700;
```

Do not make the entire date orange.

A small brand accent may be used on:

```text
Retire in 13 years 11 months
```

or as a short orange rule beside/above the result.

This keeps orange important without overpowering the output.

---

# 15. Key result values

Large or important financial numbers should use:

```css
font-variant-numeric: tabular-nums;
font-weight: 650;
```

Right-align values in summary rows.

Keep dollar values visually precise.

Do not add oversized `$` icons or decorative finance graphics.

---

# 16. Result sections

The current structure:

```text
Important assumptions
Government values used

Investments needed when you retire
...

Retirement funding after super becomes available
...

Retirement assets
...
```

is appropriate.

Preserve divider-led sections.

Section headings:

```css
color: var(--brand-navy);
font-weight: 650;
```

Use orange only for a genuinely highlighted result or active scenario—not for every heading.

---

# 17. Primary FIRE outcome emphasis

If additional emphasis is wanted, use a **small flat accent**, not a large card.

Preferred:

```css
.primary-result {
  border-left: 3px solid var(--brand-orange);
  padding-left: 16px;
}
```

Alternative:

```css
background: var(--brand-orange-soft);
```

only for a contained result summary.

Avoid:

- giant orange result cards
- gradients
- confetti
- glowing shadows
- animated numbers

---

# 18. Charts

The existing chart position in the results pane should remain.

Preferred chart sequence:

1. Navy `#002149`
2. Orange `#FD6C00`
3. Eucalyptus `#557C55`
4. Gold `#F9A506`
5. neutral slate/grey

Recommended semantic mapping where applicable:

- accessible / primary assets → navy
- selected or comparison series → orange
- positive/funded threshold → eucalyptus
- secondary reference → grey

Chart grid:

```css
stroke: var(--border);
```

Avoid colourful dashboards.

---

# 19. Tables and summary rows

Keep the current flat list/table style.

Use:

- no vertical zebra striping unless needed for readability
- thin horizontal separators
- left-aligned labels
- right-aligned values
- tabular numerals

For totals:

```css
font-weight: 700;
border-top: 1px solid var(--border-strong);
```

A very pale warm surface may be used for one especially important total.

---

# 20. Buttons

The screenshot contains few prominent buttons, which is appropriate.

Default primary:

```css
background: var(--brand-navy);
color: white;
```

Hover:

```css
background: var(--brand-navy-hover);
```

Orange CTA:

Use only when one action on the page genuinely deserves extra emphasis.

Secondary:

```css
background: white;
color: var(--text);
border: 1px solid var(--border-control);
```

---

# 21. Links

Normal application links:

```css
color: var(--brand-navy);
```

Hover:

```css
color: var(--brand-orange);
```

Do not make every link permanently orange.

---

# 22. Typography

Use a modern sans-serif.

Preferred:

1. Inter
2. Geist
3. existing system font stack if already established

Recommended:

```css
font-family:
  Inter,
  ui-sans-serif,
  system-ui,
  -apple-system,
  BlinkMacSystemFont,
  "Segoe UI",
  sans-serif;
```

Do not imitate the hand-painted `OCKER` logo lettering elsewhere.

Use tabular numerals (`font-variant-numeric: tabular-nums`) for monetary values, percentages, ages, key dates where alignment helps scanning, result summaries and numeric table columns. Do not apply them to prose.

### Suggested scale

Application page title:

```css
font-size: 1.5rem;
font-weight: 700;
```

Pane title:

```css
font-size: 1rem;
font-weight: 700;
```

Result headline:

```css
font-size: clamp(1.8rem, 2.2vw, 2.4rem);
font-weight: 700;
```

Body:

```css
font-size: 0.9rem;
line-height: 1.5;
```

The current UI density is appropriate; do not dramatically enlarge everything.

---

# 23. Spacing

Do not introduce excessive whitespace.

The current application is a modelling tool and benefits from moderate density.

Suggested spacing scale:

```css
--space-1: 4px;
--space-2: 8px;
--space-3: 12px;
--space-4: 16px;
--space-5: 24px;
--space-6: 32px;
```

Prefer 16–24px internal section spacing.

Do not apply marketing-site spacing to the calculator.

---

# 24. Borders and shadows

Borders should do most of the structural work.

Prefer:

```css
border: 1px solid var(--border);
```

Shadows should be minimal.

The main panes should have **no floating shadow**.

Use `--shadow-sm` only for:

- dropdowns
- popovers
- floating menus
- rare contained callouts

---

# 25. Australian character

The Australian identity should primarily come from:

- Ocker Calcs logo/name
- palette
- Australian tax/super terminology
- Australian dollar formatting
- occasional copy
- product expertise

Appropriate:

> Run the numbers.

> See what moves your FIRE date.

> Built for Australian tax and super.

Functional labels remain plain:

> Current super balance

not:

> Chuck in your super, mate.

---

# 26. Marketing vs application UI

Marketing pages may use:

- larger logo
- dark navy blocks
- more orange/gold
- restrained outback illustration
- more informal copy

The FIRE Planner itself should remain:

- white/light
- flat
- divider-led
- navy-led
- minimally illustrated

Rule of thumb:

- **Marketing: ~20% personality**
- **Calculator: ~5% personality**

---

# 27. Responsive behaviour

Preserve existing breakpoints and behaviour wherever possible.

Do not make a branding change that causes:

- horizontal scrolling
- cramped nav labels
- smaller touch targets
- hidden results
- inaccessible controls

For the logo:

- desktop → full horizontal logo
- narrow header → reduce logo height
- only switch to compact mark when the horizontal logo genuinely no longer fits

---

# 28. Accessibility

Target WCAG 2.2 AA.

Contrast:

- at least 4.5:1 for normal body-sized text, including muted text;
- at least 3:1 for qualifying large text;
- at least 3:1 for non-text boundaries and states needed to identify a component, such as focus indicators and control boundaries.

Decorative dividers and borders that do not identify a control, state or meaningful information do not need 3:1.

A unit test reads the tokens in `src/index.css` and checks each pair used for text against 4.5:1 and each focus, control-boundary and state-indicator pair against 3:1 (`UI_DESIGN.md` §21).

Motion: under `prefers-reduced-motion: reduce`, transitions and animations are turned off.

Requirements:

- visible focus states
- sufficient text contrast
- no status communicated by colour alone
- readable 14–16px application text
- accessible labels
- adequate hit areas
- chart legends / labels
- semantic warnings

Do not use orange or gold for small body text on white.

---

# 29. Things to avoid

Do not add:

- card-heavy dashboard redesigns
- giant rounded panels
- glassmorphism
- neon colours
- heavy gradients
- large drop shadows
- orange backgrounds throughout
- repeated mascot artwork
- kangaroos / windmills inside the calculator
- generic stock imagery
- oversized dollar icons
- novelty fonts
- slang-heavy labels
- decorative charts
- animated counters
- hand-painted OCKER typography outside the logo

---

# 30. Implementation order

## Pass 1 — foundations

1. Add the design tokens.
2. Replace the text brand in the header with `ocker-calcs-logo.png`.
3. Apply navy to headings, navigation emphasis and key controls.
4. Apply orange only to active/important accents.
5. Update the page/background neutrals.
6. Keep existing pane dimensions and separators.

## Pass 2 — navigation and inputs

Apply the system to:

- top navigation
- left step navigation
- segmented controls
- form fields
- focus states
- links
- section headings

Preserve component structure.

## Pass 3 — results

Apply consistent styling to:

- outcome header
- status indicator
- retirement date
- result rows
- totals
- assumptions
- funding sections
- charts

Do not change result semantics.

## Pass 4 — responsive and polish

Verify:

- desktop layout remains intact
- mobile/tablet behaviour
- print styles
- logo scaling
- favicon references
- contrast
- keyboard focus
- no regressions in chart readability

---

# 31. Non-negotiable implementation constraint

Styling changes must not alter:

- calculation logic
- tax logic
- superannuation logic
- FIRE-date search logic
- persistence
- Worker behaviour
- validation semantics
- field meaning
- result meaning
- disclosures
- methodology content

---

# 32. Final rule

When there is a choice between stronger branding and clearer modelling:

> **Choose clarity.**

The Ocker Calcs logo supplies the character.  
The existing three-pane FIRE Planner supplies the product structure.  
The style system should connect the two without redesigning what already works.
