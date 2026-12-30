import { expect, test } from "vitest";
import { FALLBACK_CURRENCY, formatCompactMoney, formatMoney, formatPct, milliToUnits } from "./format";

test("milliunits are thousandths", () => {
  expect(milliToUnits(12340)).toBe(12.34);
});

test("formatPct is a dash when the denominator is 0", () => {
  expect(formatPct(1, 0)).toBe("—");
  expect(formatPct(1, 2)).toBe("50%");
});

test("money and short chart labels follow the plan's currency settings", () => {
  const euro = { ...FALLBACK_CURRENCY, symbol_first: false };
  expect(formatMoney(-1234567, euro)).toBe("-1.234,57 €");
  expect(formatCompactMoney(14814804, euro)).toBe("14,8K €");
  expect(formatCompactMoney(12345, euro)).toBe("12,35 €");
  const hidden = { ...euro, display_symbol: false, group_separator: "", decimal_digits: 3 };
  expect(formatMoney(1234567, hidden)).toBe("1234,567");
  expect(formatCompactMoney(-14814804, hidden)).toBe("-14,8K");
  const yen = { ...FALLBACK_CURRENCY, group_separator: ",", currency_symbol: "¥", decimal_digits: 0 };
  expect(formatMoney(-1234567, yen)).toBe("-¥1,235");
  expect(formatCompactMoney(12000000, yen)).toBe("¥12K");
});
