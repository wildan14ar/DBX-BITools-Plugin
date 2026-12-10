import type { PanelFilterDef } from "../types";

// queryData has no parameter binding, so values injected into a SQL template
// must be escaped as literals. The host still enforces a read-only classifier.
export function escapeSqlLiteral(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

const SAFE_COLUMN = /^[A-Za-z_][A-Za-z0-9_.]*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const PLACEHOLDER = /\{\{\s*(\?)?\s*([A-Za-z0-9_.]+)\s*(?::\s*([^}]*?))?\s*\}\}/g;
const CLAUSE_END = /\b(GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET)\b/i;

/**
 * {{key}} renders an escaped literal (legacy behaviour).
 * {{?key:column}} renders `1=1` when empty, otherwise `column = 'value'`.
 * Keys ending in _from/_to use >= / <= for date ranges.
 */
export function renderSql(sql: string, values: Record<string, string>): string {
  return sql.replace(PLACEHOLDER, (_match, optional: string | undefined, key: string, column: string | undefined) => {
    const value = values[key] ?? "";
    if (!optional) return escapeSqlLiteral(value);
    const safeColumn = (column ?? "").trim();
    if (!value || !SAFE_COLUMN.test(safeColumn)) return "1=1";
    const operator = key.endsWith("_from") ? " >= " : key.endsWith("_to") ? " <= " : " = ";
    return `${safeColumn}${operator}${escapeSqlLiteral(value)}`;
  });
}

/** Injects active dashboard filters into panel SQL without writing placeholders. */
export function applyFilters(
  sql: string,
  filters: PanelFilterDef[],
  values: Record<string, string>,
  panelFilters: PanelFilterDef[] = []
): string {
  const declaredHere = new Set(panelFilters.map((filter) => filter.key || filter.column));
  const conditions: string[] = [];
  const selectAll = /\bSELECT\s+(?:DISTINCT\s+)?(?:[A-Za-z_][A-Za-z0-9_.]*\s*\.\s*)?\*/i.test(sql);
  for (const filter of filters) {
    const column = (filter.column || filter.key || "").trim();
    const key = filter.key || column;
    if (!SAFE_COLUMN.test(column)) continue;
    // SELECT * panels and filters declared on this panel can inject unconditionally.
    if (!selectAll && !declaredHere.has(key)) {
      const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (!new RegExp(`\\b${escaped}\\b`, "i").test(sql)) continue;
    }

    const value = values[key] ?? "";
    if (filter.type === "date_range") {
      const from = values[`${key}_from`];
      const to = values[`${key}_to`];
      if (from && ISO_DATE.test(from)) conditions.push(`${column} >= ${escapeSqlLiteral(from)}`);
      if (to && ISO_DATE.test(to)) conditions.push(`${column} <= ${escapeSqlLiteral(to)}`);
    } else if (filter.type === "number_range") {
      const from = values[`${key}_from`] ?? "";
      const to = values[`${key}_to`] ?? "";
      if (from.trim() && Number.isFinite(Number(from))) conditions.push(`${column} >= ${Number(from)}`);
      if (to.trim() && Number.isFinite(Number(to))) conditions.push(`${column} <= ${Number(to)}`);
    } else if (filter.type === "multi_enum") {
      const items = value.split(",").map((item) => item.trim()).filter(Boolean);
      if (items.length) conditions.push(`${column} IN (${items.map(escapeSqlLiteral).join(", ")})`);
    } else if (filter.type === "text_contains") {
      if (value) conditions.push(`lower(${column}) LIKE lower(${escapeSqlLiteral(`%${value}%`)})`);
    } else if (value) {
      conditions.push(`${column} = ${escapeSqlLiteral(value)}`);
    }
  }
  if (!conditions.length) return sql;

  const inner = sql.trim().replace(/;\s*$/, "");
  const stop = inner.search(CLAUSE_END);
  const prefix = (stop >= 0 ? inner.slice(0, stop) : inner).trimEnd();
  const suffix = stop >= 0 ? inner.slice(stop).trimStart() : "";
  const connector = /\bWHERE\b/i.test(prefix) ? "AND" : "WHERE";
  return `${prefix} ${connector} ${conditions.join(" AND ")}${suffix ? ` ${suffix}` : ""}`;
}
