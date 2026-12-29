import type { ChartColors } from "./chart-colors";
import type { ChartType, PanelConfig } from "../types";

/** Candles shown at first; the slider reaches the others. */
const FIRST_CANDLES = 60;
/** Height kept free below the plot for the slider. */
export const SLIDER_ROOM = 26;

/** The periods of the moving averages: whole numbers from 2, each once. */
export function averagePeriods(config: PanelConfig): number[] {
  const periods = (Array.isArray(config.movingAverages) ? config.movingAverages : []).map(Number);
  return [...new Set(periods.filter((period) => Number.isInteger(period) && period >= 2))].slice(0, 6);
}

/** Reads "5, 10, 20" from the settings. */
export const parsePeriods = (text: string) => averagePeriods({ movingAverages: text.split(/[,;\s]+/).filter(Boolean).map(Number) });

/** The mean of each value and the ones before it; null until there are enough. Gaps are skipped. */
export function movingAverage(values: Array<number | null>, period: number): Array<number | null> {
  const seen: number[] = [];
  let sum = 0;
  return values.map((value) => {
    if (value === null) return null;
    seen.push(value);
    sum += value;
    if (seen.length > period) sum -= seen[seen.length - period - 1];
    return seen.length < period ? null : sum / period;
  });
}

export function averageLines(config: PanelConfig, values: Array<number | null>, colors: string[]) {
  return averagePeriods(config).map((period, index) => ({
    name: `MA${period}`, type: "line", smooth: true, showSymbol: false, z: 4,
    data: movingAverage(values, period).map((value) => (value === null ? null : Number(value.toPrecision(12)))),
    itemStyle: { color: colors[index % colors.length] }, lineStyle: { width: 1.5 },
  }));
}

/** Whether a chart has a slider below it to choose the range; bars that lie down have no room for one. */
export function hasSlider(type: ChartType, config: PanelConfig): boolean {
  if (type === "candlestick") return config.rangeSlider ?? true;
  return ["line", "area", "bar"].includes(type) && !!config.rangeSlider && !(type === "bar" && config.barOrientation === "horizontal");
}

/** The slider starts at the last `visiblePoints` items. The wheel does nothing: it scrolls the dashboard. */
export function rangeZoom(type: ChartType, config: PanelConfig, count: number, colors: ChartColors) {
  if (!hasSlider(type, config)) return {};
  const own = Math.round(Number(config.visiblePoints));
  const visible = own > 0 ? own : type === "candlestick" ? FIRST_CANDLES : count;
  return {
    dataZoom: [{
      type: "slider", xAxisIndex: 0, filterMode: "filter", brushSelect: false,
      start: count > visible ? 100 - (visible / count) * 100 : 0, end: 100, minValueSpan: Math.min(5, Math.max(1, count - 1)),
      left: 12, right: 72, bottom: 4, height: 14,
      borderColor: "transparent", // Grey that shows on light and dark; the theme colors come in notations that take no transparency.
      backgroundColor: "rgba(128, 128, 128, 0.1)", fillerColor: "rgba(128, 128, 128, 0.22)",
      dataBackground: { lineStyle: { color: colors.muted, opacity: 0.5 }, areaStyle: { color: colors.muted, opacity: 0.2 } },
      selectedDataBackground: { lineStyle: { color: colors.series[0] }, areaStyle: { color: colors.series[0], opacity: 0.2 } },
      handleStyle: { color: colors.surface, borderColor: colors.muted }, moveHandleSize: 0, showDetail: false,
    }],
  };
}
