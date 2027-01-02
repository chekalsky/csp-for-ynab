# Tools for YNAB by Chekalsky

All tools share one read-only YNAB connection and a selected plan.

| Tool | Guide | Fictional demo | Dashboard |
| --- | --- | --- | --- |
| [Conscious Spending Plan](https://www.iwillteachyoutoberich.com/conscious-spending-basics/) | `/csp` | `/demo/csp` | `/app/csp` |
| Sankey Year over Year | `/sankey-yoy` | `/demo/sankey-yoy` | `/app/sankey-yoy` |
| Income Breakdown Sankey | `/income-breakdown` | `/demo/income-breakdown` | `/app/income-breakdown` |

CSP maps categories into four buckets and compares assigned or spent amounts. Sankey Year over Year compares net category spending across calendar years and exports PNG and CSV files. The demos use the same fictional household. They work without OAuth, API calls or saved preferences.

Income Breakdown Sankey shows annual Ready to Assign income, net expenses and net gain or loss. Select a year, exclude categories, add annual income or expenses and export a PNG. Payroll deductions increase both sides equally. The report uses monthly income from the plan month summaries. By default it reads Ready to Assign transactions using the category endpoint with since_date and until_date. It compares each month with YNAB’s income total before grouping by payee and discarding the records. Outgoing transfers without a matching side in the income feed are excluded only when removing them together reconciles that month exactly. The annual breakdown lists exclusions and unresolved differences. Your browser saves monthly income, payee names, totals by payee and reconciliation amounts in IndexedDB for up to 48 hours. These survive page reloads. Disconnect or clear saved data to remove them sooner. The report opens with category groups. Turn off Show payees to combine income and skip the transaction request on subsequent loads. Display settings are per plan. Custom entries and exclusions are per plan and year. These preferences last up to 48 hours.

Payee, category and group display names are shared across tools and years for the same YNAB account and plan in this browser. Use the pencil in either Sankey sidebar or in Map categories in CSP. Names persist in local storage until restored, cleared or disconnected. Display names do not affect CSP mapping or write back to YNAB.

Open `/` to explore the tools or `/app` to resume the last tool used on this account. The OAuth callback uses the exact root URL, validates single-use state, removes credentials from the address and opens the requested tool.

## Run locally

Use Node 22 and npm. Run `npm ci`, then `npm test` and `npm run build`. Start `npm run preview -- --host localhost --port 5173 --strictPort` and open [localhost:5173](http://localhost:5173/). Use `npm run dev` for component development. The production build generates and checks every registered tool’s static guide, metadata and Markdown, plus `/index.md`, `/privacy.md`, `/llms.txt`, the sitemap and a standalone 404 page. Rebuild before checking those files in preview. Signed-out dashboard links open the corresponding tool guide.

A change to the authorized data uses requires fresh sign-in. Existing settings survive reconnection.

For real sign-in, register `http://localhost:5173/` on your own [YNAB OAuth application](https://api.ynab.com/#oauth-applications). Set the public client ID as `VITE_YNAB_CLIENT_ID` in an ignored `.env.local` file or use `ynabClientId` in `public/config.json`. The environment override takes precedence. Never include a client secret. Only use one local YNAB project on this origin at a time.

## Storage and privacy

Session storage holds only the OAuth request and access token. The token expires within two hours. The dashboards load the selected plan through the same request queue and share an IndexedDB cache keyed by verified account, plan and month. Cached records include activity, assigned amounts and missing historical labels. Raw category notes are discarded after checking for CSP markers. Spending and assignment cache lifetimes are 15 minutes for this month, one hour for last month and 48 hours for earlier months. The account and plan list can be reused for 15 minutes. Extending an existing report with missing months triggers another revision check. A changed revision invalidates saved amounts even when totals match. Last updated refers to plan details. Reports do not poll YNAB.

Refresh requests new details for the active view. A rate limit pauses downloads for all tools. Retry reuses valid months completed during that refresh for the same plan revision. A changed revision starts over. A denied or missing plan (403 or final 404) invalidates downloaded data and requires verification before reuse. IndexedDB also caches plan metadata, the selected plan, the last tool and per-plan Sankey views (including amount visibility) for up to 48 hours. Expired records are removed on the next cache check. A new authorization verifies the user and plans before restoring their data. CSP settings, including manual adjustments, mappings and amount visibility, stay in local storage until cleared. Disconnect clears downloads and settings across tools and tabs on this origin. A local sign-out timestamp blocks older sessions until they expire. It is removed at the next session check after two hours. See `/privacy` for details.

## Release configuration

The unified origin is `https://tools-for-ynab.chekalsky.com`. The deployment workflow prepares a dedicated Cloudflare Pages project `tools-for-ynab` and attaches only this domain. If the deployment token cannot manage DNS, verify the proxied CNAME in Cloudflare using the Pages hostname printed in the workflow. Preserve the existing standalone CSP and Sankey sites. Verify the unified root callback with the Sankey OAuth client and confirm review scope with YNAB before migrating users.

The main branch deployment workflow uses `TOOLS_YNAB_CLIENT_ID`, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Test sign-in and verify each dashboard against known data before changing redirects. The legacy CSP and Sankey sites have separate browser storage.

After the custom domain is live, verify site ownership in Google Search Console and Bing Webmaster Tools. Submit `https://tools-for-ynab.chekalsky.com/sitemap.xml` to each service. Check the public URLs, redirects, crawler access and a missing URL on the deployed site. Keep dashboard and demo URLs out of the sitemap.

## How mapping works

`config.json` holds heuristics to auto-map categories. Mark a category with certain text in its name or note and it will be auto-mapped to a CSP bucket. First match wins; category name and note beat the group name.

| Bucket | Matches |
| --- | --- |
| Ignore | `[CSP-Ignore]` |
| Fixed Costs | `[CSP-Fixed]`, Fixed Expenses, Fixed Costs |
| Guilt-free spending | `[CSP-GuiltFree]`, Guilt-Free |
| Investments | `[CSP-Investments]`, Investments, 📈 |
| Savings | `[CSP-Savings]`, Savings, 💰 |

Reports include historical categories and exclude internal and credit card payment rows. **Ignore hidden** excludes hidden categories even if mapped. **Exclude investments** also excludes investment adjustments. **Needs a bucket** and explicitly included ignored categories count the greater of assigned, net spent or zero each month. Changing a bucket metric clears its category overrides. Refunds reduce net spending. CSP uses signed bars when a bucket is negative.

Sankey Year over Year tracks groups by ID and ranks them independently each year when Sort by size is on. Net refunds have signed labels with zero ribbon width. Percentage shares require positive annual totals. CSV marks partial years and reports spending growth separately from the change in amounts or percentage points for adjacent displayed years and the chosen comparison pair.

Any changes are saved in your browser only. This app does not write tags back to YNAB.

Change `config.json` for your own mappings.

## License

[PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0). Personal and other non-commercial use only. Commercial use needs [permission](https://chekalsky.com). Pull requests welcome; by opening a PR you license your changes under these same terms.
