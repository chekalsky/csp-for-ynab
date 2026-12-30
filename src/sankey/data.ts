import { bookkeeping } from "../mapping";
import type { CurrencyFormat } from "../types";

export type Plan = {
  id: string;
  name: string;
  first_month: string;
  last_month: string;
  last_modified_on?: string;
  currency_format: CurrencyFormat;
};
export type Category = {
  id: string;
  name: string;
  category_group_id: string;
  category_group_name?: string;
  hidden: boolean;
  internal: boolean;
  deleted: boolean;
  activity: number;
};
export type Group = {
  id: string;
  name: string;
  internal: boolean;
  deleted: boolean;
  categories: Category[];
};
export type Month = { month: string; categories: Category[] };
export type ChartData = {
  years: number[];
  partialYears: number[];
  currency: CurrencyFormat;
  records: {
    id: string;
    name: string;
    group: string;
    groupId?: string;
    values: Record<string, number[]>;
  }[];
};
export function eligibleYears(monthIds: string[], now = new Date()): number[] {
  const current = now.getUTCFullYear(),
    december = now.getUTCMonth() === 11;
  const ids = new Set(monthIds);
  return [...new Set(monthIds.map((id) => Number(id.slice(0, 4))))]
    .filter((year) =>
      year < current
        ? Array.from(
            { length: 12 },
            (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`,
          ).every((id) => ids.has(id))
        : year === current && december && ids.has(`${year}-01-01`),
    )
    .sort((a, b) => a - b);
}
export function chartData(
  plan: Plan,
  groups: Group[],
  months: Month[],
  years: number[],
  now = new Date(),
): ChartData {
  const records = new Map<
    string,
    {
      id: string;
      name: string;
      group: string;
      groupId?: string;
      values: Record<string, number[]>;
    }
  >();
  const excluded = new Set(
    groups
      .filter(
        (g) =>
          g.internal ||
          g.deleted ||
          bookkeeping("", g.name),
      )
      .flatMap((g) => g.categories.map((c) => c.id)),
  );
  const known = new Map(
    groups
      .filter((g) => !g.internal && !g.deleted)
      .flatMap((g) =>
        g.categories.map(
          (c) => [c.id, { ...c, category_group_id: g.id, category_group_name: g.name }] as const,
        ),
      ),
  );
  for (const month of months)
    for (const category of month.categories) {
      if (category.internal || category.deleted || excluded.has(category.id))
        continue;
      if (!Number.isSafeInteger(category.activity))
        throw new Error("YNAB returned an invalid category amount.");
      const year = month.month.slice(0, 4),
        index = Number(month.month.slice(5, 7)) - 1;
      if (!years.includes(Number(year))) continue;
      const current = known.get(category.id) || category;
      if (current.internal || current.deleted || bookkeeping(current.name, current.category_group_name ?? "")) continue;
      let record = records.get(category.id);
      if (!record) {
        record = {
          id: category.id,
          name: current.name,
          group: current.category_group_name || "Other categories",
          groupId: current.category_group_id || current.category_group_name || "Other categories",
          values: {},
        };
        records.set(category.id, record);
      }
      record.values[year] ||= Array(12).fill(0);
      record.values[year][index] = -category.activity;
    }
  // The category-list endpoint supplies the plan's group and category order.
  // Month responses may arrive in a different order; use them only for values.
  const orderedRecords: ChartData["records"] = [];
  for (const id of known.keys()) {
    const record = records.get(id);
    if (record) orderedRecords.push(record);
  }
  // Keep history for categories no longer present in the current category list.
  for (const [id, record] of records) {
    if (!known.has(id)) orderedRecords.push(record);
  }
  const groupOrder = [
    ...new Set([
      ...groups.filter((g) => !g.internal && !g.deleted).map((g) => g.id),
      ...orderedRecords.map((record) => record.groupId ?? record.group),
    ]),
  ];
  orderedRecords.sort(
    (a, b) => groupOrder.indexOf(a.groupId ?? a.group) - groupOrder.indexOf(b.groupId ?? b.group),
  );
  // Distinguish identically named groups in the sidebar, chart and exports.
  const labels = new Map<string, string>();
  const used = new Set<string>();
  for (const row of orderedRecords) {
    const key = row.groupId ?? row.group;
    if (!labels.has(key)) {
      let name = row.group;
      for (let n = 2; used.has(name); n++) name = row.group + " (" + n + ")";
      labels.set(key, name);
      used.add(name);
    }
    row.group = labels.get(key)!;
  }
  return {
    years,
    partialYears: years.filter((y) => y === now.getUTCFullYear()),
    currency: plan.currency_format,
    records: orderedRecords,
  };
}
