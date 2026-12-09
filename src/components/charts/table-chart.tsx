import { useState } from "react";
import { pageSlice, resultColumns, resultRows } from "../../lib/chart";
import type { PanelConfig, QueryResult } from "../../types";
import EmptyState from "./empty-state";
import PivotTable from "./table-pivot";
import TablePager from "./table-pager";

export default function TableChart({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  const [page, setPage] = useState(0);
  const [overrideSize, setOverrideSize] = useState<number | null>(null);
  if (!result) return <EmptyState />;
  if (config.tableMode === "pivot") return <PivotTable config={config} result={result} />;

  const columns = resultColumns(result);
  const pageSize = overrideSize ?? Math.max(1, Math.min(200, Number(config.pageSize) || 50));
  const view = pageSlice(resultRows(result), page, pageSize);
  const selected = config.columns ?? [];
  const indices = selected.length ? selected : columns.map((_, i) => i);

  return (
    <div className="bi-table-pane">
      <div className={`bi-table-wrap${config.tableScroll === "horizontal" ? " horizontal" : ""}`}>
        <table className="bi-table">
          <thead>
            <tr>{indices.map((i) => <th key={i}>{columns[i] || `Column ${i + 1}`}</th>)}</tr>
          </thead>
          <tbody>
            {view.items.map((row, i) => (
              <tr key={i} style={{ animationDelay: `${Math.min(i * 20, 400)}ms`, height: config.rowHeight ? `${config.rowHeight}px` : undefined }}>
                {indices.map((j) => (
                  <td key={j}>{row[j] === null || row[j] === undefined ? "—" : String(row[j])}</td>
                ))}
              </tr>
            ))}
          </tbody>
          {config.showTotals && (
            <tfoot>
              <tr>
                {indices.map((j, position) => (
                  <td key={j} className="bi-strong">
                    {position === 0
                      ? "Total"
                      : view.items.reduce((sum, row) => sum + (parseFloat(String(row[j] ?? "")) || 0), 0)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <TablePager
        {...view}
        pageSize={pageSize}
        onPageSizeChange={(size) => { setOverrideSize(size); setPage(0); }}
        onChange={setPage}
      />
    </div>
  );
}
