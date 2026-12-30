import { describe, expect, it } from "vitest";
import { annualItems, categoryShare, changesBetween, spendingChange } from "./comparison";
import { flowNodes } from "./flow";

const records: Parameters<typeof annualItems>[0] = [
  { id: 0, name: "Home", group: "Living", values: { 2024: [8000, -1000], 2025: [9000] } },
  { id: 1, name: "Food", group: "Living", values: { 2024: [3000], 2025: [1000] } },
  { id: 2, name: "Refund", group: "Other", values: { 2024: [0], 2025: [-2000] } },
  { id: 3, name: "New", group: "Other", values: { 2025: [1000] } },
];
const years = [2024, 2025];

describe("shared spending comparisons", () => {
  it("keeps YNAB order, refunds, zero values and absence distinct at both levels", () => {
    const categories = annualItems(records, years, new Set([0, 1, 2, 3]), "categories");
    expect(categories.map((item) => [item.name, item.values, item.present])).toEqual([
      ["Home", [7000, 9000], [true, true]],
      ["Food", [3000, 1000], [true, true]],
      ["Refund", [0, -2000], [true, true]],
      ["New", [0, 1000], [false, true]],
    ]);
    expect(annualItems(records, years, new Set([0, 1, 2]), "groups").map((item) => item.values)).toEqual([[10000, 10000], [0, -2000]]);
    expect(annualItems(records, years, new Set(), "groups")).toEqual([]);
  });

  it("compares amounts and share changes in percentage points using the selected totals", () => {
    const items = annualItems(records, years, new Set([0, 1]), "categories");
    const changes = changesBetween(items, [10000, 10000], 0, 1);
    expect(changes.map((change) => [change.difference, change.shareDifference])).toEqual([[2000, 20], [-2000, -20]]);
    expect(changes.map((change) => change.text)).toEqual(["+28.6%", "-66.7%"]);
    const localized = changesBetween(items, [10000, 10000], 0, 1, ",");
    expect(localized.map((change) => change.text)).toEqual(["+28,6%", "-66,7%"]);
    expect(categoryShare(items[0], 1, [7000, 9000])).toBe(100);
  });

  it("uses one ribbon scale across displayed years and reserves a label for zero-width flows", () => {
    const items = annualItems(records, years, new Set([0, 1, 2, 3]), "categories");
    const nodes = flowNodes(items, [0, 1], 10, 20, 110);
    expect(nodes.map((column) => column.map((node) => node.h))).toEqual([
      [70, 30, 0, 0],
      [90, 10, 0, 10],
    ]);
    expect(nodes[1][3].center).toBe(175);
    expect(flowNodes(items, [0], 10, 20, 100)[0][0].h).toBe(70);
  });

  it("ranks each displayed year independently without changing item identity or thickness", () => {
    const items = [[20, 1, 50], [70, 2, 20], [10, 3, 30]].map((values, key) => ({
      key, values, name: String(key), group: "Home", present: [true, true, true],
    }));
    const normal = flowNodes(items, [0, 2], 5, 10, 100);
    const sorted = flowNodes(items, [0, 2], 5, 10, 100, true);
    expect(normal.map(col => col.map(n => n.y))).toEqual([[5, 35, 115], [5, 65, 95]]);
    expect(sorted.map(col => col.map(n => n.y))).toEqual([[85, 5, 115], [5, 105, 65]]);
    expect(sorted.map(col => col.map(n => n.h))).toEqual(normal.map(col => col.map(n => n.h)));
    expect(sorted[0][1].center).toBe(40);
    expect(sorted[1][1].center).toBe(115);
    expect(flowNodes(items, [0], 5, 10, 0, true)[0].map(n => n.y)).toEqual([15, 5, 25]);
  });

  it("keeps YNAB order within ties and zero-width ribbons", () => {
    const items = annualItems(records, years, new Set([0, 1, 2, 3]), "categories");
    const sorted = flowNodes(items, [0, 1], 0, 10, 110, true);
    expect(sorted[0].map(n => n.y)).toEqual([0, 80, 120, 130]);
    expect(sorted[1].map(n => n.y)).toEqual([0, 100, 140, 120]);
  });

  it("does not invent percentages for absent data or non-positive selected totals", () => {
    const items = annualItems(records, years, new Set([2, 3]), "categories");
    const changes = changesBetween(items, [0, -1000], 0, 1);
    expect(changes.map((change) => change.shareDifference)).toEqual([null, null]);
    expect(changes[1]).toMatchObject({ text: "New", difference: 1000 });
    expect(spendingChange(0, 1000, false)).toMatchObject({ text: "—", difference: null });
    expect(spendingChange(-2000, -1000)).toMatchObject({ text: "n/a", difference: -1000 });
  });
});
