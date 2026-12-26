import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { DataFormat } from "../lib/export-data";
import { itemCount, limitChoices } from "../lib/top-items";
import type { Metric, Panel, PanelFilterDef, QueryResult } from "../types";
import ChartVisual from "./charts/chart-visual";
import EmptyState from "./charts/empty-state";
import PanelTitle from "./charts/panel-title";
import RunMeta from "./charts/run-meta";
import { CopyIcon, ExportIcon, ImageDownIcon, MoreVertical, PencilIcon, TrashIcon } from "./icons";

/** Must be stable across renders, otherwise every card re-renders with the app. */
export interface PanelActions {
  edit: (panel: Panel) => void;
  remove: (panel: Panel) => void;
  downloadImage: (panel: Panel) => void;
  downloadData: (panel: Panel, format: DataFormat) => void;
  setFilterValues: (values: Record<string, string>) => void;
  duplicate: (panel: Panel) => void;
  drill: (panel: Panel, row?: unknown[]) => void;
}

interface PanelCardProps {
  panel: Panel;
  editable: boolean;
  result?: QueryResult;
  filterValues: Record<string, string>;
  filters: PanelFilterDef[];
  busy?: boolean;
  /** The required filter to choose before this panel has something to show. */
  waiting?: string;
  selected: boolean;
  /** True when a click leads somewhere. */
  drills: boolean;
  metric?: Metric;
  actions: PanelActions;
}

export default memo(function PanelCard({
  panel, editable, result, filterValues, filters, busy, waiting, selected, drills, metric, actions,
}: PanelCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  /** Another number of items, for looking around; the chart keeps its own. */
  const [limit, setLimit] = useState<number | null>(null);
  const shownPanel = useMemo(() => (limit === null ? panel : { ...panel, config: { ...panel.config, limit } }), [panel, limit]);
  const saved = useMemo(() => itemCount(panel.config, panel.chartType, result), [panel.config, panel.chartType, result]);
  useEffect(() => setLimit(null), [panel.config.limit, panel.chartType]);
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

  const classes = [
    "card",
    selected && "selected",
  ].filter(Boolean).join(" ");
  const titlePosition = panel.config.titlePosition ?? "top";
  const titleEl = panel.chartType === "text" ? null : <PanelTitle title={panel.title} config={panel.config} metric={metric} />;
  const metaEl = panel.chartType === "text" ? null : <>
    {saved && saved.shown < saved.total && (
      <select className="top-items" aria-label="Items to show" title={`${saved.total.toLocaleString()} items in total`} value={limit ?? saved.shown} onChange={(event) => { const count = Number(event.target.value); setLimit(count === saved.shown ? null : count); }}>
        {limitChoices(panel.chartType, saved.shown).filter((count) => count < saved.total).map((count) => <option key={count} value={count}>Top {count}</option>)}
        <option value={0}>All {saved.total.toLocaleString()}</option>
      </select>
    )}
    <RunMeta result={result} />{busy && <span className="card-busy">…</span>}</>;

  function header(withTitle: boolean) {
    return (
      <div className="card-head has-menu">
        {withTitle && titleEl}
        {withTitle && metaEl}
      </div>
    );
  }

  return (
    <article className={classes} data-panel-id={panel.id}>
      <div className="card-menu" ref={menuRef}>
        <button
          type="button"
          className="card-menu-trigger"
          aria-label="Panel options"
          onClick={() => setMenuOpen((value) => !value)}
        ><MoreVertical /></button>
        {menuOpen && (
          <div className="card-menu-list">
            {editable && <button type="button" onClick={() => { setMenuOpen(false); actions.edit(panel); }}><PencilIcon /> Edit</button>}
            {editable && <button type="button" onClick={() => { setMenuOpen(false); actions.duplicate(panel); }}><CopyIcon /> Duplicate</button>}
            {!editable && (
              <>
                <button type="button" onClick={() => { setMenuOpen(false); actions.downloadImage(panel); }}><ImageDownIcon /> Download Image</button>
                <button type="button" onClick={() => { setMenuOpen(false); actions.downloadData(panel, "xlsx"); }}><ExportIcon /> Download XLSX</button>
                <button type="button" onClick={() => { setMenuOpen(false); actions.downloadData(panel, "csv"); }}><ExportIcon /> Download CSV</button>
              </>
            )}
            {editable && <button type="button" onClick={() => { setMenuOpen(false); actions.remove(panel); }}><TrashIcon /> Delete</button>}
          </div>
        )}
      </div>

      {titlePosition === "top" ? header(true) : editable && titlePosition === "none" ? header(false) : null}

      <div className="visual" style={{ padding: panel.config.padding ?? 4 }}>
        {waiting ? <EmptyState label={`Choose ${waiting} above to see this`} /> : <ChartVisual
          panel={shownPanel}
          result={result}
          filterValues={filterValues}
          onFilterValues={actions.setFilterValues}
          filters={filters}
          onFilter={editable ? undefined : actions.setFilterValues}
          onDrill={drills && !editable ? (row) => actions.drill(panel, row) : undefined}
        />}
      </div>

      {titlePosition === "bottom" && header(true)}
    </article>
  );
});
