import { aggregate } from "./aggregate";
import { candlestickOption } from "./candlestick-option";
import { cohortOption } from "./cohort-option";
import { driversOption } from "./drivers-option";
import { parallelOption } from "./parallel-option";
import { chordOption, networkOption } from "./relation-options";
import { roseOption } from "./rose-option";
import { stateTimelineOption } from "./state-timeline-option";
import { treeOption } from "./tree-option";
import { LIGHT_COLORS, paletteColors } from "./chart-colors";
import type { ChartColors } from "./chart-colors";
import { showsLabels, showsLegend, supportsConfig } from "./chart-config";
import { formatNumber, hasFormat, toNumber } from "./format";
import { naturalOrder, readsDown } from "./natural-order";
import { mapOption } from "./map-option";
import { resultColumns } from "./result-columns";
import { averageLines, hasSlider, rangeZoom, SLIDER_ROOM } from "./range-axis";
import { topItems } from "./top-items";
import type { Aggregation, ChartType, NumberFormat, PanelConfig, QueryResult } from "../types";

export { aggregate, resultColumns };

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

function lineBarOption(config: PanelConfig, chartType: ChartType, rows: unknown[][], columns: string[], colors: ChartColors) {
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
  // A moving average belongs to one series that runs from left to right.
  const averages = seriesIdx != null || horizontal ? [] : averageLines(config, dataRows.map((row) => toNumber(row[yIdx])), palette(config, colors).slice(1));
  const slider = hasSlider(chartType, config);
  const series: Array<Record<string, unknown>> = seriesIdx != null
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
        ...(averages.length ? { name: columns[yIdx] || "Value" } : {}),
        type,
        data: dataRows.map((row) => num(row[yIdx])),
        ...animation,
        smooth: config.smooth ?? isLine,
        areaStyle: chartType === "area" || config.lineFill ? { opacity: config.areaOpacity ?? 0.3 } : undefined,
        itemStyle: type === "bar" ? barStyle : { opacity },
        label: labels(config),
      }, ...averages];

  return {
    ...BASE,
    color: palette(config, colors),
    tooltip: { trigger: "axis" },
    legend: legend(showsLegend(chartType, config, series.length)),
    grid: horizontal
      ? { left: 60, right: 10, top: plotTop(showsLegend(chartType, config, series.length), 6), bottom: 20 }
      : { left: 30, right: 10, top: plotTop(showsLegend(chartType, config, series.length)), bottom: slider ? 24 + SLIDER_ROOM : 30 },
    ...rangeZoom(chartType, config, categories.length, colors),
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
      roam: config.roam ? "move" : false,
      // A click can filter the dashboard; it must not zoom as well.
      nodeClick: config.breadcrumb ? "zoomToNode" : false,
      breadcrumb: { show: config.breadcrumb ?? false },
      label: labels(config, undefined, showsLabels("treemap", config)),
      itemStyle: { borderColor: colors.surface, borderWidth: 0, gapWidth: 2 },
      data: parts(config, "treemap", rows, colors).map((part, i) => ({ itemStyle: { color: tiles[i % tiles.length] }, ...part })),
    }],
  };
}

/** The largest items first, with the share they reach together; those that make up the cutoff stand out. */
export function paretoItems(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const yIdx = config.yColumn ?? 1;
  // A share of a total means nothing for amounts below zero.
  const joined = aggregateRows(rows, config.xColumn ?? 0, yIdx, config.yAgg ?? "sum").filter((row) => num(row[yIdx]) > 0);
  const total = joined.reduce((sum, row) => sum + num(row[yIdx]), 0);
  const items = parts(config, "pareto", joined, colors);
  const isRest = (item: (typeof items)[number]) => item.itemStyle !== undefined;
  items.sort((a, b) => Number(isRest(a)) - Number(isRest(b)) || b.value - a.value);
  const cutoff = config.cutoff ?? 80;
  let sum = 0;
  return items.map((item) => {
    const before = total ? (sum / total) * 100 : 0;
    sum += item.value;
    return { name: item.name, value: item.value, share: total ? (sum / total) * 100 : 0, vital: !isRest(item) && before < cutoff - 1e-9 };
  });
}

