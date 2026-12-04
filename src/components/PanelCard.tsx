import type { DragEvent, KeyboardEvent } from "react";
import { buildChartOption, resultColumns, resultRows } from "../lib/chart";
import type { Panel, QueryResult } from "../types";
import EChart from "./charts/echart";
import FilterChart from "./charts/filter-chart";
import KpiChart from "./charts/kpi-chart";
import PanelTitle from "./charts/panel-title";
import TableChart from "./charts/table-chart";
import TextChart from "./charts/text-chart";

interface PanelCardProps {
  panel: Panel;
  editable: boolean;
  result?: QueryResult;
  filterValues: Record<string, string>;
  error?: string;
  busy?: boolean;
  selected: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onSelect: () => void;
  onRemove: () => void;
  onRun: () => void;
  onFilterValueChange: (key: string, value: string) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}

const CHART_TYPES_WITH_DATA = ["bar", "line", "area", "pie"];

export default function PanelCard({
  panel,
  editable,
  result,
  filterValues,
  error,
  busy,
  selected,
  dragging,
  dropTarget,
  onSelect,
  onRemove,
  onRun,
  onFilterValueChange,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: PanelCardProps) {
  const option = CHART_TYPES_WITH_DATA.includes(panel.chartType)
    ? buildChartOption(panel.config, panel.chartType, result)
    : null;
  const classes = ["card", selected && "selected", dragging && "dragging", dropTarget && "drop-target"]
    .filter(Boolean).join(" ");

  function renderVisual() {
    switch (panel.chartType) {
      case "text": return <TextChart config={panel.config} />;
      case "kpi": return <KpiChart config={panel.config} result={result} />;
      case "table": return <TableChart config={panel.config} result={result} />;
      case "filter":
        return (
          <FilterChart
            filters={panel.config.filters ?? []}
            values={filterValues}
            columns={resultColumns(result)}
            rows={resultRows(result)}
            onChange={onFilterValueChange}
          />
        );
      default:
        return option ? <EChart option={option} /> : <p className="bi-empty">No data</p>;
    }
  }

  function onHeaderKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  }

  return (
    <article
      className={classes}
      onDragOver={editable ? onDragOver : undefined}
      onDrop={editable ? onDrop : undefined}
      onDragEnd={editable ? onDragEnd : undefined}
    >
      <div
        className="card-head"
        draggable={editable}
        role={editable ? "button" : undefined}
        tabIndex={editable ? 0 : undefined}
        aria-label={editable ? `Configure panel ${panel.title || "Untitled panel"}` : undefined}
        onDragStart={editable ? onDragStart : undefined}
        onClick={editable ? onSelect : undefined}
        onKeyDown={editable ? onHeaderKey : undefined}
      >
        {editable && <span className="grip" title="Drag to reorder">⋮⋮</span>}
        <span className="card-title">{panel.title || "Untitled panel"}</span>
        <span className="badge">{panel.chartType}</span>
        {editable && (
          <button
            type="button"
            className="icon-btn"
            aria-label="Remove panel"
            onClick={(event) => { event.stopPropagation(); onRemove(); }}
          >×</button>
        )}
      </div>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="visual">
        {panel.chartType !== "filter" && <PanelTitle title={panel.title} config={panel.config} />}
        {renderVisual()}
      </div>

      <div className="card-foot">
        {editable && <button type="button" className="btn subtle small" onClick={onSelect}>Config</button>}
        <button type="button" className="btn primary small" onClick={onRun} disabled={busy}>
          {busy ? "Running…" : "Run"}
        </button>
      </div>
    </article>
  );
}
