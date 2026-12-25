import { useState } from "react";
import { aggregate, pageSlice, resultColumns, resultRows } from "../../lib/chart";
import { formatNumber } from "../../lib/format";
import { naturalOrder } from "../../lib/natural-order";
import type { PanelConfig, QueryResult } from "../../types";
import { useCellTooltip } from "./cell-tooltip";
import EmptyState from "./empty-state";
import TablePager from "./table-pager";

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));

export function computePivot(
  result: QueryResult,
  rowIdx: number,
  colIdx: number,
  valIdx: number,
  agg: string
) {
  const rows = resultRows(result);
  const rowVals = naturalOrder(rows.map((r) => text(r[rowIdx])));
  const colVals = naturalOrder(rows.map((r) => text(r[colIdx])));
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
  const [page, setPage] = useState(0);
  const { handlers, tooltip } = useCellTooltip();
  const fmt = (value: number) => formatNumber(value, { locale: config.format?.locale, ...config.columnFormats?.[config.pivotValueCol ?? 2] });
  if (!result) return <EmptyState />;
  const view = computePivot(
    result,
    config.pivotRowCol ?? 0,
    config.pivotColCol ?? 1,
    config.pivotValueCol ?? 2,
    config.pivotAgg ?? "sum"
  );
  const pageSize = Math.max(1, Math.min(200, Number(config.pageSize) || 50));
  const rows = pageSlice(view.rowVals, page, pageSize);

  return (
    <div className="bi-table-pane">
      <div className={`bi-table-wrap${config.tableScroll === "horizontal" ? " horizontal" : ""}`}>
        <table className="bi-table" {...handlers}>
          <thead>
            <tr>
              <th>{view.rowLabel || "Rows"}</th>
              {view.colVals.map((value) => <th key={value}>{value}</th>)}
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.items.map((rowValue, i) => {
              const source = rows.start + i;
              return (
                <tr key={rowValue} style={{ height: config.rowHeight ? `${config.rowHeight}px` : undefined }}>
                  <td className="bi-strong">{rowValue}</td>
                  {view.cells[source].map((cell, j) => <td key={j} className="bi-num">{fmt(cell)}</td>)}
                  <td className="bi-num bi-strong">{fmt(view.rowTotals[source])}</td>
                </tr>
              );
            })}
          </tbody>
          {config.showTotals !== false && (
            <tfoot>
              <tr>
                <th>Total</th>
                {view.colTotals.map((total, i) => <td key={i} className="bi-num">{fmt(total)}</td>)}
                <td className="bi-num bi-strong">{fmt(view.grandTotal)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <TablePager {...rows} pageSize={pageSize} onChange={setPage} />
      {tooltip}
    </div>
  );
}
