# Tools for YNAB by Chekalsky

Work in `ynab-csp` for every tool. The Sankey repo is legacy. Keep changes local until asked to push or deploy. Pushing to `main` deploys to Cloudflare Pages.

## Add a tool

1. Register a stable kebab-case ID in `src/oauth.ts` and `src/tools.ts`. Search for existing tool IDs in `src/`, `scripts/` and `public/` to catch hardcoded branches.
2. In `src/pages.tsx`, add a card before “More tools are coming”. Link the heading to `/<id>`. Keep the same preview signed in or out. Use `primaryAction` to connect or open the dashboard. Keep Try demo separate.
3. Share one report between `/demo/<id>` (`DemoPage.tsx`, fictional data, memory only) and `/app/<id>` (`Workspace.tsx`, lazy-loaded). Reuse the plan picker, loader, Refresh and Disconnect. Define `requiredMonths` in `src/session.ts`. Validate saved IDs and dates against the verified plan.
4. Keep guides indexable without JavaScript and demos and dashboards noindex. Check `src/seo.ts`, manifest, sitemap, README and trailing-slash redirects. Generate 1200 × 630 previews separately with `node scripts/social.mjs`. Build generates Markdown and `llms.txt`. Never edit `dist/`.
5. Test calculations, requested months, account and plan isolation, mobile navigation, exports and deep links. Explicit destinations override `/app` resume. Preserve `/example` for the CSP demo.

## Privacy and data

- Share one read-only OAuth connection. Use the exact origin root with trailing slash, single-use state and registered destinations. Strip callback fragments. Keep credentials and financial data out of logs, fixtures, screenshots and commits.
- Before changing data use, update the guide, privacy policy, deletion copy and OAuth registration. Bump `DATA_USE_VERSION` when fresh consent is required. Preserve YNAB attribution, badge and privacy links.
- No tracking, remote error reporting or financial uploads. Export locally. Check labels for hidden amounts and escape CSV with `src/sankey/privacy.ts`.
- Use documented `/plans` endpoints through `Session`. Keep two concurrent monthly downloads, deduplication, cancellation and 429 backoff. Discard notes after marker matching. Only Show payees requests Ready to Assign transactions by category and date. Never cache raw transactions.

## Storage

- Session storage holds only pending OAuth state and the token (two hours maximum).
- IndexedDB reuse limits are 15 minutes for account checks and the current month, one hour for last month and 48 hours for earlier months, views, custom entries and income summaries including payee names and totals.
- Local storage keeps CSP settings and adjustments plus Income Breakdown renames until cleared. Disconnect and Clear saved data clear all tools. Preserve cross-tab sign-out and its timestamp.
- Verify access on authorization and before adding missing months. Invalidate downloads on revision changes, 403 or final 404. Never show denied data. Retry may reuse completed months from the same refresh and revision.

## Reporting

Use integer milliunits, UTC months, plan currency (`src/format.ts`) and `reportCategories`. Assigned is `budgeted`. Net spent is `-activity`. Preserve refunds. Omit shares for nonpositive denominators. “Last updated” refers to plan details.

## Verify locally

Use Node 22, `npm test` and `npm run build`. Reuse the preview or run `npm run preview -- --host localhost --port 5173 --strictPort`. Only one YNAB project per origin. Keep the public `VITE_YNAB_CLIENT_ID` in `.env.local`. Never add a client secret.

Use mocked data. State whether real authorization was tested. For one-off CI monitoring, use `gh run watch <run-id> --repo <owner/repo> --exit-status` and report the conclusion and link.
