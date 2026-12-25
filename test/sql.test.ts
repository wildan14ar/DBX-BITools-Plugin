import { expect, test } from "bun:test";
import { applyFilters, escapeSqlLiteral, renderSql } from "../src/lib/sql";
import type { PanelFilterDef } from "../src/types";

const filters: PanelFilterDef[] = [
  { key: "distributor", column: "distributor", type: "enum" },
  { key: "posting_date", column: "posting_date", type: "date_range" },
];

test("escapes SQL literals", () => {
  expect(escapeSqlLiteral("O'Brien")).toBe("'O''Brien'");
  expect(escapeSqlLiteral("a\\b")).toBe("'a\\\\b'");
});

test("renders filter placeholders without allowing injected quotes to break out", () => {
  const sql = "SELECT * FROM t WHERE status = {{status}} AND created >= {{created_from}}";
  expect(renderSql(sql, { status: "paid", created_from: "2026-01-01" })).toBe(
    "SELECT * FROM t WHERE status = 'paid' AND created >= '2026-01-01'"
  );
  expect(renderSql("SELECT {{x}}", { x: "x' OR 1=1 --" })).toBe("SELECT 'x'' OR 1=1 --'");
});

test("renders optional filter clauses", () => {
  const sql = "SELECT * FROM t WHERE {{?status:status}} AND {{?created_from:created_at}} AND {{?created_to:created_at}}";
  expect(renderSql(sql, {})).toBe("SELECT * FROM t WHERE 1=1 AND 1=1 AND 1=1");
  expect(renderSql(sql, { status: "paid", created_from: "2026-01-01", created_to: "2026-01-31" })).toBe(
    "SELECT * FROM t WHERE status = 'paid' AND created_at >= '2026-01-01' AND created_at < '2026-02-01'"
  );
});

test("rejects unsafe optional filter columns", () => {
  expect(renderSql("WHERE {{?x:bad; DROP}}", { x: "paid" })).toBe("WHERE 1=1");
  expect(renderSql("WHERE {{?x:bad'col}}", { x: "paid" })).toBe("WHERE 1=1");
});

test("injects filters into panel SQL without manual placeholders", () => {
  const sql = "SELECT distributor, posting_date, sum(x) AS n FROM t GROUP BY distributor ORDER BY n";
  expect(applyFilters(sql, filters, {
    distributor: "Acme",
    posting_date_from: "2026-01-01",
    posting_date_to: "2026-01-31",
  })).toBe(
    "SELECT distributor, posting_date, sum(x) AS n FROM t WHERE distributor = 'Acme' " +
    "AND posting_date >= '2026-01-01' AND posting_date < '2026-02-01' GROUP BY distributor ORDER BY n"
  );
});

test("only injects filters for referenced columns and non-empty values", () => {
  expect(applyFilters("SELECT * FROM t", filters, {})).toBe("SELECT * FROM t");
  expect(applyFilters("SELECT distributor FROM t", filters, { distributor: "Acme" })).toBe("SELECT distributor FROM t WHERE distributor = 'Acme'");
  expect(applyFilters("SELECT * FROM t", filters, { distributor: "Acme" })).toBe("SELECT * FROM t WHERE distributor = 'Acme'");
  expect(applyFilters("SELECT other FROM t", filters, { distributor: "Acme" })).toBe("SELECT other FROM t");
  expect(applyFilters("SELECT status FROM t", [{ key: "status", column: "status; DROP", type: "enum" }], { status: "x" }))
    .toBe("SELECT status FROM t");
});

test("ignores malformed date range values", () => {
  const sql = "SELECT * FROM t";
  const range = [{ key: "posted", column: "posted", type: "date_range" }] as PanelFilterDef[];
  expect(applyFilters(sql, range, { posted_from: "2026-12-01", posted_to: "2026-12-31" })).toContain("posted >= '2026-12-01'");
  expect(applyFilters(sql, range, { posted_from: " yesterday' OR 1=1 --" })).toBe(sql);
});

test("injects filters declared on the panel even when SQL omits the column", () => {
  const sql = "SELECT round(sum(netto)) AS omzet FROM sales WHERE posting_date >= today()";
  const region = [{ key: "region", column: "region", type: "enum" }] as PanelFilterDef[];
  expect(applyFilters(sql, region, { region: "Jawa Timur" }, region)).toBe(
    "SELECT round(sum(netto)) AS omzet FROM sales WHERE posting_date >= today() AND region = 'Jawa Timur'"
  );
  expect(applyFilters(sql, region, { region: "Jawa Timur" })).toBe(sql);
});

test("escapes values injected into filters", () => {
  expect(applyFilters("SELECT status FROM t", [{ key: "status", column: "status", type: "enum" }], { status: "x' OR 1=1 --" }))
    .toBe("SELECT status FROM t WHERE status = 'x'' OR 1=1 --'");
});

test("injects number range, multi select and text contains filters", () => {
  const sql = "SELECT * FROM t";
  expect(applyFilters(sql, [{ key: "salary", column: "salary", type: "number_range" }], { salary_from: "100", salary_to: "500" }))
    .toBe("SELECT * FROM t WHERE salary >= 100 AND salary <= 500");
  expect(applyFilters(sql, [{ key: "salary", column: "salary", type: "number_range" }], { salary_from: "abc" }))
    .toBe("SELECT * FROM t");
  expect(applyFilters(sql, [{ key: "dept", column: "dept", type: "multi_enum" }], { dept: "Sales, HR" }))
    .toBe("SELECT * FROM t WHERE dept IN ('Sales', 'HR')");
  expect(applyFilters(sql, [{ key: "name", column: "name", type: "text_contains" }], { name: "x' OR 1=1 --" }))
    .toBe("SELECT * FROM t WHERE lower(name) LIKE lower('%x'' OR 1=1 --%')");
});

