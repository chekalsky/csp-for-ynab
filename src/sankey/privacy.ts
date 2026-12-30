// Redact money embedded in user-authored labels while preserving dates and emoji.
const amount = String.raw`[+−-]?\d[\d.,]*(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?(?:\s*[kKmMbB](?![A-Za-z]))?`;
const codes = (
  typeof Intl.supportedValuesOf === "function"
    ? Intl.supportedValuesOf("currency")
    : ["EUR", "USD", "GBP", "JPY", "CAD", "AUD", "CHF", "PLN", "RUB"]
).join("|");
const moneyInLabel = new RegExp(
  String.raw`\s*(?:\|\s*)?(?:\p{Sc}\s*${amount}|${amount}\s*\p{Sc}|\b(?:${codes})\b\s*${amount}|${amount}\s*\b(?:${codes})\b)`,
  "giu",
);
export function privateLabel(label: string, hideAmounts: boolean): string {
  return (hideAmounts ? label.replace(moneyInLabel, "") : label).trim();
}
export function csvLabel(label: string): string {
  return /^\s*[=+\-@]/.test(label) ? "'" + label : label;
}
