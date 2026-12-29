import type { ChartColors } from "./chart-colors";
import { showsLegend } from "./chart-config";
import { escapeHtml } from "./cohort-option";
import { formatNumber, hasFormat, toNumber } from "./format";
import { naturalOrder } from "./natural-order";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "").trim();
const isNumeric = (rows: unknown[][], column: number) => {
  const filled = rows.filter((row) => text(row[column]) !== "");
  return filled.length > 0 && filled.every((row) => toNumber(row[column]) !== null);
};

/** The columns drawn as axes: as set, else every numeric one that is not the name or the group. */
export function parallelAxes(config: PanelConfig, rows: unknown[][]): number[] {
  if (config.axisColumns?.length) return config.axisColumns;
  const taken = [config.xColumn ?? 0, config.colorColumn ?? -1];
  return (rows[0] ?? []).map((_, column) => column).filter((column) => !taken.includes(column) && isNumeric(rows, column)).slice(0, 10);
}

/** One line per row across an axis per column. */
export function parallelOption(config: PanelConfig, rows: unknown[][], columns: string[], colors: ChartColors): Record<string, unknown> | null {
  const axes = parallelAxes(config, rows);
  // One axis has nothing to compare with.
  if (axes.length < 2) return null;
  const [nameIdx, groupIdx] = [config.xColumn ?? 0, config.colorColumn ?? -1];
  const groups = groupIdx >= 0 ? naturalOrder(rows.map((row) => text(row[groupIdx]))) : [""];
  const tiles = config.colors?.length ? config.colors : colors.series;
  const hasLegend = showsLegend("parallel", config, groups.length);
  const numeric = axes.map((column) => isNumeric(rows, column));
  const nameOf = (column: number) => columns[column] || `Column ${column + 1}`;
  const write = (value: unknown, at: number) => (numeric[at] && hasFormat(config.format) ? formatNumber(value, config.format) : text(value) || "–");
  // Lines run behind the numbers.
  const axisLabel = { fontSize: 9, textBorderColor: colors.surface, textBorderWidth: 3 };
  return {
    animationDuration: 500, title: { show: false }, color: tiles,
    legend: { show: hasLegend, type: "scroll", top: 0, textStyle: { fontSize: 9 }, data: groups },
    tooltip: {
      trigger: "item",
      formatter: ({ data }: { data: { name: string; raw: unknown[] } }) =>
        [`<b>${escapeHtml(data.name)}</b>`, ...axes.map((column, at) => `${escapeHtml(nameOf(column))}: ${escapeHtml(write(data.raw[at], at))}`)].join("<br>"),
    },
    parallel: {
      left: 34, right: 46, top: hasLegend ? 52 : 32, bottom: 14,
      parallelAxisDefault: { nameLocation: "end", nameGap: 10, nameTextStyle: { fontSize: 9 }, axisLabel, splitLine: { show: false } },
    },
    parallelAxis: axes.map((column, at) => ({
      dim: at, name: nameOf(column), nameTruncate: { maxWidth: 90 },
      ...(numeric[at]
        ? { type: "value", scale: true, ...(hasFormat(config.format) ? { axisLabel: { ...axisLabel, formatter: (value: number) => formatNumber(value, { ...config.format, compact: true, decimals: undefined }) } } : {}) }
        : { type: "category", data: naturalOrder(rows.map((row) => text(row[column])).filter(Boolean)) }),
    })),
    series: groups.map((group, index) => ({
      name: group, type: "parallel",
      lineStyle: { color: tiles[index % tiles.length], width: 1.2, opacity: rows.length > 150 ? 0.25 : 0.55 },
      inactiveOpacity: 0.04, activeOpacity: 0.9,
      emphasis: { lineStyle: { width: 3, opacity: 1 } },
      data: rows.filter((row) => groupIdx < 0 || text(row[groupIdx]) === group).map((row) => {
        const raw = axes.map((column) => row[column]);
        return { name: text(row[nameIdx]), raw, value: raw.map((value, at) => (text(value) === "" ? "-" : numeric[at] ? toNumber(value) : text(value))) };
      }),
    })),
  };
}