const status: PanelFilterDef[] = [{ key: "status", column: "status", type: "enum" }];
const paid = { status: "paid" };
const inject = (sql: string) => applyFilters(sql, status, paid);

test("groups an existing OR before adding a filter", () => {
  expect(inject("SELECT status FROM o WHERE a=1 OR b=2 ORDER BY a"))
    .toBe("SELECT status FROM o WHERE (a=1 OR b=2) AND status = 'paid' ORDER BY a");
  expect(inject("SELECT status FROM o WHERE (a=1 OR b=2)"))
    .toBe("SELECT status FROM o WHERE (a=1 OR b=2) AND status = 'paid'");
});

test("filters the outer query instead of a clause inside a subquery", () => {
  expect(inject("SELECT status FROM (SELECT status FROM o ORDER BY id LIMIT 10) t"))
    .toBe("SELECT status FROM (SELECT status FROM o ORDER BY id LIMIT 10) t WHERE status = 'paid'");
  expect(inject("SELECT status, row_number() OVER (ORDER BY id) FROM o"))
    .toBe("SELECT status, row_number() OVER (ORDER BY id) FROM o WHERE status = 'paid'");
});

test("filters inside a CTE when only the CTE knows the column", () => {
  expect(inject("WITH x AS (SELECT count(*) n FROM o WHERE status <> 'void') SELECT n FROM x"))
    .toBe("WITH x AS (SELECT count(*) n FROM o WHERE status <> 'void' AND status = 'paid') SELECT n FROM x");
  expect(inject("WITH x AS (SELECT status, count(*) n FROM o GROUP BY status) SELECT * FROM x"))
    .toBe("WITH x AS (SELECT status, count(*) n FROM o WHERE status = 'paid' GROUP BY status) SELECT * FROM x");
});

test("filters every UNION branch", () => {
  expect(inject("SELECT status FROM a UNION ALL SELECT status FROM b ORDER BY 1"))
    .toBe("SELECT status FROM a WHERE status = 'paid' UNION ALL SELECT status FROM b WHERE status = 'paid' ORDER BY 1");
});

test("ignores strings and comments when looking for columns and clauses", () => {
  expect(inject("SELECT 'status' AS x FROM o")).toBe("SELECT 'status' AS x FROM o");
  expect(inject("SELECT status FROM o WHERE note = 'order by (' -- limit"))
    .toBe("SELECT status FROM o WHERE note = 'order by (' AND status = 'paid' -- limit");
  expect(inject("SELECT 'paid' AS status, 1 AS n")).toBe("SELECT 'paid' AS status, 1 AS n");
});

test("a date range covers the whole last day and skips impossible dates", () => {
  const range: PanelFilterDef[] = [{ key: "d", column: "d", type: "date_range" }];
  expect(applyFilters("SELECT * FROM t", range, { d_to: "2026-12-31" })).toBe("SELECT * FROM t WHERE d < '2027-01-01'");
  expect(applyFilters("SELECT * FROM t", range, { d_to: "2026-02-31" })).toBe("SELECT * FROM t");
});

test("multi select keeps values that contain commas", () => {
  const multi: PanelFilterDef[] = [{ key: "c", column: "c", type: "multi_enum" }];
  expect(applyFilters("SELECT * FROM t", multi, { c: '["PT Maju, Tbk","CV A"]' }))
    .toBe("SELECT * FROM t WHERE c IN ('PT Maju, Tbk', 'CV A')");
});

test("accepts quoted and qualified columns", () => {
  const run = (column: string, sql: string) => applyFilters(sql, [{ key: "k", column, type: "enum" }], { k: "x" });
  expect(run('"order date"', 'SELECT "order date" FROM t')).toBe(`SELECT "order date" FROM t WHERE "order date" = 'x'`);
  expect(run("o.`a b`", "SELECT o.`a b` FROM o")).toBe("SELECT o.`a b` FROM o WHERE o.`a b` = 'x'");
  for (const bad of ["order date", '"a" OR 1=1', '"a""b"', "a.", "x)--"]) {
    expect(run(bad, "SELECT * FROM t"), bad).toBe("SELECT * FROM t");
  }
});

test("text contains treats % and _ literally", () => {
  const text: PanelFilterDef[] = [{ key: "c", column: "c", type: "text_contains" }];
  expect(applyFilters("SELECT * FROM t", text, { c: "50%_!" }))
    .toBe("SELECT * FROM t WHERE lower(c) LIKE lower('%50!%!_!!%') ESCAPE '!'");
  expect(applyFilters("SELECT * FROM t", text, { c: "50%" }, [], "clickhouse"))
    .toBe("SELECT * FROM t WHERE lower(c) LIKE lower('%50\\\\%%')");
});

test("a column is found as a whole name, wherever it stands", () => {
  const run = (sql: string) => applyFilters(sql, [{ key: "k", column: "city", type: "enum" }], { k: "x" });
  for (const sql of ["SELECT city FROM t", "SELECT a,city FROM t", "SELECT t.city FROM t", "SELECT upper(city) FROM t"]) expect(run(sql)).toBe(`${sql} WHERE city = 'x'`);
  for (const sql of ["SELECT city_id FROM t", "SELECT old_city FROM t", "SELECT capacity FROM t"]) expect(run(sql)).toBe(sql);
});

test("no source file uses a lookbehind, which older macOS cannot load", async () => {
  for await (const file of new Bun.Glob("src/**/*.{ts,tsx}").scan(".")) {
    expect(/\(\?<[=!]/.test(await Bun.file(file).text()), file).toBe(false);
  }
});
