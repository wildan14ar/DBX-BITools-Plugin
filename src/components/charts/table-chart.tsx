import { resultColumns, resultRows } from "../../lib/chart";
import type { PanelConfig, QueryResult } from "../../types";
import EmptyState from "./empty-state";
import PivotTable from "./table-pivot";

export default function TableChart({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  if (!result) return <EmptyState />;
  if (config.tableMode === "pivot") return <PivotTable config={config} result={result} />;

  const columns = resultColumns(result);
  const rows = resultRows(result).slice(0, 100);
  const selected = config.columns ?? [];
  const indices = selected.length ? selected : columns.map((_, i) => i);

  return (
    <div className={`bi-table-wrap${config.tableScroll === "horizontal" ? " horizontal" : ""}`}>
      <table className="bi-table">
        <thead>
          <tr>{indices.map((i) => <th key={i}>{columns[i] ?? `Column ${i + 1}`}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} style={{ animationDelay: `${Math.min(i * 20, 400)}ms` }}>
              {indices.map((j) => (
                <td key={j}>{row[j] === null || row[j] === undefined ? "—" : String(row[j])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
