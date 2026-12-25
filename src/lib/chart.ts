import { LIGHT_COLORS, paletteColors } from "./chart-colors";
import type { ChartColors } from "./chart-colors";
import { showsLabels, showsLegend, supportsConfig } from "./chart-config";
import { formatNumber, hasFormat } from "./format";
import { naturalOrder, readsDown } from "./natural-order";
import { topItems } from "./top-items";
import type { Aggregation, ChartType, NumberFormat, PanelConfig, QueryResult } from "../types";

export const TABLE_PAGE_SIZE = 50;

export function pageSlice<T>(items: T[], page: number, size = TABLE_PAGE_SIZE) {
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(page, 0), pageCount - 1);
  const start = current * size;
  return {
    items: items.slice(start, start + size),
    page: current,
    pageCount,
    start,
    end: Math.min(start + size, items.length),
    total: items.length,
  };
}

export function aggregate(values: unknown[], agg: Aggregation | string): number {
  const nums = values.map((value) => parseFloat(String(value))).filter((n) => !Number.isNaN(n));
  switch (agg) {
    case "count": return nums.length;
    case "sum": return nums.reduce((a, b) => a + b, 0);
    case "avg": return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    case "min": return nums.length ? Math.min(...nums) : 0;
    case "max": return nums.length ? Math.max(...nums) : 0;
    case "last": return nums.at(-1) ?? 0;
    default: return 0;
  }
}

export function resultColumns(result?: QueryResult): string[] {
  const columns = result?.columns ?? [];
  const names = columns.map((column, index) => {
    const name = typeof column === "string" ? column : column?.name;
    return name?.trim() ? name : `Column ${index + 1}`;
  });
  if (names.length) return names;
  return (result?.rows?.[0] ?? []).map((_, index) => `Column ${index + 1}`);
}

export function resultRows(result?: QueryResult): unknown[][] {
  return result?.rows ?? [];
}

const BASE = {
  animation: true,
  animationDuration: 700,
  animationEasing: "cubicOut",
  animationDurationUpdate: 400,
  animationEasingUpdate: "cubicOut",
  title: { show: false },
};
/** Height kept free for a legend of one line; longer ones get arrows. */
const LEGEND_ROOM = 24;
const legend = (show: boolean) => ({ show, type: "scroll", top: 0, textStyle: { fontSize: 9 } });
/** Top of the plot; the highest axis label reaches a little above it. */
const plotTop = (hasLegend: boolean, otherwise = 20) => (hasLegend ? LEGEND_ROOM + 6 : otherwise);
const num = (value: unknown) => parseFloat(String(value ?? "")) || 0;
const text = (value: unknown) => String(value ?? "");
const animation = {
  animationDelay: (index: number) => index * 30,
  animationDelayUpdate: (index: number) => index * 10,
};

const palette = (config: PanelConfig, colors: ChartColors) => config.colors?.length ? config.colors : colors.series;

/** One row per category, with the value column aggregated. Keeps first-seen order. */
function aggregateRows(rows: unknown[][], xIdx: number, yIdx: number, agg: Aggregation): unknown[][] {
  const groups = new Map<string, unknown[][]>();
  for (const row of rows) {
    const group = groups.get(text(row[xIdx]));
    if (group) group.push(row);
    else groups.set(text(row[xIdx]), [row]);
  }
  return [...groups.values()].map((group) => {
    const row = [...group[0]];
    row[yIdx] = aggregate(group.map((item) => item[yIdx]), agg);
    return row;
  });
}

function axisTitle(axis: Record<string, unknown>, title?: string): Record<string, unknown> {
  return title ? { ...axis, name: title, nameTextStyle: { fontSize: 9 } } : axis;
}

function labels(config: PanelConfig, formatter?: string, show = config.showLabels ?? false): Record<string, unknown> {
  return { show, fontSize: 9, ...(formatter ? { formatter } : {}) };
}