function paretoOption(config: PanelConfig, rows: unknown[][], columns: string[], colors: ChartColors) {
  const items = paretoItems(config, rows, colors);
  if (!items.length) return null;
  const cutoff = config.cutoff ?? 80;
  // Items that are left out count in the shares, so the last share tells the whole.
  const total = (items.reduce((sum, item) => sum + item.value, 0) / items.at(-1)!.share) * 100;
  const [bar, line] = [config.barColor || colors.series[0], config.lineColor || colors.series[1]];
  const percent = (value: unknown) => `${Math.round(num(value) * 10) / 10}%`;
  const hasLegend = showsLegend("pareto", config);
  return {
    ...BASE,
    color: [bar, line],
    tooltip: { trigger: "axis" },
    legend: legend(hasLegend),
    grid: { left: 8, right: 14, top: plotTop(hasLegend), bottom: 4, containLabel: true },
    xAxis: axisTitle({ type: "category", data: items.map((item) => item.name), axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: [
      // Up to the total, so that both axes agree: a bar is as high as its share.
      axisTitle({ type: "value", min: 0, max: total, axisLabel: { fontSize: 9, showMaxLabel: false }, splitLine: { show: false } }, config.axisTitleY),
      { type: "value", min: 0, max: 100, axisLabel: { fontSize: 9, formatter: "{value}%" } },
    ],
    series: [{
      name: columns[config.yColumn ?? 1] ?? "Value", type: "bar", barMaxWidth: 60,
      data: items.map((item) => ({ value: item.value, itemStyle: { opacity: item.vital ? 1 : 0.35 } })),
      itemStyle: { borderRadius: [4, 4, 0, 0] }, label: { ...labels(config), position: "top", opacity: 1 }, ...animation,
    }, {
      name: "Cumulative share", type: "line", yAxisIndex: 1, data: items.map((item) => item.share),
      tooltip: { valueFormatter: percent },
      ...(cutoff > 0 && cutoff < 100 ? { markLine: {
        silent: true, symbol: "none", data: [{ yAxis: cutoff }],
        lineStyle: { color: colors.muted, type: "dashed" }, label: { show: cutoff % 20 !== 0, formatter: `${cutoff}%`, position: "insideStartTop", fontSize: 9, color: colors.muted },
      } } : {}),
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
    tooltip: {},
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

function sunburstOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const width = rows[0]?.length ?? 0;
  const listed = (config.levelColumns ?? [0, 1, 2]).filter((column) => column < width);
  const last = listed[listed.length - 1] ?? 0;
  // The value is the column after the last ring; without one, the last listed column is the value.
  const valueIdx = last + 1 < width ? last + 1 : last;
  const levels = valueIdx === last && listed.length > 1 ? listed.slice(0, -1) : listed;
  const root: Record<string, unknown> = { children: [] };
  for (const row of rows) {
    let node = root;
    for (let i = 0; i < levels.length; i++) {
      const name = text(row[levels[i]]);
      if (!name) break;
      const children = (node.children ??= []) as Array<Record<string, unknown>>;
      let child = children.find((c) => c.name === name);
      if (!child) { child = { name, children: [] }; children.push(child); }
      node = child;
    }
    node.value = (node.value as number ?? 0) + num(row[valueIdx]);
  }
  function clean(node: Record<string, unknown>) {
    const kids = (node.children ?? []) as Array<Record<string, unknown>>;
    for (const kid of kids) clean(kid);
    if (!kids.length) delete node.children;
  }
  clean(root);
  const tiles = palette(config, colors);
  return {
    ...BASE,
    color: tiles,
    tooltip: { trigger: "item" },
    series: [{
      type: "sunburst",
      data: ((root.children ?? []) as Array<Record<string, unknown>>),
      label: labels(config, undefined, config.showLabels ?? true),
      itemStyle: { borderColor: colors.surface, borderWidth: 1 },
      ...animation,
    }],
  };
}

function radarOption(config: PanelConfig, rows: unknown[][], columns: string[], colors: ChartColors) {
  if (config.radarColumns?.length) {
    // One axis per column, each with its own scale, and one shape per row.
    const axes = config.radarColumns;
    const shapes = rows.slice(0, config.limit || 6);
    return {
      ...BASE,
      color: palette(config, colors),
      tooltip: { trigger: "item" },
      legend: legend(shapes.length > 1),
      radar: {
        indicator: axes.map((column) => ({ name: columns[column] ?? `Column ${column + 1}`, max: config.max ?? (Math.max(...shapes.map((row) => num(row[column])), 0) || 1) })),
        radius: "60%",
      },
      series: [{
        type: "radar",
        data: shapes.map((row) => ({ name: text(row[config.xColumn ?? 0]), value: axes.map((column) => num(row[column])) })),
        label: labels(config, undefined, config.showLabels ?? false),
        areaStyle: { opacity: config.areaOpacity ?? 0.2 },
        ...animation,
      }],
    };
  }
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const aggRows = aggregateRows(rows, xIdx, yIdx, config.yAgg ?? "sum");
  const names = aggRows.map((row) => text(row[xIdx]));
  const values = aggRows.map((row) => num(row[yIdx]));
  const max = config.max ?? Math.max(...values, 1);
  return {
    ...BASE,
    color: palette(config, colors),
    tooltip: { trigger: "item" },
    radar: {
      indicator: names.map((name) => ({ name, max })),
      radius: "65%",
    },
    series: [{
      type: "radar",
      data: [{ value: values, name: "" }],
      label: labels(config, undefined, config.showLabels ?? false),
      areaStyle: { opacity: config.areaOpacity ?? 0.2 },
      ...animation,
    }],
  };
}

function boxplotOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const catIdx = config.categoryColumn ?? 0;
  const valIdx = config.yColumn ?? 1;
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const cat = text(row[catIdx]);
    if (!groups.has(cat)) groups.set(cat, []);
    groups.get(cat)!.push(num(row[valIdx]));
  }
  const categories = [...groups.keys()];
  const data = categories.map((cat) => {
    const vals = (groups.get(cat) ?? []).sort((a, b) => a - b);
    const q = (p: number) => { const i = p * (vals.length - 1); const lo = Math.floor(i); return vals[lo] + (vals[Math.ceil(i)] - vals[lo]) * (i - lo); };
    return [vals[0] ?? 0, q(0.25), q(0.5), q(0.75), vals[vals.length - 1] ?? 0];
  });
  return {
    ...BASE,
    tooltip: { trigger: "item" },
    grid: { left: 30, right: 10, top: 20, bottom: 30 },
    xAxis: axisTitle({ type: "category", data: categories, axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: axisTitle({ type: "value", axisLabel: { fontSize: 9 } }, config.axisTitleY),
    series: [{
      type: "boxplot",
      data,
      itemStyle: { color: palette(config, colors)[0], borderColor: colors.muted },
      ...animation,
    }],
  };
}

function bulletOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const catIdx = config.categoryColumn ?? 0;
  const valIdx = config.valueColumn ?? 1;
  const targetIdx = config.targetColumn ?? 2;
  const categories = rows.map((row) => text(row[catIdx]));
  const values = rows.map((row) => num(row[valIdx]));
  const thresholds = colorStops(config) ?? [
    { value: 0.6, color: colors.critical },
    { value: 0.8, color: colors.warning },
    { value: 1, color: colors.good },
  ];
  const max = config.max ?? Math.max(...values, ...rows.map((r) => num(r[targetIdx])), 100);
  const colorFor = (value: number) => {
    const ratio = max ? value / max : 0;
    return (thresholds.find((t) => ratio <= t.value) ?? thresholds.at(-1))?.color ?? colors.series[0];
  };
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 80, right: 20, top: 6, bottom: 20 },
    xAxis: axisTitle({ type: "value", max, axisLabel: { fontSize: 9 } }, config.axisTitleX),
    yAxis: { type: "category", data: categories, axisLabel: { fontSize: 9 } },
    series: [{
      type: "bar",
      data: values.map((v) => ({ value: v, itemStyle: { color: colorFor(v), borderRadius: [0, 4, 4, 0] } })),
      barWidth: 18,
      label: labels(config),
      markLine: {
        symbol: "none",
        lineStyle: { color: colors.muted, width: 2, type: "solid" },
        label: { show: false },
        data: rows.map((row, i) => ({ xAxis: num(row[targetIdx]), yAxis: i })),
      },
      ...animation,
    }],
  };
}

function sankeyOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const srcIdx = config.sourceColumn ?? 0;
  const tgtIdx = config.targetColumn ?? 1;
  const valIdx = config.valueColumn ?? 2;
  const nameSet = new Set<string>();
  const links: Array<Record<string, unknown>> = [];
  for (const row of rows) {
    const src = text(row[srcIdx]);
    const tgt = text(row[tgtIdx]);
    if (!src || !tgt) continue;
    nameSet.add(src);
    nameSet.add(tgt);
    links.push({ source: src, target: tgt, value: num(row[valIdx]) });
  }
  const tiles = palette(config, colors);
  return {
    ...BASE,
    color: tiles,
    tooltip: { trigger: "item" },
    series: [{
      type: "sankey",
      data: [...nameSet].map((name) => ({ name })),
      links,
      label: labels(config, undefined, config.showLabels ?? true),
      itemStyle: { borderColor: colors.surface, borderWidth: 1 },
      lineStyle: { opacity: 0.4 },
      ...animation,
    }],
  };
}

function calendarOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const dateIdx = config.xColumn ?? 0;
  const valIdx = config.yColumn ?? 1;
  const dates = rows.map((row) => text(row[dateIdx]).slice(0, 10)).filter(Boolean);
  const values = rows.map((row) => num(row[valIdx]));
  const min = config.min ?? Math.min(...values);
  const max = config.max ?? Math.max(...values);
  const sorted = dates.slice().sort();
  const year = sorted[0]?.slice(0, 4) ?? new Date().getFullYear().toString();
  const cellSize = config.calendarCellSize ?? 14;
  return {
    ...BASE,
    tooltip: {},
    visualMap: {
      min, max, calculable: true,
      orient: "horizontal", left: "center", bottom: 0, itemWidth: 10, itemHeight: 120, textStyle: { fontSize: 8 },
      inRange: { color: config.colorRange?.length ? config.colorRange : colors.ramp },
    },
    calendar: {
      range: [`${year}-01-01`, `${year}-12-31`],
      cellSize,
      top: 30, left: 40, right: 10,
      orient: "horizontal",
      splitLine: { show: true, lineStyle: { color: colors.muted, width: 0.5 } },
      itemStyle: { borderColor: colors.surface, borderWidth: 1 },
      yearLabel: { show: false },
    },
    series: [{
      type: "heatmap",
      coordinateSystem: "calendar",
      data: dates.map((d, i) => [d, values[i]]),
    }],
  };
}

function wordcloudOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const nameIdx = config.xColumn ?? 0;
  const valIdx = config.yColumn ?? 1;
  const { rows: dataRows } = topItems(config, "wordcloud", rows, nameIdx, valIdx);
  const tiles = palette(config, colors);
  return {
    ...BASE,
    color: tiles,
    tooltip: { trigger: "item" },
    series: [{
      type: "wordCloud",
      data: dataRows.map((row) => ({ name: text(row[nameIdx]), value: num(row[valIdx]) })),
      textStyle: { fontSize: 28, fontWeight: "bold" },
      sizeRange: [12, 48],
      rotationRange: [-45, 45],
      rotationStep: 45,
      gridSize: 8,
      drawOutOfBound: false,
    }],
  };
}

function ganttOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const taskIdx = config.categoryColumn ?? 0;
  const startIdx = config.startColumn ?? 1;
  const endIdx = config.endColumn ?? 2;
  const tasks = rows.map((row) => text(row[taskIdx]));
  const tiles = palette(config, colors);
  const items = rows.map((row) => {
    const start = new Date(text(row[startIdx])).getTime();
    const end = new Date(text(row[endIdx])).getTime();
    return { start, end, duration: end - start };
  });
  return {
    ...BASE,
    tooltip: {
      trigger: "item",
      formatter: (params: { dataIndex?: number }) => {
        const i = params.dataIndex ?? 0;
        const row = rows[i];
        if (!row) return "";
        return `${text(row[taskIdx])}<br/>${text(row[startIdx])} — ${text(row[endIdx])}`;
      },
    },
    grid: { left: 80, right: 10, top: 6, bottom: 30 },
    xAxis: {
      type: "time",
      axisLabel: { fontSize: 9 },
      ...(config.axisTitleX ? { name: config.axisTitleX, nameTextStyle: { fontSize: 9 } } : {}),
    },
    yAxis: { type: "category", data: tasks, inverse: true, axisLabel: { fontSize: 9 } },
    series: [
      {
        type: "custom",
        renderItem: (_: unknown, api: { coord: (v: number[]) => number[]; value: (d: number) => number; size: (v: number[]) => number[] }) => {
          const start = api.coord([api.value(1), api.value(0)]);
          const end = api.coord([api.value(2), api.value(0)]);
          const height = api.size([0, 1])[1] * 0.5;
          const i = api.value(0) as number;
          const color = tiles[i % tiles.length];
          return {
            type: "rect",
            shape: { x: start[0], y: start[1] - height / 2, width: end[0] - start[0], height },
            style: { fill: color },
          };
        },
        encode: { x: [1, 2], y: 0 },
        data: items.map((item, i) => [i, item.start, item.end]),
      },
    ],
  };
}

function packedbubbleOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const sizeIdx = config.sizeColumn != null && config.sizeColumn >= 0 ? config.sizeColumn : undefined;
  const colorIdx = config.colorColumn != null && config.colorColumn >= 0 ? config.colorColumn : undefined;
  const [minSize, maxSize] = config.symbolSizeRange ?? [10, 50];
  const dataRows = rows;
  const point = (row: unknown[]) => sizeIdx != null ? [num(row[xIdx]), num(row[yIdx]), Math.abs(num(row[sizeIdx]))] : [num(row[xIdx]), num(row[yIdx])];
  const sizes = sizeIdx != null ? dataRows.map((row) => Math.abs(num(row[sizeIdx]))) : [];
  const smallest = sizes.reduce((a, b) => Math.min(a, b), Infinity);
  const largest = sizes.reduce((a, b) => Math.max(a, b), 0);
  const size = sizeIdx != null && largest > smallest
    ? (value: number[]) => minSize + (value[2] - smallest) / (largest - smallest) * (maxSize - minSize)
    : maxSize / 2;
  const groupNames = colorIdx != null ? naturalOrder(dataRows.map((row) => text(row[colorIdx]))) : [];
  const series: Array<Record<string, unknown>> = colorIdx != null
    ? groupNames.map((name, i) => ({
        name, type: "scatter",
        data: dataRows.filter((row) => text(row[colorIdx]) === name).map(point),
        symbolSize: size,
        itemStyle: { color: palette(config, colors)[i % palette(config, colors).length] },
        label: labels(config, "{c}", config.showLabels ?? false),
      }))
    : [{
        type: "scatter",
        data: dataRows.map(point),
        symbolSize: size,
        itemStyle: { color: palette(config, colors)[0] },
        label: labels(config, undefined, config.showLabels ?? false),
      }];
  return {
    ...BASE,
    color: config.colorScale?.length ? config.colorScale : palette(config, colors),
    tooltip: { trigger: "item" },
    legend: legend(showsLegend("packedbubble", config, series.length)),
    grid: { left: 10, right: 10, top: plotTop(showsLegend("packedbubble", config, series.length)), bottom: 10 },
    xAxis: { type: "value", show: false },
    yAxis: { type: "value", show: false },
    series,
  };
}

