import { toNumber } from "./format";
import type { ColorRule } from "../types";

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";

function matches(rule: ColorRule, row: unknown[]): boolean {
  const left = row[rule.column];
  const right = rule.compareColumn !== undefined && rule.compareColumn >= 0 ? row[rule.compareColumn] : rule.value;
  if (isEmpty(left) || isEmpty(right)) return false;
  const [a, b] = [toNumber(left), toNumber(right)];
  if (a === null || b === null) {
    if (rule.op === "=") return String(left) === String(right);
    if (rule.op === "!=") return String(left) !== String(right);
    return false;
  }
  switch (rule.op) {
    case "<": return a < b;
    case "<=": return a <= b;
    case ">": return a > b;
    case ">=": return a >= b;
    case "=": return a === b;
    case "!=": return a !== b;
    default: return false;
  }
}

/** The color of a cell: the first rule for its column that matches. */
export function cellColor(rules: ColorRule[] | undefined, row: unknown[], column: number): ColorRule["color"] | undefined {
  return rules?.find((rule) => rule.column === column && matches(rule, row))?.color;
}

/** Sum of a column over all rows, or null when it holds anything but numbers. */
export function columnTotal(rows: unknown[][], column: number): number | null {
  let total = 0;
  let found = false;
  for (const row of rows) {
    if (isEmpty(row[column])) continue;
    const value = toNumber(row[column]);
    if (value === null) return null;
    total += value;
    found = true;
  }
  return found ? total : null;
}
