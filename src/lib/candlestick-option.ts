import type { ChartColors } from "./chart-colors";
import { showsLegend } from "./chart-config";
import { formatNumber, toNumber } from "./format";
import { averageLines, averagePeriods, hasSlider, rangeZoom, SLIDER_ROOM } from "./range-axis";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "");
const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const NAMES = {
  open: /^(open(ing)?|buka|pembukaan)$/, close: /^(clos(e|ing)|tutup|penutupan)$/, low: /^(low(est)?|min|terendah)$/,
  high: /^(high(est)?|max|tertinggi)$/, volume: /^(vol(ume)?)$/,
};

/** The columns of a candle: as set, else by their names, else in the order open, close, low, high, volume. */
export function candleColumns(config: PanelConfig, columns: string[]) {
  const parts = columns.map((name) => name.toLowerCase().split(/[^a-z]+/).filter((part) => part && !["price", "harga", "nilai"].includes(part)).join("_"));
  const named = (pattern: RegExp) => parts.findIndex((name) => pattern.test(name));
  const found = [NAMES.open, NAMES.close, NAMES.low, NAMES.high].map(named);
  // Names count only when all four are there; half of them would mix up the rest.
  const [open, close, low, high] = found.every((index) => index >= 0) ? found : [1, 2, 3, 4];
  const volume = named(NAMES.volume);
  return {
    open: config.openColumn ?? open, close: config.closeColumn ?? close, low: config.lowColumn ?? low, high: config.highColumn ?? high,
    volume: config.volumeColumn ?? volume,
  };
}

/** The rows from old to new: averages and changes look back in time. Names that are not dates keep the order of the query. */
function oldestFirst(rows: unknown[][], xIdx: number): unknown[][] {
  if (!rows.every((row) => /^\d{4}-\d{2}/.test(text(row[xIdx])))) return rows;
  return [...rows].sort((a, b) => (text(a[xIdx]) < text(b[xIdx]) ? -1 : text(a[xIdx]) > text(b[xIdx]) ? 1 : 0));
}

export function candlestickOption(config: PanelConfig, given: unknown[][], columns: string[], colors: ChartColors): Record<string, unknown> | null {
  const xIdx = config.xColumn ?? 0;
  const at = candleColumns(config, columns);
  const rows = oldestFirst(given, xIdx);
  const categories = rows.map((row) => text(row[xIdx]));
  const candles = rows.map((row) => {
    const values = [at.open, at.close, at.low, at.high].map((index) => toNumber(row[index]));
    return values.some((value) => value === null) ? null : values as number[];
  });
  // Without one whole candle the columns are not prices.
  if (!candles.some(Boolean)) return null;
  const closes = candles.map((candle) => candle && candle[1]);
  const volumes = at.volume >= 0 ? rows.map((row) => toNumber(row[at.volume])) : [];
  const most = volumes.reduce<number>((max, value) => Math.max(max, value ?? 0), 0);
  const [up, down] = [config.positiveColor || colors.good, config.negativeColor || colors.critical];
  const write = (value: unknown) => formatNumber(value, config.format ?? {});
  const averages = averageLines(config, closes, config.colors?.length ? config.colors : colors.series);
  const hasLegend = showsLegend("candlestick", config, averagePeriods(config).length + 1);
  const slider = hasSlider("candlestick", config);
  const price = { type: "value", scale: true, axisLabel: { fontSize: 9 }, boundaryGap: [most ? "28%" : "8%", "8%"] };
  const mark = (name: string, valueDim: string, type: string, position: string) => ({
    name, type, valueDim, label: { position, formatter: (point: { value: unknown }) => write(point.value) },
  });

  return {
    animation: true, animationDuration: 500, animationDurationUpdate: 300, title: { show: false },
    color: colors.series,
    tooltip: {
      trigger: "axis", axisPointer: { type: "cross", label: { fontSize: 9 } },
      formatter: (points: Array<{ name: string; dataIndex: number }>) => {
        const { name, dataIndex: index } = points[0];
        const candle = candles[index];
        if (!candle) return escape(name);
        const [open, close, low, high] = candle;
        const before = closes.slice(0, index).filter((value) => value !== null).at(-1);
        const change = before ? ((close - before) / before) * 100 : null;
        const lines = [`<b>${escape(name)}</b>`, `Open ${escape(write(open))}`, `High ${escape(write(high))}`, `Low ${escape(write(low))}`,
          `Close ${escape(write(close))}${change === null ? "" : ` (${change > 0 ? "+" : ""}${change.toFixed(2)}%)`}`];
        const volume = volumes[index];
        if (volume != null) lines.push(`Volume ${escape(formatNumber(volume, { compact: true, locale: config.format?.locale }))}`);
        for (const line of averages) if (line.data[index] !== null) lines.push(`${line.name} ${escape(write(Number(line.data[index]!.toFixed(4))))}`);
        return lines.join("<br/>");
      },
    },
    legend: { show: hasLegend, type: "scroll", top: 0, textStyle: { fontSize: 9 }, data: averages.map((line) => line.name) },
    grid: { left: 8, right: 14, top: hasLegend ? 30 : 12, bottom: slider ? SLIDER_ROOM : 4, containLabel: true },
    xAxis: { type: "category", data: categories, axisLabel: { fontSize: 9, hideOverlap: true }, ...(config.axisTitleX ? { name: config.axisTitleX, nameTextStyle: { fontSize: 9 } } : {}) },
    yAxis: [
      { ...price, ...(config.axisTitleY ? { name: config.axisTitleY, nameTextStyle: { fontSize: 9 } } : {}) },
      // Five times as high as the largest volume, so the bars stay below the candles.
      ...(most ? [{ type: "value", show: false, min: 0, max: most * 5, axisPointer: { show: false } }] : []),
    ],
    ...rangeZoom("candlestick", config, rows.length, colors),
    series: [{
      name: "Price", type: "candlestick", data: candles.map((candle) => candle ?? "-"), z: 3,
      itemStyle: { color: up, borderColor: up, color0: down, borderColor0: down, borderColorDoji: colors.muted, opacity: config.opacity ?? 1 },
      ...(config.showExtremes === false ? {} : { markPoint: {
        symbol: "circle", symbolSize: 5, silent: true, itemStyle: { color: colors.muted }, label: { fontSize: 9, color: colors.muted },
        data: [mark("Highest", "highest", "max", "top"), mark("Lowest", "lowest", "min", "bottom")],
      } }),
    }, ...averages, ...(most ? [{
      name: "Volume", type: "bar", yAxisIndex: 1, z: 1, barMaxWidth: 20,
      data: volumes.map((value, index) => ({ value, itemStyle: { color: (candles[index]?.[1] ?? 0) >= (candles[index]?.[0] ?? 0) ? up : down, opacity: 0.25 } })),
    }] : [])],
  };
}
