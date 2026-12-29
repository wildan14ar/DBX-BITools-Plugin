import type { ChartColors } from "./chart-colors";
import { showsLabels } from "./chart-config";
import { formatNumber } from "./format";
import { naturalOrder } from "./natural-order";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "");

/** How many of each cohort are still there per period, in numbers and as a share of its first period. */
export function cohortTable(config: PanelConfig, rows: unknown[][]) {
  const [cohortIdx, periodIdx, valueIdx] = [config.categoryColumn ?? 0, config.periodColumn ?? 1, config.valueColumn ?? 2];
  const cells = new Map<string, Map<string, number>>();
  for (const row of rows) {
    const value = parseFloat(text(row[valueIdx]));
    const [cohort, period] = [text(row[cohortIdx]), text(row[periodIdx])];
    if (!cohort || !period || Number.isNaN(value)) continue;
    const own = cells.get(cohort) ?? new Map<string, number>();
    own.set(period, (own.get(period) ?? 0) + value);
    cells.set(cohort, own);
  }
  const cohorts = naturalOrder([...cells.keys()]);
  const periods = naturalOrder([...cells.values()].flatMap((own) => [...own.keys()]));
  // The size of a cohort is what the first period counts; without it no share can be told.
  const sizes = cohorts.map((cohort) => cells.get(cohort)!.get(periods[0]) || null);
  return { cells, cohorts, periods, sizes };
}

export function cohortOption(config: PanelConfig, rows: unknown[][], colors: ChartColors): Record<string, unknown> {
  const { cells, cohorts, periods, sizes } = cohortTable(config, rows);
  const shares = (config.cohortMode ?? "percent") === "percent";
  const count = (value: number) => formatNumber(value, config.format ?? {});
  const share = (value: number) => `${Math.round(value * 10) / 10}%`;
  const data = cohorts.flatMap((cohort, y) => periods.flatMap((period, x) => {
    const value = cells.get(cohort)!.get(period);
    if (value === undefined) return [];
    const part = sizes[y] ? (value / sizes[y]) * 100 : null;
    if (shares && part === null) return [];
    return [{ value: [x, y, shares ? part! : value], count: value, part }];
  }));
  // The first period is always 100% and would leave the others in one color.
  const scaled = data.filter((cell) => !shares || cell.value[0] > 0).map((cell) => cell.value[2]);
  const min = config.min ?? (scaled.length ? Math.min(...scaled) : 0);
  const max = config.max ?? (scaled.length ? Math.max(...scaled) : 100);
  const ramp = config.colorRange?.length ? config.colorRange : colors.ramp;
  const axis = { type: "category", axisLabel: { fontSize: 9 }, axisTick: { show: false }, axisLine: { show: false } };
  return {
    animationDuration: 400,
    tooltip: {
      trigger: "item",
      formatter: ({ data: cell }: { data: (typeof data)[number] }) => {
        const [x, y] = cell.value;
        return escapeHtml(`${cohorts[y]} · ${periods[x]}: ${count(cell.count)}`) + (cell.part === null ? "" : ` (${share(cell.part)})`);
      },
    },
    grid: { left: 8, right: 8, top: config.axisTitleX ? 20 : 4, bottom: 4, containLabel: true },
    xAxis: { ...axis, data: periods, position: "top", ...(config.axisTitleX ? { name: config.axisTitleX, nameLocation: "middle", nameGap: 20, nameTextStyle: { fontSize: 9 } } : {}) },
    yAxis: { ...axis, data: cohorts.map((cohort, index) => (sizes[index] === null ? cohort : `${cohort} (${count(sizes[index]!)})`)), inverse: true },
    visualMap: { show: false, min: min === max ? min - 1 : min, max, inRange: { color: ramp } },
    series: [{
      type: "heatmap", data,
      label: {
        show: showsLabels("cohort", config), fontSize: 9,
        formatter: ({ data: cell }: { data: (typeof data)[number] }) => (shares ? share(cell.value[2]) : count(cell.count)),
      },
      itemStyle: { borderColor: colors.surface, borderWidth: 1 },
    }],
  };
}

/** Tooltips with a formatter of their own are HTML, and the text comes from the database. */
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
