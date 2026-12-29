import { dependentFilters, filterKey, formatList, isIsoDate, parseList, resultColumnName, valueKeys } from "./filters";
import { toNumber } from "./format";
import { mapColumns } from "./map-option";
import type { ChartType, PanelConfig, PanelFilterDef } from "../types";

/** Charts whose marks each stand for one category in `xColumn`. */
const CLICKABLE: ChartType[] = ["bar", "line", "area", "pie", "combo", "funnel", "treemap", "waterfall", "sunburst", "radar", "packedbubble", "map", "mixed", "pareto", "candlestick", "rose"];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** The dashboard filter with the name of this result column. */
function filterForColumn(filters: PanelFilterDef[], column = ""): PanelFilterDef | null {
  if (!column) return null;
  return filters.find((filter) =>
    same(filterKey(filter), column) || same(resultColumnName(filter.column || filterKey(filter)), column)) ?? null;
}

/** The filter a click on a chart sets; by default the one named like its category column. */
export function chartClickFilter(type: ChartType, config: PanelConfig, filters: PanelFilterDef[], columns: string[]): PanelFilterDef | null {
  if (!CLICKABLE.includes(type) || (type === "map" && config.mapType === "flow") || config.clickFilter === "none") return null;
  if (config.clickFilter) return filters.find((filter) => filterKey(filter) === config.clickFilter) ?? null;
  return filterForColumn(filters, columns[markColumn(type, config)]);
}

/** The column that names the marks of a chart. */
export const markColumn = (type: ChartType, config: PanelConfig) => (type === "map" ? mapColumns(config).name : config.xColumn ?? 0);

/** The filter a click on a table cell sets. */
export function cellClickFilter(config: PanelConfig, filters: PanelFilterDef[], column?: string): PanelFilterDef | null {
  return config.clickFilter === "none" ? null : filterForColumn(filters, column);
}

/**
 * Filter values after a click; clicking the active value again clears it.
 * Null when the filter cannot hold the value, such as a month name in a date range.
 */
export function clickValues(filter: PanelFilterDef, filters: PanelFilterDef[], raw: unknown, current: Record<string, string>): Record<string, string> | null {
  const value = String(raw ?? "");
  if (!value) return null;
  const keys = valueKeys(filter);
  let next: string[];
  if (filter.type === "multi_enum") {
    const selected = parseList(current[keys[0]] ?? "");
    next = [formatList(selected.includes(value) ? selected.filter((item) => item !== value) : [...selected, value])];
  } else if (filter.type === "date_range" || filter.type === "number_range") {
    const bound = filter.type === "date_range" ? value.slice(0, 10) : value;
    if (filter.type === "date_range" ? !isIsoDate(bound) : toNumber(bound) === null) return null;
    next = keys.every((key) => current[key] === bound) ? ["", ""] : [bound, bound];
  } else {
    next = [current[keys[0]] === value ? "" : value];
  }
  const result = Object.fromEntries(keys.map((key, index) => [key, next[index]]));
  // Like in the filter panel, a new parent value starts the dependent filters over.
  for (const child of dependentFilters(filters, filterKey(filter))) {
    for (const key of valueKeys(child)) if (current[key]) result[key] = "";
  }
  return result;
}

/** True when the value is part of the active filter. */
export function isActiveValue(filter: PanelFilterDef, raw: unknown, current: Record<string, string>): boolean {
  const value = String(raw ?? "");
  const [first] = valueKeys(filter);
  if (!value || !current[first]) return false;
  if (filter.type === "multi_enum") return parseList(current[first]).includes(value);
  return current[first] === (filter.type === "date_range" ? value.slice(0, 10) : value);
}
