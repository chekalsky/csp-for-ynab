import { homeToolIds, toolIds, tools } from "./tools";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { FlowPreview } from "./FlowPreview";
import { BucketPreview } from "./BucketPreview";
import { ConnectPage, NotFoundPage, PrivacyPage } from "./pages";
import { Loader } from "./SpendingProgress";
import { Dashboard } from "./Dashboard";
import { DemoPage } from "./DemoPage";
import { parseConfig } from "./config";
import { demoPlan } from "./demo";
import { resolveCategory } from "./mapping";
import { bucketsTotal, monthSeries } from "./metrics";
import { filterMonths, pastYears, rangeComplete } from "./range";
import { emptyOverrides } from "./storage";
import { CHART_BUCKETS } from "./types";

test("the fictional plan covers 36 months across a January boundary", () => {
  const now = new Date("2027-01-03T00:00:00Z");
  const plan = demoPlan(now);
  expect(plan.monthIds).toHaveLength(36);
  expect(plan.monthIds[0]).toBe("2024-02-01");
  expect(plan.monthIds.at(-1)).toBe("2027-01-01");
  expect(pastYears(plan.monthIds, now)).toContain(2026);
  expect(filterMonths(plan.months, { id: "last_12" }, plan.monthIds, now)).toHaveLength(12);
  expect(rangeComplete(plan.monthIds, plan.months, { id: "all" }, now)).toBe(true);
});

test("automatic mapping produces four positive buckets and supports edits", () => {
  const plan = demoPlan();
  const { markers } = parseConfig(null);
  const overrides = emptyOverrides();
  const series = () => monthSeries(plan.months, plan.categories.map(c =>
    resolveCategory(c, markers, overrides)));
  const before = series();
  for (const { buckets } of before) {
    expect(buckets.unmapped).toBe(0);
    for (const id of CHART_BUCKETS) expect(buckets[id]).toBeGreaterThan(0);
  }
  const rent = plan.categories.find(c => c.name === "Rent")!;
  overrides.buckets[rent.id] = "guilt_free";
  const after = series();
  expect(after[0].buckets.fixed).toBeLessThan(before[0].buckets.fixed);
  expect(bucketsTotal(after[0].buckets, CHART_BUCKETS))
    .toBe(bucketsTotal(before[0].buckets, CHART_BUCKETS));
});

