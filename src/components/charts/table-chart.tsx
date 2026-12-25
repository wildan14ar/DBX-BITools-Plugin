import { useState } from "react";
import { pageSlice, resultColumns, resultRows } from "../../lib/chart";
import { cellClickFilter, clickValues, isActiveValue } from "../../lib/click-filter";
import { formatNumber, hasFormat, toNumber } from "../../lib/format";
import { cellColor, columnTotal } from "../../lib/table";
import type { PanelConfig, PanelFilterDef, QueryResult } from "../../types";
import EmptyState from "./empty-state";
import { useCellTooltip } from "./cell-tooltip";
import PivotTable from "./table-pivot";
import TablePager from "./table-pager";

export interface ClickFilterProps {
  filters?: PanelFilterDef[];
  filterValues?: Record<string, string>;
  /** Sets filter values after a click; without it nothing is clickable. */
  onFilter?: (values: Record<string, string>) => void;
}

const LINKS = "a, button";

export default function TableChart({ config, result, filters = [], filterValues = {}, onFilter, onDrill }: {
  config: PanelConfig;
  result?: QueryResult;
  /** Opens the detail of a row; replaces filtering by cell. */
  onDrill?: (row: unknown[]) => void;
} & ClickFilterProps) {
  const [page, setPage] = useState(0);
  const [overrideSize, setOverrideSize] = useState<number | null>(null);
  const { handlers, tooltip } = useCellTooltip();
  if (!result) return <EmptyState />;
  if (config.tableMode === "pivot") return <PivotTable config={config} result={result} />;

  const columns = resultColumns(result);
  const pageSize = overrideSize ?? Math.max(1, Math.min(200, Number(config.pageSize) || 50));
  const rows = resultRows(result);
  const view = pageSlice(rows, page, pageSize);
  const selected = config.columns ?? [];
  const indices = selected.length ? selected : columns.map((_, i) => i);
  const formats = indices.map((j) => ({ locale: config.format?.locale, ...config.columnFormats?.[j] }));
  const clicks = indices.map((j) => (onFilter && !onDrill ? cellClickFilter(config, filters, columns[j]) : null));

  function cell(row: unknown[], j: number, position: number) {
    const value = row[j];
    const empty = value === null || value === undefined;
    const text = empty ? "—" : hasFormat(formats[position]) ? formatNumber(value, formats[position]) : String(value);
    // The whole row can be clicked; one button in it serves the keyboard.
    if (onDrill && position === 0) {
      return <button type="button" className="bi-cell-filter" aria-label={`Show the detail of ${text}`} onClick={() => onDrill(row)}>{text}</button>;
    }
    if (empty) return text;
    const filter = clicks[position];
    const next = filter && clickValues(filter, filters, value, filterValues);
    if (!filter || !next) return text;
    const active = isActiveValue(filter, value, filterValues);
    return (
      <button
        type="button"
        className={`bi-cell-filter${active ? " active" : ""}`}
        aria-pressed={active}
        aria-label={active ? `Clear the filter ${text}` : `Filter by ${text}`}
        onClick={() => onFilter?.(next)}
      >{text}</button>
    );
  }

  function cellClass(row: unknown[], j: number, position: number) {
    const color = cellColor(config.colorRules, row, j);
    return [hasFormat(formats[position]) && toNumber(row[j]) !== null && "bi-num", color && `bi-cell-${color}`].filter(Boolean).join(" ") || undefined;
  }

  function total(j: number, position: number) {
    // Adding up percentages means nothing.
    const { style } = formats[position];
    const sum = style === "percent" || style === "ratio" ? null : columnTotal(rows, j);
    return sum === null ? "" : formatNumber(sum, formats[position]);
  }

  return (
    <div className="bi-table-pane">
      <div className={`bi-table-wrap${config.tableScroll === "horizontal" ? " horizontal" : ""}`}>
        <table className="bi-table" {...handlers}>
          <thead>
            <tr>{indices.map((i, position) => <th key={i} className={hasFormat(formats[position]) ? "bi-num" : undefined}>{columns[i] || `Column ${i + 1}`}</th>)}</tr>
          </thead>
          <tbody>
            {view.items.map((row, i) => (
              <tr
                key={i}
                className={onDrill ? "bi-row-drill" : undefined}
                onClick={onDrill && ((event) => { if (!(event.target as Element).closest(LINKS)) onDrill(row); })}
                style={{ animationDelay: `${Math.min(i * 20, 400)}ms`, height: config.rowHeight ? `${config.rowHeight}px` : undefined }}
              >
                {indices.map((j, position) => (
                  <td key={j} className={cellClass(row, j, position)}>{cell(row, j, position)}</td>
                ))}
              </tr>
            ))}
          </tbody>
          {config.showTotals && (
            <tfoot>
              <tr>
                {indices.map((j, position) => (
                  <td key={j} className={`bi-strong${hasFormat(formats[position]) ? " bi-num" : ""}`}>
                    {position === 0 ? (result.truncated ? "Total (loaded rows)" : "Total") : total(j, position)}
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
      {tooltip}
    </div>
  );
}
