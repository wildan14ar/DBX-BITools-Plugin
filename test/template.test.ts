import { expect, test } from "bun:test";
import { applyTemplate, templateColumns } from "../src/lib/template";
import { createPanel } from "../src/dashboard";
import { needsQuery } from "../src/lib/filter-text";
import { waitingPanels } from "../src/lib/required";
import type { Dashboard } from "../src/types";

const result = {
  columns: [{ name: "kota" }, { name: "Jumlah" }, { name: "PERIODE" }],
  rows: [["Jakarta", 150, "2025-01"]],
};

test("replaces {column} with the first row's value", () => {
  expect(applyTemplate("Terdapat {Jumlah} gudang di {kota}.", result)).toBe("Terdapat 150 gudang di Jakarta.");
});

test("matches column names case-insensitively", () => {
  expect(applyTemplate("Periode: {periode}", result)).toBe("Periode: 2025-01");
});

test("leaves unknown placeholders as-is", () => {
  expect(applyTemplate("{unknown} tetap", result)).toBe("{unknown} tetap");
});

test("returns the original text when there is no result", () => {
  expect(applyTemplate("{kota}", undefined)).toBe("{kota}");
});

test("returns the original text when there are no rows", () => {
  expect(applyTemplate("{kota}", { columns: [{ name: "kota" }], rows: [] })).toBe("{kota}");
});

test("replaces multiple occurrences of the same placeholder", () => {
  expect(applyTemplate("{kota} dan {kota}", result)).toBe("Jakarta dan Jakarta");
});

test("templateColumns lists non-empty column names", () => {
  expect(templateColumns(result)).toEqual(["kota", "Jumlah", "PERIODE"]);
  expect(templateColumns(undefined)).toEqual([]);
  // resultColumns auto-names empty columns as "Column N", so they pass through
  expect(templateColumns({ columns: [{ name: "a" }, { name: "" }, { name: "  " }], rows: [[1, 2, 3]] })).toEqual(["a", "Column 2", "Column 3"]);
});

test("handles empty values", () => {
  const empty = { columns: [{ name: "a" }], rows: [[null]] };
  expect(applyTemplate("x{a}y", empty)).toBe("xy");
});

test("text with placeholders queries, waits for required filters and keeps its connection", () => {
  const live = createPanel("text", { id: "live", config: { content: "Total {total}" }, sql: "SELECT count(*) AS total FROM t WHERE {{?dept:d.dept}}" });
  const plain = createPanel("text", { id: "plain", config: { content: "Tanpa angka" } });
  expect(needsQuery(live)).toBe(true);
  expect(needsQuery(live)).toBe(true); // the pattern keeps no position between calls
  expect(needsQuery(plain)).toBe(false);
  const bar = createPanel("filter", { id: "f", config: { filters: [{ key: "dept", column: "d.dept", type: "enum", required: true }] } });
  const dashboard = { id: "d", title: "D", folderId: "", order: 0, panels: [bar, live, plain] } as Dashboard;
  expect(Object.keys(waitingPanels(dashboard, {}))).toEqual(["live"]);
  expect(waitingPanels(dashboard, { dept: "IT" })).toEqual({});
});
