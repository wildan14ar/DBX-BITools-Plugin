import { expect, test } from "bun:test";
import { buildChartOption } from "../src/lib/chart";
import { computePivot } from "../src/components/charts/table-pivot";
import { naturalOrder } from "../src/lib/natural-order";
import type { ChartType, PanelConfig, QueryResult } from "../src/types";

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour));
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const shuffled = (names: string[]) => [...names].sort();
const build = (type: ChartType, config: PanelConfig, rows: unknown[][]) =>
  buildChartOption(config, type, { columns: ["a", "b", "c"], rows } as QueryResult) as Record<string, any>;

test("names follow the order people count them in", () => {
  for (const names of [
    HOURS, DAYS, ["-10", "-2", "0", "1.25", "1.5", "12"],
    ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"], ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"],
    ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
    ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"],
    ["Nov 2025", "Dec 2025", "Jan 2026", "Feb 2026"], ["2025-12", "2026-01", "2026-10"],
    ["Week 2", "Week 10"], ["9:00", "10:00"], ["<18", "18-25", "26-40", "65+"],
    ["Barat", "Selatan", "Timur"], ["Fri", "Monitor", "Sat"], ["1", "2", ""],
  ]) expect(naturalOrder(shuffled(names))).toEqual(names);
  expect(naturalOrder(["b", "a", "b"])).toEqual(["a", "b"]);
  expect(naturalOrder([])).toEqual([]);
});

test("a heatmap orders hours and days, and keeps each value in its cell", () => {
  const rows = shuffled(DAYS).flatMap((day) => shuffled(HOURS).map((hour) => [Number(hour), day, DAYS.indexOf(day) * 100 + Number(hour)]));
  const option = build("heatmap", {}, rows);
  expect(option.xAxis.data).toEqual(HOURS);
  expect(option.yAxis.data).toEqual(DAYS);
  expect(option.yAxis.inverse).toBe(true);
  for (const [x, y, value] of option.series[0].data) expect(value).toBe(y * 100 + x);
  expect(build("heatmap", {}, rows.map(([hour, day, value]) => [day, hour, value])).yAxis.inverse).toBe(false);
});

test("pivot tables, stacked series and scatter groups use the same order", () => {
  const rows = [["Sun", 10, 1], ["Mon", 2, 2], ["Fri", 1, 4]];
  const pivot = computePivot({ columns: ["d", "h", "v"], rows } as QueryResult, 0, 1, 2, "sum");
  expect([pivot.rowVals, pivot.colVals]).toEqual([["Mon", "Fri", "Sun"], ["1", "2", "10"]]);
  expect(pivot.cells).toEqual([[0, 2, 0], [4, 0, 0], [0, 0, 1]]);
  const names = (option: Record<string, any>) => option.series.map((item: { name: string }) => item.name);
  expect(names(build("bar", { xColumn: 1, yColumn: 2, seriesColumn: 0, stacked: true }, rows))).toEqual(["Mon", "Fri", "Sun"]);
  expect(names(build("scatter", { xColumn: 1, yColumn: 2, colorColumn: 0 }, rows))).toEqual(["Mon", "Fri", "Sun"]);
});

test("a pie makes room for its legend", () => {
  const rows = [["Card", 5], ["Cash", 3]];
  const shown = build("pie", { legend: true }, rows);
  expect(shown.legend).toMatchObject({ show: true, type: "scroll" });
  expect(shown.series[0].top).toBeGreaterThanOrEqual(20);
  expect(build("pie", {}, rows).series[0].top).toBe(0);
});

test("charts with axes make room for their legend on one line", () => {
  const rows = [["a", 1, "x"], ["a", 2, "y"], ["b", 3, "x"]];
  const top = (type: ChartType, config: PanelConfig) => build(type, config, rows).grid.top;
  const stacked = { yColumn: 1, seriesColumn: 2, stacked: true };
  for (const [type, config] of [["area", stacked], ["bar", { ...stacked, barOrientation: "horizontal" }], ["combo", {}], ["scatter", { xColumn: 1, yColumn: 1, colorColumn: 2 }]] as Array<[ChartType, PanelConfig]>) {
    expect(build(type, config, rows).legend).toMatchObject({ show: true, type: "scroll" });
    expect(top(type, config), type).toBeGreaterThan(24);
    expect(top(type, { ...config, legend: false }), type).toBeLessThanOrEqual(20);
  }
});
