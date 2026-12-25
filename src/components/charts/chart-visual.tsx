import { useMemo } from "react";
import { buildChartOption, resultColumns, resultRows } from "../../lib/chart";
import { chartClickFilter, clickValues } from "../../lib/click-filter";
import { useChartColors } from "../../lib/chart-theme";
import type { Panel, PanelFilterDef, QueryResult } from "../../types";
import EChart from "./echart";
import EmptyState from "./empty-state";
import FilterChart from "./filter-chart";
import KpiChart from "./kpi-chart";
import TableChart from "./table-chart";
import type { ClickFilterProps } from "./table-chart";
import TextChart from "./text-chart";

const NO_FILTERS: PanelFilterDef[] = [];
const CHART_TYPES_WITH_DATA = [
  "bar", "line", "area", "pie", "combo", "scatter", "gauge",
  "funnel", "treemap", "waterfall", "heatmap", "histogram", "progress",
];

export default function ChartVisual({
  panel,
  result,
  filterValues,
  onFilterValueChange,
  filters = NO_FILTERS,
  onFilter,
  onDrill,
}: {
  panel: Panel;
  result?: QueryResult;
  filterValues: Record<string, string>;
  onFilterValueChange: (key: string, value: string) => void;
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
    const row = resultRows(result).find((item) => String(item[panel.config.xColumn ?? 0] ?? "") === name);
    if (onDrill) {
      if (row) onDrill(row);
      return;
    }
    const next = row && clickFilter && clickValues(clickFilter, filters, name, filterValues);
    if (next) onFilter?.(next);
  }

  switch (panel.chartType) {
    case "text": return <TextChart config={panel.config} />;
    case "kpi": return <KpiChart config={panel.config} result={result} onDrill={onDrill && (() => onDrill())} />;
    case "table": return <TableChart config={panel.config} result={result} filters={filters} filterValues={filterValues} onFilter={onFilter} onDrill={onDrill} />;
    case "filter":
      return (
        <FilterChart
          filters={panel.config.filters ?? []}
          values={filterValues}
          columns={resultColumns(result)}
          rows={resultRows(result)}
          truncated={result?.truncated}
          onChange={onFilterValueChange}
        />
      );
    default:
      return option ? <EChart option={option} onSelect={clickFilter || onDrill ? selectCategory : undefined} /> : <EmptyState />;
  }
}
