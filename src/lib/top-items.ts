// The defaults are shared with the sidecar, which tells agents about them.
import catalog from "../../engine/src/chart-config.json";
import type { ChartType, PanelConfig, QueryResult } from "../types";

const DEFAULTS: Record<string, number> = catalog.defaultLimit;
/** Months and days in English and Indonesian, in full or shortened. */
const NAMES = "jan(uary|uari)?|feb(ruary|ruari)?|mar(ch|et)?|apr(il)?|may|mei|june?|juni|july?|juli|aug(ust)?|ag(u|s|t|ustus)|sept?(ember)?|o[ck]t(ober)?|nov(ember)?|de[cs]|december|desember|mon(day)?|tue(s|sday)?|wed(nesday)?|thu(rs|rsday)?|fri(day)?|sat(urday)?|sun(day)?|sen(in)?|sel(asa)?|rabu?|kam(is)?|jum(at|'at)?|sab(tu)?|min(ggu)?";
export const MONTH_OR_DAY = new RegExp(`^(${NAMES})\\.?([ '-]*\\d{2,4})?$`, "i");
const DATE_OR_TIME = /^(\d{4}[-/]?(\d{1,2}|q[1-4]|w\d{1,2})([-/ t].*)?|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}[:.]\d{2}(:\d{2})?|q[1-4]([ -]\d{4})?|w(eek)? ?\d{1,2})$/i;

const text = (value: unknown) => String(value ?? "");
const amount = (value: unknown) => parseFloat(text(value)) || 0;

/** The number of items a chart type shows unless the chart says otherwise; 0 means all. */
export const defaultLimit = (type: ChartType): number => DEFAULTS[type] ?? 0;

/**
 * Names that follow an order of their own, such as hours, months or age groups.
 * Plain numbers count only when they rise or fall, because codes are numbers too.
 */
export function isSequence(names: string[]): boolean {
  const filled = names.filter(Boolean);
  if (filled.length < 2) return false;
  if (filled.every((name) => MONTH_OR_DAY.test(name)) || filled.every((name) => DATE_OR_TIME.test(name) && !/^\d+$/.test(name))) return true;
  if (!filled.every((name) => /^[<>≤≥]?\s*-?\d/.test(name))) return false;
  const steps = filled.slice(1).map((name, index) => parseFloat(name.replace(/^[<>≤≥]\s*/, "")) - parseFloat(filled[index].replace(/^[<>≤≥]\s*/, "")));
  return steps.every((step) => step >= 0) || steps.every((step) => step <= 0);
}

export interface TopItems {
  rows: unknown[][];
  /** Rows of the items that are left out. */
  rest: unknown[][];
  /** Items shown and items in the result. */
  shown: number;
  total: number;
}

/** Sorts the rows and keeps the largest items, or the first ones of a sequence. */
export function topItems(config: PanelConfig, type: ChartType, rows: unknown[][], nameIdx: number, valueIdx: number): TopItems {
  const sorts = config.sort === "asc" || config.sort === "desc";
  const direction = config.sort === "asc" ? 1 : -1;
  const sorted = sorts ? [...rows].sort((a, b) => (amount(a[valueIdx]) - amount(b[valueIdx])) * direction) : rows;
  const names = [...new Set(sorted.map((row) => text(row[nameIdx])))];
  // Slices have no axis, and a pareto chart is about the largest, so even hours are cut there.
  const sequence = type !== "pie" && type !== "treemap" && type !== "pareto" && !sorts && isSequence(names);
  const own = Number(config.limit);
  const limit = config.limit != null && Number.isFinite(own) && own >= 0 ? Math.min(own, 2000) : sequence || config.rangeSlider ? 0 : defaultLimit(type);
  const all = { rows: sorted, rest: [], shown: names.length, total: names.length };
  if (!limit || names.length <= limit) return all;

  let kept = names;
  if (defaultLimit(type) && !sequence) {
    const totals = new Map<string, number>();
    for (const row of sorted) totals.set(text(row[nameIdx]), (totals.get(text(row[nameIdx])) ?? 0) + amount(row[valueIdx]));
    kept = [...names].sort((a, b) => totals.get(b)! - totals.get(a)!);
  }
  const keep = new Set(kept.slice(0, limit));
  return {
    rows: sorted.filter((row) => keep.has(text(row[nameIdx]))),
    rest: sorted.filter((row) => !keep.has(text(row[nameIdx]))),
    shown: limit,
    total: names.length,
  };
}

/** What a chart shows of its result; null for a chart without a default number of items. */
export function itemCount(config: PanelConfig, type: ChartType, result?: QueryResult): Pick<TopItems, "shown" | "total"> | null {
  if (!defaultLimit(type) || !result?.rows?.length) return null;
  const { shown, total } = topItems(config, type, result.rows, config.xColumn ?? 0, type === "combo" ? config.barColumn ?? 1 : config.yColumn ?? 1);
  return { shown, total };
}

/** Choices for the number of items: the usual ones, the current one, and all (0). */
export function limitChoices(type: ChartType, current?: number): number[] {
  return [...new Set([3, 5, 10, 20, 50, defaultLimit(type), current ?? 0])].filter((item) => item > 0).sort((a, b) => a - b);
}
