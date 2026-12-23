import { useEffect, useRef, useState } from "react";
import { aggregate, resultColumns, resultRows } from "../../lib/chart";
import type { PanelConfig, QueryResult } from "../../types";
import EmptyState from "./empty-state";

export default function KpiChart({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  const rows = resultRows(result);
  const column = Number(config.column) || 0;
  const values = rows.map((row) => row[column]).filter((v) => v !== null && v !== undefined && v !== "");
  const value = rows.length ? aggregate(values, config.agg ?? "sum") : null;
  const label = resultColumns(result)[column] ?? "KPI";

  const [shown, setShown] = useState(0);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (value === null) {
      setShown(0);
      return;
    }
    // Count from the first frame: its timestamp can be earlier than performance.now().
    let started: number | null = null;
    const tick = (now: number) => {
      started ??= now;
      const progress = Math.min(1, (now - started) / 600);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShown(value * eased);
      if (progress < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    };
  }, [value]);

  if (value === null) return <EmptyState />;

  return (
    <div className="bi-kpi">
      <span className="bi-kpi-label">{label}</span>
      <span className="bi-kpi-value">{shown.toLocaleString(undefined, { maximumFractionDigits: Number.isInteger(value) ? 0 : 2 })}</span>
    </div>
  );
}
