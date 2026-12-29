import type { QueryResult } from "../types";

const data = (result: QueryResult) => JSON.stringify([result.columns, result.rows, !!result.truncated]);

/** Whether two results show the same; how long a query took does not matter. */
export function sameData(a: QueryResult | undefined, b: QueryResult | undefined): boolean {
  if (a === b) return true;
  return !!a && !!b && a.rows.length === b.rows.length && data(a) === data(b);
}
