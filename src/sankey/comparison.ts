import type { ChartData } from "./data";

type AnnualRecord = Omit<ChartData["records"][number], "id"> & { id: number };
export type AnnualItem = {
  key: number | string;
  name: string;
  group: string;
  values: number[];
  present: boolean[];
};

export function annualItems(
  records: AnnualRecord[],
  years: number[],
  selected: ReadonlySet<number>,
  level: "groups" | "categories",
): AnnualItem[] {
  const items = new Map<number | string, AnnualItem>();
  for (const record of records) {
    if (!selected.has(record.id)) continue;
    const key = level === "groups" ? record.groupId || record.group : record.id;
    let item = items.get(key);
    if (!item) {
      item = {
        key,
        name: level === "groups" ? record.group : record.name,
        group: record.group,
        values: years.map(() => 0),
        present: years.map(() => false),
      };
      items.set(key, item);
    }
    years.forEach((year, index) => {
      if (!record.values[year]) return;
      item.present[index] = true;
      item.values[index] += record.values[year]
        .slice(0, 12)
        .reduce((sum, value) => sum + value, 0);
    });
  }
  return [...items.values()];
}

export function formatRate(value: number, decimalSeparator = ".") {
  return value.toFixed(1).replace(".", () => decimalSeparator);
}

export function spendingChange(
  cur: number,
  prev: number,
  present = true,
  previousPresent = true,
  decimalSeparator = ".",
) {
  if (!present) return { text: "—", cls: "", difference: null };
  const difference = cur - prev;
  const cls = difference > 0 ? "rise" : difference < 0 ? "fall" : "";
  if (!previousPresent || prev === 0)
    return {
      text: cur > 0 ? "New" : cur === 0 ? "—" : "n/a",
      cls: cur > 0 ? "rise" : cur < 0 ? "fall" : "",
      difference,
    };
  if (prev < 0) return { text: "n/a", cls, difference };
  const rate = (difference / prev) * 100;
  return { text: (rate > 0 ? "+" : "") + formatRate(rate, decimalSeparator) + "%", cls, difference };
}

export function categoryShare(
  item: AnnualItem,
  index: number,
  totals: number[],
): number | null {
  return item.present[index] && totals[index] > 0
    ? item.values[index] / totals[index] * 100
    : null;
}

export function changesBetween(
  items: AnnualItem[],
  totals: number[],
  previous: number,
  current: number,
  decimalSeparator = ".",
) {
  return items.map((item) => {
    const change = spendingChange(
      item.values[current],
      item.values[previous],
      item.present[current],
      item.present[previous],
      decimalSeparator,
    );
    const before = categoryShare(item, previous, totals);
    const after = categoryShare(item, current, totals);
    return {
      item,
      ...change,
      shareDifference: before === null || after === null ? null : after - before,
    };
  });
}

export function chartSeries(items: AnnualItem[], years: number[], shown: number[]) {
  const indices = shown.map(y => years.indexOf(y));
  // Net refunds have zero ribbon width but still need a signed label in
  // both the dashboard and the PNG to reconcile with the annual totals.
  const active = items.filter(item => indices.some(i => item.values[i] !== 0));
  const totals = years.map((_, i) => items.reduce((sum, item) => sum + item.values[i], 0));
  return { shown, indices, active, totals };
}
