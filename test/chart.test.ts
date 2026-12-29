import { expect, test } from "bun:test";
import { DARK_COLORS, LIGHT_COLORS, PALETTES, paletteColors } from "../src/lib/chart-colors";
import { buildChartOption, pageSlice, resultColumns } from "../src/lib/chart";
import { configForType, hasOwnColors, withPalette } from "../src/lib/chart-config";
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
    ["sunburst", { levelColumns: [0, 2, 1] }, '"type":"sunburst"'],
    ["radar", { xColumn: 0, yColumn: 1 }, '"type":"radar"'],
    ["boxplot", { categoryColumn: 0, yColumn: 1 }, '"type":"boxplot"'],
    ["bullet", { categoryColumn: 0, valueColumn: 1, targetColumn: 2 }, '"markLine"'],
    ["sankey", { sourceColumn: 0, targetColumn: 2, valueColumn: 1 }, '"type":"sankey"'],
    ["calendar", { xColumn: 0, yColumn: 1 }, '"coordinateSystem":"calendar"'],
    ["wordcloud", { xColumn: 0, yColumn: 1 }, '"type":"wordCloud"'],
    ["gantt", { categoryColumn: 0, startColumn: 1, endColumn: 2 }, '"type":"custom"'],
    ["packedbubble", { xColumn: 0, yColumn: 1 }, '"type":"scatter"'],
    ["sparkline", { xColumn: 0, yColumn: 1 }, '"showSymbol":false'],
  ];
  const ganttData = { columns: [], rows: [["Design", "2025-01-01", "2025-01-15"], ["Build", "2025-01-10", "2025-02-01"]] };
  for (const [type, config, needle] of cases) {
    const data = type === "gantt" ? ganttData : multi;
    const option = buildChartOption(config, type, data);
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
  expect(JSON.stringify(treemap)).toContain('"roam":"move"');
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

test("charts take their default colors from the active theme, config colors win", () => {
  const dark = (type: ChartType, config: PanelConfig = {}) =>
    JSON.stringify(buildChartOption(config, type, multi, DARK_COLORS));
  for (const type of ["bar", "pie", "combo", "treemap", "waterfall", "histogram"] as const) {
    expect(dark(type), type).toContain(DARK_COLORS.series[0]);
    expect(dark(type), type).not.toContain(LIGHT_COLORS.series[0]);
  }
  expect(dark("heatmap")).toContain(JSON.stringify(DARK_COLORS.ramp));
  expect(dark("treemap", { colors: ["#111111"] })).not.toContain(DARK_COLORS.series[0]);
});

test("a palette recolors charts in both themes until own colors are set", () => {
  const option = (type: ChartType, config: PanelConfig, theme = LIGHT_COLORS) => JSON.stringify(buildChartOption(config, type, multi, theme));
  for (const { id } of PALETTES) {
    for (const theme of [LIGHT_COLORS, DARK_COLORS]) {
      const colors = paletteColors(theme, id);
      expect(new Set(colors.series).size, id).toBe(8);
      expect(option("pie", { palette: id }, theme), id).toContain(JSON.stringify(colors.series));
      expect(option("heatmap", { palette: id }, theme), id).toContain(JSON.stringify(colors.ramp));
    }
  }
  expect(paletteColors(LIGHT_COLORS, "nope")).toEqual(LIGHT_COLORS);
  expect(option("bar", { palette: "teal", colors: ["#111111"] })).toContain('"color":["#111111"]');
  // "reset" stores an empty color, which means the palette again.
  expect(option("combo", { barColor: "", lineColor: "" })).toBe(option("combo", {}));
});

test("choosing a palette replaces own colors and nothing else", () => {
  const config = { xColumn: 1, colors: ["#111111"], barColor: "#222222", palette: "red" };
  expect(hasOwnColors("bar", config)).toBe(true);
  expect(hasOwnColors("heatmap", config)).toBe(false);
  expect(withPalette(config, "teal")).toEqual({ xColumn: 1, palette: "teal" });
  expect(configForType("pie", { palette: "teal" }).palette).toBe("teal");
});

test("agents are told about every palette", async () => {
  const guide = await Bun.file(new URL("../engine/src/tools/mcp.rs", import.meta.url)).text();
  expect(guide).toContain(`"palettes": ${JSON.stringify(PALETTES.map((item) => item.id)).replaceAll(",", ", ")}`);
});

test("packed bubbles follow the size column", () => {
  const sizes = (rows: unknown[][], config: PanelConfig = {}) => {
    const option = buildChartOption({ xColumn: 0, yColumn: 1, sizeColumn: 2, ...config }, "packedbubble", { columns: [], rows }) as { series: Array<{ data: number[][]; symbolSize: number | ((value: number[]) => number) }> };
    return option.series.flatMap((item) => item.data.map((point) => typeof item.symbolSize === "function" ? item.symbolSize(point) : item.symbolSize));
  };
  expect(sizes([[1, 1, 10], [2, 2, 20], [3, 3, 30]])).toEqual([10, 30, 50]);
  expect(sizes([[1, 1, 10, "a"], [2, 2, 30, "b"]], { colorColumn: 3, symbolSizeRange: [4, 8] })).toEqual([4, 8]);
  expect(sizes([[1, 1, 7], [2, 2, 7]])).toEqual([25, 25]);
});

test("a sunburst does not draw its value as a ring", () => {
  const tree = (rows: unknown[][], levelColumns?: number[]) =>
    (buildChartOption({ levelColumns }, "sunburst", { columns: [], rows }) as { series: Array<{ data: unknown }> }).series[0].data;
  const two = [{ name: "Java", children: [{ name: "Bandung", value: 5 }] }];
  expect(tree([["Java", "Bandung", 5]])).toEqual(two);
  expect(tree([["Java", "Bandung", 5]], [0, 1, 2])).toEqual(two);
  expect(tree([["Java", "Bandung", 5]], [0, 1])).toEqual(two);
  expect(tree([["Java", 5]])).toEqual([{ name: "Java", value: 5 }]);
  expect(tree([["Java", "Bandung", "Dago", 5]])).toEqual([{ name: "Java", children: [{ name: "Bandung", children: [{ name: "Dago", value: 5 }] }] }]);
});
