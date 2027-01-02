export type BucketId =
  | "fixed"
  | "investments"
  | "savings"
  | "guilt_free"
  | "ignore"
  | "unmapped";

export type ChartBucket = "fixed" | "investments" | "savings" | "guilt_free";

export type ShownBucket = ChartBucket | "unmapped" | "ignore";

export type Metric = "assigned" | "spent";

export type Marker = {
  bucket: Exclude<BucketId, "unmapped">;
  patterns: string[];
};

export type AppConfig = {
  ynabClientId: string;
  redirectUri: string;
  markers: Marker[];
};

export type CurrencyFormat = {
  iso_code: string;
  example_format: string;
  decimal_digits: number;
  decimal_separator: string;
  symbol_first: boolean;
  group_separator: string;
  currency_symbol: string;
  display_symbol: boolean;
};

export type PlanSummary = {
  id: string;
  name: string;
  last_modified_on?: string;
  first_month?: string;
  last_month?: string;
  currency_format: CurrencyFormat | null;
};

export type CachedCategory = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  note: string;
  marker?: Marker["bucket"] | null;
  hidden: boolean;
  internal: boolean;
  deleted: boolean;
};

export type MonthAmounts = Record<string, { budgeted: number; activity: number }>;

export type CachedMonth = {
  month: string;
  deleted: boolean;
  amounts: MonthAmounts;
  income?: number; // Attached to report rows separately from cached spending.
  historical?: CachedCategory[];
};

export type IncomeSource = { name: string; amount: number };
export type IncomePayee = IncomeSource & { id: string };
export type CachedPlan = {
  incomeReconciliation?: { month: string; excludedTransfers: number; difference: number }[];
  incomePayees?: IncomePayee[]; // Cached by period, separate from plan metadata.
  planId: string;
  planName: string;
  currency: CurrencyFormat;
  fetchedAt: number;
  categories: CachedCategory[];
  months: CachedMonth[];
  monthIds: string[];
};

export type TokenRecord = {
  accessToken: string;
  expiresAt: number;
};

export type PlanOverrides = {
  buckets: Record<string, BucketId>;
  groups: Record<string, BucketId>;
  metrics: Record<string, Metric>;
  bucketMetrics: Partial<Record<ChartBucket, Metric>>;
  /** Milliunits added to each month’s bucket total (e.g. pre-tax 401k). */
  adjustments: Partial<Record<ChartBucket, number>>;
};

export type DateRangeId =
  | "this_year"
  | "year"
  | "last_3"
  | "last_6"
  | "last_12"
  | "last_24"
  | "all"
  | "custom";

export type DateRange = {
  id: DateRangeId;
  from?: string;
  to?: string;
  year?: number;
};

export const CHART_BUCKETS: ChartBucket[] = [
  "fixed",
  "investments",
  "savings",
  "guilt_free",
];

export const SHOWN_BUCKETS: ShownBucket[] = [
  "fixed",
  "savings",
  "investments",
  "guilt_free",
  "unmapped",
  "ignore",
];

export const DEFAULT_METRIC: Record<ChartBucket, Metric> = {
  fixed: "spent",
  investments: "assigned",
  savings: "assigned",
  guilt_free: "spent",
};

export const BUCKET_LABEL: Record<BucketId, string> = {
  fixed: "Fixed Costs",
  investments: "Investments",
  savings: "Savings",
  guilt_free: "Guilt-free spending",
  ignore: "Ignore",
  unmapped: "Needs a bucket",
};

export const BUCKET_COLORS: Record<ShownBucket, string> = {
  fixed: "#2a4a5f",
  investments: "#1a6758",
  savings: "#4c733d",
  guilt_free: "#c24e1f",
  unmapped: "#6b3fa0",
  ignore: "#6a7a72",
};

export const PLACEHOLDER_CLIENT_ID = "YOUR_PUBLIC_CLIENT_ID";
