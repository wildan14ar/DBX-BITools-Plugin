import { expect, test } from "bun:test";
import { addPanel, createDashboard, createPanel, duplicateDashboard, duplicatePanel, normalizeState } from "../src/dashboard";
import { createBackup, parseBackup } from "../src/lib/backup";
import { buildChartOption } from "../src/lib/chart";
import { maxRowsOf } from "../src/lib/chart-config";
import { cellClickFilter, chartClickFilter, clickValues } from "../src/lib/click-filter";
import { formatNumber, hasFormat, toNumber } from "../src/lib/format";
import { replacedDashboards } from "../src/lib/history";
import { kpiChange, kpiSummary } from "../src/lib/kpi";
import { readStoredState, writeStoredState } from "../src/lib/storage";
import { cellColor, columnTotal } from "../src/lib/table";
import type { PanelFilterDef, QueryResult } from "../src/types";

const plain = (text: string) => text.replace(/\u00a0/g, " ");
const result = (columns: string[], rows: unknown[][]): QueryResult => ({ columns: columns.map((name) => ({ name })), rows });

test("formats numbers for each style and keeps other text", () => {
  expect(plain(formatNumber("1204500.4", { style: "currency", currency: "IDR", locale: "id-ID" }))).toBe("Rp 1.204.500");
  expect(plain(formatNumber(1_200_000, { style: "currency", compact: true, locale: "id-ID" }))).toBe("Rp 1,2 jt");
  expect(formatNumber(1_200_000, { compact: true, locale: "en-US" })).toBe("1.2M");
  expect(formatNumber(25.3, { style: "percent", locale: "en-US" })).toBe("25.3%");
  expect(formatNumber(0.253, { style: "ratio", decimals: 1, locale: "en-US" })).toBe("25.3%");
  expect(formatNumber("2025-01-02", { style: "number" })).toBe("2025-01-02");
  expect(formatNumber(null, { style: "number" })).toBe("");
  expect(formatNumber(5, { style: "currency", currency: "not a code" })).toBe("5");
  expect(toNumber("12 pcs")).toBeNull();
  expect(hasFormat({ locale: "id-ID" })).toBe(false);
});

test("a chart without a format is unchanged; with one its axis, labels and tooltip follow", () => {
  const rows = result(["m", "v"], [["Jan", 1_200_000]]);
  const bare = buildChartOption({ showLabels: true }, "bar", rows) as any;
  expect(bare.yAxis.axisLabel.formatter).toBeUndefined();
  const option = buildChartOption({ showLabels: true, format: { style: "currency", locale: "id-ID" } }, "bar", rows) as any;
  expect(plain(option.yAxis.axisLabel.formatter(1_200_000))).toBe("Rp 1,2 jt");
  expect(plain(option.tooltip.valueFormatter(1_200_000))).toBe("Rp 1.200.000");
  expect(plain(option.series[0].label.formatter({ value: 1_200_000 }))).toBe("Rp 1.200.000");
  expect(option.xAxis.axisLabel.formatter).toBeUndefined();
});

test("a combo line on its own axis has its own format", () => {
  const rows = result(["m", "a", "b"], [["Jan", 5, 10]]);
  const option = buildChartOption({ format: { style: "currency" }, lineFormat: { style: "percent" } }, "combo", rows) as any;
  expect(option.yAxis[1].axisLabel.formatter(10)).toBe("10%");
  expect(option.series[1].tooltip.valueFormatter(10)).toBe("10%");
  const only = buildChartOption({ format: { style: "currency" } }, "combo", rows) as any;
  expect(only.yAxis[1].axisLabel.formatter).toBeUndefined();
});

test("KPI compares with the previous row, a column or a target", () => {
  const data = result(["now", "other"], [[100, 80], [150, 120], [null, null]]);
  expect(kpiSummary({ compare: "previous_row", sparkline: true }, data)).toEqual({ value: 150, reference: 100, trend: [100, 150] });
  expect(kpiSummary({ compare: "previous_column", compareColumn: 1 }, data)).toEqual({ value: 250, reference: 200, trend: [] });
  expect(kpiSummary({ agg: "last" }, data).value).toBe(150);
  expect(kpiSummary({}, data)).toEqual({ value: 250, reference: null, trend: [] });
  expect(kpiChange({ compare: "previous_row" }, 150, 100)).toEqual({ direction: "up", good: true, ratio: 0.5, difference: 50 });
  expect(kpiChange({ compare: "previous_row", lowerIsBetter: true }, 150, 100).good).toBe(false);
  expect(kpiChange({ compare: "target_column" }, 80, 100)).toMatchObject({ good: false, ratio: 0.8 });
  expect(kpiChange({ compare: "previous_row" }, 5, 0).ratio).toBeNull();
});

test("table totals cover every row and only numeric columns", () => {
  const rows = [["a", "1.5", "2025-01-01"], ["b", 2, "2025-01-02"], ["c", null, "2025-01-03"]];
  expect(columnTotal(rows, 1)).toBe(3.5);
  expect(columnTotal(rows, 0)).toBeNull();
  expect(columnTotal(rows, 2)).toBeNull();
});