function lineBarOption(config: PanelConfig, chartType: ChartType, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const seriesIdx = config.stacked ? config.seriesColumn : undefined;
  const agg = config.yAgg ?? "sum";
  const { rows: dataRows } = topItems(config, chartType, seriesIdx == null ? aggregateRows(rows, xIdx, yIdx, agg) : rows, xIdx, yIdx);
  const categories = [...new Set(dataRows.map((row) => text(row[xIdx])))];
  const isLine = chartType === "line" || chartType === "area";
  const type = isLine ? "line" : "bar";
  const horizontal = type === "bar" && config.barOrientation === "horizontal";
  const opacity = config.opacity ?? 1;
  const barStyle = { borderRadius: horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0], opacity };
  const series = seriesIdx != null
    ? naturalOrder(dataRows.map((row) => text(row[seriesIdx]))).map((name) => ({
        name,
        type,
        stack: "total",
        data: categories.map((category) => aggregate(dataRows
          .filter((row) => text(row[xIdx]) === category && text(row[seriesIdx]) === name)
          .map((row) => row[yIdx]), agg)),
        ...animation,
        smooth: config.smooth ?? isLine,
        areaStyle: isLine || config.lineFill ? { opacity: config.areaOpacity ?? 0.3 } : undefined,
        itemStyle: type === "bar" ? { ...barStyle, borderColor: colors.surface, borderWidth: 1 } : { opacity },
        label: labels(config),
      }))
    : [{
        type,
        data: dataRows.map((row) => num(row[yIdx])),
        ...animation,
        smooth: config.smooth ?? isLine,
        areaStyle: chartType === "area" || config.lineFill ? { opacity: config.areaOpacity ?? 0.3 } : undefined,
        itemStyle: type === "bar" ? barStyle : { opacity },
        label: labels(config),
      }];

  return {
    ...BASE,
    color: palette(config, colors),
    tooltip: { trigger: "axis" },
    legend: legend(showsLegend(chartType, config, series.length)),
    grid: horizontal
      ? { left: 60, right: 10, top: plotTop(showsLegend(chartType, config, series.length), 6), bottom: 20 }
      : { left: 30, right: 10, top: plotTop(showsLegend(chartType, config, series.length)), bottom: 30 },
    xAxis: horizontal
      ? axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleX)
      : axisTitle({ type: "category", data: categories, axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: horizontal
      ? axisTitle({ type: "category", data: categories, axisLabel: { fontSize: 9 } }, config.axisTitleY)
      : axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY),
    series,
  };
}

function comboOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const barIdx = config.barColumn ?? 1;
  const lineIdx = config.lineColumn ?? 2;
  const { rows: dataRows } = topItems(config, "combo", rows, xIdx, barIdx);
  const secondary = config.secondaryAxis !== false;
  return {
    ...BASE,
    color: [config.barColor || colors.series[0], config.lineColor || colors.series[1]],
    tooltip: { trigger: "axis" },
    legend: legend(showsLegend("combo", config)),
    grid: { left: 30, right: 30, top: plotTop(showsLegend("combo", config)), bottom: 30 },
    xAxis: axisTitle({ type: "category", data: dataRows.map((row) => text(row[xIdx])), axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: secondary
      ? [axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY), { type: "value", axisLabel: { fontSize: 9 }, splitLine: { show: false } }]
      : axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY),
    series: [
      {
        name: "Bar", type: "bar", data: dataRows.map((row) => num(row[barIdx])),
        itemStyle: { borderRadius: [4, 4, 0, 0], opacity: config.barOpacity ?? 1 }, label: labels(config), ...animation,
      },
      {
        name: "Line", type: "line", yAxisIndex: secondary ? 1 : 0,
        data: dataRows.map((row) => num(row[lineIdx])),
        smooth: config.lineSmooth ?? true, label: labels(config), ...animation,
      },
    ],
  };
}

/** Points are not items: a limit keeps the first ones. */
function scatterRows(config: PanelConfig, rows: unknown[][], valueIdx: number): unknown[][] {
  const direction = config.sort === "asc" ? 1 : -1;
  const sorted = config.sort === "asc" || config.sort === "desc" ? [...rows].sort((a, b) => (num(a[valueIdx]) - num(b[valueIdx])) * direction) : rows;
  const limit = Number(config.limit);
  return limit > 0 ? sorted.slice(0, Math.min(limit, 2000)) : sorted;
}

function scatterOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const sizeIdx = config.sizeColumn != null && config.sizeColumn >= 0 ? config.sizeColumn : undefined;
  const colorIdx = config.colorColumn != null && config.colorColumn >= 0 ? config.colorColumn : undefined;
  const [minSize, maxSize] = config.symbolSizeRange ?? [6, 30];
  const dataRows = scatterRows(config, rows, yIdx);
  const point = (row: unknown[]) => sizeIdx != null ? [num(row[xIdx]), num(row[yIdx]), Math.abs(num(row[sizeIdx]))] : [num(row[xIdx]), num(row[yIdx])];
  const size = sizeIdx != null ? (value: number[]) => Math.max(minSize, Math.min(maxSize, (value[2] ?? 1) * 2)) : maxSize / 2;
  const groupNames = colorIdx != null ? naturalOrder(dataRows.map((row) => text(row[colorIdx]))) : [];
  const series: Array<Record<string, unknown>> = colorIdx != null
    ? groupNames.map((name, i) => ({
        name,
        type: "scatter",
        data: dataRows.filter((row) => text(row[colorIdx]) === name).map(point),
        symbolSize: size,
        itemStyle: { color: config.colorScale?.[i % (config.colorScale.length || 1)] },
      }))
    : [{ type: "scatter", data: dataRows.map(point), symbolSize: size }];
  if (config.trendLine && dataRows.length > 1) {
    const points = dataRows.map((row) => [num(row[xIdx]), num(row[yIdx])]);
    const meanX = points.reduce((a, p) => a + p[0], 0) / points.length;
    const meanY = points.reduce((a, p) => a + p[1], 0) / points.length;
    const denominator = points.reduce((a, p) => a + (p[0] - meanX) ** 2, 0) || 1;
    const slope = points.reduce((a, p) => a + (p[0] - meanX) * (p[1] - meanY), 0) / denominator;
    const xs = points.map((p) => p[0]);
    series.push({
      name: "Trend",
      type: "line",
      data: [[Math.min(...xs), slope * Math.min(...xs) + meanY - slope * meanX], [Math.max(...xs), slope * Math.max(...xs) + meanY - slope * meanX]],
      symbol: "none",
    });
  }
  return {
    ...BASE,
    color: config.colorScale?.length ? config.colorScale : palette(config, colors),
    tooltip: { trigger: "item" },
    legend: legend(showsLegend("scatter", config, series.length)),
    grid: { left: 30, right: 10, top: plotTop(showsLegend("scatter", config, series.length)), bottom: 30 },
    xAxis: axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY),
    series,
  };
}

/** Each threshold colors the range up to its value (0–1); the last color fills the rest. */
function colorStops(config: PanelConfig): Array<{ value: number; color: string }> | undefined {
  if (!config.thresholds?.length) return undefined;
  const stops = [...config.thresholds].sort((a, b) => a.value - b.value);
  const last = stops[stops.length - 1];
  return last.value < 1 ? [...stops, { value: 1, color: last.color }] : stops;
}

function gaugeOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const valueIdx = config.valueColumn ?? 0;
  const value = num(rows[0]?.[valueIdx]);
  const precision = config.precision ?? 0;
  const unit = config.unit ?? "";
  const thresholds = colorStops(config)
    ?? [{ value: 0.6, color: colors.critical }, { value: 0.8, color: colors.warning }, { value: 1, color: colors.good }];
  return {
    ...BASE,
    color: palette(config, colors),
    series: [{
      type: "gauge",
      min: config.min ?? 0,
      max: config.max ?? 100,
      startAngle: 210,
      endAngle: -30,
      axisLine: { lineStyle: { width: 10, color: thresholds.map((item) => [item.value, item.color]) } },
      pointer: { show: config.showPointer ?? true, width: 4, itemStyle: { color: colors.series[0] } },
      axisLabel: { fontSize: 8 },
      detail: { formatter: (n: number) => `${Number(n).toFixed(precision)}${unit}`, fontSize: 18, offsetCenter: [0, "60%"] },
      data: [{ value, name: "" }],
    }],
  };
}

function funnelOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const { rows: dataRows } = topItems(config, "funnel", rows, xIdx, yIdx);
  const data = dataRows.map((row) => ({ name: text(row[xIdx]), value: num(row[yIdx]) }));
  data.sort((a, b) => config.sort === "asc" ? a.value - b.value : b.value - a.value);
  const formatter = config.labelMode === "value" ? "{c}" : config.labelMode === "percent" ? "{d}%" : "{b}";
  return {
    ...BASE,
    color: palette(config, colors),
    tooltip: { trigger: "item" },
    legend: legend(config.legend ?? false),
    series: [{
      type: "funnel", left: "5%", width: "65%", top: config.legend ? LEGEND_ROOM : 8, bottom: 8, gap: config.gap ?? 0,
      label: labels(config, formatter, showsLabels("funnel", config)), itemStyle: { borderColor: colors.surface, borderWidth: 1, opacity: config.opacity ?? 1 }, data,
    }],
  };
}

/** The parts of a whole: the largest ones, and the others together so that shares stay right. */
function parts(config: PanelConfig, type: ChartType, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const all = aggregateRows(rows, xIdx, yIdx, "sum");
  let { rows: kept, rest } = topItems(config, type, all, xIdx, yIdx);
  const grouped = config.groupOther !== false;
  // One item left over is clearer under its own name.
  if (grouped && rest.length === 1) [kept, rest] = [topItems({ ...config, limit: 0 }, type, all, xIdx, yIdx).rows, []];
  const data: Array<{ name: string; value: number; itemStyle?: { color: string } }> = kept.map((row) => ({ name: text(row[xIdx]), value: num(row[yIdx]) }));
  if (grouped && rest.length) data.push({ name: `Other (${rest.length})`, value: aggregate(rest.map((row) => row[yIdx]), "sum"), itemStyle: { color: colors.muted } });
  return data;
}

function treemapOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const tiles = palette(config, colors);
  return {
    ...BASE,
    color: tiles,
    tooltip: { trigger: "item" },
    series: [{
      type: "treemap",
      roam: config.roam ?? false,
      // A click can filter the dashboard; it must not zoom as well.
      nodeClick: config.breadcrumb ? "zoomToNode" : false,
      breadcrumb: { show: config.breadcrumb ?? false },
      label: labels(config, undefined, showsLabels("treemap", config)),
      itemStyle: { borderColor: colors.surface, borderWidth: 0, gapWidth: 2 },
      data: parts(config, "treemap", rows, colors).map((part, i) => ({ itemStyle: { color: tiles[i % tiles.length] }, ...part })),
    }],
  };
}

function waterfallOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const base: number[] = [];
  const values: number[] = [];
  let cumulative = 0;
  for (const row of rows) {
    const value = num(row[yIdx]);
    base.push(cumulative);
    values.push(value);
    cumulative += value;
  }
  const categories = rows.map((row) => text(row[xIdx]));
  if (config.showTotal) { categories.push("Total"); base.push(0); values.push(cumulative); }
  const colorFor = (value: number) => value >= 0
    ? (config.positiveColor || colors.series[0])
    : (config.negativeColor || colors.critical);
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 30, right: 10, top: 20, bottom: 30 },
    xAxis: axisTitle({ type: "category", data: categories, axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY),
    series: [
      // stackStrategy "all" lets a negative step hang down from the running total.
      { type: "bar", stack: "total", stackStrategy: "all", itemStyle: { color: "transparent" }, data: base, tooltip: { show: false }, silent: true },
      {
        type: "bar", stack: "total", stackStrategy: "all", label: labels(config),
        data: values.map((value) => ({
          value,
          itemStyle: { color: colorFor(value), borderRadius: value >= 0 ? [4, 4, 0, 0] : [0, 0, 4, 4] },
        })),
        ...animation,
      },
    ],
  };
}

function heatmapOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const valueIdx = config.valueColumn ?? 2;
  const xCats = naturalOrder(rows.map((row) => text(row[xIdx])));
  const yCats = naturalOrder(rows.map((row) => text(row[yIdx])));
  const values = rows.map((row) => num(row[valueIdx]));
  return {
    ...BASE,
    tooltip: { position: "top" },
    grid: { left: 60, right: 10, top: 6, bottom: 62 },
    xAxis: axisTitle({ type: "category", data: xCats, axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: axisTitle({ type: "category", data: yCats, inverse: readsDown(yCats), axisLabel: { fontSize: 9 } }, config.axisTitleY),
    visualMap: {
      min: config.min ?? Math.min(...values), max: config.max ?? Math.max(...values), calculable: true,
      orient: "horizontal", left: "center", bottom: 0, itemWidth: 10, itemHeight: 120, textStyle: { fontSize: 8 },
      inRange: { color: config.colorRange?.length ? config.colorRange : colors.ramp },
    },
    series: [{
      type: "heatmap",
      data: rows.map((row) => [xCats.indexOf(text(row[xIdx])), yCats.indexOf(text(row[yIdx])), num(row[valueIdx])]),
      label: { show: config.cellLabels ?? false, fontSize: 9 },
      itemStyle: { borderColor: colors.surface, borderWidth: 1, opacity: config.opacity ?? 1 },
    }],
  };
}

function histogramOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const valueIdx = config.valueColumn ?? 0;
  const bins = Math.max(2, Math.min(50, Number(config.bins) || 10));
  const values = rows.map((row) => num(row[valueIdx]));
  const min = config.min ?? Math.min(...values);
  const max = config.max ?? Math.max(...values);
  const width = max > min ? (max - min) / bins : 1;
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of values) {
    if (value < min || value > max) continue;
    counts[Math.min(bins - 1, Math.floor((value - min) / width))] += 1;
  }
  const total = counts.reduce((a, b) => a + b, 0) || 1;
  const data = counts.map((count) => config.densityMode ? count / total : count);
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 30, right: 10, top: 20, bottom: 30 },
    xAxis: axisTitle({ type: "category", data: counts.map((_, i) => `${Math.round((min + i * width) * 100) / 100}`), axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY),
    series: [{ type: "bar", data, itemStyle: { color: config.colorRange?.[0] || colors.series[0], opacity: config.opacity ?? 1 }, label: labels(config), ...animation }],
  };
}

function progressOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const valueIdx = config.valueColumn ?? 0;
  const targetIdx = config.targetColumn ?? 1;
  const value = num(rows[0]?.[valueIdx]);
  const hasTarget = rows[0]?.[targetIdx] != null;
  const target = num(rows[0]?.[targetIdx]);
  const max = config.max || Math.max(value, target, 100);
  const ratio = max ? value / max : 0;
  const stops = colorStops(config);
  const color = (stops?.find((item) => ratio <= item.value) ?? stops?.at(-1))?.color ?? (ratio >= 0.8 ? colors.good : ratio >= 0.5 ? colors.warning : colors.critical);
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 10, right: 20, top: hasTarget ? 20 : 6, bottom: 6 },
    xAxis: axisTitle({ type: "value", min: 0, max, axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: { type: "category", data: ["Progress"], axisLabel: { fontSize: 9 } },
    series: [{
      type: "bar",
      data: [value],
      barWidth: 18,
      itemStyle: { color, borderRadius: [4, 4, 4, 4], opacity: config.opacity ?? 1 },
      label: labels(config, config.showPercent ? `${Math.round(ratio * 100)}%` : undefined, config.showLabels || config.showPercent),
      markLine: hasTarget ? {
        symbol: "none",
        lineStyle: { color: colors.muted, width: 1.5 },
        label: { color: colors.muted, formatter: config.targetLabel || `Target ${hasFormat(config.format) ? formatNumber(target, config.format) : target}`, fontSize: 9 },
        data: [{ xAxis: target }],
      } : undefined,
      ...animation,
    }],
  };
}

type Axis = Record<string, unknown> & { type?: string; axisLabel?: object };
type Series = Record<string, unknown> & { label?: { formatter?: unknown }; tooltip?: object };