test("the preview and demo render independently of YNAB and browser storage", () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  vi.stubGlobal("localStorage", undefined);
  vi.stubGlobal("sessionStorage", undefined);
  try {
    expect(renderToStaticMarkup(<BucketPreview />)).toContain("Choose a month");
    const page = renderToStaticMarkup(<DemoPage />);
    expect(page).toContain("Reset demo");
    expect(page).toContain("Bucket for Rent");
    expect(page).not.toContain("Log out");
    expect(request).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

const pageProps = { signedIn: false, storageBlocked: false, error: null, clear() {} } as const;

test("guides and demos remain available before the connection settings arrive", () => {
  for (const landing of toolIds) {
    const page = renderToStaticMarkup(<ConnectPage {...pageProps} landing={landing} retryConfig={() => {}} />);
    expect(page).toContain("Common questions");
    expect(page).not.toContain("Example plan");
    expect(page).toContain('class="bucket-preview"');
    expect(page).toContain(`href="/demo/${landing}"`);
    expect(page).toMatch(/disabled="">Connect to YNAB/);
    expect(page).toContain(">Retry<");
  }
});

test("the signed-in homepage keeps the previews and demos and opens tools directly", () => {
  const page = renderToStaticMarkup(<ConnectPage {...pageProps} signedIn />);
  expect(page).toContain('<h1 class="home-title">See where your money goes.</h1>');
  expect(page.match(/class="bucket-preview"/g)).toHaveLength(homeToolIds.length);
  expect(page.match(/>Try demo</g)).toHaveLength(homeToolIds.length);
  for (const id of homeToolIds) {
    expect(page).toContain(`class="action primary" href="/app/${id}"`);
    expect(page).toContain(`href="/demo/${id}"`);
    expect(page).toContain(`href="/${id}"`);
  }
  expect(page).not.toContain("Connect to YNAB");
  expect(page).toContain('class="inline-clear">Clear saved data');
  expect(page).toContain("Disconnect and clear data");
});

test("CSP masks amounts in labels, chart text, monthly breakdown and adjustments", () => {
  const plan = demoPlan();
  plan.categories[0].name = "Rent €1450";
  const overrides = emptyOverrides();
  overrides.adjustments.fixed = 1234567;
  const render = (hidden: boolean) => renderToStaticMarkup(<Dashboard
    plan={plan} demo markers={parseConfig(null).markers} months={plan.months.slice(-12)}
    monthIds={plan.monthIds} range={{ id: "last_12" }} rangeReady
    rangeMessage={null} rateLimited={false} error={null} overrides={overrides}
    hideAmounts={hidden} onHideAmounts={() => {}} onOverrides={() => {}} onRange={() => {}}
  />);
  expect(render(false)).toContain('value="1234.567"');
  const masked = render(true);
  expect(masked).not.toMatch(/€|1234\.567|type="number"/);
  expect(masked).toContain("Manual adjustment");
  expect(masked).toContain("Monthly spending by bucket");
  expect(masked).toContain("Metric for Rent");
  expect(masked).toContain('aria-pressed="true">12 months');
  expect(masked).toContain("%");
});

test("the homepage has a standalone heading and one connection button per tool", () => {
  const config = parseConfig({ ynabClientId: "test-client" });
  const page = renderToStaticMarkup(<ConnectPage {...pageProps} config={config} />);
  expect(page).toContain('<h1 class="home-title">See where your money goes.</h1><div class="tool-grid">');
  expect(page.match(/>Connect to YNAB<\/button>/g)).toHaveLength(homeToolIds.length);
  for (const id of homeToolIds) {
    expect(page).toContain(`aria-label="Connect to YNAB for ${tools[id].name}"`);
    expect(page).toContain(`href="/demo/${id}"`);
    expect(page).toContain(`href="/${id}"`);
  }
});

test("the upcoming tools tile appears last on the homepage in either connection state", () => {
  for (const signedIn of [false, true]) {
    const page = renderToStaticMarkup(<ConnectPage {...pageProps} signedIn={signedIn} />);
    expect(page).not.toContain("Example plan");
    expect(page).toContain("<h2>More tools are coming</h2></article></div>");
    expect(page).not.toContain("income-breakdown");
    for (const id of homeToolIds) expect(page.indexOf("More tools are coming")).toBeGreaterThan(page.indexOf(`href="/demo/${id}"`));
  }
});

test("the guides explain shared access and leave authorization to YNAB", () => {
  const config = parseConfig({ ynabClientId: "test-client" });
  for (const landing of toolIds) {
    const page = renderToStaticMarkup(<ConnectPage {...pageProps} config={config} landing={landing} />);
    expect(page).toContain(">Connect to YNAB</button>");
    expect(page).toContain('Shared read-only access · <a href="/privacy">Privacy</a>');
    expect(page).not.toContain("Agree and connect");
    expect(page).toContain("Clear saved data");
  }
});

test("privacy links to the data disclosure on each guide", () => {
  const policy = renderToStaticMarkup(<PrivacyPage />);
  expect(policy).not.toContain("What the tools do");
  expect(policy).toContain("is never uploaded to our servers");
  for (const landing of toolIds) {
    expect(policy).toContain(`href="/${landing}#data-access"`);
    const guide = renderToStaticMarkup(<ConnectPage {...pageProps} landing={landing} />);
    expect(guide).toContain('id="data-access"');
    expect(guide).toContain("YNAB user ID");
  }
});

test("progress tracks individual months even when a later year loads first", () => {
  const ids = ["2025-11-01", "2025-12-01", "2026-01-01"];
  const view = renderToStaticMarkup(<Loader progress={{ ids, ready: new Set([ids[1], ids[2]]) }} />);
  expect(view).toContain('aria-valuenow="2"');
  expect(view).toContain('aria-valuemax="3"');
  expect(view).toContain("2 of 3 months loaded");
  expect(view).toContain("66%");
  expect(view).toMatch(/class="partial".*2025.*<span><\/span><span class="loaded"/);
  expect(view).toMatch(/class="complete".*2026.*1 of 1 month loaded/);
  const checking = renderToStaticMarkup(<Loader />);
  expect(checking).toContain("Checking your plan");
  expect(checking).not.toContain("aria-valuenow");
});

test("demo navigation shares the dashboard header without connection controls", () => {
  const page = renderToStaticMarkup(<DemoPage />);
  const header = page.slice(page.indexOf("<header"), page.indexOf("</header>"));
  expect(header).toContain('class="tool-nav"');
  expect(header).toContain('href="/demo/csp" aria-current="page"');
  expect(header).toContain('href="/demo/sankey-yoy"');
  expect(header).toContain("Reset demo");
  expect(header).not.toContain("Disconnect");
});

test("the Sankey preview compares three full years without a year selector", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2027-01-03T00:00:00Z"));
    const preview = renderToStaticMarkup(<FlowPreview />);
    expect(preview).not.toContain("<button");
    expect(preview).not.toContain("<dl");
    expect(preview.match(/class="flow-year"/g)).toHaveLength(3);
    for (const year of [2024, 2025, 2026]) expect(preview).toContain(`>${year}</span>`);
    expect(preview.match(/class="flow-node"/g)).toHaveLength(9);
    expect(preview.match(/<path /g)).toHaveLength(6);
    expect(preview.match(/<strong>€/g)).toHaveLength(12);
  } finally { vi.useRealTimers(); }
});

