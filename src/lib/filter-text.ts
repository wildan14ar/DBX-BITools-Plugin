import { fillsDiagram } from "./diagram-default";
import { hasPlaceholders } from "./template";
import { presetLabel, presetOf, presetRange, resolveDates } from "./dates";
import { defaultValues, filterKey, isIsoDate, parseList, valueKeys } from "./filters";
import type { Panel, PanelFilterDef } from "../types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The label, or the key in words: `sales_type` reads "Sales type". */
export function filterLabel(filter: PanelFilterDef): string {
  const key = filterKey(filter);
  if (filter.label && filter.label !== key && filter.label !== filter.column) return filter.label;
  const words = (filter.label || key).replace(/["`[\]]/g, "").split(".").at(-1)!.replace(/_+/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "New filter";
}

function dayText(date: string, withYear = true): string {
  const [year, month, day] = date.split("-");
  return `${Number(day)} ${MONTHS[Number(month) - 1]}${withYear ? ` ${year}` : ""}`;
}

export function datesText(from: string, to: string): string {
  const [first, last] = [from, to].map((date) => (isIsoDate(date) ? date : ""));
  if (first && last) {
    return first === last ? dayText(first) : `${dayText(first, first.slice(0, 4) !== last.slice(0, 4))} – ${dayText(last)}`;
  }
  return first ? `From ${dayText(first)}` : last ? `Until ${dayText(last)}` : "";
}

/** What a filter is set to, in words; empty when it lets everything through. `labels` names listed values. */
export function filterText(filter: PanelFilterDef, values: Record<string, string>, withDates = false, labels: Record<string, string> = {}): string {
  const [first, last] = valueKeys(filter).map((key) => values[key] ?? "");
  switch (filter.type) {
    case "date_range": {
      const preset = first === last ? presetOf(first) : "";
      if (preset) return `${presetLabel(preset)}${withDates ? ` (${datesText(...presetRange(preset)!)})` : ""}`;
      const dates = resolveDates({ _from: first, _to: last });
      return datesText(dates._from, dates._to);
    }
    case "number_range":
      return first && last ? `${first} – ${last}` : first ? `From ${first}` : last ? `Up to ${last}` : "";
    case "multi_enum": {
      const items = parseList(first).map((item) => labels[item] ?? item);
      return items.length > 2 && !withDates ? `${items[0]} +${items.length - 1}` : items.join(", ");
    }
    case "text_contains": return first && `“${first}”`;
    default: return labels[first] ?? first;
  }
}

/** True when a value differs from the filter's default, so that a reset would change something. */
export function isChanged(filter: PanelFilterDef, values: Record<string, string>): boolean {
  const defaults = defaultValues(filter);
  return valueKeys(filter).some((key) => (values[key] ?? "") !== (defaults[key] ?? ""));
}

/** Writes values the way `defaultValue` keeps them; the reverse of `defaultValues`. */
export function toDefault(filter: PanelFilterDef, values: Record<string, string>): string {
  const [first = "", last = ""] = valueKeys(filter).map((key) => values[key]);
  if (valueKeys(filter).length === 1) return first;
  if (first === last && presetOf(first)) return first;
  return first || last ? `${first}..${last}` : "";
}

/** Whether a filter lists values that its own query has to provide. */
export const listsFromQuery = (filter: PanelFilterDef) => filter.type.endsWith("enum") && !filter.options?.length;

/**
 * Text without `{column}` placeholders and a diagram without `${column}` have nothing to query, and neither has a
 * filter panel with only dates, numbers, text or fixed options.
 */
export function needsQuery(panel: Panel): boolean {
  if (panel.chartType === "text") return hasPlaceholders(panel.config.content);
  if (panel.chartType === "mermaid") return fillsDiagram(panel.config.diagram);
  return panel.chartType !== "filter" || (panel.config.filters ?? []).some(listsFromQuery);
}

/** Text or a diagram that only shows what was typed: it has no connection and waits for no filter. */
export const isPlainText = (panel: Panel) => (panel.chartType === "text" || panel.chartType === "mermaid") && !needsQuery(panel);

/** Filter panels in the order of the bar. */
export const inBarOrder = (panels: Panel[]) =>
  panels.filter((panel) => panel.chartType === "filter").sort((a, b) => a.y - b.y || a.x - b.x);

/** Moves a filter panel one place within the bar that shows `shown`. */
export function moveInBar(panels: Panel[], shown: Panel[], id: string, step: -1 | 1): Panel[] {
  const order = inBarOrder(shown).map((panel) => panel.id);
  const from = order.indexOf(id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= order.length) return panels;
  [order[from], order[to]] = [order[to], order[from]];
  return panels.map((panel) => {
    const index = order.indexOf(panel.id);
    return index < 0 ? panel : { ...panel, x: (index % 4) * 3, y: Math.floor(index / 4) * 2, w: 3, h: 2 };
  });
}

/** Dates of a month in weeks that start on Monday; null before the first day. */
export function monthDays(year: number, month: number): Array<string | null> {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  const start = `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}`;
  return [...Array<null>(lead).fill(null), ...Array.from({ length: count }, (_, day) => `${start}-${String(day + 1).padStart(2, "0")}`)];
}

export const monthName = (year: number, month: number) => `${MONTHS[month]} ${year}`;
