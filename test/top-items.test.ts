import { expect, test } from "bun:test";
import { buildChartOption } from "../src/lib/chart";
import { isSequence, itemCount, topItems } from "../src/lib/top-items";
import type { ChartType, PanelConfig } from "../src/types";

const result = (rows: unknown[][]) => ({ columns: ["name", "value"], rows }) as never;
/** Item 1 is the smallest; the order is not by value. */
const items = (count: number) => Array.from({ length: count }, (_, i) => [`Item ${((i * 7) % count) + 1}`, ((i * 7) % count) + 1]);
const slices = (type: ChartType, config: PanelConfig, rows: unknown[][]) =>
  (buildChartOption(config, type, result(rows)) as { series: Array<{ data: Array<{ name: string; value: number }> }> }).series[0].data;

test("a pie shows five items and joins the rest without losing any amount", () => {
  const data = slices("pie", {}, items(40));
  expect(data).toHaveLength(6);
  expect(data.at(-1)!.name).toBe("Other (35)");
  expect(data.slice(0, 5).map((item) => item.value).sort((a, b) => b - a)).toEqual([40, 39, 38, 37, 36]);
  expect(data.reduce((sum, item) => sum + item.value, 0)).toBe(820);
  expect(slices("pie", {}, items(6)).map((item) => item.name)).not.toContain("Other (1)");
  expect(slices("pie", { limit: 0 }, items(40))).toHaveLength(40);
  expect(slices("pie", { groupOther: false }, items(40))).toHaveLength(5);
});

test("bars show the ten largest in the order of the query or the sort", () => {
  const rows = items(24);
  const top = topItems({}, "bar", rows, 0, 1);
  expect([top.shown, top.total, top.rows.length]).toEqual([10, 24, 10]);
  expect(top.rows).toEqual(rows.filter((row) => Number(row[1]) > 14));
  expect(topItems({ sort: "asc", limit: 3 }, "bar", rows, 0, 1).rows.map((row) => row[1])).toEqual([22, 23, 24]);
});

test("hours, dates and age groups are never cut by default, codes are", () => {
  const hours = Array.from({ length: 24 }, (_, hour) => [hour, (hour * 5) % 7]);
  expect(itemCount({}, "bar", result(hours))).toEqual({ shown: 24, total: 24 });
  expect(itemCount({}, "pie", result(hours))).toEqual({ shown: 5, total: 24 });
  expect(isSequence(["2025-01", "2025-02"])).toBe(true);
  expect(isSequence(["Jan", "Feb", "Mar"])).toBe(true);
  expect(isSequence(["Senin", "Selasa", "Jumat", "Minggu"])).toBe(true);
  expect(isSequence(["Agustus 2026", "Desember 2026"])).toBe(true);
  expect(isSequence(["18-25", "26-35", "36+"])).toBe(true);
  expect(isSequence(["10:00", "11:00"])).toBe(true);
  expect(isSequence(["100234", "100018", "100777"])).toBe(false);
  expect(isSequence(["Marketing", "Sales"])).toBe(false);
  expect(isSequence(["Selatan", "Minuman"])).toBe(false);
});

test("a stacked bar is cut by whole categories and a line not at all", () => {
  const rows = Array.from({ length: 12 }, (_, i) => [["x", i + 1], ["y", 1]].map(([series, value]) => [`C${i}`, value, series])).flat();
  const top = topItems({ stacked: true }, "bar", rows, 0, 1);
  expect(top.rows).toHaveLength(20);
  expect(itemCount({}, "line", result(items(40)))).toBeNull();
});
