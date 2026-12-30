import { describe, it, expect } from "vitest";
import { privateLabel, csvLabel } from "./privacy";
import { restoreView } from "./view";
describe("privacy-safe labels and exports", () => {
  it.each([
    "🍎 Food | €400",
    "🍎 Food | 400 €",
    "🍎 Food | EUR 400",
    "🍎 Food | 400 EUR",
    "🍎 Food | €1 234,56",
    "🍎 Food | €1\u202f234,56",
    "🍎 Food | $2.5K",
    "🍎 Food | 2.5K USD",
  ])("removes embedded money from %s", (name) => {
    expect(privateLabel(name, true)).toBe("🍎 Food");
    expect(privateLabel(name, false)).toBe(name);
  });
  it("keeps emoji, ordinary numbers and date labels", () => {
    expect(privateLabel("🎿 Sölden '24 · 1Password", true)).toBe(
      "🎿 Sölden '24 · 1Password",
    );
  });
  it.each([
    '=HYPERLINK("https://example.test")',
    "+SUM(A1)",
    "  @SUM(A1)",
    "\t-2+3",
  ])("prevents spreadsheet formulas in category labels", (label) =>
    expect(csvLabel(label)).toBe("'" + label),
  );
});
describe("private view preferences", () => {
  it("restores selections by category ID after reorder and keeps percent mode", () => {
    const restored = restoreView(
      {
        display: "percent",
        level: "categories",
        selectedIds: ["rent"],
        allCategories: false,
        years: [2025],
        availableYears: [2024, 2025],
      },
      ["food", "rent"],
      [2024, 2025, 2026],
    );
    expect(restored).toEqual({
      sortBySize: false,
      display: "percent",
      level: "categories",
      selectedIds: ["rent"],
      years: [2025],
    });
  });
  it("enables per-year ranking only for an explicitly saved choice", () => {
    expect(restoreView(null, [], []).sortBySize).toBe(false);
    expect(restoreView({ sortBySize: true }, [], []).sortBySize).toBe(true);
    expect(restoreView({ sortBySize: "false" } as never, [], []).sortBySize).toBe(false);
  });
  it("adds new years and categories only when the previous view selected all", () => {
    const restored = restoreView(
      {
        selectedIds: ["rent"],
        allCategories: true,
        years: [2025],
        availableYears: [2025],
      },
      ["food", "rent"],
      [2025, 2026],
    );
    expect(restored.selectedIds).toEqual(["food", "rent"]);
    expect(restored.years).toEqual([2025, 2026]);
  });
  it("accepts empty selections and ignores damaged preference arrays", () => {
    expect(
      restoreView({ selectedIds: [], years: [] }, ["rent"], [2025]),
    ).toMatchObject({ selectedIds: [], years: [] });
    expect(() =>
      restoreView({ availableYears: "bad" } as never, ["rent"], [2025]),
    ).not.toThrow();
  });
});
