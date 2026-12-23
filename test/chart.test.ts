import { expect, test } from "bun:test";
import { buildChartOption, pageSlice, resultColumns } from "../src/lib/chart";
import { configForType } from "../src/lib/chart-config";
import { CHART_TYPES, defaultConfig } from "../src/dashboard";
import catalog from "../engine/src/chart-config.json";
import type { ChartType, PanelConfig, QueryResult } from "../src/types";

const result: QueryResult = {
  columns: [{ name: "month", dataType: "text" }, { name: "value", dataType: "int8" }],
  rows: [["Jan", 12], ["Feb", 19]],
};

test("always produces visible table column names", () => {
  expect(resultColumns(result)).toEqual(["month", "value"]);
  expect(resultColumns({ columns: [{ name: "" }], rows: [["A"]] })).toEqual(["Column 1"]);
  expect(resultColumns({ columns: [], rows: [["A", "B"]] })).toEqual(["Column 1", "Column 2"]);
});

test("builds a bar option with category axis", () => {
  const option = buildChartOption({ xColumn: 0, yColumn: 1 }, "bar", result);
  expect(option?.tooltip).toEqual({ trigger: "axis" });
  expect(option?.xAxis).toMatchObject({ type: "category", data: ["Jan", "Feb"] });
});

test("builds line, area and pie options", () => {
  const line = buildChartOption({ xColumn: 0, yColumn: 1 }, "line", result);
  expect(JSON.stringify(line)).toContain('"type":"line"');
  const area = buildChartOption({ xColumn: 0, yColumn: 1 }, "area", result);
  expect(JSON.stringify(area)).toContain("areaStyle");
  const pie = buildChartOption({ xColumn: 0, yColumn: 1, pieMode: "donut", donutThickness: 50 }, "pie", result);
  expect(JSON.stringify(pie)).toContain('"type":"pie"');
});

test("returns null without rows", () => {
  expect(buildChartOption({}, "bar", undefined)).toBeNull();
});

const multi: QueryResult = {
  columns: [{ name: "label" }, { name: "value" }, { name: "series" }],
  rows: [["A", 10, 5], ["B", 20, 7], ["A", 5, 3]],
};

test("stacks bar charts by series column", () => {
  const option = buildChartOption({ xColumn: 0, yColumn: 1, seriesColumn: 2, stacked: true }, "bar", multi);
  expect(option?.series).toHaveLength(3);
  expect(JSON.stringify(option)).toContain('"stack":"total"');
});

test("builds every additional chart type", () => {
  const cases: Array<[ChartType, PanelConfig, string]> = [
    ["combo", { xColumn: 0, barColumn: 1, lineColumn: 2 }, '"type":"line"'],
    ["scatter", { xColumn: 0, yColumn: 1 }, '"type":"scatter"'],
    ["gauge", { valueColumn: 0 }, '"type":"gauge"'],
    ["funnel", { xColumn: 0, yColumn: 1 }, '"type":"funnel"'],
    ["treemap", { xColumn: 0, yColumn: 1 }, '"type":"treemap"'],
    ["waterfall", { xColumn: 0, yColumn: 1 }, '"stack":"total"'],
    ["heatmap", { xColumn: 0, yColumn: 1, valueColumn: 2 }, '"type":"heatmap"'],
    ["histogram", { valueColumn: 0, bins: 3 }, '"type":"bar"'],
    ["progress", { valueColumn: 0, targetColumn: 1 }, '"markLine"'],
  ];
  for (const [type, config, needle] of cases) {
    const option = buildChartOption(config, type, multi);
    expect(option, type).toBeTruthy();
    expect(JSON.stringify(option), type).toContain(needle);
  }
});

test("applies shared chart config options", () => {
  const option = buildChartOption({
    colors: ["#111111"], legend: true, showLabels: true,
    sort: "desc", limit: 2, axisTitleX: "Month", axisTitleY: "Total", opacity: 0.5,
  }, "bar", multi) as Record<string, unknown>;
  expect(option.color).toEqual(["#111111"]);
  expect((option.legend as { show: boolean }).show).toBe(true);
  expect((option.xAxis as { data: string[] }).data).toEqual(["B", "A"]);
  expect((option.yAxis as { name: string }).name).toBe("Total");
});

