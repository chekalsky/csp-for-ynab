# Tools for YNAB from Chekalsky

This is the unified React, TypeScript and Vite app in `ynab-csp`. Work here for all tools, including Sankey Year over Year. The separate Sankey repository is the legacy site. Keep changes local for review until the user asks to push or deploy. A push to `main` triggers the Cloudflare Pages deployment in `.github/workflows/deploy.yml`.

## Add a tool

Pick a stable, lowercase, kebab-case ID. The ID is used in links, OAuth state and saved settings. Display names can change independently. Keep `sankey-yoy` for Sankey Year over Year. A future income-to-expenses Sankey is a separate tool.

| Surface | Route | Expected behavior |
| --- | --- | --- |
| Directory | `/` | Same cards and previews signed in or out |
| Guide | `/<id>` | Public, indexable, useful without JavaScript |
| Demo | `/demo/<id>` | Fictional data, no sign-in, no saved preferences, noindex |
| Dashboard | `/app/<id>` | Shared connection and selected plan, noindex |
| Resume | `/app` | Restore the last tool after verifying the account |

**Adding a registry entry alone is insufficient.** Several branches currently treat every other tool as CSP or Sankey. Search for `sankey-yoy` and `"csp"` in `src/`, `scripts/` and `public/`. Prefer a shared ID validator and exhaustive dispatch when expanding these branches.

1. **Register the tool.** Extend `Tool` in `src/oauth.ts` and `tools` in `src/tools.ts`. Supply the name, title, description, summary, selection guidance (`useFor`), data access, heading, guide sections and questions. Explain the calculation, date coverage, exclusions and saved settings. Use the registry name in UI copy. `src/ToolNav.tsx` already iterates the registry.
2. **Wire every route.** Routes and metadata in `src/seo.ts`, OAuth callbacks and last-tool restoration use the registry. Check signed-out redirects, demo selection, back and forward navigation in `src/App.tsx`. Validate IDs against known tools before building a path. Explicit tool links and OAuth destinations take precedence over generic resume. Preserve the `/example` alias for the CSP demo.
3. **Add the public card and guide.** In `src/pages.tsx` place the card before “More tools are coming”. Link its heading to the guide, put the description underneath and use a representative fictional preview. Use `primaryAction` to connect through YNAB or open the authenticated dashboard directly. Keep Try demo separate. Update the guide preview and related tool links, which currently assume a single other tool. Keep the homepage heading free of extra actions and avoid a fixed tool count.
4. **Build one report for demo and live data.** Put calculations in testable functions and pass data into the UI. Use `src/sankey/plan.ts` and `src/sankey/Sankey.tsx` as examples. Render the same component in `src/DemoPage.tsx` with `demoPlan()` from `src/demo.ts` and in `src/Workspace.tsx` with the loaded report. Keep demo changes in memory. Public previews must render without browser globals or network calls during the static build.
5. **Connect to the shared workspace.** Give the tool an explicit `requiredMonths` rule in `src/session.ts`. Request only needed, available months. Lazy-load the report in `src/Workspace.tsx` and handle loading, insufficient history, plan changes, amount visibility, errors and retry. Reuse the header, plan picker, `src/SpendingProgress.tsx`, Refresh and Disconnect. Scope styles and check `src/workspace.css` with the extra tab at mobile and desktop widths. Keep `src/public.css` focused on the public pages.
6. **Save only what is needed.** Use the verified selection’s `settings` for a per-plan view, e.g. `selection.settings.write(id, view)` and `selection.settings.read<SavedView>(id)`. Validate saved IDs and dates against the current plan. Keep amount visibility with the view. Update `/privacy`, the guide’s data disclosure and clear-data copy if behavior changes. See the retention rules below.
7. **Publish the discovery files locally.** `scripts/public-pages.mjs` generates guide HTML, structured data, app and demo shells, Markdown, `llms.txt` and the production sitemap from the registry. Review the shared metadata in `src/seo.ts`, `index.html`, `public/manifest.webmanifest`, `public/sitemap.xml` and the README route table. Add trailing-slash redirects for all three tool routes in `public/_redirects`. Add a 1200 × 630 `public/og-<id>.png` and update `scripts/social.mjs` and `scripts/og.html`. The image script uses Sharp and runs separately from the build. Never edit generated `dist/` files.
8. **Extend coverage.** The SEO, demo and OAuth checks iterate the tool registry. Run `npm run build` to validate HTML, Markdown and noindex routes in `scripts/check-public-pages.mjs`. Add report fixtures plus tests for requested months, account and plan isolation, resume and switching tools in `src/session.test.ts`. Verify guide, demo and dashboard by direct URL as well as through navigation.

