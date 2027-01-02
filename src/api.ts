import { FALLBACK_CURRENCY } from "./format";
import { fingerprint } from "./session-cache";
import { ApiError } from "./requests";
import { firstMarkerHit } from "./mapping";
import type { Marker } from "./types";
import type {
  CachedCategory,
  CachedMonth,
  CachedPlan,
  CurrencyFormat,
  MonthAmounts,
  PlanSummary,
} from "./types";

export type RequestData = (path: string) => Promise<unknown>;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function parseCurrency(raw: unknown): CurrencyFormat | null {
  const rec = asRecord(raw);
  if (!rec || typeof rec.iso_code !== "string") return null;
  return {
    iso_code: rec.iso_code,
    example_format: typeof rec.example_format === "string" ? rec.example_format : "",
    decimal_digits: typeof rec.decimal_digits === "number" ? rec.decimal_digits : 2,
    decimal_separator:
      typeof rec.decimal_separator === "string" ? rec.decimal_separator : ".",
    symbol_first: Boolean(rec.symbol_first),
    group_separator: typeof rec.group_separator === "string" ? rec.group_separator : ",",
    currency_symbol: typeof rec.currency_symbol === "string" ? rec.currency_symbol : "",
    display_symbol: rec.display_symbol !== false,
  };
}

function parsePlanSummary(raw: unknown): PlanSummary | null {
  const rec = asRecord(raw);
  if (!rec || typeof rec.id !== "string" || typeof rec.name !== "string") return null;
  return {
    id: rec.id,
    name: rec.name,
    last_modified_on: typeof rec.last_modified_on === "string" ? rec.last_modified_on : undefined,
    first_month: typeof rec.first_month === "string" ? rec.first_month : undefined,
    last_month: typeof rec.last_month === "string" ? rec.last_month : undefined,
    currency_format: parseCurrency(rec.currency_format),
  };
}

export async function listPlans(request: RequestData) {
  const data = asRecord(await request("/plans"));
  if (!Array.isArray(data?.plans)) throw new Error("Invalid plan list.");
  const plans = data.plans.map(parsePlanSummary).filter((p): p is PlanSummary => p !== null);
  const defaultPlan = parsePlanSummary(data.default_plan);
  if (defaultPlan && !plans.some(p => p.id === defaultPlan.id)) plans.unshift(defaultPlan);
  return { plans, defaultPlan };
}

export function pickInitialPlanId(
  plans: PlanSummary[],
  defaultPlan: PlanSummary | null,
  savedId: string | null,
  fromOauth: boolean,
): string | null {
  const defaultId = defaultPlan?.id ?? null;
  if (fromOauth && defaultId) return defaultId;
  if (savedId && plans.some((p) => p.id === savedId)) return savedId;
  if (defaultId) return defaultId;
  return plans[0]?.id ?? null;
}

function parseCategory(
  raw: unknown,
  fallbackGroup: { id: string; name: string },
  markers: Marker[],
): CachedCategory | null {
  const rec = asRecord(raw);
  if (!rec || typeof rec.id !== "string" || typeof rec.name !== "string") return null;
  if (rec.deleted === true) return null;
  const groupId =
    typeof rec.category_group_id === "string" ? rec.category_group_id : fallbackGroup.id;
  const groupName =
    typeof rec.category_group_name === "string"
      ? rec.category_group_name
      : fallbackGroup.name;
  return {
    id: rec.id,
    name: rec.name,
    groupId,
    groupName,
    note: "",
    marker: firstMarkerHit([rec.name, typeof rec.note === "string" ? rec.note : ""], markers),
    hidden: rec.hidden === true,
    internal: rec.internal === true,
    deleted: false,
  };
}

