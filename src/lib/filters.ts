import type { Panel, PanelFilterDef } from "../types";

/** Reads `a, b` or, for values that contain commas, a JSON array of strings. */
export function parseList(text: string): string[] {
  if (text.trim().startsWith("[")) {
    try {
      const items: unknown = JSON.parse(text);
      if (Array.isArray(items)) return items.map(String).filter(Boolean);
    } catch { /* not JSON: read it as a plain list */ }
  }
  return text.split(",").map((item) => item.trim()).filter(Boolean);
}

export function formatList(items: string[], separator = ","): string {
  const plain = items.every((item) => !item.includes(",") && !item.startsWith("[") && item === item.trim());
  return plain ? items.join(separator) : JSON.stringify(items);
}

const IDENTIFIER = /^(?:[A-Za-z_][A-Za-z0-9_]*|"[^"]+"|`[^`]+`|\[[^\]]+\])$/;

function identifierParts(column: string): string[] {
  return column.match(/"[^"]*"|`[^`]*`|\[[^\]]*\]|[^.]+/g) ?? [];
}

/** Plain or quoted identifiers, optionally qualified: `status`, `o.status`, `"order date"`. */
export function isSafeColumn(column: string): boolean {
  const parts = identifierParts(column);
  return parts.length > 0 && parts.join(".") === column && parts.every((part) => IDENTIFIER.test(part));
}

/** The name a column has in the query result: without table prefix and quotes. */
export function resultColumnName(column: string): string {
  return (identifierParts(column).at(-1) ?? "").replace(/^["`[]|["`\]]$/g, "");
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
}

export function nextDay(value: string): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

export const filterKey = (filter: PanelFilterDef) => filter.key || filter.column;

const isRange = (filter: PanelFilterDef) => filter.type === "date_range" || filter.type === "number_range";

/** Storage keys a filter writes to. */
export function valueKeys(filter: PanelFilterDef): string[] {
  const key = filterKey(filter);
  return isRange(filter) ? [`${key}_from`, `${key}_to`] : [key];
}

/** Initial values from `defaultValue`; ranges are written as `from..to`, either side optional, or as a relative period. */
export function defaultValues(filter: PanelFilterDef): Record<string, string> {
  if (!filter.defaultValue || !filterKey(filter)) return {};
  const text = filter.defaultValue.trim();
  if (filter.type === "date_range" && text.startsWith("@")) {
    return Object.fromEntries(valueKeys(filter).map((key) => [key, text]));
  }
  const parts = isRange(filter) ? filter.defaultValue.split("..") : [filter.defaultValue];
  return Object.fromEntries(valueKeys(filter)
    .map((key, index) => [key, (parts[index] ?? "").trim()])
    .filter(([, value]) => value));
}

/** The filters declared by the panels of a dashboard; the first one with a key wins. */
export function dashboardFilters(panels: Panel[]): PanelFilterDef[] {
  const found = new Map<string, PanelFilterDef>();
  for (const filter of panels.flatMap((panel) => panel.config.filters ?? [])) {
    const key = filterKey(filter);
    if (key && !found.has(key)) found.set(key, { ...filter, key, column: filter.column || key });
  }
  return [...found.values()];
}

/** What to show for each value of a filter with a `labelColumn`. */
export function valueLabels(filter: PanelFilterDef, columns: string[], rows: unknown[][]): Record<string, string> {
  const labels: Record<string, string> = {};
  if (!filter.labelColumn || filter.options?.length) return labels;
  const value = columns.indexOf(resultColumnName(filter.column || filterKey(filter)));
  const label = columns.indexOf(resultColumnName(filter.labelColumn));
  if (value < 0 || label < 0) return labels;
  for (const row of rows) {
    const key = String(row[value] ?? "");
    const text = String(row[label] ?? "").trim();
    if (key && text) labels[key] ??= text;
  }
  return labels;
}

/** Filters that depend on `key`, directly or through another filter. */
export function dependentFilters(filters: PanelFilterDef[], key: string): PanelFilterDef[] {
  const found: PanelFilterDef[] = [];
  const queue = [key];
  while (queue.length) {
    const parent = queue.shift();
    for (const filter of filters) {
      if (filter.dependsOn !== parent || found.includes(filter) || filterKey(filter) === key) continue;
      found.push(filter);
      queue.push(filterKey(filter));
    }
  }
  return found;
}

/** Selectable options: the static list, or distinct result values narrowed by the parent filter. */
export function filterOptions(
  filter: PanelFilterDef,
  filters: PanelFilterDef[],
  values: Record<string, string>,
  columns: string[],
  rows: unknown[][]
): string[] {
  if (filter.options?.length) return filter.options;
  const indexOf = (item: PanelFilterDef) => columns.indexOf(resultColumnName(item.column || filterKey(item)));
  const index = indexOf(filter);
  if (index < 0) return [];
  let source = rows;
  const parent = filter.dependsOn ? filters.find((item) => filterKey(item) === filter.dependsOn) : undefined;
  const parentValue = parent ? values[filterKey(parent)] : "";
  const parentIndex = parent ? indexOf(parent) : -1;
  if (parent && parentValue && parentIndex >= 0) {
    const allowed = parent.type === "multi_enum" ? parseList(parentValue) : [parentValue];
    source = rows.filter((row) => allowed.includes(String(row[parentIndex] ?? "")));
  }
  return [...new Set(source
    .map((row) => row[index])
    .filter((value) => value !== null && value !== undefined && value !== "")
    .map(String))];
}