## Shared data and privacy

- One read-only OAuth connection serves all tools. The callback is the exact origin root with a trailing slash. Keep state single-use, strip the fragment and allow only registered destinations. Keep credentials and real financial data out of logs, fixtures, screenshots and commits.
- Use `src/requests.ts`, `src/api.ts` and `Session` for direct browser requests to YNAB. Reuse the shared monthly queue (two concurrent downloads), cancellation, deduplication and rate-limit handling. Existing tools use monthly category data and discard raw notes after marker matching. They do not fetch the transaction register. If a tool needs new data, review the disclosure, consent and YNAB approval implications before enabling access.
- Keep the shared footer attribution, Works with YNAB badge and privacy links. No analytics, tracking scripts, remote error reporting or financial-data uploads. Generate exports locally. Check labels as well as numeric values for amount visibility and use the CSV escaping helpers in `src/sankey/privacy.ts`.
- **Session storage** holds only the pending OAuth request and token. Access lasts at most two hours.
- **IndexedDB** holds shared downloads and temporary preferences. The account and plan list check can be reused for 15 minutes. See `src/month-cache.ts` and `src/session-cache.ts`. Reuse current, previous and older months for up to 15 minutes, one hour and 48 hours respectively. The selected plan, last tool and per-plan views last up to 48 hours. Expiry is enforced on access and cleanup runs on cache checks.
- **Local storage** keeps CSP settings, including mappings and adjustment amounts, until cleared. This is a deliberate exception. Disconnect and Clear saved data remove downloads and settings across tools. Preserve cross-tab sign-out and the temporary sign-out timestamp in `src/browser-storage.ts` so restored tabs cannot reopen an old session.
- Verify identity and plan access on a new authorization. Recheck before extending a saved report with missing months. A changed plan revision invalidates downloads even if totals match. Refresh reloads the active view. Retry can reuse completed months from the same refresh and revision. Respect 429 cooldowns. A 403 or final 404 invalidates downloaded data. Never present denied data as a cached fallback.

## Reporting conventions

Use integer YNAB milliunits, UTC month boundaries and the selected plan’s currency settings via `src/format.ts`. Assigned is `budgeted`. Net spent is `-activity`. Preserve refunds and avoid percentage shares when the denominator is zero or negative. Use stable IDs for groups and categories. Reuse `reportCategories` in `src/mapping.ts` to include historical rows and exclude bookkeeping. Explain any intentional difference in totals, especially CSP adjustments, assigned amounts and hidden categories. “Last updated” refers to plan details. Individual months may be older.

## Verify locally

Use Node 22 from `.nvmrc` and npm. Run `npm ci` on a fresh checkout. Use `npm run dev` for iteration and the built preview for static pages and metadata. Rebuild after edits when using preview.

```sh
npm test
npm run build
npm run preview -- --host localhost --port 5173 --strictPort
```

- Reuse an existing preview for this repo. Only one YNAB project should use this origin at a time. For sign-in use the public client ID in ignored `.env.local` as `VITE_YNAB_CLIENT_ID` and register `http://localhost:5173/`. Never add a client secret.
- Use fictional plans or mocked API responses for automated checks. Exercise signed-in and signed-out actions, mobile navigation, plan switching, overlapping months, expiry, retry and cross-tab disconnect as relevant. Check totals against tables and downloads. State whether real YNAB authorization was tested.
- For release setup, see `README.md`. When asked to watch a single GitHub Actions run, use `gh run watch <run-id> --repo <owner/repo> --exit-status` and report the conclusion and run link.
