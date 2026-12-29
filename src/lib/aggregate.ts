import type { Aggregation } from "../types";

export function aggregate(values: unknown[], agg: Aggregation | string): number {
  const nums = values.map((value) => parseFloat(String(value))).filter((n) => !Number.isNaN(n));
  switch (agg) {
    case "count": return nums.length;
    case "sum": return nums.reduce((a, b) => a + b, 0);
    case "avg": return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
    case "min": return nums.length ? Math.min(...nums) : 0;
    case "max": return nums.length ? Math.max(...nums) : 0;
    case "last": return nums.at(-1) ?? 0;
    default: return 0;
  }
}
