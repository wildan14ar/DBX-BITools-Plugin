import { aggregate } from "../../lib/chart";
import type { PanelConfig, QueryResult } from "../../types";
import { resultColumns, resultRows } from "../../lib/chart";
import EmptyState from "./empty-state";

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

export function computePivot(
  result: QueryResult,
  rowIdx: number,
  colIdx: number,
  valIdx: number,
  agg: string
) {
  const rows = resultRows(result);
  const rowVals = [...new Set(rows.map((r) => text(r[rowIdx])))].sort();
  const colVals = [...new Set(rows.map((r) => text(r[colIdx])))].sort();
  const grid = new Map<string, unknown[]>();
  for (const row of rows) {
    const key = `${text(row[rowIdx])}\u0000${text(row[colIdx])}`;
    const value = row[valIdx];
    if (value === null || value === undefined || value === "") continue;
    const bucket = grid.get(key);
    if (bucket) bucket.push(value);
    else grid.set(key, [value]);
  }
  const cells = rowVals.map((rv) => colVals.map((cv) => {
    const values = grid.get(`${rv}\u0000${cv}`) ?? [];
    return values.length ? (agg === "count" ? values.length : aggregate(values, agg)) : 0;
  }));
  const rowTotals = cells.map((row) => row.reduce((a, b) => a + b, 0));
  const colTotals = colVals.map((_, i) => cells.reduce((sum, row) => sum + row[i], 0));
  const grandTotal = rowTotals.reduce((a, b) => a + b, 0);
  return { rowLabel: resultColumns(result)[rowIdx] ?? "", rowVals, colVals, cells, rowTotals, colTotals, grandTotal };
}

export default function PivotTable({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  if (!result) return <EmptyState />;
  const view = computePivot(
    result,
    Number(config.pivotRowCol) || 0,
    Number(config.pivotColCol) || 1,
    Number(config.pivotValueCol) || 2,
    config.pivotAgg ?? "sum"
  );
  return (
    <div className={`bi-table-wrap${config.tableScroll === "horizontal" ? " horizontal" : ""}`}>
      <table className="bi-table">
        <thead>
          <tr>
            <th>{view.rowLabel || "Rows"}</th>
            {view.colVals.map((value) => <th key={value}>{value}</th>)}
            <th>Total</th>
          </tr>
        </thead>
        <tbody>
          {view.rowVals.map((rowValue, i) => (
            <tr key={rowValue}>
              <td className="bi-strong">{rowValue}</td>
              {view.cells[i].map((cell, j) => <td key={j} className="bi-num">{fmt(cell)}</td>)}
              <td className="bi-num bi-strong">{fmt(view.rowTotals[i])}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th>Total</th>
            {view.colTotals.map((total, i) => <td key={i} className="bi-num">{fmt(total)}</td>)}
            <td className="bi-num bi-strong">{fmt(view.grandTotal)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
