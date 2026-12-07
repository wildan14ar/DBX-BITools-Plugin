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

// Ported from Dashboard-BITools/src/lib/chart.ts and adapted to DBX queryData results.
export function buildChartOption(
  config: PanelConfig,
  chartType: ChartType,
  result?: QueryResult
): Record<string, unknown> | null {
  const rows = resultRows(result);
  if (!rows.length) return null;
  const xIdx = config.xColumn ?? 0;
  const yIdx = config.yColumn ?? 1;

  if (chartType === "pie") {
    const pieMode = config.pieMode || "donut";
    const thickness = Number(config.donutThickness) || 45;
    const radius = pieMode === "pie" ? ["0%", `${thickness}%`] : [`${100 - thickness}%`, "80%"];
    return {
      animation: true,
      animationDuration: 700,
      animationEasing: "cubicOut",
      animationDurationUpdate: 400,
      animationEasingUpdate: "cubicOut",
      color: CHART_COLORS,
      title: { show: false },
      tooltip: { trigger: "item" },
      series: [{
        type: "pie",
        radius,
        animationDelay: (idx: number) => idx * 30,
        animationDelayUpdate: (idx: number) => idx * 10,
        label: { fontSize: 9 },
        data: rows.map((row) => ({ name: String(row[xIdx] ?? ""), value: parseFloat(String(row[yIdx])) || 0 })),
      }],
    };
  }

  const isArea = chartType === "area";
  const type = chartType === "line" || isArea ? "line" : "bar";
  const horizontalBar = type === "bar" && config.barOrientation === "horizontal";
  const categories = rows.map((row) => String(row[xIdx] ?? ""));

  return {
    animation: true,
    animationDuration: 700,
    animationEasing: "cubicOut",
    animationDurationUpdate: 400,
    animationEasingUpdate: "cubicOut",
    color: CHART_COLORS,
    title: { show: false },
    tooltip: { trigger: "axis" },
    grid: horizontalBar
      ? { left: 60, right: 10, top: 6, bottom: 10 }
      : { left: 30, right: 6, top: 6, bottom: 20 },
    xAxis: horizontalBar
      ? { type: "value", axisLabel: { fontSize: 9 } }
      : { type: "category", data: categories, axisLabel: { fontSize: 9 } },
    yAxis: horizontalBar
      ? { type: "category", data: categories, axisLabel: { fontSize: 9 } }
      : { type: "value", axisLabel: { fontSize: 9 } },
    series: [{
      type,
      data: rows.map((row) => parseFloat(String(row[yIdx])) || 0),
      animationDelay: (idx: number) => idx * 30,
      animationDelayUpdate: (idx: number) => idx * 10,
      smooth: true,
      areaStyle: isArea ? { opacity: 0.3 } : undefined,
      ...(type === "bar" ? { itemStyle: { borderRadius: [4, 4, 0, 0] } } : {}),
    }],
  };
}