/** Applies the number format to value axes, labels and tooltips. */
function formatted(option: Record<string, unknown>, config: PanelConfig, chartType: ChartType): Record<string, unknown> {
  // The line of a combo chart on its own axis often has another unit than the bars.
  const separateLine = chartType === "combo" && config.secondaryAxis !== false;
  const lineFormat = config.lineFormat ?? (separateLine ? undefined : config.format);
  if (!hasFormat(config.format) && !hasFormat(lineFormat)) return option;
  // Points of a heatmap are [x, y, value].
  const writer = (format: NumberFormat = {}) => (value: unknown) =>
    formatNumber(Array.isArray(value) ? value.at(-1) : value, hasFormat(format) ? format : {});
  const withAxis = (axis: Axis, format?: NumberFormat) => axis.type === "value" && hasFormat(format)
    // Long amounts do not fit beside a chart, so axes always use the short form.
    ? { ...axis, axisLabel: { ...axis.axisLabel, formatter: writer({ ...format, compact: true, decimals: undefined }) } }
    : axis;
  const formatOf = (index: number) => (chartType === "combo" && index === 1 ? lineFormat : config.format);
  const onAxis = (axis: unknown) => Array.isArray(axis)
    ? axis.map((item: Axis, index) => withAxis(item, formatOf(index)))
    : axis && withAxis(axis as Axis, config.format);

  const next: Record<string, unknown> = { ...option };
  if (option.yAxis) next.yAxis = onAxis(option.yAxis);
  if (option.xAxis && chartType !== "scatter") next.xAxis = onAxis(option.xAxis);
  if (option.visualMap) next.visualMap = { ...option.visualMap, formatter: writer({ ...config.format, compact: true }) };
  if (chartType !== "combo") next.tooltip = { ...(option.tooltip as object), valueFormatter: writer(config.format) };
  next.series = (option.series as Series[]).map((series, index) => {
    const write = writer(formatOf(index));
    const showsValue = series.label && (!series.label.formatter || series.label.formatter === "{c}") && chartType !== "treemap";
    return {
      ...series,
      ...(showsValue && hasFormat(formatOf(index))
        ? { label: { ...series.label, formatter: (point: { value: unknown }) => write(point.value) } } : {}),
      ...(chartType === "combo" ? { tooltip: { valueFormatter: write } } : {}),
    };
  });
  return next;
}

export function buildChartOption(
  config: PanelConfig,
  chartType: ChartType,
  result?: QueryResult,
  theme: ChartColors = LIGHT_COLORS
): Record<string, unknown> | null {
  const option = chartOption(config, chartType, result, theme);
  return option && supportsConfig(chartType, "format") ? formatted(option, config, chartType) : option;
}

function chartOption(
  config: PanelConfig,
  chartType: ChartType,
  result: QueryResult | undefined,
  theme: ChartColors
): Record<string, unknown> | null {
  const rows = resultRows(result);
  if (!rows.length) return null;
  const colors = paletteColors(theme, config.palette);

  switch (chartType) {
    case "bar":
    case "line":
    case "area":
      return lineBarOption(config, chartType, rows, colors);
    case "combo":
      return comboOption(config, rows, colors);
    case "scatter":
      return scatterOption(config, rows, colors);
    case "gauge":
      return gaugeOption(config, rows, colors);
    case "funnel":
      return funnelOption(config, rows, colors);
    case "treemap":
      return treemapOption(config, rows, colors);
    case "waterfall":
      return waterfallOption(config, rows, colors);
    case "heatmap":
      return heatmapOption(config, rows, colors);
    case "histogram":
      return histogramOption(config, rows, colors);
    case "progress":
      return progressOption(config, rows, colors);
    case "pie": {
      const mode = config.pieMode || "donut";
      const thickness = Number(config.donutThickness) || 45;
      const radius = mode === "pie" ? ["0%", `${thickness}%`] : [`${100 - thickness}%`, "80%"];
      const formatter = config.labelMode === "value" ? "{c}" : config.labelMode === "percent" ? "{d}%" : "{b}";
      return {
        ...BASE,
        color: palette(config, colors),
        tooltip: { trigger: "item" },
        legend: legend(config.legend ?? false),
        series: [{
          type: "pie",
          top: config.legend ? LEGEND_ROOM : 0,
          radius,
          minAngle: config.minAngle ?? 0,
          ...animation,
          label: labels(config, formatter, showsLabels("pie", config)),
          labelLine: { length: 8, length2: 6 },
          labelLayout: { hideOverlap: true },
          itemStyle: { borderColor: colors.surface, borderWidth: 1, opacity: config.opacity ?? 1 },
          data: parts(config, "pie", rows, colors),
        }],
      };
    }
    default:
      return null;
  }
}
