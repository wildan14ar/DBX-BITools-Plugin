import { useMemo, useRef, useState } from "react";
import { buildChartOption, resultColumns, resultRows } from "../../lib/chart";
import { chartClickFilter, clickValues, markColumn } from "../../lib/click-filter";
import { useChartColors } from "../../lib/chart-theme";
import { hasSlider } from "../../lib/range-axis";
import { sameData } from "../../lib/same-data";
import { drillsDown, openProvince, rowOfMark } from "../../lib/map-option";
import type { Panel, PanelFilterDef, QueryResult } from "../../types";
import DecompositionChart from "./decomposition-chart";
import DiagramChart from "./diagram-chart";
import EChart from "./echart";
import EmptyState from "./empty-state";
import FilterPicker from "../FilterPicker";
import KpiChart from "./kpi-chart";
import TableChart from "./table-chart";
import type { ClickFilterProps } from "./table-chart";
import TextChart from "./text-chart";
import MapChart from "./MapChart";
import RangeChart from "./range-chart";
import ZoomChart from "./zoom-chart";

const NO_FILTERS: PanelFilterDef[] = [];
const CHART_TYPES_WITH_DATA = [
  "bar", "line", "area", "pie", "combo", "scatter", "gauge",
  "funnel", "treemap", "waterfall", "heatmap", "histogram", "progress",
  "sunburst", "radar", "boxplot", "bullet", "sankey", "calendar",
  "wordcloud", "gantt", "packedbubble", "sparkline", "map", "mixed",
  "pareto", "candlestick", "cohort", "tree",
  "drivers", "network", "chord", "statetimeline", "parallel", "rose",
];

/** The result from before as long as the data is the same, so that a refresh draws only what changed, and does not fold an opened tree or put a moved network back. */
function useSteadyResult(result: QueryResult | undefined): QueryResult | undefined {
  const kept = useRef(result);
  const seen = useRef(result);
  if (seen.current !== result) {
    seen.current = result;
    if (!sameData(kept.current, result)) kept.current = result;
  }
  return kept.current;
}

export default function ChartVisual({
  panel,
  result: latest,
  filterValues,
  onFilterValues,
  filters = NO_FILTERS,
  onFilter,
  onDrill,
  onDrawn,
}: {
  panel: Panel;
  result?: QueryResult;
  filterValues: Record<string, string>;
  onFilterValues: (values: Record<string, string>) => void;
  /** Opens what the panel leads to, with the clicked row; replaces click-to-filter. */
  onDrill?: (row?: unknown[]) => void;
  /** Tells whether a diagram could be drawn: the error, or null. */
  onDrawn?: (error: string | null) => void;
} & Omit<ClickFilterProps, "filterValues">) {
  const colors = useChartColors();
  const result = useSteadyResult(latest);
  const [province, setProvince] = useState("");
  const drillsMap = panel.chartType === "map" && drillsDown(panel.config);
  const config = useMemo(() => (drillsMap ? openProvince(panel.config, province) : panel.config), [drillsMap, panel.config, province]);
  const option = useMemo(
    () => CHART_TYPES_WITH_DATA.includes(panel.chartType)
      ? buildChartOption(config, panel.chartType, result, colors)
      : null,
    [config, panel.chartType, result, colors]
  );

  const clickFilter = onFilter ? chartClickFilter(panel.chartType, panel.config, filters, resultColumns(result)) : null;
  function selectCategory(name: string) {
    // Skip marks that are not data, such as the total of a waterfall.
    const rows = resultRows(result);
    const row = panel.chartType === "map"
      ? rowOfMark(config, rows, name)
      : rows.find((item) => String(item[panel.config.xColumn ?? 0] ?? "") === name);
    if (drillsMap && !province) {
      if (row) setProvince(name);
      return;
    }
    if (onDrill) {
      if (row) onDrill(row);
      return;
    }
    const next = row && clickFilter && clickValues(clickFilter, filters, row[markColumn(panel.chartType, panel.config)], filterValues);
    if (next) onFilter?.(next);
  }

  switch (panel.chartType) {
    case "text": return <TextChart config={panel.config} result={result} />;
    case "mermaid": return <DiagramChart config={panel.config} result={latest} onDrawn={onDrawn} />;
    case "kpi": return <KpiChart config={panel.config} result={result} onDrill={onDrill && (() => onDrill())} />;
    case "table": return <TableChart config={panel.config} result={result} filters={filters} filterValues={filterValues} onFilter={onFilter} onDrill={onDrill} />;
    case "map": return option ? <MapChart config={config} option={option} result={result} onBack={drillsMap && province ? () => setProvince("") : undefined} onSelect={(clickFilter || onDrill || (drillsMap && !province)) && panel.config.mapType !== "flow" ? selectCategory : undefined} /> : <EmptyState />;
    case "tree": return option ? <ZoomChart kind="tree" option={option} buttons={config.roam ?? true} /> : <EmptyState />;
    case "network": return option ? <ZoomChart kind="graph" option={option} buttons={config.roam ?? true} /> : <EmptyState />;
    case "decomposition": return <DecompositionChart config={panel.config} result={result} />;
    case "treemap": return option ? <ZoomChart kind="treemap" option={option} buttons={config.roam ?? false} onSelect={clickFilter || onDrill ? selectCategory : undefined} /> : <EmptyState />;
    case "filter":
      return (
        <div className="filter-preview">
          {(panel.config.filters ?? []).map((filter, index) => (
            <FilterPicker key={index} filter={filter} filters={panel.config.filters ?? []} values={filterValues} data={{ columns: resultColumns(result), rows: resultRows(result), truncated: result?.truncated }} onChange={onFilterValues} />
          ))}
        </div>
      );
    default:
      if (option && hasSlider(panel.chartType, config)) return <RangeChart config={config} option={option} onSelect={clickFilter || onDrill ? selectCategory : undefined} />;
      return option ? <EChart option={option} onSelect={clickFilter || onDrill ? selectCategory : undefined} /> : <EmptyState />;
  }
}
