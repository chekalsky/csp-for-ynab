import { FALLBACK_CURRENCY } from "./format";
import { shiftMonth, utcMonthStart } from "./range";
import { BUCKET_LABEL, type CachedPlan, type ChartBucket } from "./types";

// Invented examples in euros. Activity is negative for spending in YNAB.
const categories: [ChartBucket, string, number, number][] = [
  ["fixed", "Rent", 1450, 1450],
  ["fixed", "Groceries", 460, 430],
  ["fixed", "Utilities", 185, 170],
  ["fixed", "Insurance", 140, 140],
  ["fixed", "Transport", 160, 155],
  ["investments", "Index funds", 450, 450],
  ["investments", "Retirement", 180, 180],
  ["savings", "Emergency fund", 250, 0],
  ["savings", "Summer trip", 220, 0],
  ["savings", "New bike", 80, 0],
  ["guilt_free", "Eating out", 250, 235],
  ["guilt_free", "Concerts", 120, 110],
  ["guilt_free", "Hobbies", 160, 140],
  ["guilt_free", "Weekend trips", 240, 225],
  ["guilt_free", "Former gym membership", 0, 0],
];

export function demoPlan(now = new Date()): CachedPlan {
  const end = utcMonthStart(now);
  const monthIds = Array.from({ length: 36 }, (_, i) => shiftMonth(end, i - 35));
  const rows = categories.map(([bucket, name], i) => ({
    id: "demo-" + i, name, groupId: bucket, groupName: BUCKET_LABEL[bucket],
    note: "", hidden: name === "Former gym membership", internal: false, deleted: false,
  }));
  const months = monthIds.map((month, i) => ({
    month,
    deleted: false,
    income: (4900 + Math.floor(i / 12) * 450 + (i % 6 === 4 ? 1700 : 0)) * 1000,
    amounts: Object.fromEntries(categories.map(([bucket, name, budget, spent], j) => {
      const retired = name === "Former gym membership" && i < 30;
      const season = Math.cos((Number(month.slice(5, 7)) - 1) * Math.PI / 6);
      const change = 1 + .16 * Math.sin(i * 1.7 + j);
      const year = Math.floor(i / 12);
      const factor = name === "Rent" ? [.68, 1.12, 1][year]
        : bucket === "investments" ? change * [1.32, .62, 1][year]
        : bucket === "guilt_free" ? change * [.55, .81, 1][year]
        : name === "Utilities" ? 1 + season * .42
        : name === "Weekend trips" ? 1 - season * .56
        : change;
      const bonus = bucket === "investments" && i % 6 === 4 ? 160 : 0;
      const activity = name === "Summer trip" && month.endsWith("-07-01") ? 1900
        : name === "New bike" && i === 26 ? 780 : Math.round(spent * factor);
      return [rows[j].id, {
        budgeted: (retired ? 45 : Math.round(budget * factor) + bonus) * 1000,
        activity: -(retired ? 45 : activity + bonus) * 1000,
      }];
    })),
  }));
  return {
    planId: "demo", planName: "Fictional household", fetchedAt: 0,
    currency: { ...FALLBACK_CURRENCY, decimal_separator: ".", group_separator: ",", example_format: "123,456.78" },
    categories: rows, months, monthIds,
  };
}

export function demoIncomePayees(plan: CachedPlan, year: number) {
  const months = plan.months.filter(m => m.month.startsWith(year + "-"));
  const total = months.reduce((sum, m) => sum + m.income!, 0);
  return [
    { id: "studio", name: "Northwind Studio", amount: total - months.length * 2120000 },
    { id: "elm", name: "Elm & Co", amount: months.length * 2000000 },
    { id: "bank", name: "River Bank", amount: months.length * 120000 },
  ];
}