test("the first matching rule colors a cell", () => {
  const rules = [
    { column: 0, op: "<" as const, compareColumn: 1, color: "critical" as const },
    { column: 0, op: ">=" as const, value: "100", color: "good" as const },
  ];
  expect(cellColor(rules, [90, 95], 0)).toBe("critical");
  expect(cellColor(rules, ["120", 95], 0)).toBe("good");
  expect(cellColor(rules, [97, 95], 0)).toBeUndefined();
  expect(cellColor(rules, [null, 95], 0)).toBeUndefined();
  expect(cellColor([{ column: 0, op: "=", value: "late", color: "warning" }], ["late"], 0)).toBe("warning");
});

const filters: PanelFilterDef[] = [
  { key: "region", column: "o.region", type: "enum" },
  { key: "city", column: "city", type: "multi_enum", dependsOn: "region" },
  { key: "day", column: "order_date", type: "date_range" },
];

test("a click finds the filter by column name unless told otherwise", () => {
  expect(chartClickFilter("bar", {}, filters, ["Region", "total"])?.key).toBe("region");
  expect(chartClickFilter("bar", {}, filters, ["label", "total"])).toBeNull();
  expect(chartClickFilter("bar", { clickFilter: "region" }, filters, ["label"])?.key).toBe("region");
  expect(chartClickFilter("bar", { clickFilter: "none" }, filters, ["region"])).toBeNull();
  expect(chartClickFilter("gauge", {}, filters, ["region"])).toBeNull();
  expect(cellClickFilter({}, filters, "order_date")?.key).toBe("day");
});

test("a click sets, extends and clears filter values", () => {
  const [region, city, day] = filters;
  expect(clickValues(region, filters, "West", { city: "Bandung" })).toEqual({ region: "West", city: "" });
  expect(clickValues(region, filters, "West", { region: "West" })).toEqual({ region: "" });
  expect(clickValues(city, filters, "Solo", { city: "Bandung" })).toEqual({ city: "Bandung,Solo" });
  expect(clickValues(city, filters, "Solo", { city: "Bandung,Solo" })).toEqual({ city: "Bandung" });
  expect(clickValues(day, filters, "2025-01-02T00:00:00", {})).toEqual({ day_from: "2025-01-02", day_to: "2025-01-02" });
  expect(clickValues(day, filters, "Jan", {})).toBeNull();
  expect(clickValues(region, filters, null, {})).toBeNull();
});

test("rows to load default to 1000 and stop at the DBX limit", () => {
  expect(maxRowsOf({})).toBe(1000);
  expect(maxRowsOf({ maxRows: 99_999 })).toBe(5000);
  expect(maxRowsOf({ maxRows: -1 })).toBe(1000);
});

test("copies get new ids and share nothing with the original", () => {
  const panels = [createPanel("bar", { id: "a", title: "Sales", y: 3, h: 5 })];
  const [, copy] = duplicatePanel(panels, "a");
  expect(copy).toMatchObject({ title: "Sales (copy)", y: 8 });
  copy.config.xColumn = 9;
  expect(panels[0].config.xColumn).toBe(0);
  const dashboard = { ...createDashboard("D"), panels };
  const twin = duplicateDashboard(dashboard, 5);
  expect(twin.id).not.toBe(dashboard.id);
  expect(twin.panels[0].id).not.toBe("a");
});

test("a dashboard keeps more than 50 panels and its own refresh interval", () => {
  let panels = [createPanel("kpi")];
  for (let i = 0; i < 80; i += 1) panels = addPanel(panels, "kpi");
  const state = normalizeState({ refreshIntervalMs: 0, dashboards: [{ ...createDashboard("Big"), panels, refreshIntervalMs: 300_000 }, createDashboard("B")] });
  expect(state.dashboards[0].panels).toHaveLength(81);
  expect(state.dashboards[0].refreshIntervalMs).toBe(300_000);
  expect("refreshIntervalMs" in state.dashboards[1]).toBe(false);
  expect(state.refreshIntervalMs).toBe(0);
});

test("a backup of all dashboards can be imported again", () => {
  const dashboards = Array.from({ length: 60 }, (_, i) => ({ ...createDashboard(`D${i}`), refreshIntervalMs: 0 }));
  const state = normalizeState({ dashboards, refreshIntervalMs: 0 });
  const parsed = parseBackup(createBackup(state));
  expect(parsed?.kind).toBe("full");
  expect(parsed?.state.dashboards).toEqual(state.dashboards);
});

test("versions are kept for changed and deleted dashboards only", () => {
  const make = (id: string, title: string) => ({ ...createDashboard(title), id, panels: [createPanel("bar", { id: `${id}p` })] });
  const before = normalizeState({ dashboards: [make("a", "A"), make("b", "B"), make("c", "C")] });
  const after = { ...before, dashboards: [{ ...before.dashboards[0], order: 9 }, { ...before.dashboards[1], title: "New" }] };
  expect(replacedDashboards(before, after).map((item) => item.title)).toEqual(["B", "C"]);
});

test("a chunked save leaves no outdated copy, and broken chunks never read as empty", async () => {
  const data: Record<string, unknown> = { dashboard: { dashboards: [] } };
  const storage = {
    get: async (key: string) => data[key],
    set: async (key: string, value: unknown) => { data[key] = value; },
    delete: async (key: string) => { delete data[key]; },
  };
  await writeStoredState(storage, { dashboards: [{ id: "d", text: "x".repeat(300_000) }] });
  expect("dashboard" in data).toBe(false);
  delete data["dashboard:chunk:1"];
  await expect(readStoredState(storage)).rejects.toThrow("could not be read");
  data["dashboard:chunk:1"] = '"broken';
  await expect(readStoredState(storage)).rejects.toThrow("could not be read");
});
