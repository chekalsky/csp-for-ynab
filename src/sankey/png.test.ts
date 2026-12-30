import { afterEach, expect, test, vi } from "vitest";
import { spendingSVG } from "./png";

afterEach(() => vi.unstubAllGlobals());

test.each([1, 2])("PNG keeps signed refunds without drawing negative widths across %i years", count => {
  vi.stubGlobal("document", {
    createElement: () => ({ getContext: () => ({ measureText: (s: string) => ({ width: s.length * 8 }) }) }),
  });
  const svg = spendingSVG({
    columns: Array.from({ length: count }, (_, index) => ({
      index, year: 2025 + index, total: -10000, label: "-€10", partial: index === 1,
    })),
    items: [{ key: "refund", name: "Refund", group: "Home", values: [-10000, -10000], present: [true, true] }],
    currency: "EUR", level: "categories", colors: { Home: "#123" }, decimalSeparator: ".",
    format: (item, i) => String(item.values[i] / 1000),
  });
  expect(svg).toContain(">Refund</text>");
  expect(svg.match(/>-10<[/]text>/g)).toHaveLength(count);
  expect(svg).not.toMatch(/width="-|height="-|NaN|Infinity/);
  if (count === 2) expect(svg).toContain(">Partial</text>");
});