function sparklineOption(config: PanelConfig, rows: unknown[][], colors: ChartColors) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const data = rows.map((row) => num(row[yIdx]));
  return {
    ...BASE,
    grid: { left: 0, right: 0, top: 0, bottom: 0 },
    xAxis: { type: "category", show: false, data: rows.map((row) => text(row[xIdx])) },
    yAxis: { type: "value", show: false },
    tooltip: { trigger: "axis", formatter: (params: Array<{ value: number; axisValue: string }>) => `${params[0]?.axisValue ?? ""}: ${params[0]?.value ?? ""}` },
    series: [{
      type: "line",
      data,
      smooth: config.smooth ?? true,
      showSymbol: false,
      areaStyle: config.areaOpacity !== 0 ? { opacity: config.areaOpacity ?? 0.3 } : undefined,
      lineStyle: { width: 2, color: palette(config, colors)[0] },
      itemStyle: { color: palette(config, colors)[0] },
    }],
  };
}

function mixedOption(config: PanelConfig, allRows: unknown[][], columns: string[], colors: ChartColors) {
  const items = config.mixedConfig ?? [];
  const xIdx = config.xColumn ?? 0;
  const { rows } = topItems(config, "mixed", allRows, xIdx, items[0]?.column ?? 1);
  const shown = palette(config, colors);
  const hasLegend = config.legend ?? true;
  const right = items.some((item) => item.axis === "secondary");
  const axis = { type: "value", axisLabel: { fontSize: 9 } };
  const series = items.map((item, index) => {
    const isBar = item.type === "bar";
    const color = item.color || shown[index % shown.length];
    // Older panels hold the width without its percent sign.
    const width = item.barWidth && /^[\d.]+$/.test(item.barWidth) ? `${item.barWidth}%` : item.barWidth;
    return {
      name: columns[item.column] ?? `Series ${index + 1}`,
      type: isBar ? "bar" : "line",
      yAxisIndex: item.axis === "secondary" ? 1 : 0,
      // A missing value is a gap, not zero.
      data: rows.map((row) => { const value = parseFloat(text(row[item.column])); return Number.isNaN(value) ? null : value; }),
      ...animation,
      itemStyle: { color, ...(isBar ? { borderRadius: [4, 4, 0, 0], opacity: item.opacity ?? config.opacity ?? 1 } : {}) },
      label: { ...labels(config, undefined, item.showLabels ?? config.showLabels ?? false), position: "top" },
      ...(isBar ? { barWidth: width || undefined, barMaxWidth: 60 } : {
        smooth: item.smooth ?? false,
        showSymbol: item.showSymbols ?? true,
        symbolSize: item.symbolSize ?? 6,
        lineStyle: { width: 2 },
        areaStyle: item.type === "area" ? { opacity: item.opacity ?? 0.3 } : undefined,
      }),
    };
  });
  return {
    ...BASE,
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    legend: legend(hasLegend),
    grid: { left: 8, right: 8, bottom: 4, top: plotTop(hasLegend), containLabel: true },
    xAxis: axisTitle({ type: "category", data: rows.map((row) => text(row[xIdx])), axisLabel: { fontSize: 9 } }, config.axisTitleX),
    // The left axis is always there: series refer to the axes by number.
    yAxis: [axisTitle(axis, config.axisTitleY), ...(right ? [{ ...axis, position: "right", splitLine: { show: false } }] : [])],
    series,
  };
}

