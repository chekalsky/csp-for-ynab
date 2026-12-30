import { expect, test } from "vitest";
import { FALLBACK_CURRENCY } from "../format";
import { spendingCSV } from "./csv";

const input = {
  years: [2024, 2025, 2026], shown: [2024, 2025, 2026], partialYears: [2026],
  currency: FALLBACK_CURRENCY, totals: [2400000, 2400000, 4800000],
  comparisonFrom: 2024, comparisonTo: 2026,
  items: [{ key: 0, name: "Rent €100", group: "Home", values: [1200000, 1200000, 1200000], present: [true, true, true] }],
};

test("CSV labels partial years, separates share changes from growth and adds the selected pair", () => {
  const csv = spendingCSV({ ...input, percent: true });
  expect(csv).toContain("2026 (partial) % of year total");
  expect(csv).toContain("2026 (partial) vs 2024 share change (pp)");
  expect(csv).toContain("2026 (partial) vs 2025 spending growth (%)");
  expect(csv).toContain('"50.0%","50.0%","25.0%"');
  expect(csv).toMatch(/"-25.0","0.0%"$/);
  expect(csv).not.toContain("€");
  expect(csv).not.toContain("1200.00");
});

test("amount exports retain numeric values and never duplicate adjacent comparisons", () => {
  const csv = spendingCSV({ ...input, comparisonFrom: 2025, percent: false });
  expect(csv.match(/spending change EUR/g)).toHaveLength(2);
  expect(csv).toContain('"1200.00"');
  expect(csv).not.toContain("share change");
});
