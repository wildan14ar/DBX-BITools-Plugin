import { useMemo } from "react";
import { buildChartOption, resultColumns, resultRows } from "../../lib/chart";
import { useChartColors } from "../../lib/chart-theme";
import type { Panel, QueryResult } from "../../types";
import EChart from "./echart";
import EmptyState from "./empty-state";
import FilterChart from "./filter-chart";
import KpiChart from "./kpi-chart";
import TableChart from "./table-chart";
import TextChart from "./text-chart";

const CHART_TYPES_WITH_DATA = [
  "bar", "line", "area", "pie", "combo", "scatter", "gauge",
  "funnel", "treemap", "waterfall", "heatmap", "histogram", "progress",
];

export default function ChartVisual({
  panel,
  result,
  filterValues,
  onFilterValueChange,
}: {
  panel: Panel;
  result?: QueryResult;
  filterValues: Record<string, string>;
  onFilterValueChange: (key: string, value: string) => void;
}) {
  const colors = useChartColors();
  const option = useMemo(
    () => CHART_TYPES_WITH_DATA.includes(panel.chartType)
      ? buildChartOption(panel.config, panel.chartType, result, colors)
      : null,
    [panel.config, panel.chartType, result, colors]
  );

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
          truncated={result?.truncated}
          onChange={onFilterValueChange}
        />
      );
    default:
      return option ? <EChart option={option} /> : <EmptyState />;
  }
}
