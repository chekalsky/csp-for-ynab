import type { DateRange, DateRangeId, PlanOverrides } from "./types";
import { RANGE_PRESETS } from "./range";

const PREFIX = "tools-for-ynab.csp.";
const OVERRIDES_PREFIX = PREFIX + "overrides.";
const RANGE = PREFIX + "range.";
const RANGE_IDS = new Set<DateRangeId>(RANGE_PRESETS.map(p => p.id));

function readJson<T>(key: string): T | null {
  try { return JSON.parse(localStorage.getItem(key) || "null"); }
  catch { return null; }
}

function save(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; }
  catch { return false; }
}

export function emptyOverrides(): PlanOverrides {
  return {
    buckets: {},
    groups: {},
    metrics: {},
    bucketMetrics: {},
    adjustments: {},
  };
}

function asOverrides(rec: PlanOverrides | null): PlanOverrides {
  if (!rec) return emptyOverrides();
  return {
    buckets: rec.buckets ?? {},
    groups: rec.groups ?? {},
    metrics: rec.metrics ?? {},
    bucketMetrics: rec.bucketMetrics ?? {},
    adjustments: rec.adjustments ?? {},
  };
}

export function getPlanOverrides(planId: string): PlanOverrides {
  return asOverrides(readJson<PlanOverrides>(OVERRIDES_PREFIX + planId));
}

export function setPlanOverrides(planId: string, overrides: PlanOverrides) {
  return save(OVERRIDES_PREFIX + planId, overrides);
}

function asDateRange(rec: DateRange | null): DateRange {
  if (!rec) return { id: "last_12" };
  const currentYear = new Date().getUTCFullYear();
  const id = (rec as { id?: string }).id;
  if (id === "last_year") {
    return { id: "year", year: currentYear - 1 };
  }
  if (!RANGE_IDS.has(rec.id)) return { id: "last_12" };
  if (rec.id === "year") {
    const year = typeof rec.year === "number" ? rec.year : Number(rec.year);
    if (!Number.isInteger(year) || year < 1970) return { id: "last_12" };
    return { id: "year", year: year >= currentYear ? currentYear - 1 : year };
  }
  if (rec.id !== "custom") return { id: rec.id };
  return {
    id: "custom",
    from: typeof rec.from === "string" ? rec.from : undefined,
    to: typeof rec.to === "string" ? rec.to : undefined,
  };
}

export function getDateRange(owner: string): DateRange {
  return asDateRange(readJson<DateRange>(RANGE + owner));
}

export function setDateRange(owner: string, range: DateRange) {
  return save(RANGE + owner, asDateRange(range));
}


export function preferences(owner?: string) {
  const key = (name: string) => PREFIX + owner + "." + name;
  return {
    read: (name: string, fallback = false) => owner ? readJson<boolean>(key(name)) ?? fallback : fallback,
    month: () => owner ? readJson<string>(key("month")) : null,
    setMonth: (month: string) => !owner || save(key("month"), month),
    write: (name: string, value: boolean) => !owner || save(key(name), value),
  };
}
