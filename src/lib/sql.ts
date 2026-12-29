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
  /** Where the query or subquery that holds this SELECT begins; UNION branches share it. */
  scope: number;
  start: number;
  /** This SELECT only: quotes, comments and everything in parentheses are blanked. */
  structure: string;
  /** Like `structure`, but keeps expressions and quoted identifiers; subqueries stay blanked. */
  references: string;
  /** What FROM and JOIN read. */
  sources: Source[];
}

/** A subquery or CTE by its scope, or whether anything else can have columns the SQL does not show. */
type Source = number | "open" | "closed";

const SOURCE = /(?:\bFROM\b|\bJOIN\b|,)\s*(?:(?:LATERAL|ONLY)\b\s*)?(\(|[^\s(),;]+(\s*\()?)/gi;
/** `) t(a, b)` names every column. */
const COLUMN_LIST = /^\s*(?:AS\s+)?(?!(?:WHERE|ON|USING|HAVING)\b)[\w\u0001]+\s*\(/i;
const CTE_NAME = /([\w$]+|"[^"]+"|`[^`]+`)\s*(\([^()]*\)\s*)?AS\s+(?:(?:NOT\s+)?MATERIALIZED\s*)?$/i;
const unquote = (name: string) => name.replace(/["`]/g, "").toLowerCase();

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

  const ctes = new Map<string, Source>();
  for (const group of groups.filter(isQuery)) {
    const name = CTE_NAME.exec(named.slice(Math.max(0, group.start - 400), group.start - 1));
    if (name) ctes.set(unquote(name[1]), name[2] ? "closed" : group.start);
  }
  /** Reads the FROM clause of one SELECT; `offset` is where its structure begins. */
  const sourcesOf = (structure: string, offset: number): Source[] => {
    const begin = structure.search(/\bFROM\b/i);
    const length = structure.slice(begin).search(new RegExp(`\\bWHERE\\b|${CLAUSE_END.source}`, "i"));
    const from = structure.slice(begin, length < 0 ? undefined : begin + length);
    return [...from.matchAll(SOURCE)].map((match): Source => {
      const end = offset + begin + match.index + match[0].length;
      const name = match[1];
      const group = name.endsWith("(") ? groups.find((item) => item.start === end) : undefined;
      if (group && COLUMN_LIST.test(clean.slice(group.end + 1))) return "closed";
      if (name !== "(") return group ? "open" : ctes.get(unquote(named.slice(end - name.length, end))) ?? "open";
      if (!group) return "open";
      if (isQuery(group)) return group.start;
      return /^\s*VALUES\b/i.test(clean.slice(group.start, group.end)) ? "closed" : "open";
    });
  };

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
          scope: scope.start,
          start: scope.start + from,
          structure: part,
          references: references.slice(from, to),
          sources: sourcesOf(part, scope.start + from),
        });
      }
      if (match) from = to + match[0].length;
    }
  }
  return parts;
}

/** Whether `SELECT *` here can return a column that the SQL does not name. */
function isOpen(part: SelectPart, parts: SelectPart[], seen: number[] = []): boolean {
  return SELECT_STAR.test(part.structure) && part.sources.some((source) => {
    if (typeof source !== "number") return source === "open";
    return !seen.includes(source) && parts.some((item) => item.scope === source && isOpen(item, parts, [...seen, source]));
  });
}

/** Whether this SELECT only makes the column, as in `DATE(ts) AS day`; its own WHERE cannot use that name. */
function isAliasOnly(part: SelectPart, reference: RegExp): boolean {
  const stop = part.structure.search(CLAUSE_END);
  const text = stop < 0 ? part.references : part.references.slice(0, stop);
  const found = [...text.matchAll(new RegExp(reference.source, "gi"))];
  // The match begins with the character before the name, a space or an opening quote.
  return found.length > 0 && found.every((match) => /\bAS\s*$/i.test(part.structure.slice(0, match.index + 1).replace(/\u0001$/, "")));
}

/**
 * Moves the targets of a subquery or CTE that makes the column itself to the
 * SELECTs that read it. Without a reader they stay where they are.
 */
function whereUsable(targets: SelectPart[], parts: SelectPart[], reference: RegExp): SelectPart[] {
  const made = new Set(targets.filter((part) => isAliasOnly(part, reference)).map((part) => part.scope));
  const moved = targets.flatMap((part) => {
    if (!made.has(part.scope)) return [part];
    const readers = parts.filter((item) => item.scope !== part.scope && item.sources.includes(part.scope));
    // A reader that makes the column again is itself moved to its own readers.
    return readers.length ? readers.filter((item) => !made.has(item.scope)) : [part];
  });
  return [...new Set(moved)];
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
 * every branch at that level so UNION queries stay consistent. A column that a
 * subquery only makes with AS is filtered in the query around it.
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
    // SELECT * from a table can have the column; a filter declared on this panel says it does.
    if (!targets.length) targets = parts.filter((part) => isOpen(part, parts));
    if (!targets.length && declaredHere.has(key)) targets = parts;
    const depth = Math.min(...targets.map((part) => part.depth));
    targets = targets.filter((part) => part.depth === depth);
    // ClickHouse takes an alias in WHERE, so there the condition can stay inside.
    if (!dialect.includes("clickhouse")) targets = whereUsable(targets, parts, reference);
    // Read again after each change: a target can lie inside another one. The order of the SELECTs stays.
    for (const index of targets.map((part) => parts.indexOf(part))) {
      output = addCondition(output, selectParts(output)[index], conditions.join(" AND "));
    }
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
