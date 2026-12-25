import { useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { resultColumns } from "../../lib/chart";
import { formatNumber, hasFormat } from "../../lib/format";
import { kpiChange, kpiSummary } from "../../lib/kpi";
import type { NumberFormat, PanelConfig, QueryResult } from "../../types";
import EmptyState from "./empty-state";

const ARROWS = { up: "▲", down: "▼", same: "=" };

function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const points = values.map((value, index) =>
    `${(index / (values.length - 1)) * 100},${26 - ((value - min) / span) * 24}`).join(" ");
  return (
    <svg className="bi-kpi-trend" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      {/* Attributes, because an export does not copy the CSS of SVG shapes. */}
      <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Change({ config, value, reference, format }: { config: PanelConfig; value: number; reference: number; format: NumberFormat }) {
  const change = kpiChange(config, value, reference);
  const target = config.compare === "target_column";
  const percent = (ratio: number) => formatNumber(ratio, { style: "ratio", decimals: 1, locale: config.format?.locale });
  const amount = change.ratio === null
    ? formatNumber(Math.abs(change.difference), format)
    : percent(target ? change.ratio : Math.abs(change.ratio));
  return (
    <span
      className={`bi-kpi-change${change.good === null ? "" : change.good ? " good" : " bad"}`}
      title={`${formatNumber(value, format)} / ${formatNumber(reference, format)}`}
    >
      <b>{target && change.good ? "✓" : ARROWS[change.direction]} {amount}</b>{" "}
      {config.compareLabel || (target ? `of ${formatNumber(reference, format)}` : "vs previous")}
    </span>
  );
}

export default function KpiChart({ config, result, onDrill }: { config: PanelConfig; result?: QueryResult; onDrill?: () => void }) {
  const { value, reference, trend } = kpiSummary(config, result);
  const label = resultColumns(result)[Number(config.column) || 0] ?? "KPI";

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

  const format: NumberFormat = hasFormat(config.format)
    ? config.format!
    : { decimals: Number.isInteger(value) ? 0 : undefined, locale: config.format?.locale };
  // Long amounts shrink to the card instead of being cut off.
  const size = { "--kpi-chars": Math.max(formatNumber(value, format).length, 4) } as CSSProperties;

  return (
    <div className="bi-kpi" data-animating={shown === value ? undefined : ""}>
      <span className="bi-kpi-label">{label}</span>
      {onDrill
        ? <button type="button" className="bi-kpi-value bi-drill" style={size} title="Show the detail" onClick={onDrill}>{formatNumber(shown, format)}</button>
        : <span className="bi-kpi-value" style={size}>{formatNumber(shown, format)}</span>}
      {reference !== null && <Change config={config} value={value} reference={reference} format={format} />}
      {trend.length > 0 && <Sparkline values={trend} />}
    </div>
  );
}
