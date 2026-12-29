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

const tab: PanelFilterDef[] = [{ key: "d", column: "d", type: "enum" }];
const onDay = (sql: string) => applyFilters(sql, tab, { d: "x" });

test("SELECT * is left alone when its columns are known and the filter is not one of them", () => {
  for (const sql of [
    "SELECT * FROM (VALUES ('a', 1)) t(city, n)",
    "SELECT * FROM (SELECT city, COUNT(*) AS n FROM o GROUP BY city) s",
    "WITH s AS (SELECT city FROM o) SELECT * FROM s",
    "WITH s(city) AS (SELECT c FROM o) SELECT s.* FROM s ORDER BY 1",
    "SELECT * FROM (SELECT * FROM (VALUES (1)) v(n)) s",
    "WITH RECURSIVE r AS (SELECT 1 AS n UNION ALL SELECT * FROM r) SELECT * FROM r",
  ]) expect(onDay(sql), sql).toBe(sql);
});

test("SELECT * still takes the filter when a table can have the column", () => {
  expect(onDay("SELECT * FROM (SELECT * FROM o) s")).toBe("SELECT * FROM (SELECT * FROM o) s WHERE d = 'x'");
  expect(onDay("WITH s AS (SELECT * FROM o) SELECT * FROM s LIMIT 5")).toBe("WITH s AS (SELECT * FROM o) SELECT * FROM s WHERE d = 'x' LIMIT 5");
  expect(onDay("SELECT * FROM (SELECT city FROM a) s JOIN o ON o.city = s.city"))
    .toBe("SELECT * FROM (SELECT city FROM a) s JOIN o ON o.city = s.city WHERE d = 'x'");
  expect(onDay("SELECT * FROM shop.o, (SELECT 1 AS n) s")).toBe("SELECT * FROM shop.o, (SELECT 1 AS n) s WHERE d = 'x'");
});

test("a column that is only an alias is filtered where the alias can be used", () => {
  expect(onDay("SELECT COUNT(*) FROM (SELECT DATE(ts) AS d FROM o) s"))
    .toBe("SELECT COUNT(*) FROM (SELECT DATE(ts) AS d FROM o) s WHERE d = 'x'");
  expect(onDay("SELECT SUM(n) FROM (SELECT DATE(ts) AS d, COUNT(*) AS n FROM o GROUP BY d) s ORDER BY 1"))
    .toBe("SELECT SUM(n) FROM (SELECT DATE(ts) AS d, COUNT(*) AS n FROM o GROUP BY d) s WHERE d = 'x' ORDER BY 1");
  expect(onDay('WITH s AS (SELECT DATE(ts) AS "d" FROM o) SELECT COUNT(*) FROM s'))
    .toBe('WITH s AS (SELECT DATE(ts) AS "d" FROM o) SELECT COUNT(*) FROM s WHERE d = \'x\'');
  expect(onDay("SELECT COUNT(*) FROM (SELECT d FROM a UNION ALL SELECT day AS d FROM b) s"))
    .toBe("SELECT COUNT(*) FROM (SELECT d FROM a UNION ALL SELECT day AS d FROM b) s WHERE d = 'x'");
});

test("a real column behind an alias of the same name is still filtered inside", () => {
  expect(onDay("SELECT COUNT(*) FROM (SELECT o.d AS d FROM o) s")).toBe("SELECT COUNT(*) FROM (SELECT o.d AS d FROM o WHERE d = 'x') s");
  // Nothing reads this query, so it stays as it was.
  expect(onDay("SELECT DATE(ts) AS d, COUNT(*) FROM o GROUP BY d")).toBe("SELECT DATE(ts) AS d, COUNT(*) FROM o WHERE d = 'x' GROUP BY d");
});

test("an alias made in several layers is filtered once, in the last reader", () => {
  expect(onDay("WITH a AS (SELECT x AS d FROM o), b AS (SELECT y AS d FROM a) SELECT COUNT(*) FROM b"))
    .toBe("WITH a AS (SELECT x AS d FROM o), b AS (SELECT y AS d FROM a) SELECT COUNT(*) FROM b WHERE d = 'x'");
});

test("conditions at different depths do not shift each other", () => {
  expect(onDay("WITH a AS (SELECT x AS d FROM o), b AS (SELECT n FROM a WHERE n > 1 OR n < 0) SELECT COUNT(*) FROM a WHERE n IN (SELECT n FROM b) OR n = 2"))
    .toBe("WITH a AS (SELECT x AS d FROM o), b AS (SELECT n FROM a WHERE (n > 1 OR n < 0) AND d = 'x') SELECT COUNT(*) FROM a WHERE (n IN (SELECT n FROM b) OR n = 2) AND d = 'x'");
});

test("ClickHouse keeps an alias filter inside, where it works", () => {
  expect(applyFilters("SELECT COUNT(*) FROM (SELECT DATE(ts) AS d FROM o) s", tab, { d: "x" }, [], "clickhouse"))
    .toBe("SELECT COUNT(*) FROM (SELECT DATE(ts) AS d FROM o WHERE d = 'x') s");
});
