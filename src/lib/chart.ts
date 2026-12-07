import type { Aggregation, ChartType, PanelConfig, QueryResult } from "../types";

export const CHART_COLORS = [
  "#5470c6", "#91cc75", "#fac858", "#ee6666",
  "#73c0de", "#3ba272", "#fc8452", "#9a60b4",
];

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
    default: return 0;
  }
}

export function resultColumns(result?: QueryResult): string[] {
  return (result?.columns ?? []).map((column) => column?.name ?? "");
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
  color: CHART_COLORS,
  title: { show: false },
};
const num = (value: unknown) => parseFloat(String(value ?? "")) || 0;
const text = (value: unknown) => String(value ?? "");
const animation = {
  animationDelay: (index: number) => index * 30,
  animationDelayUpdate: (index: number) => index * 10,
};

function lineBarOption(config: PanelConfig, chartType: ChartType, rows: unknown[][]) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const categories = rows.map((row) => text(row[xIdx]));
  const isLine = chartType === "line" || chartType === "area";
  const type = isLine ? "line" : "bar";
  const horizontal = type === "bar" && config.barOrientation === "horizontal";
  const seriesIdx = config.seriesColumn;
  const series = config.stacked && seriesIdx != null
    ? [...new Set(rows.map((row) => text(row[seriesIdx])))].sort().map((name) => ({
        name,
        type,
        stack: "total",
        data: categories.map((category) => rows
          .filter((row) => text(row[xIdx]) === category && text(row[seriesIdx]) === name)
          .reduce((sum, row) => sum + num(row[yIdx]), 0)),
        ...animation,
        smooth: isLine,
        areaStyle: isLine || config.lineFill ? { opacity: 0.3 } : undefined,
        itemStyle: type === "bar" ? { borderRadius: [4, 4, 0, 0] } : undefined,
      }))
    : [{
        type,
        data: rows.map((row) => num(row[yIdx])),
        ...animation,
        smooth: isLine,
        areaStyle: chartType === "area" || config.lineFill ? { opacity: 0.3 } : undefined,
        itemStyle: type === "bar" ? { borderRadius: [4, 4, 0, 0] } : undefined,
      }];

  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    legend: series.length > 1 ? { show: true, top: 0, textStyle: { fontSize: 9 } } : undefined,
    grid: horizontal
      ? { left: 60, right: 10, top: 6, bottom: 10 }
      : { left: 30, right: 6, top: 6, bottom: 20 },
    xAxis: horizontal
      ? { type: "value", axisLabel: { fontSize: 9 } }
      : { type: "category", data: categories, axisLabel: { fontSize: 9 } },
    yAxis: horizontal
      ? { type: "category", data: categories, axisLabel: { fontSize: 9 } }
      : { type: "value", axisLabel: { fontSize: 9 } },
    series,
  };
}

function comboOption(config: PanelConfig, rows: unknown[][]) {
  const xIdx = config.xColumn ?? 0;
  const barIdx = config.barColumn ?? config.yColumn ?? 1;
  const lineIdx = config.lineColumn ?? barIdx + 1;
  const secondary = config.secondaryAxis !== false;
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    legend: { show: true, top: 0, textStyle: { fontSize: 9 } },
    grid: { left: 30, right: 30, top: 20, bottom: 20 },
    xAxis: { type: "category", data: rows.map((row) => text(row[xIdx])), axisLabel: { fontSize: 9 } },
    yAxis: secondary
      ? [{ type: "value", axisLabel: { fontSize: 9 } }, { type: "value", axisLabel: { fontSize: 9 }, splitLine: { show: false } }]
      : { type: "value", axisLabel: { fontSize: 9 } },
    series: [
      { name: "Bar", type: "bar", data: rows.map((row) => num(row[barIdx])), ...animation },
      { name: "Line", type: "line", yAxisIndex: secondary ? 1 : 0, data: rows.map((row) => num(row[lineIdx])), smooth: true, ...animation },
    ],
  };
}

