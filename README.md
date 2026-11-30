# Ocker Calcs

Free Australian calculators for exploring retirement and debt recycling with your own figures, at <https://ockercalcs.pages.dev>.

- **FIRE Planner** estimates when a household could retire, month by month, using Australian income tax, Medicare, super, Division 293, Age Pension and mortgage rules.
- **Debt Recycling** compares prioritising an offset account, investing directly and debt recycling under the same mortgage and investment assumptions.

Results are estimates, not financial advice. Everything runs in the browser: figures are saved only in the browser's local storage and are never sent anywhere. The only data sent to another site is usage counts, which hold no figures and can be turned off on the Privacy page.

## How it is built

React 19, TypeScript and Vite. The calculation runs in a Web Worker. There is no backend and no runtime dependency beyond React.

The specifications in `docs/` are the source of truth:

| File | Defines |
| --- | --- |
| `docs/MODEL.md` | The financial model, its invariants and tests |
| `docs/DEBT_RECYCLING.md` | Debt recycling, standalone and inside FIRE |
| `docs/UI_DESIGN.md` | Screens, wording, persistence, privacy and hosting |
| `docs/STYLE.md` | Visual style |
| `docs/ROADMAP.md` | Milestones and open decisions |
| `docs/CONFIDENCE.md` | How the calculators have been checked |

Government values (tax rates, thresholds, caps, Age Pension rates) live in versioned rule files in `src/rules`, each with its source and effective date.

## Develop

Node 24 and pnpm.

```sh
pnpm install
pnpm dev            # http://localhost:5173
```

Checks (run all of them before merging):

```sh
pnpm test:run && pnpm typecheck:tests && pnpm lint && pnpm build && pnpm test:e2e && git diff --check
pnpm test:performance   # when the FIRE search, a solver or the retirement simulation changes
```

`pnpm test:e2e` runs Playwright against the dev server and against the production build. The build tests serve the built site at `https://ockercalcs.pages.dev` through Playwright routing and answer analytics requests locally, so nothing reaches the network.

## Deploy

Production is Cloudflare Pages at `https://ockercalcs.pages.dev`, connected to this GitHub repository (Pages Git integration):

- build command `pnpm build`, output directory `dist`, Node 24 (`.node-version`);
- every merge to `main` deploys to production; other branches get preview deployments, which never send usage counts;
- `public/_headers` sets the security headers (HSTS, Content Security Policy, Referrer-Policy, Permissions-Policy, X-Content-Type-Options);
- the Pages project's Web Analytics setting stays off.

After a deploy, check the headers:

```sh
curl -sI https://ockercalcs.pages.dev/ https://ockercalcs.pages.dev/fire
```

## Release tags

Every merge to `main` is a release. Tag it, with the calculator version (`MODEL_VERSION` in `src/model/modelVersion.ts`) in the message, and push the tag:

```sh
git tag -a release-YYYY-MM-DD -m "MODEL_VERSION <version>"
git push origin release-YYYY-MM-DD
```

Use `-2`, `-3` for a second or third release on the same day. Use the date in that release's entry on the Changes page when it has one. Keep the repository, its tags and lockfile for at least 7 years after the site is last available.

## Roll back

In the Cloudflare dashboard: Workers & Pages, the Pages project, Deployments, then **Rollback to this deployment** on the last good production deployment. Then fix the problem in a normal pull request; its merge deploys over the rollback.

## Report a problem

Email <ockercalcs@gmail.com>.
