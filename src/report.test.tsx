import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Dashboard } from "./Dashboard";
import { parseConfig } from "./config";
import { demoPlan } from "./demo";
import { formatPct, updateDetail } from "./format";
import { reportCategories, resolveCategory } from "./mapping";
import { annualItems, chartSeries } from "./sankey/comparison";
import { spending } from "./sankey/plan";
import { emptyOverrides, savePlanNames } from "./storage";
import { PlanNamesProvider } from "./PlanNames";
import { displayRecords } from "./sankey/data";
import type { CachedPlan } from "./types";

const now = new Date("2026-12-20T12:00Z");
function fixture() {
  const plan = demoPlan(now);
  plan.months = plan.months.slice(-12);
  plan.monthIds = plan.monthIds.slice(-12);
  const home = { ...plan.categories[0], id: "rent", groupName: "Home", groupId: "a", marker: "fixed" as const };
  const refund = { ...home, id: "refund", name: "Returns", groupId: "b", marker: "guilt_free" as const };
  plan.categories = [home, refund];
  for (const month of plan.months) month.amounts = {
    rent: { budgeted: 100000, activity: -100000 },
    refund: { budgeted: 0, activity: 20000 },
  };
  return plan;
}

function render(plan: CachedPlan, hidden = false, owner?: string) {
  return renderToStaticMarkup(<PlanNamesProvider owner={owner}><Dashboard
    plan={plan} markers={parseConfig(null).markers} months={plan.months}
    monthIds={plan.monthIds} range={{ id: "last_12" }} rangeReady
    rangeMessage={null} rateLimited={false} error={null} overrides={emptyOverrides()}
    hideAmounts={hidden} onHideAmounts={() => {}} onOverrides={() => {}} onRange={() => {}}
  /></PlanNamesProvider>);
}

test("CSP uses signed net amounts, consistent shares and no false 100% donut", () => {
  const plan = fixture();
  const html = render(plan);
  expect(html).toContain('class="signed-mix"');
  expect(html).toContain("€960.00");
  expect(html).toContain("125%");
  expect(html).toContain("-25%");
  expect(html).not.toContain('class="chart pie"');
  expect(html).not.toContain("NaN");
  expect(render(plan, true)).not.toContain("€");
  expect(formatPct(5, -1)).toBe("—");
  expect(html).toContain("Include ignored in totals");
  expect(html).toContain("Exclude investments");
  expect(html).toContain(updateDetail);
});

test("refund-only categories stay in chart and export series, same-name groups stay separate", () => {
  const { records, years } = spending(fixture(), now);
  const items = annualItems(records.map((row, id) => ({ ...row, id })), years, new Set([0, 1]), "groups");
  expect(items.map(i => i.key)).toEqual(["a", "b"]);
  expect(items.map(i => i.name)).toEqual(["Home", "Home (2)"]);
  const series = chartSeries(items, years, years);
  expect(series.active.map(item => item.values[0])).toEqual([1200000, -240000]);
  expect(series.totals).toEqual([960000]);
});

test("historical rows are mappable in CSP and bookkeeping stays out of both tools", () => {
  const plan = fixture();
  const old = { ...plan.categories[0], groupId: "gone", groupName: "Housing", id: "old", name: "Old rent", marker: null };
  const payment = { ...old, id: "payment", groupId: "cards", groupName: "Credit Card Payments", name: "Old payment" };
  for (const month of plan.months) {
    month.historical = [old, payment];
    month.amounts.old = { activity: -5000, budgeted: 0 };
    month.amounts.payment = { activity: -8000, budgeted: 0 };
  }
  expect(reportCategories(plan.categories, plan.months).map(c => c.id)).toEqual(["rent", "refund", "old"]);
  const html = render(plan);
  expect(html).toContain("Bucket for Old rent");
  expect(html).not.toContain("Old payment");
  expect(html).not.toContain("Metric for Old rent");
  expect(html).toContain("Map first");
  const { records } = spending(plan, now);
  expect(records.map(r => r.id)).toEqual(["rent", "refund", "old"]);
  expect(records[2].values[2026][0]).toBe(5000);
});

test("hidden filters win over individual mappings without erasing the choice", () => {
  const hidden = { ...fixture().categories[0], hidden: true };
  const overrides = emptyOverrides();
  overrides.buckets.rent = "savings";
  expect(resolveCategory(hidden, [], overrides, true).bucket).toBe("ignore");
  expect(resolveCategory(hidden, [], overrides, false).bucket).toBe("savings");
});

test("a refund-only month has no percentage shares and still shows its net amount", () => {
  const plan = fixture();
  for (const month of plan.months) month.amounts.rent.activity = 0;
  const html = render(plan);
  expect(html).toContain("Shares are unavailable");
  expect(html).toContain("-€240.00");
  expect(html).not.toMatch(/NaN|Infinity|100% · Spent/);
});

test("shared labels stay in one plan and never change marker mapping or hide spending", () => {
  const plan = fixture();
  const names = { "group:a": "Credit Card Payments", "category:rent": "Inflow: Ready to Assign",
    "group:b": "Credit Card Payments", "category:refund": "Rebate €500" };
  savePlanNames("one", names);
  const csp = render(plan, false, "one");
  expect(csp).toContain("Rename category group Credit Card Payments");
  expect(csp).toContain("Bucket for Inflow: Ready to Assign");
  expect(csp).toContain("Metric for Rebate €500");
  expect(csp).toContain("€960.00");
  expect(render(plan, true, "one")).not.toContain("€");
  expect(render(plan, false, "two")).not.toContain("Rebate");
  const { records } = spending(plan, now);
  const renamed = displayRecords(records, names);
  expect(renamed.map(r => r.group)).toEqual(["Credit Card Payments", "Credit Card Payments (2)"]);
  expect(renamed.map(r => r.name)).toEqual(["Inflow: Ready to Assign", "Rebate €500"]);
  expect(renamed.map(r => r.values)).toEqual(records.map(r => r.values));
  expect(displayRecords(records, { "group:a": "Housing" }).map(r => r.group)).toEqual(["Housing", "Home"]);
});