test("applies chart-specific config options", () => {
  const pie = buildChartOption({ labelMode: "percent", minAngle: 10 }, "pie", multi) as Record<string, unknown>;
  expect(JSON.stringify(pie)).toContain('"minAngle":10');
  expect(JSON.stringify(pie)).toContain('{d}%');
  const funnel = buildChartOption({ gap: 4 }, "funnel", multi) as Record<string, unknown>;
  expect(JSON.stringify(funnel)).toContain('"gap":4');
  const treemap = buildChartOption({ levels: 3, roam: true }, "treemap", multi) as Record<string, unknown>;
  expect(JSON.stringify(treemap)).toContain('"roam":true');
  const waterfall = buildChartOption({ showTotal: true }, "waterfall", multi) as Record<string, unknown>;
  expect(JSON.stringify(waterfall)).toContain("Total");
  const heatmap = buildChartOption({ colorRange: ["#000000"], cellLabels: true }, "heatmap", multi) as Record<string, unknown>;
  expect(JSON.stringify(heatmap)).toContain("#000000");
  const progress = buildChartOption({ targetLabel: "Goal", showPercent: true }, "progress", multi) as Record<string, unknown>;
  expect(JSON.stringify(progress)).toContain("Goal");
});

test("slices rows into pages and clamps out-of-range pages", () => {
  const items = Array.from({ length: 120 }, (_, i) => i);
  const first = pageSlice(items, 0, 50);
  expect([first.start, first.end, first.pageCount]).toEqual([0, 50, 3]);
  const last = pageSlice(items, 9, 50);
  expect([last.start, last.end, last.page]).toEqual([100, 120, 2]);
  expect(pageSlice(items, 1, 50).items[0]).toBe(50);
});

test("aggregates repeated categories with the selected aggregation", () => {
  const rows = { columns: [], rows: [["A", 1, "x"], ["B", 5, "x"], ["A", 3, "x"]] };
  const data = (config: PanelConfig) => (buildChartOption(config, "bar", rows) as {
    xAxis: { data: string[] }; series: Array<{ data: number[] }>;
  });
  expect(data({ yAgg: "sum" }).xAxis.data).toEqual(["A", "B"]);
  expect(data({ yAgg: "sum" }).series[0].data).toEqual([4, 5]);
  expect(data({ yAgg: "avg" }).series[0].data).toEqual([2, 5]);
  expect(data({ yAgg: "count" }).series[0].data).toEqual([2, 1]);
  const stacked = data({ yAgg: "max", stacked: true, seriesColumn: 2 });
  expect(stacked.xAxis.data).toEqual(["A", "B"]);
  expect(stacked.series[0].data).toEqual([3, 5]);
});

type Series = { label: { show: boolean }; data: unknown[]; itemStyle: { color: string }; stackStrategy?: string; markLine?: unknown };
const firstSeries = (type: ChartType, config: PanelConfig, rows: unknown[][]) =>
  (buildChartOption(config, type, { columns: [], rows }) as { series: Series[] }).series[0];

test("charts without axes name their categories by default", () => {
  for (const type of ["pie", "funnel", "treemap"] as const) {
    expect(firstSeries(type, {}, multi.rows).label.show, type).toBe(true);
    expect(firstSeries(type, { showLabels: false }, multi.rows).label.show, type).toBe(false);
  }
});

test("waterfall stacks negative steps on the running total", () => {
  expect(firstSeries("waterfall", {}, [["Start", 100], ["Cost", -30]])).toMatchObject({ data: [0, 100], stackStrategy: "all" });
});

test("thresholds color the range up to their value", () => {
  const thresholds = [{ value: 0.8, color: "green" }, { value: 0.5, color: "red" }];
  const color = (value: number) => firstSeries("progress", { thresholds, max: 100 }, [[value, 100]]).itemStyle.color;
  expect([color(30), color(60), color(90), color(120)]).toEqual(["red", "green", "green", "green"]);
  expect(JSON.stringify(buildChartOption({ thresholds }, "gauge", multi))).toContain('[[0.5,"red"],[0.8,"green"],[1,"green"]]');
});

test("progress draws no target line without a target column", () => {
  expect(firstSeries("progress", {}, [[10]]).markLine).toBeUndefined();
});

test("histogram leaves out values beyond an explicit range", () => {
  expect(firstSeries("histogram", { min: 0, max: 10, bins: 2 }, [[-5], [1], [9], [500]]).data).toEqual([1, 1]);
});

test("switching chart type drops settings of the old type", () => {
  const gauge = { ...defaultConfig("gauge"), unit: "%", titleBold: true, xColumn: 3 };
  const histogram = configForType("histogram", gauge);
  expect(histogram).toMatchObject({ bins: 10, titleBold: true });
  for (const key of ["min", "max", "unit", "xColumn"]) expect(histogram).not.toHaveProperty(key);
  expect(configForType("line", { xColumn: 3, colors: ["#111"] })).toMatchObject({ xColumn: 3, colors: ["#111"] });
  expect(configForType("bar", configForType("text", {})).titlePosition).toBe("top");
});

test("the shared config catalog covers every type and its defaults", () => {
  const chartConfig = catalog.chartConfig as Record<string, string[]>;
  for (const type of CHART_TYPES) {
    const known = [...catalog.commonConfig, ...chartConfig[type]];
    expect(Object.keys(defaultConfig(type)).filter((key) => !known.includes(key)), type).toEqual([]);
  }
});