function scatterOption(config: PanelConfig, rows: unknown[][]) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const sizeIdx = config.sizeColumn != null && config.sizeColumn >= 0 ? config.sizeColumn : undefined;
  const colorIdx = config.colorColumn != null && config.colorColumn >= 0 ? config.colorColumn : undefined;
  const point = (row: unknown[]) => sizeIdx != null ? [num(row[xIdx]), num(row[yIdx]), Math.abs(num(row[sizeIdx]))] : [num(row[xIdx]), num(row[yIdx])];
  const series = colorIdx != null
    ? [...new Set(rows.map((row) => text(row[colorIdx])))].sort().map((name) => ({
        name,
        type: "scatter",
        data: rows.filter((row) => text(row[colorIdx]) === name).map(point),
        symbolSize: (value: number[]) => Math.max(6, Math.min(30, (value[2] ?? 1) * 2)),
      }))
    : [{ type: "scatter", data: rows.map(point), symbolSize: sizeIdx != null ? (value: number[]) => Math.max(6, Math.min(30, (value[2] ?? 1) * 2)) : 10 }];
  return {
    ...BASE,
    tooltip: { trigger: "item" },
    legend: series.length > 1 ? { show: true, top: 0, textStyle: { fontSize: 9 } } : undefined,
    grid: { left: 30, right: 10, top: 6, bottom: 20 },
    xAxis: { type: "value", axisLabel: { fontSize: 9 } },
    yAxis: { type: "value", axisLabel: { fontSize: 9 } },
    series,
  };
}

function gaugeOption(config: PanelConfig, rows: unknown[][]) {
  const valueIdx = config.valueColumn ?? config.yColumn ?? 0;
  const value = num(rows[0]?.[valueIdx]);
  const thresholds = config.thresholds?.length
    ? config.thresholds
    : [{ value: 0.6, color: "#ee6666" }, { value: 0.8, color: "#fac858" }, { value: 1, color: "#91cc75" }];
  return {
    ...BASE,
    series: [{
      type: "gauge",
      min: config.min ?? 0,
      max: config.max ?? 100,
      startAngle: 210,
      endAngle: -30,
      axisLine: { lineStyle: { width: 10, color: thresholds.map((item) => [item.value, item.color]) } },
      pointer: { width: 4 },
      axisLabel: { fontSize: 8 },
      detail: { formatter: "{value}", fontSize: 18, offsetCenter: [0, "60%"] },
      data: [{ value, name: "" }],
    }],
  };
}

function funnelOption(config: PanelConfig, rows: unknown[][]) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const data = rows.map((row) => ({ name: text(row[xIdx]), value: num(row[yIdx]) }));
  data.sort((a, b) => config.barOrientation === "horizontal" ? a.value - b.value : b.value - a.value);
  return { ...BASE, tooltip: { trigger: "item" }, series: [{ type: "funnel", left: "10%", width: "80%", label: { fontSize: 9 }, data }] };
}

function treemapOption(config: PanelConfig, rows: unknown[][]) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  return {
    ...BASE,
    tooltip: { trigger: "item" },
    series: [{
      type: "treemap",
      roam: false,
      breadcrumb: { show: false },
      label: { fontSize: 9 },
      data: rows.map((row) => ({ name: text(row[xIdx]), value: num(row[yIdx]) })),
    }],
  };
}

function waterfallOption(config: PanelConfig, rows: unknown[][]) {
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
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 30, right: 6, top: 6, bottom: 20 },
    xAxis: { type: "category", data: rows.map((row) => text(row[xIdx])), axisLabel: { fontSize: 9 } },
    yAxis: { type: "value", axisLabel: { fontSize: 9 } },
    series: [
      { type: "bar", stack: "total", itemStyle: { color: "transparent" }, data: base, tooltip: { show: false } },
      { type: "bar", stack: "total", data: values, itemStyle: { borderRadius: [4, 4, 0, 0] }, ...animation },
    ],
  };
}

