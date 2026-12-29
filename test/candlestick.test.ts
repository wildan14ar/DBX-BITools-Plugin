import { expect, test } from "bun:test";
import * as echarts from "echarts";
import { candleColumns } from "../src/lib/candlestick-option";
import { buildChartOption } from "../src/lib/chart";
import { LIGHT_COLORS } from "../src/lib/chart-colors";
import { hasSlider, movingAverage, parsePeriods } from "../src/lib/range-axis";
import type { ChartType, PanelConfig } from "../src/types";

type Option = { series: Array<{ name?: string; type: string; data: unknown[]; markPoint?: object }>; dataZoom?: Array<{ start: number; end: number }>; xAxis: { data: string[] }; tooltip: { formatter: (points: object[]) => string } };
const build = (type: ChartType, config: PanelConfig, names: string[], rows: unknown[][]) =>
  buildChartOption(config, type, { columns: names.map((name) => ({ name })), rows }) as Option;
const NAMES = ["date", "open", "high", "low", "close", "volume"];
const day = (index: number) => new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10);
const prices = (count: number) => Array.from({ length: count }, (_, i) => [day(i), 100 + i, 105 + i, 95 + i, 102 + i, 1000 + i]);

test("a moving average starts when there are enough values and skips gaps", () => {
  expect(movingAverage([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
  expect(movingAverage([1, null, 3, 5], 2)).toEqual([null, null, 2, 4]);
  expect(movingAverage([1], 5)).toEqual([null]);
  expect(parsePeriods("5, 10;20 5 x 1 2.5")).toEqual([5, 10, 20]);
});

test("price columns are found by name, else by order, and can be set", () => {
  expect(candleColumns({}, NAMES)).toEqual({ open: 1, high: 2, low: 3, close: 4, volume: 5 });
  expect(candleColumns({}, ["tanggal", "harga_buka", "Harga Tertinggi", "terendah", "tutup"])).toEqual({ open: 1, high: 2, low: 3, close: 4, volume: -1 });
  expect(candleColumns({}, ["d", "a", "b", "c", "e"])).toEqual({ open: 1, close: 2, low: 3, high: 4, volume: -1 });
  expect(candleColumns({}, ["d", "high", "b", "c", "e"]).high).toBe(4);
  expect(candleColumns({ closeColumn: 2, volumeColumn: -1 }, NAMES)).toMatchObject({ close: 2, volume: -1 });
});

test("candles hold open, close, low and high, from old to new", () => {
  const option = build("candlestick", { movingAverages: [2] }, NAMES, prices(3).reverse());
  expect(option.xAxis.data).toEqual([day(0), day(1), day(2)]);
  expect(option.series[0].data[0]).toEqual([100, 102, 95, 105]);
  expect(option.series.map((series) => series.name)).toEqual(["Price", "MA2", "Volume"]);
  expect(option.series[1].data).toEqual([null, 102.5, 103.5]);
  const tip = option.tooltip.formatter([{ name: day(1), dataIndex: 1 }]);
  for (const part of ["Open 101", "High 106", "Low 96", "Close 103 (+0.98%)", "MA2 102.5"]) expect(tip).toContain(part);
});

test("a day without prices is a gap, and columns that are no prices give no chart", () => {
  const option = build("candlestick", {}, NAMES, [[day(0), 1, 3, 1, 2, null], [day(1), null, null, null, null, null]]);
  expect(option.series[0].data).toEqual([[1, 2, 1, 3], "-"]);
  expect(option.tooltip.formatter([{ name: "<img>", dataIndex: 1 }])).toBe("&#60;img&#62;");
  expect(build("candlestick", {}, ["a", "b"], [["x", 5]])).toBeNull();
});

test("candles start at the last 60, and other charts only get a slider when asked", () => {
  expect(build("candlestick", {}, NAMES, prices(120)).dataZoom![0]).toMatchObject({ start: 50, end: 100 });
  expect(build("candlestick", { visiblePoints: 30 }, NAMES, prices(120)).dataZoom![0].start).toBe(75);
  expect(build("candlestick", { rangeSlider: false }, NAMES, prices(120)).dataZoom).toBeUndefined();
  const rows = prices(40);
  expect(build("line", {}, NAMES, rows).dataZoom).toBeUndefined();
  expect(build("line", { rangeSlider: true, visiblePoints: 10 }, NAMES, rows).dataZoom![0].start).toBe(75);
  expect(hasSlider("bar", { rangeSlider: true, barOrientation: "horizontal" })).toBe(false);
  // The slider replaces the limit of ten bars.
  const names = Array.from({ length: 30 }, (_, i) => [`Shop ${"abcdefghijklmnopqrstuvwxyzABCD"[i]}`, i]);
  expect(build("bar", {}, ["shop", "n"], names).xAxis.data).toHaveLength(10);
  expect(build("bar", { rangeSlider: true }, ["shop", "n"], names).xAxis.data).toHaveLength(30);
});

test("line, area and bar take moving averages, but not when stacked or lying down", () => {
  const rows = prices(6);
  for (const type of ["line", "area", "bar"] as const) {
    expect(build(type, { movingAverages: [3] }, NAMES, rows).series.map((series) => series.name)).toEqual(["open", "MA3"]);
  }
  expect(build("bar", { movingAverages: [3], barOrientation: "horizontal" }, NAMES, rows).series).toHaveLength(1);
  expect(build("line", { movingAverages: [3], stacked: true, seriesColumn: 5 }, NAMES, rows).series.some((series) => series.name === "MA3")).toBe(false);
});

test("candles draw in the colors for up and down", () => {
  const draw = (config: PanelConfig) => {
    const chart = echarts.init(null, undefined, { renderer: "svg", ssr: true, width: 600, height: 300 });
    const rows = [[day(0), 10, 14, 8, 12, 5], [day(1), 12, 13, 7, 9, 9]];
    chart.setOption({ ...build("candlestick", config, NAMES, rows), animation: false } as never, true);
    const svg = chart.renderToSVGString();
    chart.dispose();
    return svg;
  };
  const svg = draw({ format: { style: "currency", currency: "IDR", locale: "id-ID" } });
  expect(svg).toContain(LIGHT_COLORS.good);
  expect(svg).toContain(LIGHT_COLORS.critical);
  expect(svg).toContain("Rp");
  expect(draw({ positiveColor: "#123456" })).toContain("#123456");
});

test("the price axis writes amounts in full, so close prices stay apart", () => {
  const option = build("candlestick", { format: { style: "currency", currency: "IDR", locale: "id-ID" } }, NAMES, prices(3)) as unknown as { yAxis: Array<{ axisLabel: { formatter: (value: number) => string } }> };
  expect(option.yAxis[0].axisLabel.formatter(2850)).toContain("2.850");
});
