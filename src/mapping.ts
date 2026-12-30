import {
  CHART_BUCKETS,
  DEFAULT_METRIC,
  SHOWN_BUCKETS,
  type BucketId,
  type CachedCategory,
  type CachedMonth,
  type ChartBucket,
  type Marker,
  type Metric,
  type PlanOverrides,
  type ShownBucket,
} from "./types";

const INTERNAL_GROUPS = new Set(["Internal Master Category", "Credit Card Payments"]);

export function bookkeeping(name: string, group: string) {
  return INTERNAL_GROUPS.has(group) || name === "Inflow: Ready to Assign";
}

// Use current names and flags where possible. Older, non-deleted categories
// still need a mapping when they occur only in monthly history.
export function reportCategories(categories: CachedCategory[], months: CachedMonth[]) {
  const known = new Map(categories.map(c => [c.id, c]));
  const groups = new Map(categories.filter(c => c.groupId).map(c => [c.groupId, c.groupName]));
  for (const month of months) {
    for (const old of month.historical ?? []) {
      if (known.has(old.id) || bookkeeping(old.name, old.groupName)) continue;
      known.set(old.id, { ...old, groupName: groups.get(old.groupId) ?? old.groupName });
    }
  }
  return [...known.values()].filter(c => !c.deleted && !c.internal && !bookkeeping(c.name, c.groupName));
}

function haystack(value: string): string {
  return value.toLocaleLowerCase();
}

function matchesPattern(text: string, pattern: string): boolean {
  if (!pattern) return false;
  return haystack(text).includes(haystack(pattern));
}

export function firstMarkerHit(texts: string[], markers: Marker[]): Marker["bucket"] | null {
  for (const marker of markers) {
    for (const pattern of marker.patterns) {
      if (texts.some((t) => matchesPattern(t, pattern))) return marker.bucket;
    }
  }
  return null;
}

function markerBucket(
  cat: CachedCategory,
  markers: Marker[],
  ignoreHidden: boolean,
): BucketId {
  if (cat.deleted) return "ignore";
  if (cat.internal) return "ignore";
  if (ignoreHidden && cat.hidden) return "ignore";
  if (bookkeeping(cat.name, cat.groupName)) return "ignore";

  const fromCategory = cat.marker ?? firstMarkerHit([cat.name, cat.note], markers);
  if (fromCategory) return fromCategory;
  const fromGroup = firstMarkerHit([cat.groupName], markers);
  if (fromGroup) return fromGroup;
  return "unmapped";
}

export type ResolvedCategory = CachedCategory & {
  bucket: BucketId;
  inferred: BucketId;
  inherited: BucketId;
  metric: Metric;
  source: "override" | "group" | "hidden" | "marker" | "unmapped";
};

export function resolveCategory(
  cat: CachedCategory,
  markers: Marker[],
  overrides: PlanOverrides,
  ignoreHidden = true,
): ResolvedCategory {
  const inferred = markerBucket(cat, markers, ignoreHidden);
  const locked = cat.deleted || cat.internal || bookkeeping(cat.name, cat.groupName) || (ignoreHidden && cat.hidden);
  const groupOverride = locked ? undefined : overrides.groups[cat.groupId || cat.groupName];
  const inherited = groupOverride ?? inferred;
  const catOverride = locked ? undefined : overrides.buckets[cat.id];
  const bucket = catOverride ?? inherited;
  const source = catOverride
    ? "override"
    : groupOverride
      ? "group"
      : inferred === "ignore" && (cat.hidden || cat.internal || INTERNAL_GROUPS.has(cat.groupName))
        ? "hidden"
        : inferred === "unmapped"
          ? "unmapped"
          : "marker";
  return {
    ...cat,
    bucket,
    inferred,
    inherited,
    metric: metricFor(cat.id, bucket, overrides),
    source,
  };
}

export function metricFor(
  categoryId: string,
  bucket: BucketId,
  overrides: PlanOverrides,
): Metric {
  const perCat = overrides.metrics[categoryId];
  if (perCat) return perCat;
  if (isChartBucket(bucket)) {
    return overrides.bucketMetrics[bucket] ?? DEFAULT_METRIC[bucket];
  }
  return "assigned";
}

export function isChartBucket(bucket: BucketId): bucket is ChartBucket {
  return CHART_BUCKETS.includes(bucket as ChartBucket);
}

export function isShownBucket(bucket: BucketId): bucket is ShownBucket {
  return SHOWN_BUCKETS.includes(bucket as ShownBucket);
}
