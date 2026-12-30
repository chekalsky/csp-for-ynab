import { categoryShare, changesBetween, formatRate, type AnnualItem } from "./comparison";
import { csvLabel, privateLabel } from "./privacy";
import type { CurrencyFormat } from "../types";

type Options = {
  years: number[];
  shown: number[];
  partialYears: number[];
  items: AnnualItem[];
  totals: number[];
  percent: boolean;
  currency: CurrencyFormat;
  comparisonFrom?: number;
  comparisonTo?: number;
};

export function spendingCSV({ years, shown, partialYears, items, totals, percent, currency, comparisonFrom, comparisonTo }: Options) {
  const title = (year: number) => String(year) + (partialYears.includes(year) ? " (partial)" : "");
  const money = (value: number) => (value / 1000).toFixed(currency.decimal_digits);
  const label = (name: string) => csvLabel(privateLabel(name, percent));
  const pairs = shown.slice(1).map((to, i) => ({ from: shown[i], to }));
  if (comparisonFrom && comparisonTo && shown.includes(comparisonFrom) && shown.includes(comparisonTo)
      && comparisonFrom < comparisonTo && !pairs.some(p => p.from === comparisonFrom && p.to === comparisonTo)) {
    pairs.push({ from: comparisonFrom, to: comparisonTo });
  }
  const comparisons = pairs.map(({ from, to }) => ({
    name: title(to) + " vs " + title(from),
    changes: changesBetween(items, totals, years.indexOf(from), years.indexOf(to)),
  }));
  const rows = [
    [
      "Group", "Category", "Period",
      ...shown.map(y => title(y) + (percent ? " % of year total" : " " + currency.iso_code)),
      ...comparisons.flatMap(({ name }) => [
        name + (percent ? " share change (pp)" : " spending change " + currency.iso_code),
        name + " spending growth (%)",
      ]),
    ],
    ...items.map((item, index) => [
      label(item.group), label(item.name), "Jan–Dec",
      ...shown.map(year => {
        const i = years.indexOf(year);
        if (!percent) return item.present[i] ? money(item.values[i]) : "";
        const share = categoryShare(item, i, totals);
        return share === null ? "" : formatRate(share) + "%";
      }),
      ...comparisons.flatMap(({ changes }) => {
        const { difference, shareDifference, text } = changes[index];
        const change = percent
          ? shareDifference === null ? "" : formatRate(Math.round(shareDifference * 10) / 10)
          : difference === null ? "" : money(difference);
        return [change, text];
      }),
    ]),
  ];
  return "\ufeff" + rows.map(row =>
    row.map(value => '"' + value.replaceAll('"', '""') + '"').join(",")
  ).join("\r\n");
}
