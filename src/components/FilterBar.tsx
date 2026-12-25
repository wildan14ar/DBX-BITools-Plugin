import { useEffect, useLayoutEffect, useRef } from "react";
import { resultColumns, resultRows } from "../lib/chart";
import { filterText, filterLabel, inBarOrder } from "../lib/filter-text";
import { filterKey } from "../lib/filters";
import type { Panel, PanelFilterDef, QueryResult } from "../types";
import FilterPicker from "./FilterPicker";
import { CopyIcon, FilterIcon, TrashIcon } from "./icons";

interface FilterBarProps {
  /** Panels of the open tab. */
  panels: Panel[];
  filters: PanelFilterDef[];
  values: Record<string, string>;
  results: Record<string, QueryResult>;
  errors: Record<string, string>;
  busy: Record<string, boolean>;
  editing: boolean;
  selectedId: string;
  /** True when a reset would change something. */
  changed: boolean;
  onChange: (values: Record<string, string>) => void;
  onReset: () => void;
  onAdd: () => void;
  onSelect: (id: string) => void;
  onMove: (id: string, step: -1 | 1) => void;
  onDuplicate: (id: string) => void;
  onRemove: (panel: Panel) => void;
  onShown: (changes: Array<{ id: string; visible: boolean }>) => void;
}

/** All filters of the dashboard in one row, above the charts and outside their grid. */
export default function FilterBar(props: FilterBarProps) {
  const { panels, filters, values, results, errors, busy, editing, selectedId, changed } = props;
  const groups = inBarOrder(panels);
  const ids = groups.map((panel) => panel.id).join();
  const report = useRef(props.onShown);
  useLayoutEffect(() => { report.current = props.onShown; });
  useEffect(() => {
    if (!ids) return;
    const all = (visible: boolean) => report.current(ids.split(",").map((id) => ({ id, visible })));
    all(true);
    return () => all(false);
  }, [ids]);

  if (!editing && !groups.some((panel) => panel.config.filters?.some(filterKey))) return null;
  return (
    <div className="filter-bar" role="group" aria-label="Filters">
      <span className="filter-icon" title="Filters"><FilterIcon /></span>
      {groups.map((panel, index) => {
        const result = results[panel.id];
        const selected = editing && panel.id === selectedId;
        const shown = (panel.config.filters ?? []).filter((filter) => editing || filterKey(filter));
        const data = { columns: resultColumns(result), rows: resultRows(result), truncated: result?.truncated, busy: busy[panel.id], error: errors[panel.id] };
        return (
          <div key={panel.id} className={`filter-group${selected ? " selected" : ""}`} data-panel-id={panel.id}>
            {shown.map((filter, position) => (
              <FilterPicker key={`${filterKey(filter)}-${position}`} filter={filter} filters={filters} values={values} data={data} onChange={props.onChange} onSelect={editing ? () => props.onSelect(panel.id) : undefined} />
            ))}
            {editing && !shown.length && <span className="filter-chip"><button type="button" className="filter-main" onClick={() => props.onSelect(panel.id)}>Empty filter</button></span>}
            {selected && (
              <span className="filter-tools">
                <button type="button" aria-label="Move filter left" title="Move left" disabled={index === 0} onClick={() => props.onMove(panel.id, -1)}>‹</button>
                <button type="button" aria-label="Move filter right" title="Move right" disabled={index === groups.length - 1} onClick={() => props.onMove(panel.id, 1)}>›</button>
                <button type="button" aria-label="Duplicate filter" title="Duplicate" onClick={() => props.onDuplicate(panel.id)}><CopyIcon /></button>
                <button type="button" aria-label="Delete filter" title="Delete" onClick={() => props.onRemove(panel)}><TrashIcon /></button>
              </span>
            )}
          </div>
        );
      })}
      {editing && <button type="button" className="filter-add" onClick={props.onAdd}>+ Add filter</button>}
      {!editing && changed && <button type="button" className="filter-reset" title="Back to the default filters" onClick={props.onReset}>Reset</button>}
    </div>
  );
}

/** The active filters as text, for a presentation or an exported file. */
export function FilterSummary({ filters, values, labels }: { filters: PanelFilterDef[]; values: Record<string, string>; labels: Record<string, Record<string, string>> }) {
  const active = filters.flatMap((filter) => {
    const text = filterText(filter, values, true, labels[filterKey(filter)]);
    return text ? [{ label: filterLabel(filter), text }] : [];
  });
  if (!active.length) return null;
  return <p className="filter-summary">{active.map(({ label, text }) => <span key={label}>{label}: <strong>{text}</strong></span>)}</p>;
}
