import type { ChartColors } from "./chart-colors";
import { showsLabels, showsLegend } from "./chart-config";
import { escapeHtml } from "./cohort-option";
import { naturalOrder } from "./natural-order";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "").trim();

/** Milliseconds of a date as databases write it, in local time unless it names a zone; null when it is none. */
export function timeOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) && value > 1e9 ? (value < 1e11 ? value * 1000 : value) : null;
  const written = text(value);
  if (!/^\d{4}-\d{2}-\d{2}/.test(written)) return null;
  const whole = (written.length === 10 ? `${written}T00:00:00` : written.replace(" ", "T"))
    .replace(/\s+([+-])/, "$1").replace(/(\.\d{3})\d+/, "$1").replace(/\s*([+-]\d{2})$/, "$1:00").replace(/\s*([+-]\d{2})(\d{2})$/, "$1:$2").replace(/\s*UTC$/, "Z");
  const time = new Date(whole).getTime();
  return Number.isNaN(time) ? null : time;
}

export interface Period { item: string; state: string; start: number; end: number }

/**
 * The time each item spent in each state. Without an end a state lasts until the
 * next one of the same item, and the last one until the newest time in the data.
 * Equal states that follow each other are one.
 */
export function periodsOf(config: PanelConfig, rows: unknown[][]): Period[] {
  const [itemIdx, startIdx, stateIdx] = [config.categoryColumn ?? 0, config.startColumn ?? 1, config.stateColumn ?? 2];
  // A gantt chart that became this one may still have its end in the column of the state.
  const endIdx = config.endColumn === stateIdx ? -1 : config.endColumn ?? -1;
  const events = new Map<string, Array<{ state: string; start: number; end: number | null }>>();
  let newest = -Infinity;
  for (const row of rows) {
    const [item, state, start] = [text(row[itemIdx]), text(row[stateIdx]), timeOf(row[startIdx])];
    if (!item || start === null) continue;
    const end = endIdx >= 0 ? timeOf(row[endIdx]) : null;
    newest = Math.max(newest, start, end ?? start);
    events.set(item, [...(events.get(item) ?? []), { state, start, end }]);
  }
  const periods: Period[] = [];
  for (const [item, own] of events) {
    own.sort((a, b) => a.start - b.start);
    let last: Period | null = null;
    for (const [index, { state, start, end }] of own.entries()) {
      const next = own[index + 1]?.start ?? newest;
      const until = Math.max(start, end ?? next);
      if (last && last.state === state && start <= last.end) { last.end = Math.max(last.end, until); continue; }
      last = { item, state, start, end: until };
      // An empty state is a gap: nothing is known about that time.
      if (state) periods.push(last);
    }
  }
  return periods;
}

export function duration(milliseconds: number): string {
  if (milliseconds < 60_000) return `${Math.round(milliseconds / 1000)}s`;
  const minutes = Math.round(milliseconds / 60_000);
  const [days, hours, rest] = [Math.floor(minutes / 1440), Math.floor((minutes % 1440) / 60), minutes % 60];
  return [days && `${days}d`, hours && `${hours}h`, !days && rest && `${rest}m`].filter(Boolean).join(" ");
}

interface Api { value(index: number): number; coord(point: number[]): number[]; size(point: number[]): number[] }
interface Params { coordSys: { x: number; width: number } }

export function stateTimelineOption(config: PanelConfig, rows: unknown[][], colors: ChartColors): Record<string, unknown> | null {
  const periods = periodsOf(config, rows);
  if (!periods.length) return null;
  const items = [...new Set(periods.map((period) => period.item))];
  const states = naturalOrder(periods.map((period) => period.state));
  const tiles = config.colors?.length ? config.colors : colors.series;
  const hasLegend = showsLegend("statetimeline", config, states.length);
  const withLabels = showsLabels("statetimeline", config);
  const when = (time: number) => new Date(time).toLocaleString(config.format?.locale || undefined, { dateStyle: "medium", timeStyle: "short" });
  return {
    animation: false, title: { show: false }, color: tiles,
    legend: { show: hasLegend, type: "scroll", top: 0, textStyle: { fontSize: 9 }, data: states },
    tooltip: {
      trigger: "item",
      formatter: ({ seriesName, value: [row, start, end] }: { seriesName: string; value: number[] }) =>
        `<b>${escapeHtml(items[row])}</b>: ${escapeHtml(seriesName)}<br>${escapeHtml(when(start))} – ${escapeHtml(when(end))}<br>${duration(end - start)}`,
    },
    grid: { left: 8, right: 14, top: hasLegend ? 30 : 8, bottom: 4, containLabel: true },
    xAxis: { type: "time", min: Math.min(...periods.map((period) => period.start)), max: Math.max(...periods.map((period) => period.end)), axisLabel: { fontSize: 9, hideOverlap: true }, splitLine: { show: false } },
    yAxis: { type: "category", data: items, inverse: true, axisLabel: { fontSize: 9, width: 140, overflow: "truncate" }, axisTick: { show: false }, axisLine: { show: false } },
    series: states.map((state, index) => ({
      name: state, type: "custom", clip: true, encode: { x: [1, 2], y: 0 },
      itemStyle: { color: tiles[index % tiles.length] },
      renderItem: (params: Params, api: Api) => {
        const [from, middle] = api.coord([api.value(1), api.value(0)]);
        const [to] = api.coord([api.value(2), api.value(0)]);
        const height = Math.min(34, api.size([0, 1])[1] * 0.72);
        const left = Math.max(params.coordSys.x, from);
        // A state of a moment is still something to see and point at.
        const width = Math.max(2, Math.min(params.coordSys.x + params.coordSys.width, to) - left);
        const room = withLabels && width > 24 && height > 11;
        return {
          type: "rect", shape: { x: left, y: middle - height / 2, width, height, r: 2 },
          style: { fill: tiles[index % tiles.length], stroke: colors.surface, lineWidth: 1 },
          ...(room ? { textContent: { style: { text: state, fontSize: 9, width: width - 8, overflow: "truncate", ellipsis: "…" } }, textConfig: { position: "inside" } } : {}),
        };
      },
      data: periods.filter((period) => period.state === state).map((period) => [items.indexOf(period.item), period.start, period.end]),
    })),
  };
}
