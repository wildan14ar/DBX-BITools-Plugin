// The ids are shared with the sidecar, which checks them in filter defaults.
import catalog from "../../engine/src/chart-config.json";
import { isIsoDate } from "./filters";

/** Relative periods. A filter stores `@this_month` in both bounds, so it moves along with the calendar. */
export const DATE_PRESETS = catalog.datePresets;

const LABELS: Record<string, string> = {
  today: "Today", yesterday: "Yesterday", last_7_days: "Last 7 days", last_30_days: "Last 30 days",
  this_week: "This week", last_week: "Last week", this_month: "This month", last_month: "Last month",
  this_quarter: "This quarter", last_quarter: "Last quarter", this_year: "This year", last_year: "Last year",
};

export const presetLabel = (preset: string) => LABELS[preset] ?? preset;
export const presetOf = (value = "") => (value.startsWith("@") && DATE_PRESETS.includes(value.slice(1)) ? value.slice(1) : "");

const iso = (date: Date) =>
  `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/** First and last day of a period in the time zone of this computer. Weeks start on Monday. */
export function presetRange(preset: string, now = new Date()): [string, string] | null {
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const days = (from: number, to: number): [string, string] =>
    [iso(new Date(year, month, day + from)), iso(new Date(year, month, day + to))];
  const months = (first: number, count: number): [string, string] =>
    [iso(new Date(year, first, 1)), iso(new Date(year, first + count, 0))];
  const monday = -((now.getDay() + 6) % 7);
  const quarter = month - (month % 3);
  switch (preset) {
    case "today": return days(0, 0);
    case "yesterday": return days(-1, -1);
    case "last_7_days": return days(-6, 0);
    case "last_30_days": return days(-29, 0);
    case "this_week": return days(monday, monday + 6);
    case "last_week": return days(monday - 7, monday - 1);
    case "this_month": return months(month, 1);
    case "last_month": return months(month - 1, 1);
    case "this_quarter": return months(quarter, 3);
    case "last_quarter": return months(quarter - 3, 3);
    case "this_year": return months(0, 12);
    case "last_year": return months(-12, 12);
    default: return null;
  }
}

/** Filter values with every relative period replaced by its dates of today. */
export function resolveDates(values: Record<string, string>, now = new Date()): Record<string, string> {
  if (!Object.values(values).some((value) => presetOf(value))) return values;
  return Object.fromEntries(Object.entries(values).map(([key, value]) => {
    const range = presetRange(presetOf(value), now);
    return [key, range ? range[key.endsWith("_to") ? 1 : 0] : value];
  }));
}

/** A default for a date range: a known period, or `from..to` with at least one date. */
export function isDateDefault(text: string): boolean {
  if (presetOf(text)) return true;
  const parts = text.split("..").map((part) => part.trim());
  return parts.length <= 2 && parts.some(Boolean) && parts.every((part) => !part || isIsoDate(part));
}
