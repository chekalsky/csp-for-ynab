import { FALLBACK_CURRENCY } from "./format";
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

export type ApiKind = "plans" | "budgets";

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

export async function listPlans(
  request: RequestData,
): Promise<{ kind: ApiKind; plans: PlanSummary[]; defaultPlan: PlanSummary | null }> {
  const parseList = (
    key: "plans" | "budgets",
    body: unknown,
  ): { plans: PlanSummary[]; defaultPlan: PlanSummary | null } => {
    const data = asRecord(body);
    const plans = asArray(data?.[key])
      .map(parsePlanSummary)
      .filter((p): p is PlanSummary => p !== null);
    const defaultPlan =
      parsePlanSummary(data?.default_plan) ?? parsePlanSummary(data?.default_budget);
    if (defaultPlan && !plans.some((p) => p.id === defaultPlan.id)) {
      return { plans: [defaultPlan, ...plans], defaultPlan };
    }
    return { plans, defaultPlan };
  };

  try {
    const body = await request("/plans");
    const listed = parseList("plans", body);
    if (listed.plans.length > 0) return { kind: "plans", ...listed };
  } catch (err) {
    if (!(err instanceof ApiError) || (err.status !== 404 && err.status !== 400)) {
      throw err;
    }
  }
  const body = await request("/budgets");
  return { kind: "budgets", ...parseList("budgets", body) };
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
  request: RequestData, kind: ApiKind, plan: CachedPlan, id: string, markers: Marker[] = [],
): Promise<CachedMonth> {
  const data = await request(`/${kind}/${encodeURIComponent(plan.planId)}/months/${id}`);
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
  kind: ApiKind,
  summary: PlanSummary,
  markers: Marker[],
): Promise<CachedPlan> {
  const prefix = "/" + kind + "/" + encodeURIComponent(summary.id);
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

  return {
    planId: summary.id, planName: summary.name, currency, fetchedAt: Date.now(),
    categories, months: [], monthIds: [...new Set(monthIds.filter(id => /^\d{4}-\d{2}-01$/.test(id)))],
  };
}
