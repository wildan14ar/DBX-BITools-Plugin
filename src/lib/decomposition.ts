import { toNumber } from "./format";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "").trim();

export interface Part { name: string; value: number; before: number }
/** One split: the column it goes by, and the part that is opened further. */
export interface Step { column: number; picked: string }

/** The columns to split by: as set, else every one that is not a number. */
export function splitColumns(config: PanelConfig, rows: unknown[][], columns: string[]): number[] {
  const [value, before] = [config.valueColumn ?? columns.length - 1, config.compareColumn ?? -1];
  if (config.splitColumns?.length) return config.splitColumns.filter((column) => column < columns.length && column !== value && column !== before);
  return columns.map((_, index) => index).filter((index) => index !== value && index !== before && rows.some((row) => text(row[index]) !== "" && toNumber(row[index]) === null));
}

export function totalOf(config: PanelConfig, rows: unknown[][], columns: string[]): Part {
  const [value, before] = [config.valueColumn ?? columns.length - 1, config.compareColumn ?? -1];
  const sum = (column: number) => (column < 0 ? 0 : rows.reduce((total, row) => total + (toNumber(row[column]) ?? 0), 0));
  return { name: columns[value] || "Total", value: sum(value), before: sum(before) };
}

export const rowsUnder = (rows: unknown[][], path: Step[]) => rows.filter((row) => path.every((step) => nameOf(row[step.column]) === step.picked));
const nameOf = (value: unknown) => text(value) || "(empty)";

/** The parts of these rows by one column: the largest change first, or the largest amount without a comparison. */
export function partsBy(config: PanelConfig, rows: unknown[][], columns: string[], column: number): Part[] {
  const groups = new Map<string, unknown[][]>();
  for (const row of rows) {
    const group = groups.get(nameOf(row[column]));
    if (group) group.push(row);
    else groups.set(nameOf(row[column]), [row]);
  }
  const compared = (config.compareColumn ?? -1) >= 0;
  const weight = (part: Part) => Math.abs(compared ? part.value - part.before : part.value);
  return [...groups].map(([name, own]) => ({ ...totalOf(config, own, columns), name })).sort((a, b) => weight(b) - weight(a));
}

/** The column in which one part stands out most: that is where a difference comes from. */
export function strongestSplit(config: PanelConfig, rows: unknown[][], columns: string[], among: number[]): number | undefined {
  const compared = (config.compareColumn ?? -1) >= 0;
  let best: { column: number; strength: number } | undefined;
  for (const column of among) {
    const weights = partsBy(config, rows, columns, column).map((part) => Math.abs(compared ? part.value - part.before : part.value));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    // One part alone explains nothing.
    const strength = weights.length < 2 || !total ? -1 : weights[0] / total - 1 / weights.length;
    if (!best || strength > best.strength) best = { column, strength };
  }
  return best?.column;
}

/** What to split by next: the order that was set, else the strongest column. */
export const nextSplit = (config: PanelConfig, rows: unknown[][], columns: string[], among: number[]) =>
  (config.splitColumns?.length ? among[0] : strongestSplit(config, rows, columns, among));

/** The splits that are open at the start: each time below the largest part. */
export function openingPath(config: PanelConfig, rows: unknown[][], columns: string[]): Step[] {
  let left = splitColumns(config, rows, columns);
  const path: Step[] = [];
  const levels = Math.min(config.treeDepth ?? 2, left.length);
  while (path.length < levels) {
    const under = rowsUnder(rows, path);
    const column = nextSplit(config, under, columns, left);
    if (column === undefined) break;
    path.push({ column, picked: partsBy(config, under, columns, column)[0]?.name ?? "" });
    left = left.filter((item) => item !== column);
  }
  // The last level is shown, not opened.
  if (path.length) path[path.length - 1].picked = "";
  return path;
}
