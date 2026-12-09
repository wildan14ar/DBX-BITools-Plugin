import { expect, test } from "bun:test";
import { backupSchema, filterValueSchema, queryResultSchema } from "../src/lib/validation";

test("backup envelope requires the expected shape", () => {
  expect(backupSchema.safeParse({
    app: "io.github.wildan14ar.bitools", schemaVersion: 1, kind: "full",
    folders: [], dashboards: [], activeDashboardId: "", filterValues: {},
  }).success).toBe(true);
  expect(backupSchema.safeParse({ app: "x", schemaVersion: 2, folders: [], dashboards: [] }).success).toBe(false);
  expect(backupSchema.safeParse({
    app: "x", schemaVersion: 1, folders: [], dashboards: [], activeDashboardId: "",
    filterValues: { x: "a".repeat(501) },
  }).success).toBe(false);
});

test("query result accepts catalog and column/row shapes", () => {
  expect(queryResultSchema.safeParse({ databases: ["main"] }).success).toBe(true);
  const parsed = queryResultSchema.parse({ columns: [{ name: "n" }], rows: [[1, null]] });
  expect(parsed.rows).toEqual([[1, null]]);
  expect(queryResultSchema.safeParse({ columns: "bad", rows: [] }).success).toBe(false);
});

test("filter values are bounded strings", () => {
  expect(filterValueSchema.safeParse("Jawa Timur").success).toBe(true);
  expect(filterValueSchema.safeParse("a".repeat(501)).success).toBe(false);
  expect(filterValueSchema.safeParse(42).success).toBe(false);
});
