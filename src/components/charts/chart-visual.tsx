import { useMemo } from "react";
import { buildChartOption, resultColumns, resultRows } from "../../lib/chart";
import { chartClickFilter, clickValues, markColumn } from "../../lib/click-filter";
import { useChartColors } from "../../lib/chart-theme";
import { rowOfMark } from "../../lib/map-option";
import type { Panel, PanelFilterDef, QueryResult } from "../../types";
import EChart from "./echart";
import EmptyState from "./empty-state";
import FilterPicker from "../FilterPicker";
import KpiChart from "./kpi-chart";
import TableChart from "./table-chart";
import type { ClickFilterProps } from "./table-chart";
import TextChart from "./text-chart";
import MapChart from "./MapChart";

const NO_FILTERS: PanelFilterDef[] = [];
const CHART_TYPES_WITH_DATA = [
  "bar", "line", "area", "pie", "combo", "scatter", "gauge",
  "funnel", "treemap", "waterfall", "heatmap", "histogram", "progress",
  "sunburst", "radar", "boxplot", "bullet", "sankey", "calendar",
  "wordcloud", "gantt", "packedbubble", "sparkline", "map", "mixed",
];

export default function ChartVisual({
  panel,
  result,
  filterValues,
  onFilterValues,
  filters = NO_FILTERS,
  onFilter,
  onDrill,
}: {
  panel: Panel;
  result?: QueryResult;
  filterValues: Record<string, string>;
  onFilterValues: (values: Record<string, string>) => void;
  /** Opens what the panel leads to, with the clicked row; replaces click-to-filter. */
  onDrill?: (row?: unknown[]) => void;
} & Omit<ClickFilterProps, "filterValues">) {
  const colors = useChartColors();
  const option = useMemo(
    () => CHART_TYPES_WITH_DATA.includes(panel.chartType)
      ? buildChartOption(panel.config, panel.chartType, result, colors)
      : null,
    [panel.config, panel.chartType, result, colors]
  );

  const clickFilter = onFilter ? chartClickFilter(panel.chartType, panel.config, filters, resultColumns(result)) : null;
  function selectCategory(name: string) {
    // Skip marks that are not data, such as the total of a waterfall.
    const rows = resultRows(result);
    const row = panel.chartType === "map"
      ? rowOfMark(panel.config, rows, name)
      : rows.find((item) => String(item[panel.config.xColumn ?? 0] ?? "") === name);
    if (onDrill) {
      if (row) onDrill(row);
      return;
    }
    const next = row && clickFilter && clickValues(clickFilter, filters, row[markColumn(panel.chartType, panel.config)], filterValues);
    if (next) onFilter?.(next);
  }

  switch (panel.chartType) {
    case "text": return <TextChart config={panel.config} result={result} />;
    case "kpi": return <KpiChart config={panel.config} result={result} onDrill={onDrill && (() => onDrill())} />;
    case "table": return <TableChart config={panel.config} result={result} filters={filters} filterValues={filterValues} onFilter={onFilter} onDrill={onDrill} />;
    case "map": return option ? <MapChart config={panel.config} option={option} result={result} onSelect={(clickFilter || onDrill) && panel.config.mapType !== "flow" ? selectCategory : undefined} /> : <EmptyState />;
    case "filter":
      return (
        <div className="filter-preview">
          {(panel.config.filters ?? []).map((filter, index) => (
            <FilterPicker key={index} filter={filter} filters={panel.config.filters ?? []} values={filterValues} data={{ columns: resultColumns(result), rows: resultRows(result), truncated: result?.truncated }} onChange={onFilterValues} />
          ))}
        </div>
      );
    default:
      return option ? <EChart option={option} onSelect={clickFilter || onDrill ? selectCategory : undefined} /> : <EmptyState />;
  }
}
