import type { NumberFormat } from "../types";

/** A number, or text that is only a number; anything else (dates, codes) is null. */
export function toNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string" || !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** False while numbers should stay as they are; a locale alone only sets the separators. */
export function hasFormat(format?: NumberFormat): boolean {
  return !!format && (!!format.style || !!format.compact || format.decimals !== undefined);
}

const WHOLE_CURRENCIES = new Set(["IDR", "JPY", "KRW", "VND"]);
const cache = new Map<string, Intl.NumberFormat>();

function formatter(format: NumberFormat): Intl.NumberFormat {
  const key = JSON.stringify([format.style, format.currency, format.decimals, format.compact, format.locale]);
  const known = cache.get(key);
  if (known) return known;
  const currency = format.currency || "IDR";
  const whole = format.style === "currency" && WHOLE_CURRENCIES.has(currency);
  const decimals = format.decimals === undefined ? undefined : Math.max(0, Math.min(6, Math.round(format.decimals)));
  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: decimals ?? 0,
    maximumFractionDigits: decimals ?? (format.compact ? 1 : whole ? 0 : 2),
    ...(format.compact ? { notation: "compact" } : {}),
    ...(format.style === "currency" ? { style: "currency", currency, currencyDisplay: "narrowSymbol" } : {}),
    ...(format.style === "ratio" ? { style: "percent" } : {}),
  };
  let result: Intl.NumberFormat;
  try {
    result = new Intl.NumberFormat(format.locale || undefined, options);
  } catch {
    // An unknown currency or locale, for example from an imported config.
    result = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  }
  cache.set(key, result);
  return result;
}

/** Formats a number; values that are not numbers are returned as text. */
export function formatNumber(value: unknown, format: NumberFormat = {}): string {
  const number = toNumber(value);
  if (number === null) return value === null || value === undefined ? "" : String(value);
  const text = formatter(format).format(number);
  return format.style === "percent" ? `${text}%` : text;
}