test("session expiry gives a dismissible status and keeps the existing connection buttons", () => {
  const config = parseConfig({ ynabClientId: "test-client" });
  const page = renderToStaticMarkup(<ConnectPage {...pageProps} config={config} dismissExpiry={() => {}} />);
  expect(page).toContain('role="status"><strong>Your session expired.</strong>');
  expect(page).toContain('aria-label="Dismiss session notice"');
  expect(page).not.toContain('role="alert"');
  expect(page.match(/>Connect to YNAB<\/button>/g)).toHaveLength(homeToolIds.length);
  const failure = renderToStaticMarkup(<ConnectPage {...pageProps} error="Unable to sign in" />);
  expect(failure).toContain('role="alert">Unable to sign in');
  expect(failure).not.toContain('session-notice');
});

test("public guides explain reporting differences and the limits of saved data", () => {
  const policy = renderToStaticMarkup(<PrivacyPage />);
  expect(policy).toContain("reuse that check for 15 minutes");
  expect(policy).toContain("Individual months may be older");
  expect(policy).toContain("sign-out time");
  expect(policy).toContain("manual adjustment amounts");
  const guide = (landing: "sankey-yoy" | "csp") =>
    renderToStaticMarkup(<ConnectPage {...pageProps} landing={landing} />);
  expect(guide("csp")).toContain("Include ignored in totals");
  expect(guide("csp")).toContain("minimum of zero");
  expect(guide("sankey-yoy")).toContain("percentage points");
  expect(guide("sankey-yoy")).toContain("flags partial years");
});

test("missing pages link to all tool guides without showing connection actions", () => {
  const page = renderToStaticMarkup(<NotFoundPage />);
  expect(page).toContain("Page not found");
  expect(page).not.toContain("Connect to YNAB");
  for (const id of toolIds) expect(page).toContain(`href="/${id}"`);
});
