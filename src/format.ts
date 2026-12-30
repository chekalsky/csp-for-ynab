import type { CurrencyFormat } from "./types";

export const FALLBACK_CURRENCY: CurrencyFormat = {
  iso_code: "EUR",
  example_format: "123.456,78",
  decimal_digits: 2,
  decimal_separator: ",",
  symbol_first: true,
  group_separator: ".",
  currency_symbol: "€",
  display_symbol: true,
};

export function milliToUnits(milliunits: number): number {
  return milliunits / 1000;
}

function groupInt(digits: string, sep: string): string {
  if (!sep) return digits;
  let out = "";
  for (let i = digits.length; i > 0; i -= 3) {
    const chunk = digits.slice(Math.max(0, i - 3), i);
    out = out ? chunk + sep + out : chunk;
  }
  return out;
}

export function formatNumber(
  amount: number,
  currency: CurrencyFormat,
  digits?: number,
): string {
  const fraction = digits ?? currency.decimal_digits;
  const abs = Math.abs(amount);
  const [intRaw, fracRaw] = abs.toFixed(fraction).split(".");
  const grouped = groupInt(intRaw, currency.group_separator);
  const body =
    fraction > 0
      ? `${grouped}${currency.decimal_separator}${fracRaw}`
      : grouped;
  return amount < 0 ? `-${body}` : body;
}

export function formatMoney(
  milliunits: number,
  currency: CurrencyFormat,
  digits?: number,
): string {
  return withSymbol(formatNumber(milliToUnits(milliunits), currency, digits), currency);
}

export function formatCompactMoney(milliunits: number, currency: CurrencyFormat): string {
  const amount = milliToUnits(milliunits);
  const abs = Math.abs(amount);
  if (abs < 1000) return formatMoney(milliunits, currency);
  const [scale, suffix] = abs >= 1e9 ? [1e9, "B"] : abs >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const rounded = Math.sign(amount) * Math.round(abs * 10 / scale) / 10;
  const number = formatNumber(rounded, currency, Number.isInteger(rounded) ? 0 : 1);
  return withSymbol(number + suffix, currency);
}

function withSymbol(num: string, currency: CurrencyFormat): string {
  const negative = num.startsWith("-");
  const absNum = negative ? num.slice(1) : num;
  const symbol = currency.display_symbol ? currency.currency_symbol : "";
  const formatted = symbol
    ? currency.symbol_first
      ? `${symbol}${absNum}`
      : `${absNum} ${symbol}`
    : absNum;
  return negative ? `-${formatted}` : formatted;
}

export function formatCompact(amount: number, currency: CurrencyFormat): string {
  const abs = Math.abs(amount);
  if (abs >= 1_000_000) {
    return `${formatNumber(amount / 1_000_000, currency, 1)}m`;
  }
  if (abs >= 1000) {
    return `${formatNumber(Math.round(amount / 1000), currency, 0)}k`;
  }
  return formatNumber(Math.round(amount), currency, 0);
}

export function formatPct(part: number, of: number): string {
  if (of <= 0) return "—";
  return `${Math.round((part / of) * 100)}%`;
}

export const updateDetail = "When we last loaded plan details from YNAB. Monthly figures may come from the shared cache. Use Refresh to reload this view.";

export function lastUpdatedLabel(updated: Date): string {
  const time = updated.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const date = updated.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  return `Last updated at ${time} on ${date}`;
}

export function monthLabel(month: string, withYear: boolean): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, 1));
  return date.toLocaleDateString(undefined, {
    month: "short",
    year: withYear ? "2-digit" : undefined,
    timeZone: "UTC",
  });
}

export function monthFull(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, 1));
  return date.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function monthSpanLabel(fromMonth: string, toMonth: string): string {
  if (fromMonth === toMonth) return monthFull(fromMonth);
  const [y, m] = fromMonth.split("-").map(Number);
  const fromDate = new Date(Date.UTC(y, m - 1, 1));
  const sameYear = fromMonth.slice(0, 4) === toMonth.slice(0, 4);
  const fromPart = fromDate.toLocaleDateString(undefined, {
    month: "long",
    year: sameYear ? undefined : "numeric",
    timeZone: "UTC",
  });
  return `${fromPart} – ${monthFull(toMonth)}`;
}
