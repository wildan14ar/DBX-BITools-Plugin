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
    "SELECT * FROM t WHERE status = 'paid' AND created_at >= '2026-01-01' AND created_at <= '2026-01-31'"
  );
});

test("rejects unsafe optional filter columns", () => {
  expect(renderSql("WHERE {{?x:bad; DROP}}", { x: "paid" })).toBe("WHERE 1=1");
  expect(renderSql("WHERE {{?x:bad'col}}", { x: "paid" })).toBe("WHERE 1=1");
});

test("injects filters into panel SQL without manual placeholders", () => {
  const sql = "SELECT distributor, posting_date, sum(x) AS n FROM t GROUP BY distributor ORDER BY n";
  expect(applyFilters(sql, filters, {
    distributor: "Auctus",
    posting_date_from: "2026-01-01",
    posting_date_to: "2026-01-31",
  })).toBe(
    "SELECT distributor, posting_date, sum(x) AS n FROM t WHERE distributor = 'Auctus' " +
    "AND posting_date >= '2026-01-01' AND posting_date <= '2026-01-31' GROUP BY distributor ORDER BY n"
  );
});

test("only injects filters for referenced columns and non-empty values", () => {
  expect(applyFilters("SELECT * FROM t", filters, {})).toBe("SELECT * FROM t");
  expect(applyFilters("SELECT distributor FROM t", filters, { distributor: "Auctus" })).toBe("SELECT distributor FROM t WHERE distributor = 'Auctus'");
  expect(applyFilters("SELECT * FROM t", filters, { distributor: "Auctus" })).toBe("SELECT * FROM t WHERE distributor = 'Auctus'");
  expect(applyFilters("SELECT other FROM t", filters, { distributor: "Auctus" })).toBe("SELECT other FROM t");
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
