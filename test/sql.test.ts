import { expect, test } from "bun:test";
import { escapeSqlLiteral, renderSql } from "../src/lib/sql";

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
