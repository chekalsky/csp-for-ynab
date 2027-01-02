import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { FALLBACK_CURRENCY } from "../format";
import { demoPlan } from "../demo";
import Income from "./Income";
import { PlanNamesProvider } from "../PlanNames";
import { savePlanNames } from "../storage";
import { annualCategories, breakdown, parseAmount, restoreAdjustments, restoreIncomeView, type Entry } from "./model";

const now = new Date("2027-01-03T00:00Z");
const base = demoPlan(now);
const rent = { ...base.categories[0], amount: 1400000 };
const none = { entries: [], excluded: [] };

test("open the last complete calendar year, allow partial years and drop stale selections", () => {
  const ids = [...base.monthIds, "2027-02-01"];
  expect(restoreIncomeView(ids, null, now).year).toBe(2026);
  expect(restoreIncomeView(ids, { year: 2027 }, now).year).toBe(2027);
  expect(restoreIncomeView(ids.slice(-2), { year: 2025, hidden: true }, now)).toEqual({
    year: 2027, hidden: true, groupsOnly: true, showPayees: true,
  });
  expect(restoreAdjustments({ excluded: [rent.id, "old"], entries: [
    { kind: "income", name: " ", amount: 33 }, { kind: "expense", name: "Tax", amount: -1 },
  ] }, new Set([rent.id]))).toEqual({ entries: [], excluded: [rent.id] });
});

test("annual activity nets refunds before separating positive categories and skips bookkeeping", () => {
  const old = { ...rent, id: "old", name: "Return", hidden: true };
  const cc = { ...rent, id: "cc", groupId: "payments", groupName: "Credit Card Payments" };
  const month = (month: string, activity: number) => ({
    month, income: 1000, deleted: false, historical: [old], amounts: {
      [rent.id]: { activity, budgeted: 4000 }, old: { activity: 100, budgeted: 0 },
      cc: { activity: -600, budgeted: 0 },
    },
  });
  const result = annualCategories({ ...base, categories: [rent, cc],
    months: [month("2025-12-01", -2), month("2026-02-01", -800), month("2026-03-01", 100)] }, 2026);
  expect(result.categories.map(c => c.amount)).toEqual([700, -200]);
  const report = breakdown(2000, result.categories, none);
  expect(report).toMatchObject({ expenses: 500, net: 1500, total: 2200 });
  expect(report.sources[1]).toMatchObject({ name: "Return refund", amount: 200 });
  expect(report.uses.reduce((sum, r) => sum + r.amount, 0)).toBe(report.total);
  expect(breakdown(2000, result.categories, { entries: [], excluded: ["old"] }).net).toBe(1300);
});

test("income, expenses and paired payroll deductions balance without merging duplicate group names", () => {
  const other = { ...rent, id: "other", groupId: "other", amount: 100000 };
  const entries: Entry[] = [
    { kind: "deduction", name: "Income tax", amount: 600000 },
    { kind: "income", name: "Bonus", amount: 500000 },
    { kind: "expense", name: "Car", amount: 300000 },
  ];
  const result = breakdown(2000000, [rent, other], { ...none, entries });
  expect(result).toMatchObject({ income: 3100000, expenses: 2400000, net: 700000, total: 3100000 });
  expect(result.uses.filter(u => u.name === rent.groupName)).toHaveLength(2);
  expect(result.uses.at(-1)?.name).toBe("Net gain");
  expect(result.uses.reduce((sum, u) => sum + u.amount, 0)).toBe(result.total);
  expect(breakdown(2000000, [rent, other], { excluded: [rent.id], entries }).net).toBe(2100000);
});

test.each([0, -25000, 100000])("loss balances when YNAB income is %i", ynab => {
  const result = breakdown(ynab, [rent], none);
  expect(result.net).toBe(ynab - rent.amount);
  expect(result.sources.at(-1)).toMatchObject({ name: "Net loss", amount: -result.net });
  expect(result.uses.reduce((sum, u) => sum + u.amount, 0)).toBe(result.total);
});

test("custom annual amounts convert to integer milliunits without rounding", () => {
  expect(parseAmount(" 12,03 ", FALLBACK_CURRENCY)).toBe(12030);
  expect(parseAmount("100.001", base.currency)).toBe(100001);
  expect(parseAmount("12,000", base.currency)).toBe(12000000);
  expect(parseAmount("12.000,25", FALLBACK_CURRENCY)).toBe(12000250);
  expect(parseAmount("1,200.20", base.currency)).toBe(1200200);
  for (const bad of ["0", "-1", "123.9876", "NaN", "1e2", "1,20.20", "9007199254740992"]) {
    expect(parseAmount(bad, base.currency)).toBeNull();
  }
});

test("percentage mode masks chart, filters, table and custom labels even without positive income", () => {
  const plan = { ...base, months: base.months.map(m => ({ ...m, income: 0 })),
    categories: [{ ...rent, name: "Rent €1450" }, ...base.categories.slice(1)] };
  const markup = renderToStaticMarkup(<Income plan={plan} onView={() => {}}
    demoChanges={new Map([[2026, { excluded: [], entries: [{ kind: "expense", name: "Taxes €1234", amount: 1234000 }] }]])}
    view={{ year: 2026, groupsOnly: false, hidden: true, showPayees: true }} />);
  expect(markup).toContain("Net loss");
  expect(markup).toContain("Shares are unavailable");
  expect(markup).not.toMatch(/€|NaN|Infinity|1234000/);
});

test("groups are the default, with a saved category view still respected", () => {
  expect(restoreIncomeView(base.monthIds)).toMatchObject({ groupsOnly: true, showPayees: true });
  expect(restoreIncomeView(base.monthIds, { showPayees: false }).showPayees).toBe(false);
  expect(restoreIncomeView(base.monthIds, { groupsOnly: false }).groupsOnly).toBe(false);
});

test("income by payee reconciles to the monthly totals and preserves negative payees", () => {
  const result = breakdown(900000, [rent], none, [
    { name: "Acme", amount: 700000 }, { name: "North", amount: 300000 }, { name: "Fee", amount: -50000 },
  ]);
  expect(result.sources.map(s => s.name)).toEqual(["Acme", "North", "Net loss"]);
  expect(result.uses.map(u => u.amount)).toEqual([1400000, 50000, 50000]);
  expect(result).toMatchObject({ difference: -50000, income: 900000, net: -500000 });
  expect(result.uses.reduce((sum, u) => sum + u.amount, 0)).toBe(result.total);
});

test("payee aliases replace names in the sidebar, chart and table, including reversals", () => {
  const plan = { ...base, incomePayees: [
    { id: "a", name: "Original", amount: 2000000 },
    { id: "b", name: "Original", amount: -100000 },
  ] };
  savePlanNames("test", { "payee:a": "Salary €123", "payee:b": "Bonus" });
  const render = (showPayees: boolean) => renderToStaticMarkup(<PlanNamesProvider owner="test">
    <Income plan={plan} onView={() => {}}
      view={{ year: 2026, groupsOnly: true, hidden: true, showPayees }} />
  </PlanNamesProvider>);
  const markup = render(true);
  expect(markup).toContain("Rename payee Salary");
  expect(markup).toContain("Bonus (reversal)");
  expect(markup).toContain("<td>Salary</td>");
  expect(markup).toContain("<td>Bonus</td>");
  expect(markup).not.toMatch(/Original|€/);
  expect(render(false)).not.toMatch(/Rename payee|Salary|Bonus|Original/);
});
