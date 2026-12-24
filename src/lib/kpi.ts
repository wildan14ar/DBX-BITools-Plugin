import { aggregate, resultRows } from "./chart";
import type { PanelConfig, QueryResult } from "../types";

export interface KpiSummary {
  value: number | null;
  /** The previous value or the target, depending on `config.compare`. */
  reference: number | null;
  /** The value column row by row, for the small line. */
  trend: number[];
}

const numbers = (rows: unknown[][], column: number) =>
  rows.map((row) => parseFloat(String(row[column] ?? ""))).filter((value) => !Number.isNaN(value));

export function kpiSummary(config: PanelConfig, result?: QueryResult): KpiSummary {
  const rows = resultRows(result);
  const column = Number(config.column) || 0;
  const values = numbers(rows, column);
  const trend = config.sparkline && values.length > 1 ? values : [];
  if (!rows.length) return { value: null, reference: null, trend };
  if (config.compare === "previous_row") {
    return { value: values.at(-1) ?? 0, reference: values.at(-2) ?? null, trend };
  }
  const agg = config.agg ?? "sum";
  const value = aggregate(values, agg);
  if (config.compare !== "previous_column" && config.compare !== "target_column") return { value, reference: null, trend };
  const others = numbers(rows, config.compareColumn ?? 1);
  return { value, reference: others.length ? aggregate(others, agg) : null, trend };
}

export interface KpiChange {
  direction: "up" | "down" | "same";
  /** Null when neither result is better, for example without a change. */
  good: boolean | null;
  /** Share of the reference: the change, or how much of the target is reached. Null when it is zero. */
  ratio: number | null;
  difference: number;
}

export function kpiChange(config: PanelConfig, value: number, reference: number): KpiChange {
  const difference = value - reference;
  const direction = difference > 0 ? "up" : difference < 0 ? "down" : "same";
  const better = config.lowerIsBetter ? direction === "down" : direction === "up";
  if (config.compare === "target_column") {
    return { direction, good: better || direction === "same", ratio: reference ? value / reference : null, difference };
  }
  return { direction, good: direction === "same" ? null : better, ratio: reference ? difference / Math.abs(reference) : null, difference };
}
