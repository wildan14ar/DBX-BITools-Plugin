import type { DragEvent, KeyboardEvent } from "react";
import { buildChartOption, resultColumns, resultRows } from "../lib/chart";
import type { Panel, QueryResult } from "../types";
import EChart from "./charts/echart";
import FilterChart from "./charts/filter-chart";
import KpiChart from "./charts/kpi-chart";
import PanelTitle from "./charts/panel-title";
import RunMeta from "./charts/run-meta";
import TableChart from "./charts/table-chart";
import TextChart from "./charts/text-chart";

interface PanelCardProps {
  panel: Panel;
  editable: boolean;
  canvasGrid?: boolean;
  result?: QueryResult;
  filterValues: Record<string, string>;
  error?: string;
  busy?: boolean;
  selected: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onSelect: () => void;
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
  canvasGrid,
  result,
  filterValues,
  error,
  busy,
  selected,
  dragging,
  dropTarget,
  onSelect,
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

  const selectable = editable && !canvasGrid;
  const titlePosition = panel.config.titlePosition ?? "top";
  const titleEl = <PanelTitle title={panel.title} config={panel.config} />;
  const metaEl = <><RunMeta result={result} />{busy && <span className="card-busy">…</span>}</>;

  function header(withTitle: boolean) {
    return (
      <div
        className="card-head"
        draggable={selectable}
        role={selectable ? "button" : undefined}
        tabIndex={selectable ? 0 : undefined}
        aria-label={selectable ? `Configure panel ${panel.title || "Untitled panel"}` : undefined}
        onDragStart={selectable ? onDragStart : undefined}
        onClick={selectable ? onSelect : undefined}
        onKeyDown={selectable ? onHeaderKey : undefined}
      >
        {selectable && <span className="grip" title="Drag to reorder">⋮⋮</span>}
        {withTitle && titleEl}
        {withTitle && metaEl}
      </div>
    );
  }

  return (
    <article
      className={classes}
      onDragOver={selectable ? onDragOver : undefined}
      onDrop={selectable ? onDrop : undefined}
      onDragEnd={selectable ? onDragEnd : undefined}
    >
      {titlePosition === "top" ? header(true) : (editable && titlePosition === "none" ? header(false) : null)}

      {error && <p className="error" role="alert">{error}</p>}

      <div className="visual" style={{ padding: panel.config.padding ?? 4 }}>
        {renderVisual()}
      </div>

      {titlePosition === "bottom" && header(true)}
    </article>
  );
}