export async function fetchMonth(
  request: RequestData, plan: CachedPlan, id: string, markers: Marker[] = [],
): Promise<CachedMonth> {
  const data = await request(`/plans/${encodeURIComponent(plan.planId)}/months/${id}`);
  const month = asRecord(asRecord(data)?.month);
  if (month?.month !== id || month.deleted || !Array.isArray(month.categories))
    throw new Error("Missing monthly details. Retry to finish loading.");
  const amounts: MonthAmounts = Object.create(null);
  const known = new Set(plan.categories.map(c => c.id));
  const historical: CachedCategory[] = [];
  for (const raw of month.categories) {
    const row = asRecord(raw);
    if (row?.deleted || row?.internal) continue;
    if (!row || typeof row.id !== "string" || !Number.isSafeInteger(row.budgeted) || !Number.isSafeInteger(row.activity))
      throw new Error("Invalid monthly category amounts. Please retry.");
    amounts[row.id] = { budgeted: Number(row.budgeted), activity: Number(row.activity) };
    if (!known.has(row.id)) {
      const old = parseCategory(row, { id: "", name: "Other categories" }, markers);
      if (old) historical.push(old);
    }
  }
  return { month: id, deleted: false, amounts, historical };
}

function categoriesFromGroups(raw: unknown, markers: Marker[]): CachedCategory[] {
  const out: CachedCategory[] = [];
  for (const groupRaw of asArray(raw)) {
    const group = asRecord(groupRaw);
    if (!group || group.deleted === true) continue;
    const fallback = {
      id: typeof group.id === "string" ? group.id : "",
      name: typeof group.name === "string" ? group.name : "",
    };
    const groupHidden = group.hidden === true;
    for (const catRaw of asArray(group.categories)) {
      const cat = parseCategory(catRaw, fallback, markers);
      if (cat) out.push({ ...cat, hidden: groupHidden || cat.hidden, internal: group.internal === true || cat.internal });
    }
  }
  return out;
}

export async function loadPlan(
  request: RequestData,
  summary: PlanSummary,
  markers: Marker[],
): Promise<{ plan: CachedPlan; income: Map<string, number> }> {
  const prefix = "/plans/" + encodeURIComponent(summary.id);
  const [catBody, monthsBody, settingsBody] = await Promise.all([
    request(`${prefix}/categories`),
    request(`${prefix}/months`),
    summary.currency_format
      ? Promise.resolve(null)
      : request(`${prefix}/settings`).catch(e => { if (e instanceof ApiError && e.status === 404) return null; throw e; }),
  ]);

  const catData = asRecord(catBody);
  const categories = categoriesFromGroups(catData?.category_groups, markers);

  const monthData = asRecord(monthsBody);
  if (!Array.isArray(catData?.category_groups) || !Array.isArray(monthData?.months)) throw new Error("Invalid plan details.");
  const monthIds = asArray(monthData?.months)
    .map((row) => asRecord(row))
    .filter((row): row is Record<string, unknown> => row !== null && row.deleted !== true)
    .map((row) => (typeof row.month === "string" ? row.month.slice(0, 10) : ""))
    .filter(Boolean)
    .sort();

  const settings = asRecord(asRecord(settingsBody)?.settings);
  const currency =
    summary.currency_format ??
    parseCurrency(settings?.currency_format) ??
    FALLBACK_CURRENCY;

  const plan = {
    planId: summary.id, planName: summary.name, currency, fetchedAt: Date.now(),
    categories, months: [], monthIds: [...new Set(monthIds.filter(id => /^\d{4}-\d{2}-01$/.test(id)))],
  };
  // Keep the monthly Ready to Assign totals separate from plan metadata.
  return { plan, income: monthlyIncome(monthData) };
}

function monthlyIncome(data: unknown) {
  const income = new Map<string, number>();
  for (const raw of asArray(asRecord(data)?.months)) {
    const row = asRecord(raw);
    if (!row || row.deleted || typeof row.month !== "string") continue;
    if (Number.isSafeInteger(row.income)) income.set(row.month.slice(0, 10), Number(row.income));
  }
  return income;
}

