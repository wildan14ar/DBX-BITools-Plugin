import type { PanelFilterDef } from "../types";
import { filterKey, isIsoDate, isSafeColumn, nextDay, parseList } from "./filters";

// queryData has no parameter binding, so values injected into a SQL template
// must be escaped as literals. The host still enforces a read-only classifier.
export function escapeSqlLiteral(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

const PLACEHOLDER = /\{\{\s*(\?)?\s*([A-Za-z0-9_.]+)\s*(?::\s*([^}]*?))?\s*\}\}/g;
const CLAUSE_END = /\b(GROUP\s+BY|ORDER\s+BY|HAVING|LIMIT|OFFSET|FETCH\s+(?:FIRST|NEXT)|WINDOW\s+\w+\s+AS|SETTINGS\s+\w+\s*=)/i;
const SET_OPERATOR = /\b(?:UNION(?:\s+(?:ALL|DISTINCT))?|INTERSECT|EXCEPT)\b/gi;
const SELECT_STAR = /\bSELECT\s+(?:DISTINCT\s+)?(?:[A-Za-z_][A-Za-z0-9_.]*\s*\.\s*)?\*/i;
// Quoted strings, quoted identifiers and comments.
const QUOTED = /'(?:[^'\\]|\\[\s\S]|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\//g;

/** `<= date` would drop everything after midnight on a timestamp column. */
const dateUntil = (column: string, date: string) => `${column} < ${escapeSqlLiteral(nextDay(date))}`;

function likeCondition(column: string, value: string, dialect: string): string {
  if (!/[%_]/.test(value)) return `lower(${column}) LIKE lower(${escapeSqlLiteral(`%${value}%`)})`;
  // ClickHouse has no ESCAPE clause; its escape character is always a backslash.
  if (dialect.includes("clickhouse")) {
    return `lower(${column}) LIKE lower(${escapeSqlLiteral(`%${value.replace(/[\\%_]/g, "\\$&")}%`)})`;
  }
  return `lower(${column}) LIKE lower(${escapeSqlLiteral(`%${value.replace(/[!%_]/g, "!$&")}%`)}) ESCAPE '!'`;
}

/**
 * {{key}} renders an escaped literal (legacy behaviour).
 * {{?key:column}} renders `1=1` when empty, otherwise `column = 'value'`.
 * Keys ending in _from/_to use >= / <=; a date in _to includes that whole day.
 */
export function renderSql(sql: string, values: Record<string, string>): string {
  return sql.replace(PLACEHOLDER, (_match, optional: string | undefined, key: string, column: string | undefined) => {
    const value = values[key] ?? "";
    if (!optional) return escapeSqlLiteral(value);
    const safeColumn = (column ?? "").trim();
    if (!value || !isSafeColumn(safeColumn)) return "1=1";
    if (key.endsWith("_to") && isIsoDate(value)) return dateUntil(safeColumn, value);
    const operator = key.endsWith("_from") ? " >= " : key.endsWith("_to") ? " <= " : " = ";
    return `${safeColumn}${operator}${escapeSqlLiteral(value)}`;
  });
}

