import type { ChartColors } from "./chart-colors";
import { escapeHtml } from "./cohort-option";
import { formatNumber, toNumber } from "./format";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "").trim();
const DEFAULT_LIMIT = 10;
/** A difference this many times its standard error is hardly chance, also when a hundred groups are compared. */
const SURE = 3.5;
const YES = /^(yes|y|true|t|1|ya)$/i;
const NO = /^(no|n|false|f|0|tidak)$/i;

export interface Driver { factor: string; group: string; count: number; mean: number; rest: number; difference: number }

/** The outcome per row: a number, or 1 and 0 for whether the text is the one looked for. */
export function outcomes(config: PanelConfig, rows: unknown[][]): { values: Array<number | null>; share: boolean } {
  const column = config.valueColumn ?? 0;
  const wanted = text(config.outcomeValue).toLowerCase();
  if (wanted) return { share: true, values: rows.map((row) => (text(row[column]) === "" ? null : Number(text(row[column]).toLowerCase() === wanted))) };
  const written = rows.map((row) => text(row[column])).filter(Boolean);
  if (written.length && written.every((value) => YES.test(value) || NO.test(value))) {
    return { share: true, values: rows.map((row) => (text(row[column]) === "" ? null : Number(YES.test(text(row[column]))))) };
  }
  return { share: false, values: rows.map((row) => toNumber(row[column])) };
}

/** Names the group of each row; many different numbers become four ranges with about as many rows each. */
function groupsOf(rows: unknown[][], column: number, write: (value: number) => string): (row: unknown[]) => string {
  const numbers = rows.map((row) => row[column]).filter((value) => text(value) !== "").map(toNumber);
  if (numbers.length === 0 || numbers.some((number) => number === null) || new Set(numbers).size <= 8) return (row) => text(row[column]);
  const sorted = (numbers as number[]).sort((a, b) => a - b);
  const cuts = [...new Set([0.25, 0.5, 0.75].map((part) => sorted[Math.floor(part * (sorted.length - 1))]))];
  return (row) => {
    const value = toNumber(row[column]);
    if (value === null) return "";
    const at = cuts.findIndex((cut) => value <= cut);
    if (at === 0) return `≤ ${write(cuts[0])}`;
    return at < 0 ? `> ${write(cuts.at(-1)!)}` : `${write(cuts[at - 1])} – ${write(cuts[at])}`;
  };
}

/** The groups whose average outcome differs clearly from that of all other rows, largest difference first. */
export function driversOf(config: PanelConfig, rows: unknown[][], columns: string[]): Driver[] {
  const outcome = config.valueColumn ?? 0;
  const { values } = outcomes(config, rows);
  const used = rows.map((row, index) => ({ row, value: values[index] })).filter((item): item is { row: unknown[]; value: number } => item.value !== null);
  const [count, sum, squares] = used.reduce(([n, s, q], { value }) => [n + 1, s + value, q + value * value], [0, 0, 0]);
  const least = Math.max(5, count * 0.01);
  const factors = config.factorColumns?.length ? config.factorColumns : columns.map((_, index) => index).filter((index) => index !== outcome);
  const spread = (n: number, s: number, q: number) => Math.max(0, (q - (s * s) / n) / (n - 1)) / n;
  const found: Driver[] = [];
  for (const column of factors) {
    const groupOf = groupsOf(rows, column, (value) => formatNumber(value, { locale: config.format?.locale }));
    const groups = new Map<string, [number, number, number]>();
    for (const { row, value } of used) {
      const group = groupOf(row);
      if (!group) continue;
      const [n, s, q] = groups.get(group) ?? [0, 0, 0];
      groups.set(group, [n + 1, s + value, q + value * value]);
    }
    for (const [group, [n, s, q]] of groups) {
      const others = count - n;
      if (n < least || others < least) continue;
      const [mean, rest] = [s / n, (sum - s) / others];
      // A small group in which everyone is the same has no spread of its own, which is no proof; the spread of all rows then counts.
      const error = Math.max(Math.sqrt(spread(n, s, q) + spread(others, sum - s, squares - q)), Math.sqrt(spread(count, sum, squares) * count * (1 / n + 1 / others)));
      const difference = mean - rest;
      if (Math.abs(difference) <= SURE * error) continue;
      found.push({ factor: columns[column] || `Column ${column + 1}`, group, count: n, mean, rest, difference });
    }
  }
  return found.sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference));
}

export function driversOption(config: PanelConfig, rows: unknown[][], columns: string[], colors: ChartColors): Record<string, unknown> {
  const { share, values } = outcomes(config, rows);
  const drivers = driversOf(config, rows, columns).slice(0, config.limit || DEFAULT_LIMIT);
  const outcome = columns[config.valueColumn ?? 0] || "the outcome";
  const goal = share && text(config.outcomeValue) ? `${outcome} = ${text(config.outcomeValue)}` : outcome;
  if (!drivers.length) {
    const unknown = values.every((value) => value === null);
    return { title: { show: true, text: unknown ? `${outcome} is text` : "No clear influencers", subtext: unknown ? "Fill in which text is the outcome to explain." : "No group differs enough from the rest to rule out chance.", left: "center", top: "middle", textStyle: { fontSize: 13, color: colors.muted }, subtextStyle: { fontSize: 11, color: colors.muted } }, series: [] };
  }
  const write = (value: number) => (share ? `${Math.round(value * 1000) / 10}%` : formatNumber(Math.abs(value) >= 100 ? Math.round(value) : Number(value.toPrecision(3)), config.format ?? {}));
  const change = (value: number) => `${value > 0 ? "+" : "−"}${share ? `${Math.round(Math.abs(value) * 1000) / 10} pts` : write(Math.abs(value))}`;
  const [up, down] = [config.positiveColor || colors.series[0], config.negativeColor || colors.series[1]];
  return {
    animationDuration: 500, title: { show: false },
    tooltip: {
      trigger: "item",
      formatter: ({ dataIndex }: { dataIndex: number }) => {
        const driver = drivers[dataIndex];
        return [`<b>${escapeHtml(`${driver.factor}: ${driver.group}`)}</b>`, `${share ? "Share" : "Average"} of ${escapeHtml(goal)}: ${escapeHtml(write(driver.mean))}`,
          `All others: ${escapeHtml(write(driver.rest))}`, `${driver.count.toLocaleString()} rows`].join("<br>");
      },
    },
    grid: { left: 8, right: 44, top: 6, bottom: 20, containLabel: true },
    // Room for the numbers beside the bars, or those on the left cover the names.
    xAxis: { type: "value", boundaryGap: [drivers.some(({ difference }) => difference < 0) ? "30%" : 0, "10%"], name: `Difference in ${share ? "share" : "average"} of ${goal} from all others`, nameLocation: "middle", nameGap: 6, nameTextStyle: { fontSize: 9 }, axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: { type: "category", inverse: true, data: drivers.map((driver) => `${driver.factor}: ${driver.group}`), axisLabel: { fontSize: 9, width: 170, overflow: "truncate" }, axisTick: { show: false }, axisLine: { onZero: true } },
    series: [{
      type: "bar", barMaxWidth: 22,
      data: drivers.map(({ difference }) => ({
        value: difference, itemStyle: { color: difference > 0 ? up : down, borderRadius: difference > 0 ? [0, 4, 4, 0] : [4, 0, 0, 4] },
        label: { show: true, position: difference > 0 ? "right" : "left", fontSize: 9, formatter: () => change(difference) },
      })),
    }],
  };
}
