import { afterEach, expect, test, vi } from "vitest";
import {
  fetchMonth,
  fetchIncome,
  selectIncome,
  fetchIncomePayees,
  listPlans,
  loadPlan,
  pickInitialPlanId,
} from "./api";
import { get, ApiError } from "./requests";
import { demoPlan } from "./demo";
import type { PlanSummary } from "./types";

const request = (path: string) => get(path, "tok", new AbortController().signal);

afterEach(() => {
  vi.unstubAllGlobals();
});

function json(status: number, body: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

const a: PlanSummary = {
  id: "a",
  name: "A",
  currency_format: null,
};
const b: PlanSummary = {
  id: "b",
  name: "B",
  currency_format: null,
};

test("pickInitialPlanId: oauth default, else saved, else default, else first", () => {
  expect(pickInitialPlanId([a, b], b, "a", true)).toBe("b");
  expect(pickInitialPlanId([a, b], b, "a", false)).toBe("a");
  expect(pickInitialPlanId([a, b], b, "missing", false)).toBe("b");
  expect(pickInitialPlanId([a, b], null, null, false)).toBe("a");
  expect(pickInitialPlanId([], null, null, false)).toBeNull();
});

test("listPlans keeps the OAuth default even if it is missing from the list", async () => {
  const listed = await listPlans(async () => ({ plans: [a], default_plan: b }));
  expect(listed.plans.map(p => p.id)).toEqual(["b", "a"]);
  expect(listed.defaultPlan?.id).toBe("b");
});

test.each([400, 404])("listPlans propagates %i without a legacy API call", async status => {
  const run = vi.fn(async () => { throw new ApiError(status); });
  await expect(listPlans(run)).rejects.toMatchObject({ status });
  expect(run.mock.calls).toEqual([["/plans"]]);
});

test("an empty plan list stays empty without a legacy API call", async () => {
  const run = vi.fn(async () => ({ plans: [] }));
  expect(await listPlans(run)).toEqual({ plans: [], defaultPlan: null });
  expect(run.mock.calls).toEqual([["/plans"]]);
});

test("fetchMonth retains assigned, activity and historical labels but strips notes", async () => {
  const month = "2026-02-01";
  const result = await fetchMonth(async () => ({ month: { month, categories: [{
    id: "c", name: "Old category", note: "secret", budgeted: 10, activity: -3,
  }] } }), demoPlan(), month, [{ bucket: "fixed", patterns: ["secret"] }]);
  expect(result.amounts.c).toEqual({ budgeted: 10, activity: -3 });
  expect(result.historical?.[0]).toMatchObject({ name: "Old category", marker: "fixed", note: "" });
  expect(JSON.stringify(result)).not.toContain("secret");
});

test("429 pauses month loading", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => json(429, {})));
  await expect(fetchMonth(request, demoPlan(), "2026-01-01")).rejects.toBeInstanceOf(ApiError);
});

const USD = {
  iso_code: "USD",
  example_format: "123,456.78",
  decimal_digits: 2,
  decimal_separator: ".",
  symbol_first: true,
  group_separator: ",",
  currency_symbol: "$",
  display_symbol: true,
};

test("listPlans keeps currency_format from the plan", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      json(200, {
        data: {
          plans: [{ id: "p1", name: "USD Plan", currency_format: USD }],
        },
      }),
    ),
  );
  const listed = await listPlans(request);
  expect(listed.plans[0].currency_format).toEqual(USD);
});

test("loadPlan uses the plan's currency and skips settings", async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/categories")) {
      return json(200, { data: { category_groups: [] } });
    }
    if (url.endsWith("/months")) {
      return json(200, { data: { months: [] } });
    }
    throw new Error(url);
  });
  vi.stubGlobal("fetch", fetch);
  const loaded = await loadPlan(request, {
    id: "p1",
    name: "USD Plan",
    currency_format: USD,
  }, []);
  expect(loaded.plan.currency.iso_code).toBe("USD");
  expect(loaded.plan.currency.currency_symbol).toBe("$");
  expect(fetch.mock.calls.some((c) => String(c[0]).includes("/settings"))).toBe(
    false,
  );
});

test("loadPlan falls back to settings, then EUR", async () => {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/categories")) {
      return json(200, { data: { category_groups: [] } });
    }
    if (url.endsWith("/months")) {
      return json(200, { data: { months: [] } });
    }
    if (url.endsWith("/settings")) {
      return json(404, { error: { detail: "gone" } });
    }
    throw new Error(url);
  });
  vi.stubGlobal("fetch", fetch);
  const usdSettings = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/categories")) {
      return json(200, { data: { category_groups: [] } });
    }
    if (url.endsWith("/months")) {
      return json(200, { data: { months: [] } });
    }
    if (url.endsWith("/settings")) {
      return json(200, { data: { settings: { currency_format: USD } } });
    }
    throw new Error(url);
  });
  vi.stubGlobal("fetch", usdSettings);
  const fromSettings = await loadPlan(request, {
    id: "p1",
    name: "USD Plan",
    currency_format: null,
  }, []);
  expect(fromSettings.plan.currency.iso_code).toBe("USD");
  vi.stubGlobal("fetch", fetch);
  const fallback = await loadPlan(request, {
    id: "p1",
    name: "No currency",
    currency_format: null,
  }, []);
  expect(fallback.plan.currency.iso_code).toBe("EUR");
});

