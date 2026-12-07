import { useEffect, useRef, useState } from "react";
import type { DragEvent, KeyboardEvent } from "react";
import type { DataFormat } from "../lib/export-data";
import type { Panel, QueryResult } from "../types";
import ChartVisual from "./charts/chart-visual";
import PanelTitle from "./charts/panel-title";
import RunMeta from "./charts/run-meta";
import { ExportIcon, ImageDownIcon, MoreVertical, PencilIcon, TrashIcon } from "./icons";

interface PanelCardProps {
  panel: Panel;
  editable: boolean;
  canvasGrid?: boolean;
  result?: QueryResult;
  refreshTick: number;
  filterValues: Record<string, string>;
  busy?: boolean;
  selected: boolean;
  dragging: boolean;
  dropTarget: boolean;
  onSelect: () => void;
  onFilterValueChange: (key: string, value: string) => void;
  onEdit: () => void;
  onDelete: () => void;
  onDownload: () => void;
  onDownloadData: (format: DataFormat) => void;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onDragEnd: () => void;
}

export default function PanelCard({
  panel,
  editable,
  canvasGrid,
  result,
  refreshTick,
  filterValues,
  busy,
  selected,
  dragging,
  dropTarget,
  onSelect,
  onFilterValueChange,
  onEdit,
  onDelete,
  onDownload,
  onDownloadData,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: PanelCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onOutside = (event: MouseEvent) => {
      if (event.target instanceof Node && !menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onEscape = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [menuOpen]);

  const isFilter = panel.chartType === "filter";
  const classes = [
    "card",
    isFilter && "filter-card",
    // The whole filter card is the drag handle; controls are excluded by dragConfig.cancel.
    isFilter && "card-head",
    selected && "selected",
    dragging && "dragging",
    dropTarget && "drop-target",
  ].filter(Boolean).join(" ");
  const titlePosition = panel.config.titlePosition ?? "top";
  const titleEl = panel.chartType === "text" || isFilter ? null : <PanelTitle title={panel.title} config={panel.config} />;
  const metaEl = panel.chartType === "text" || isFilter ? null : <><RunMeta result={result} />{busy && <span className="card-busy">…</span>}</>;
  const selectable = editable && !canvasGrid;

  function onHeaderKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  }

  function header(withTitle: boolean) {
    return (
      <div
        className={`card-head has-menu${selectable ? " selectable" : ""}`}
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
      data-panel-id={panel.id}
      onDragOver={selectable ? onDragOver : undefined}
      onDrop={selectable ? onDrop : undefined}
      onDragEnd={selectable ? onDragEnd : undefined}
    >
      <div className="card-menu" ref={menuRef}>
        <button
          type="button"
          className="card-menu-trigger"
          aria-label="Panel options"
          onClick={() => setMenuOpen((value) => !value)}
        ><MoreVertical /></button>
        {menuOpen && (
          <div className="card-menu-list">
            {editable && <button type="button" onClick={() => { setMenuOpen(false); onEdit(); }}><PencilIcon /> Edit</button>}
            <button type="button" onClick={() => { setMenuOpen(false); onDownload(); }}><ImageDownIcon /> Download Image</button>
            <button type="button" onClick={() => { setMenuOpen(false); onDownloadData("xlsx"); }}><ExportIcon /> Download XLSX</button>
            <button type="button" onClick={() => { setMenuOpen(false); onDownloadData("csv"); }}><ExportIcon /> Download CSV</button>
            {editable && <button type="button" onClick={() => { setMenuOpen(false); onDelete(); }}><TrashIcon /> Delete</button>}
          </div>
        )}
      </div>

      {isFilter ? (
        titlePosition === "none" ? null : titlePosition === "bottom" ? null : (
          <div className="card-head has-menu">
            <PanelTitle title={panel.title} config={panel.config} />
          </div>
        )
      ) : (titlePosition === "top" ? header(true) : (editable && titlePosition === "none" ? header(false) : null))}

      <div className="visual" style={{ padding: panel.config.padding ?? 4 }}>
        <ChartVisual
          panel={panel}
          result={result}
          refreshTick={refreshTick}
          filterValues={filterValues}
          onFilterValueChange={onFilterValueChange}
        />
      </div>

      {isFilter && titlePosition === "bottom" && (
        <div className="card-head has-menu">
          <PanelTitle title={panel.title} config={panel.config} />
        </div>
      )}
      {!isFilter && titlePosition === "bottom" && header(true)}
    </article>
  );
}