export async function fetchIncome(request: RequestData, planId: string) {
  return monthlyIncome(await request(`/plans/${encodeURIComponent(planId)}/months`));
}

export function selectIncome(monthly: ReadonlyMap<string, number>, ids: string[]) {
  return new Map(ids.map(id => {
    const amount = monthly.get(id);
    if (amount === undefined) throw new Error("Missing monthly income from YNAB. Please retry.");
    return [id, amount];
  }));
}

// The category endpoint returns ordinary transactions and individual split
// lines. Never fetch the full register or retain the underlying transactions.
export async function fetchIncomePayees(request: RequestData, plan: CachedPlan, income: ReadonlyMap<string, number>) {
  const ids = [...income.keys()].sort();
  const category = plan.categories.find(c => c.groupName === "Internal Master Category" &&
    (c.name === "Inflow: Ready to Assign" || c.name === "Inflow: To be Budgeted"));
  if (!category || !ids.length) return undefined;
  const [year, month] = ids[ids.length - 1].split("-").map(Number);
  const end = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
  const path = `/plans/${encodeURIComponent(plan.planId)}/categories/${encodeURIComponent(category.id)}/transactions`;
  const result = asRecord(await request(`${path}?since_date=${ids[0]}&until_date=${end}`));
  if (!Array.isArray(result?.transactions)) throw new Error("Missing income transactions. Please retry.");
  const byMonth = new Map(ids.map(id => [id, [] as Record<string, unknown>[]]));
  const transactionIds = new Set<string>();
  for (const raw of result.transactions) {
    const row = asRecord(raw);
    if (!row || row.deleted || row.category_id !== category.id || typeof row.date !== "string") continue;
    const monthRows = byMonth.get(row.date.slice(0, 7) + "-01");
    if (!monthRows) continue;
    if (!Number.isSafeInteger(row.amount)) throw new Error("Invalid income transaction. Please retry.");
    if (typeof row.id === "string") transactionIds.add(row.id);
    monthRows.push(row);
  }

  const payees = new Map<string, { name: string; amount: number }>();
  const incomeReconciliation = [];
  for (const [month, transactions] of byMonth) {
    // The category feed can include the outgoing side of a transfer that
    // YNAB omits from income. Only omit the entire unpaired outbound set
    // when it reconciles this month exactly. Never pick rows by amount.
    const outgoing = transactions.filter(row => Number(row.amount) < 0 && row.transfer_account_id &&
      typeof row.transfer_transaction_id === "string" && row.transfer_transaction_id &&
      !transactionIds.has(row.transfer_transaction_id));
    const sum = (rows: typeof transactions) => rows.reduce((total, row) => total + Number(row.amount), 0);
    const gap = income.get(month)! - sum(transactions);
    const excludedTransfers = gap > 0 && gap === -sum(outgoing) ? gap : 0;
    if (gap) incomeReconciliation.push({ month, excludedTransfers, difference: gap - excludedTransfers });
    const skip = new Set(excludedTransfers ? outgoing : []);
    for (const row of transactions) {
      if (skip.has(row)) continue;
      const name = typeof row.payee_name === "string" ? row.payee_name.trim() : "";
      const key = row.payee_id ? "id:" + row.payee_id : "name:" + name;
      const previous = payees.get(key);
      payees.set(key, { name: name || previous?.name || "No payee", amount: (previous?.amount ?? 0) + Number(row.amount) });
    }
  }
  // Keep the rename key stable across years without saving a raw payee ID
  // or, for transactions without an ID, the original payee name.
  const rows = [...payees].filter(([, p]) => p.amount !== 0).sort(([, a], [, b]) => b.amount - a.amount);
  const incomePayees = await Promise.all(rows.map(async ([key, payee]) => ({
    ...payee, id: await fingerprint(JSON.stringify([plan.planId, key])),
  })));
  return { incomePayees, incomeReconciliation };
}