type Axis = Record<string, unknown> & { type?: string; axisLabel?: object };
type Series = Record<string, unknown> & { label?: { formatter?: unknown }; tooltip?: object };

/** The classes of a stepped scale come with their two ends. */
const scaleFormatter = (write: (value: unknown) => string) => (from: number, to?: number) => (to === undefined ? write(from) : `${write(from)} – ${write(to)}`);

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
    // Prices lie close together, where the short form would repeat itself.
    ? { ...axis, axisLabel: { ...axis.axisLabel, formatter: writer(chartType === "candlestick" ? format : { ...format, compact: true, decimals: undefined }) } }
    : axis;
  const formatOf = (index: number) => (chartType === "combo" && index === 1 ? lineFormat : config.format);
  const onAxis = (axis: unknown) => Array.isArray(axis)
    ? axis.map((item: Axis, index) => (isShare(index) ? item : withAxis(item, formatOf(index))))
    : axis && withAxis(axis as Axis, config.format);

  // The second axis of a pareto chart is a share, which keeps its percent sign.
  const isShare = (index: number) => chartType === "pareto" && index === 1;

  const next: Record<string, unknown> = { ...option };
  if (option.yAxis) next.yAxis = onAxis(option.yAxis);
  if (option.xAxis && chartType !== "scatter") next.xAxis = onAxis(option.xAxis);
  if (option.visualMap) next.visualMap = { ...option.visualMap, formatter: scaleFormatter(writer({ ...config.format, compact: true })) };
  if (chartType !== "combo") next.tooltip = { ...(option.tooltip as object), valueFormatter: writer(config.format) };
  next.series = (option.series as Series[]).map((series, index) => {
    if (isShare(index)) return series;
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

/** Shares, differences and roots of values: a general format would misstate them. */
const WRITES_OWN_NUMBERS: ChartType[] = ["cohort", "drivers", "network", "chord", "parallel", "rose"];

export function buildChartOption(
  config: PanelConfig,
  chartType: ChartType,
  result?: QueryResult,
  theme: ChartColors = LIGHT_COLORS
): Record<string, unknown> | null {
  const option = chartOption(config, chartType, result, theme);
  return option && !WRITES_OWN_NUMBERS.includes(chartType) && supportsConfig(chartType, "format") ? formatted(option, config, chartType) : option;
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
      return lineBarOption(config, chartType, rows, resultColumns(result), colors);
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
    case "sunburst": return sunburstOption(config, rows, colors);
    case "radar": return radarOption(config, rows, resultColumns(result), colors);
    case "boxplot": return boxplotOption(config, rows, colors);
    case "bullet": return bulletOption(config, rows, colors);
    case "sankey": return sankeyOption(config, rows, colors);
    case "calendar": return calendarOption(config, rows, colors);
    case "wordcloud": return wordcloudOption(config, rows, colors);
    case "gantt": return ganttOption(config, rows, colors);
    case "packedbubble": return packedbubbleOption(config, rows, colors);
    case "sparkline": return sparklineOption(config, rows, colors);
    case "map": return mapOption(config, rows, resultColumns(result), colors);
    case "candlestick": return candlestickOption(config, rows, resultColumns(result), colors);
    case "pareto": return paretoOption(config, rows, resultColumns(result), colors);
    case "cohort": return cohortOption(config, rows, colors);
    case "tree": return treeOption(config, rows, colors);
    case "drivers": return driversOption(config, rows, resultColumns(result), colors);
    case "network": return networkOption(config, rows, colors);
    case "chord": return chordOption(config, rows, colors);
    case "statetimeline": return stateTimelineOption(config, rows, colors);
    case "parallel": return parallelOption(config, rows, resultColumns(result), colors);
    case "rose": return roseOption(config, rows, colors);
    case "mixed": return mixedOption(config, rows, resultColumns(result), colors);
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
