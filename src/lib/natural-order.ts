import { MONTH_OR_DAY } from "./top-items";

const DAYS = [["mon", "sen"], ["tue", "sel"], ["wed", "rab"], ["thu", "kam"], ["fri", "jum"], ["sat", "sab"], ["sun", "min"]];
const MONTHS = [["jan"], ["feb"], ["mar"], ["apr"], ["may", "mei"], ["jun"], ["jul"], ["aug", "agu", "ags", "agt"], ["sep"], ["oct", "okt"], ["nov"], ["dec", "des"]];
const byText = new Intl.Collator("en", { numeric: true });

const isNumber = (name: string) => name.trim() !== "" && Number.isFinite(Number(name));

/** The place of each name in a week or a year, or null unless all of them have one. */
function calendarPlaces(names: string[], calendar: string[][]): Map<string, number> | null {
  const places = new Map<string, number>();
  for (const name of names) {
    const place = MONTH_OR_DAY.test(name) ? calendar.findIndex((starts) => starts.includes(name.slice(0, 3).toLowerCase())) : -1;
    if (place < 0) return null;
    // "Jan 2026" and "Jan 26" come after "Dec 2025".
    places.set(name, Number(name.match(/\d+$/)?.[0] ?? 0) * 12 + place);
  }
  return places;
}

/** The distinct names as people count them: numbers by value, days from Monday, months by calendar, the rest by name. Empty ones come last. */
export function naturalOrder(values: string[]): string[] {
  const names = [...new Set(values)];
  const filled = names.filter((name) => name.trim() !== "");
  const empty = names.filter((name) => name.trim() === "");
  const places = calendarPlaces(filled, DAYS) ?? calendarPlaces(filled, MONTHS);
  if (places) filled.sort((a, b) => places.get(a)! - places.get(b)!);
  else if (filled.every(isNumber)) filled.sort((a, b) => Number(a) - Number(b));
  else filled.sort(byText.compare);
  return [...filled, ...empty];
}

/** Numbers grow upwards on a vertical axis; names read from the top down. */
export const readsDown = (names: string[]) => !names.filter((name) => name.trim() !== "").every(isNumber);
