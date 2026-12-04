import { aggregate, resultColumns, resultRows } from "../../lib/chart";
import type { PanelConfig, QueryResult } from "../../types";

export default function KpiChart({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  const rows = resultRows(result);
  if (!rows.length) return <p className="bi-empty">No data</p>;

  const column = Number(config.column) || 0;
  const values = rows.map((row) => row[column]).filter((v) => v !== null && v !== undefined && v !== "");
  const value = aggregate(values, config.agg ?? "sum");
  const label = resultColumns(result)[column] ?? "KPI";

  return (
    <div className="bi-kpi">
      <span className="bi-kpi-label">{label}</span>
      <span className="bi-kpi-value">{value.toLocaleString()}</span>
    </div>
  );
}