const blank = (text: string) => " ".repeat(text.length);
// Comments become spaces; quoted text keeps a visible filler so it still counts as content.
const maskQuoted = (token: string) => (/^['"`]/.test(token) ? "\u0001".repeat(token.length) : blank(token));

interface SelectPart {
  depth: number;
  start: number;
  /** This SELECT only: quotes, comments and everything in parentheses are blanked. */
  structure: string;
  /** Like `structure`, but keeps expressions and quoted identifiers; subqueries stay blanked. */
  references: string;
}

/** Splits a query into its SELECTs (CTEs, subqueries, UNION branches) without changing offsets. */
function selectParts(sql: string): SelectPart[] {
  const clean = sql.replace(QUOTED, maskQuoted);
  const named = sql.replace(QUOTED, (token) => (/^["`]/.test(token) ? token : maskQuoted(token)));
  const groups: Array<{ start: number; end: number; depth: number }> = [];
  const open: number[] = [];
  for (let index = 0; index < clean.length; index += 1) {
    if (clean[index] === "(") open.push(index + 1);
    else if (clean[index] === ")" && open.length) {
      groups.push({ start: open.pop()!, end: index, depth: open.length + 1 });
    }
  }
  const isQuery = (group: { start: number; end: number }) =>
    /^\s*(?:SELECT|WITH)\b/i.test(clean.slice(group.start, group.end));

  const parts: SelectPart[] = [];
  for (const scope of [{ start: 0, end: sql.length, depth: 0 }, ...groups.filter(isQuery)]) {
    let structure = clean.slice(scope.start, scope.end);
    let references = named.slice(scope.start, scope.end);
    for (const group of groups) {
      if (group.depth <= scope.depth || group.start < scope.start || group.end > scope.end) continue;
      const from = group.start - scope.start;
      const to = group.end - scope.start;
      structure = structure.slice(0, from) + blank(structure.slice(from, to)) + structure.slice(to);
      if (isQuery(group)) {
        references = references.slice(0, from) + blank(references.slice(from, to)) + references.slice(to);
      }
    }
    let from = 0;
    for (const match of [...structure.matchAll(SET_OPERATOR), null]) {
      const to = match ? match.index : structure.length;
      const part = structure.slice(from, to);
      if (/\bSELECT\b/i.test(part) && /\bFROM\b/i.test(part)) {
        parts.push({
          depth: scope.depth,
          start: scope.start + from,
          structure: part,
          references: references.slice(from, to),
        });
      }
      if (match) from = to + match[0].length;
    }
  }
  return parts;
}

/** Adds a condition to one SELECT, before its GROUP BY / ORDER BY / LIMIT. */
function addCondition(sql: string, part: SelectPart, condition: string): string {
  const stop = part.structure.search(CLAUSE_END);
  const length = (stop >= 0 ? part.structure.slice(0, stop) : part.structure).trimEnd().length;
  const end = part.start + length;
  const where = /\bWHERE\b/i.exec(part.structure.slice(0, length));
  const tail = sql.slice(end);
  const gap = tail && !/^[\s)]/.test(tail) ? " " : "";
  if (!where) return `${sql.slice(0, end)} WHERE ${condition}${gap}${tail}`;
  const bodyStart = part.start + where.index + where[0].length;
  const body = sql.slice(bodyStart, end).trim();
  // AND binds tighter than OR, so an existing OR has to be grouped first.
  const grouped = /\bOR\b/i.test(part.structure.slice(where.index, length)) ? `(${body})` : body;
  return `${sql.slice(0, bodyStart)} ${grouped} AND ${condition}${gap}${tail}`;
}

function filterConditions(filter: PanelFilterDef, column: string, key: string, values: Record<string, string>, dialect: string): string[] {
  const value = values[key] ?? "";
  const from = values[`${key}_from`] ?? "";
  const to = values[`${key}_to`] ?? "";
  const conditions: string[] = [];
  if (filter.type === "date_range") {
    if (isIsoDate(from)) conditions.push(`${column} >= ${escapeSqlLiteral(from)}`);
    if (isIsoDate(to)) conditions.push(dateUntil(column, to));
  } else if (filter.type === "number_range") {
    if (from.trim() && Number.isFinite(Number(from))) conditions.push(`${column} >= ${Number(from)}`);
    if (to.trim() && Number.isFinite(Number(to))) conditions.push(`${column} <= ${Number(to)}`);
  } else if (filter.type === "multi_enum") {
    const items = parseList(value);
    if (items.length) conditions.push(`${column} IN (${items.map(escapeSqlLiteral).join(", ")})`);
  } else if (filter.type === "text_contains") {
    if (value) conditions.push(likeCondition(column, value, dialect));
  } else if (value) {
    conditions.push(`${column} = ${escapeSqlLiteral(value)}`);
  }
  return conditions;
}

/**
 * Injects active dashboard filters into panel SQL without writing placeholders.
 * A filter goes into the outermost SELECT that references its column, and into
 * every branch at that level so UNION queries stay consistent.
 */
export function applyFilters(
  sql: string,
  filters: PanelFilterDef[],
  values: Record<string, string>,
  panelFilters: PanelFilterDef[] = [],
  dialect = ""
): string {
  const declaredHere = new Set(panelFilters.map(filterKey));
  let output = sql;
  for (const filter of filters) {
    const column = (filter.column || filter.key || "").trim();
    const key = filter.key || column;
    if (!isSafeColumn(column)) continue;
    const conditions = filterConditions(filter, column, key, values, dialect);
    if (!conditions.length) continue;

    if (output === sql) output = sql.trim().replace(/;\s*$/, "");
    const parts = selectParts(output);
    const escaped = column.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // No lookbehind: the web view of macOS before 13.3 does not know it.
    const reference = new RegExp(`(?:^|\\W)${escaped}(?!\\w)`, "i");
    let targets = parts.filter((part) => reference.test(part.references));
    // SELECT * panels and filters declared on this panel can inject unconditionally.
    if (!targets.length) targets = parts.filter((part) => SELECT_STAR.test(part.structure));
    if (!targets.length && declaredHere.has(key)) targets = parts;
    const depth = Math.min(...targets.map((part) => part.depth));
    targets = targets.filter((part) => part.depth === depth).sort((a, b) => b.start - a.start);
    // Last SELECT first, so earlier offsets stay valid.
    for (const part of targets) output = addCondition(output, part, conditions.join(" AND "));
  }
  return output;
}

/** Whether a filter changes this query by itself, through its column or a placeholder. */
export function reachesChart(sql: string, filter: PanelFilterDef): boolean {
  const key = filterKey(filter);
  if ([key, `${key}_from`, `${key}_to`].some((name) => sql.includes(`{{${name}}}`) || sql.includes(`{{?${name}:`))) return true;
  const probe = filter.type === "date_range" ? "2000-01-01" : "1";
  const values = { [key]: probe, [`${key}_from`]: probe, [`${key}_to`]: probe };
  return applyFilters(sql, [filter], values) !== sql;
}