function heatmapOption(config: PanelConfig, rows: unknown[][]) {
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;
  const valueIdx = config.valueColumn ?? 2;
  const xCats = [...new Set(rows.map((row) => text(row[xIdx])))].sort();
  const yCats = [...new Set(rows.map((row) => text(row[yIdx])))].sort();
  const values = rows.map((row) => num(row[valueIdx]));
  return {
    ...BASE,
    tooltip: { position: "top" },
    grid: { left: 60, right: 10, top: 6, bottom: 40 },
    xAxis: { type: "category", data: xCats, axisLabel: { fontSize: 9 } },
    yAxis: { type: "category", data: yCats, axisLabel: { fontSize: 9 } },
    visualMap: {
      min: Math.min(...values), max: Math.max(...values), calculable: true,
      orient: "horizontal", left: "center", bottom: 0, textStyle: { fontSize: 8 },
    },
    series: [{
      type: "heatmap",
      data: rows.map((row) => [xCats.indexOf(text(row[xIdx])), yCats.indexOf(text(row[yIdx])), num(row[valueIdx])]),
      label: { show: false },
    }],
  };
}

function histogramOption(config: PanelConfig, rows: unknown[][]) {
  const valueIdx = config.valueColumn ?? 0;
  const bins = Math.max(2, Math.min(50, Number(config.bins) || 10));
  const values = rows.map((row) => num(row[valueIdx]));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = max > min ? (max - min) / bins : 1;
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of values) counts[Math.min(bins - 1, Math.floor((value - min) / width))] += 1;
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 30, right: 6, top: 6, bottom: 20 },
    xAxis: { type: "category", data: counts.map((_, i) => `${Math.round((min + i * width) * 100) / 100}`), axisLabel: { fontSize: 9 } },
    yAxis: { type: "value", axisLabel: { fontSize: 9 } },
    series: [{ type: "bar", data: counts, ...animation }],
  };
}

function progressOption(config: PanelConfig, rows: unknown[][]) {
  const valueIdx = config.valueColumn ?? config.yColumn ?? 0;
  const targetIdx = config.targetColumn ?? valueIdx + 1;
  const value = num(rows[0]?.[valueIdx]);
  const target = num(rows[0]?.[targetIdx]);
  const max = config.max || Math.max(value, target, 100);
  return {
    ...BASE,
    tooltip: { trigger: "axis" },
    grid: { left: 10, right: 20, top: 6, bottom: 6 },
    xAxis: { type: "value", min: 0, max, axisLabel: { fontSize: 9 } },
    yAxis: { type: "category", data: ["Progress"], axisLabel: { fontSize: 9 } },
    series: [{
      type: "bar",
      data: [value],
      barWidth: 18,
      itemStyle: { borderRadius: [4, 4, 4, 4] },
      markLine: {
        symbol: "none",
        label: { formatter: `Target ${target}`, fontSize: 9 },
        data: [{ xAxis: target }],
      },
      ...animation,
    }],
  };
}

// Ported from Dashboard-BITools/src/lib/chart.ts and adapted to DBX queryData results.
export function buildChartOption(
  config: PanelConfig,
  chartType: ChartType,
  result?: QueryResult
): Record<string, unknown> | null {
  const rows = resultRows(result);
  if (!rows.length) return null;

  switch (chartType) {
    case "bar":
    case "line":
    case "area":
      return lineBarOption(config, chartType, rows);
    case "combo":
      return comboOption(config, rows);
    case "scatter":
      return scatterOption(config, rows);
    case "gauge":
      return gaugeOption(config, rows);
    case "funnel":
      return funnelOption(config, rows);
    case "treemap":
      return treemapOption(config, rows);
    case "waterfall":
      return waterfallOption(config, rows);
    case "heatmap":
      return heatmapOption(config, rows);
    case "histogram":
      return histogramOption(config, rows);
    case "progress":
      return progressOption(config, rows);
    case "pie": {
      const xIdx = config.xColumn ?? 0;
      const yIdx = config.yColumn ?? 1;
      const pieMode = config.pieMode || "donut";
      const thickness = Number(config.donutThickness) || 45;
      const radius = pieMode === "pie" ? ["0%", `${thickness}%`] : [`${100 - thickness}%`, "80%"];
      return {
        ...BASE,
        tooltip: { trigger: "item" },
        series: [{
          type: "pie",
          radius,
          ...animation,
          label: { fontSize: 9 },
          data: rows.map((row) => ({ name: text(row[xIdx]), value: num(row[yIdx]) })),
        }],
      };
    }
    default:
      return null;
  }
}