test("income summaries preserve zero and negative inflows and reject missing data", async () => {
  const ids = ["2026-02-01", "2026-03-01"];
  const request = async () => ({ months: [
    { month: ids[0], income: 0 }, { month: ids[1], income: -100 },
    { month: "2026-04-01", income: 800, deleted: true },
  ] });
  const monthly = await fetchIncome(request, "a");
  expect([...selectIncome(monthly, ids).values()]).toEqual([0, -100]);
  expect(() => selectIncome(monthly, [...ids, "2026-04-01"])).toThrow("Missing monthly income");
});

test("income requests only Ready to Assign, sums split lines and keeps no register data", async () => {
  const plan = demoPlan();
  plan.categories.push({ ...plan.categories[0], id: "inflow", groupName: "Internal Master Category",
    name: "Inflow: Ready to Assign", internal: true });
  const row = { date: "2024-02-28", category_id: "inflow", payee_id: "a", payee_name: "Acme", amount: 150,
    memo: "sensitive", account_name: "bank" };
  const request = vi.fn(async () => ({ transactions: [
    row, { ...row, type: "subtransaction", amount: 30 }, { ...row, amount: -5 },
    { ...row, payee_id: "b", payee_name: "Other" }, { ...row, payee_name: null, payee_id: null, amount: 50 },
    { ...row, category_id: "rent" }, { ...row, date: "2024-03-01" }, { ...row, deleted: true },
  ] }));
  expect((await fetchIncomePayees(request, plan, new Map([["2024-02-01", 375]])))?.incomePayees).toEqual([
    { id: expect.any(String), name: "Acme", amount: 175 },
    { id: expect.any(String), name: "Other", amount: 150 },
    { id: expect.any(String), name: "No payee", amount: 50 },
  ]);
  expect(request).toHaveBeenCalledWith("/plans/demo/categories/inflow/transactions?since_date=2024-02-01&until_date=2024-02-29");
  expect(await fetchIncomePayees(request, demoPlan(), new Map([["2024-02-01", 375]]))).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(1);
});

test("payee keys follow IDs across years and distinguish identical names without storing raw labels", async () => {
  const plan = demoPlan();
  plan.categories.push({ ...plan.categories[0], id: "inflow", groupName: "Internal Master Category",
    name: "Inflow: Ready to Assign", internal: true });
  const load = (year: number, name: string) => {
    const date = year + "-01-01";
    const row = { date, category_id: "inflow", payee_name: "Employer", amount: 10 };
    return fetchIncomePayees(async () => ({ transactions: [
      { ...row, payee_id: "first", payee_name: name, amount: 30 },
      { ...row, payee_id: "second", amount: 20 }, row,
    ] }), plan, new Map([[date, 60]]));
  };
  const keys = (await load(2025, "Employer"))!.incomePayees.map(p => p.id);
  expect(new Set(keys).size).toBe(3);
  for (const key of keys) expect(key).toMatch(/^[a-f0-9]{64}$/);
  expect((await load(2026, "New name"))!.incomePayees.map(p => p.id)).toEqual(keys);
});

const deposit = { date: "2025-02-05", category_id: "rta", payee_name: "Studio", amount: 3500000 };
const transfer = { ...deposit, payee_name: "Transfer out", amount: -700000,
  transfer_account_id: "target", transfer_transaction_id: "other-side" };

async function reconcile(rows: typeof deposit[], february: number, march?: number) {
  const plan = demoPlan();
  plan.categories.push({ ...plan.categories[0], id: "rta", groupName: "Internal Master Category",
    name: "Inflow: Ready to Assign", internal: true });
  const monthly = new Map<string, number>();
  if (march !== undefined) monthly.set("2025-03-01", march);
  monthly.set("2025-02-01", february);
  return (await fetchIncomePayees(async () => ({ transactions: rows }), plan, monthly))!;
}

test("only remove unmatched transfer outflows when they fully reconcile that month", async () => {
  const incoming = { ...transfer, payee_name: "Incoming", amount: 25000, transfer_transaction_id: "source" };
  const reversal = { ...deposit, amount: -40000 };
  const result = await reconcile([deposit, transfer, incoming, reversal], 3485000);
  expect(result.incomePayees).toEqual([
    { id: expect.any(String), name: "Studio", amount: 3460000 },
    { id: expect.any(String), name: "Incoming", amount: 25000 },
  ]);
  expect(result.incomeReconciliation).toEqual([{ month: "2025-02-01", excludedTransfers: 700000, difference: 0 }]);
});

test("do not guess from a matching amount or a discrepancy in another month", async () => {
  const match = await reconcile([deposit, transfer], 2800000, 700000);
  expect(match.incomePayees.at(-1)?.amount).toBe(-700000);
  expect(match.incomeReconciliation).toEqual([{ month: "2025-03-01", excludedTransfers: 0, difference: 700000 }]);
  const extra = { ...transfer, amount: -200000, transfer_transaction_id: "another" };
  const partial = await reconcile([deposit, transfer, extra], 3300000);
  expect(partial.incomePayees.at(-1)?.amount).toBe(-900000);
  expect(partial.incomeReconciliation[0].difference).toBe(700000);
  const ordinary = await reconcile([deposit, { ...deposit, amount: -700000 }], 3500000);
  expect(ordinary.incomePayees[0].amount).toBe(2800000);
  expect(ordinary.incomeReconciliation[0].excludedTransfers).toBe(0);
});

test("keep both sides when the linked transfer is present in the income feed", async () => {
  const linked = { ...deposit, id: "other-side", amount: 700000 };
  const result = await reconcile([deposit, transfer, linked], 4200000);
  expect(result.incomePayees.at(-1)?.amount).toBe(-700000);
  expect(result.incomeReconciliation[0]).toMatchObject({ excludedTransfers: 0, difference: 700000 });
});
