import { reportCategories } from "../mapping";
import { utcMonthStart } from "../range";
import type { CachedPlan, CurrencyFormat, IncomeSource } from "../types";

export type Entry = {
  kind: "income" | "expense" | "deduction";
  name: string;
  amount: number;
};
export type Adjustments = { excluded: string[]; entries: Entry[] };
export type View = { year: number; hidden: boolean; groupsOnly: boolean; showPayees: boolean };

export function incomeYears(ids: string[], now = new Date()) {
  const available = ids.filter(id => id <= utcMonthStart(now));
  return [...new Set(available.map(id => Number(id.slice(0, 4))))].sort((a, b) => b - a);
}

export function restoreIncomeView(ids: string[], saved?: Partial<View> | null, now = new Date()): View {
  const years = incomeYears(ids, now);
  const complete = years.find(y => y < now.getUTCFullYear() &&
    ids.filter(id => id.startsWith(y + "-")).length === 12);
  return {
    year: saved?.year && years.includes(saved.year) ? saved.year : complete ?? years[0],
    hidden: saved?.hidden === true,
    groupsOnly: saved?.groupsOnly !== false,
    showPayees: saved?.showPayees !== false,
  };
}

export function restoreAdjustments(saved: Partial<Adjustments> | null, ids: Set<string>): Adjustments {
  const excluded = Array.isArray(saved?.excluded) ? saved.excluded.filter(id => ids.has(id)) : [];
  const entries = Array.isArray(saved?.entries) ? saved.entries.filter(e =>
    e && ["income", "expense", "deduction"].includes(e.kind) &&
    typeof e.name === "string" && e.name.trim() && e.name.length <= 80 &&
    Number.isSafeInteger(e.amount) && e.amount > 0) : [];
  return { excluded, entries };
}

// Use the plan's separators so a grouped amount cannot become a decimal.
export function parseAmount(input: string, currency: CurrencyFormat) {
  const { decimal_separator: decimal, group_separator: group } = currency;
  const [whole, fraction = "", extra] = input.trim().split(decimal);
  if (extra !== undefined || !/^\d{0,3}$/.test(fraction)) return null;
  const parts = group ? whole.split(group) : [whole];
  if (!/^\d+$/.test(parts[0]) || (parts.length > 1 && parts[0].length > 3) ||
    parts.slice(1).some(part => !/^\d{3}$/.test(part))) return null;
  const amount = Number(parts.join("") + fraction.padEnd(3, "0"));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

export function annualCategories(plan: CachedPlan, year: number) {
  const months = plan.months.filter(m => !m.deleted && m.month.startsWith(year + "-"));
  const categories = reportCategories(plan.categories, months).map(c => ({
    ...c, amount: months.reduce((sum, m) => sum - (m.amounts[c.id]?.activity ?? 0), 0),
  }));
  return { months, categories };
}

type Item = IncomeSource;
export type Branch = Item & { color: string; children?: Item[] };
const colors = ["#376fc2", "#cf703c", "#8164b4", "#228897", "#b25174", "#6e873f", "#9d7434"];
const sum = (items: Item[]) => items.reduce((total, item) => total + item.amount, 0);
const largest = (a: Item, b: Item) => b.amount - a.amount;

export function breakdown(ynab: number, categories: ReturnType<typeof annualCategories>["categories"],
  { excluded, entries }: Adjustments, payees?: IncomeSource[]) {
  const sources: Branch[] = [], uses: Branch[] = [];
  const groups = new Map<string, { name: string; children: Item[] }>();
  const omitted = new Set(excluded);
  const palette = new Map<string, string>();
  let expenses = 0;
  // Use YNAB's monthly totals as the authority even if a split, adjustment
  // or revision change makes the transaction breakdown differ.
  const incomeRows = payees ? [...payees] : [{ name: "YNAB income", amount: ynab }];
  const difference = ynab - sum(incomeRows);
  if (difference) incomeRows.push({ name: "Income adjustment", amount: difference });
  for (const { name, amount } of incomeRows) {
    if (amount > 0) sources.push({ name, amount, color: ["#16816f", "#287a96", "#57916d"][sources.length % 3] });
    if (amount < 0) uses.push({ name: payees ? name + " (reversal)" : "Negative income", amount: -amount, color: "#b74242" });
  }
  for (const c of categories) {
    const key = c.groupId || c.groupName;
    if (!palette.has(key)) palette.set(key, colors[palette.size % colors.length]);
    if (omitted.has(c.id) || !c.amount) continue;
    expenses += c.amount;
    if (c.amount < 0) {
      sources.push({ name: c.name + " refund", amount: -c.amount, color: "#478892" });
      continue;
    }
    if (!groups.has(key)) groups.set(key, { name: c.groupName, children: [] });
    groups.get(key)!.children.push({ name: c.name, amount: c.amount });
  }
  for (const [key, { name, children }] of groups) {
    uses.push({ name, amount: sum(children), color: palette.get(key)!,
      children: children.sort(largest) });
  }
  let income = ynab;
  for (const { name, amount, kind } of entries) {
    if (kind !== "expense") {
      income += amount;
      sources.push({ name, amount, color: "#287a96" });
    }
    if (kind !== "income") {
      expenses += amount;
      uses.push({ name, amount, color: "#a65b42" });
    }
  }
  const net = income - expenses;
  sources.sort(largest);
  uses.sort(largest);
  if (net > 0) uses.push({ name: "Net gain", amount: net, color: "#158260" });
  if (net < 0) sources.push({ name: "Net loss", amount: -net, color: "#b74242" });
  return { sources, uses, income, expenses, net, total: sum(sources), incomeRows, difference };
}
