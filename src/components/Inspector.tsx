import { biConnectionOf, usualConnection } from "../lib/connections";
import { useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { AGGREGATIONS, CHART_TYPES, createPanel } from "../dashboard";
import type {
  Aggregation,
  ChartType,
  BiConnection,
  Dashboard,
  Metric,
  DbConnection,
  Panel,
  PanelConfig,
  PanelFilterDef,
  QueryResult,
} from "../types";
import ChartVisual from "./charts/chart-visual";
import EmptyState from "./charts/empty-state";
import PanelTitle from "./charts/panel-title";
import { ColorField, ColorListField, Field, NumberField, PaletteField, RangeField, Segmented, Toggle, TextField, ThresholdField } from "./editor/controls";
import { ClickFilterField, ColorRulesField, ColumnFormatsField, CompareField, DrillField, FormatField, LocaleSelect, MetricField, TabField } from "./editor/data-fields";
import { cellClickFilter, chartClickFilter } from "../lib/click-filter";
import { DEFAULT_PALETTE, paletteColors } from "../lib/chart-colors";
import { useChartColors } from "../lib/chart-theme";
import { configForType, DEFAULT_MAX_ROWS, hasOwnColors, MAX_ROWS, showsLabels, showsLegend, supportsConfig, withPalette } from "../lib/chart-config";
import { resultRows } from "../lib/chart";
import { needsQuery } from "../lib/filter-text";
import { MAP_REGIONS, mapRegionOf, PROVINCES } from "../lib/bundled-maps";
import { drillsDown, mapColumns, placedByRegion } from "../lib/map-option";
import { defaultLimit, limitChoices } from "../lib/top-items";
import { dashboardFilters, filterKey } from "../lib/filters";
import { averagePeriods, hasSlider, parsePeriods } from "../lib/range-axis";
import { candleColumns } from "../lib/candlestick-option";
import { DiagramFields } from "./editor/diagram-fields";
import { TextFields } from "./editor/text-fields";
import { ChartFiltersField, FilterFields } from "./editor/filter-fields";

const CHART_LABELS: Record<ChartType, string> = {
  text: "Text", kpi: "KPI", table: "Table", bar: "Bar",
  line: "Line", area: "Area", pie: "Pie",
  combo: "Combo", scatter: "Scatter", gauge: "Gauge", funnel: "Funnel",
  treemap: "Treemap", waterfall: "Waterfall", heatmap: "Heatmap",
  histogram: "Histogram", progress: "Progress", filter: "Filter",
  sunburst: "Sunburst", radar: "Radar", boxplot: "Box Plot",
  bullet: "Bullet", sankey: "Sankey", calendar: "Calendar",
  wordcloud: "Word Cloud", gantt: "Gantt", packedbubble: "Bubbles",
  sparkline: "Sparkline", map: "Map", mixed: "Mixed",
  pareto: "Pareto", candlestick: "Candlestick", cohort: "Cohort", tree: "Org Chart",
  decomposition: "Breakdown", drivers: "Influencers", network: "Network", chord: "Chord",
  statetimeline: "States", parallel: "Parallel", rose: "Rose", mermaid: "Diagram",
};
const ALIGNMENTS = [
  { value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" },
] as const;
const AGG_OPTIONS = AGGREGATIONS.map((value) => ({ value, label: value.toUpperCase() }));
const KPI_AGG_OPTIONS = [...AGG_OPTIONS, { value: "last" as const, label: "LAST" }];

interface InspectorProps {
  selectedPanel: Panel | null;
  connections: DbConnection[];
  biConnections: BiConnection[];
  columns: string[];
  result?: QueryResult;
  filterValues: Record<string, string>;
  onFilterValues: (values: Record<string, string>) => void;
  onOpenConnections: () => void;
  onSavePanel: () => Promise<void> | void;
  onRunPreview: (panel: Panel) => void;
  onCreatePanel: (panel: Panel) => void;
  onPatch: (patch: Partial<Panel>) => void;
  onPaletteForAll: (palette: string) => void;
  /** Uses the same separators in every chart of the dashboard. */
  onLocaleForAll: (locale: string) => void;
  /** Filters of the dashboard. */
  filters: PanelFilterDef[];
  dashboard: Dashboard;
  dashboards: Dashboard[];
  metrics: Metric[];
}

function ColumnSelect({
  columns, value, onChange, label, allowNone,
}: {
  columns: string[];
  value: number;
  onChange: (index: number) => void;
  label: string;
  allowNone?: boolean;
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(event: ChangeEvent<HTMLSelectElement>) => onChange(Number(event.currentTarget.value))}>
        {allowNone && <option value={-1}>None</option>}
        {columns.length === 0 && <option value={value}>Run query to load columns</option>}
        {columns.map((name, index) => <option key={`${name}-${index}`} value={index}>{name || `Column ${index + 1}`}</option>)}
      </select>
    </Field>
  );
}

/** Several columns, in the order they are picked; none leaves the choice to the chart. */
function ColumnsField({ columns, value = [], onChange, label, hint }: {
  columns: string[];
  value?: number[];
  onChange: (value: number[] | undefined) => void;
  label: string;
  hint: string;
}) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap gap-1">
        {columns.map((name, index) => {
          const place = value.indexOf(index);
          return (
            <button
              key={`${name}-${index}`} type="button" className={`ed-option${place >= 0 ? " active" : ""}`} aria-pressed={place >= 0}
              onClick={() => { const next = place >= 0 ? value.filter((item) => item !== index) : [...value, index]; onChange(next.length ? next : undefined); }}
            >{place >= 0 && `${place + 1}. `}{name || `Column ${index + 1}`}</button>
          );
        })}
      </div>
      <p className="bi-hint">{columns.length ? hint : "Run query to load columns"}</p>
    </Field>
  );
}

function AggSelect({ value, onChange }: { value: Aggregation; onChange: (value: Aggregation) => void }) {
  return (
    <Field label="Aggregation">
      <Segmented value={value} onChange={onChange} options={AGG_OPTIONS} columns={5} />
    </Field>
  );
}

/** Moving averages and the slider for the range. */
function RangeFields({ config, slider, onChange }: { config: PanelConfig; slider: boolean; onChange: (patch: Partial<PanelConfig>) => void }) {
  return (
    <>
      <Field label="Moving averages">
        <TextField commitOnBlur placeholder="Such as 5, 10, 20" value={averagePeriods(config).join(", ")} onChange={(text) => { const periods = parsePeriods(text); onChange({ movingAverages: periods.length ? periods : undefined }); }} />
      </Field>
      <div className="ed-style-row">
        <Toggle label="Range slider" value={slider} onChange={(rangeSlider) => onChange({ rangeSlider })} />
      </div>
      {slider && (
        <Field label="Items shown at first">
          <NumberField value={config.visiblePoints} onChange={(visiblePoints) => onChange({ visiblePoints })} />
        </Field>
      )}
    </>
  );
}

export default function Inspector({
  selectedPanel,
  connections,
  biConnections,
  columns,
  result,
  filterValues,
  onFilterValues,
  onOpenConnections,
  onSavePanel,
  onRunPreview,
  onCreatePanel,
  onPatch,
  onPaletteForAll,
  onLocaleForAll,
  filters,
  dashboard,
  dashboards,
  metrics,
}: InspectorProps) {
  const [draft, setDraft] = useState<Panel | null>(null);
  const isDraft = !selectedPanel;
  const current = selectedPanel ?? draft ?? createPanel("bar", { targetConnection: usualConnection([], biConnections) });

  const isFilter = current.chartType === "filter";

  function applyPatch(patch: Partial<Panel>) {
    if (selectedPanel) onPatch(patch);
    else setDraft({ ...current, ...patch });
  }

  const connection = (
    <ConnectionField
      panel={current}
      connections={connections}
      biConnections={biConnections}
      onOpenConnections={onOpenConnections}
      onPatch={applyPatch}
    />
  );

  return (
    <aside className="inspector">
      <div className="inspector-head">{isFilter ? "Filter" : "Chart Config"}</div>

      {!isFilter && needsQuery(current) && connection}

      {!isFilter && (<div className="config-preview">
        {current.chartType !== "text" && <PanelTitle title={current.title} config={current.config} metric={metrics.find((metric) => metric.id === current.config.metric)} />}
        {current.chartType !== "text" && needsQuery(current) && !result?.rows?.length ? (
          <div className="preview-empty">
            <EmptyState label="No data — run the query to preview" />
            <button type="button" className="btn subtle small" onClick={() => onRunPreview(current)}>Run query</button>
          </div>
        ) : (
          <div style={{ padding: current.config.padding ?? 4 }}>
            <ChartVisual
              panel={current}
              result={result}
              filterValues={filterValues}
              onFilterValues={onFilterValues}
            />
          </div>
        )}
      </div>)}

      <ConfigFields
        panel={current}
        columns={columns}
        onPatch={applyPatch}
        onPaletteForAll={selectedPanel ? onPaletteForAll : undefined}
        onLocaleForAll={selectedPanel ? onLocaleForAll : undefined}
        filters={filters}
        result={result}
        dashboard={dashboard}
        dashboards={dashboards}
        metrics={metrics}
        inDashboard={!isDraft}
        onRunPreview={onRunPreview}
        connection={isFilter ? connection : null}
      />

      <div className="inspector-actions">
        <button
          type="button"
          className="btn primary w-full"
          onClick={() => isDraft ? onCreatePanel(current) : void onSavePanel()}
        >
          {isDraft ? "Add to Dashboard" : "Save to Dashboard"}
        </button>
      </div>
    </aside>
  );
}

/** The BITools connection this chart uses; it decides the DBX connection and the database. */
function ConnectionField({ panel, connections, biConnections, onOpenConnections, onPatch }: {
  panel: Panel;
  connections: DbConnection[];
  biConnections: BiConnection[];
  onOpenConnections: () => void;
  onPatch: (patch: Partial<Panel>) => void;
}) {
  const biConnection = biConnectionOf(panel, biConnections);
  const own = !biConnection && (panel.connectionId || panel.targetConnection);
  const linked = connections.find((conn) => conn.id === (biConnection?.connectionId ?? panel.connectionId));
  const ownName = [linked?.name ?? `Not found${panel.targetConnection ? `: ${panel.targetConnection}` : ""}`, panel.database].filter(Boolean).join(" · ");

  return (
    <Field label="Connection">
      <select
        value={biConnection?.id ?? (own ? "own" : "")}
        onChange={(event: ChangeEvent<HTMLSelectElement>) => {
          const chosen = biConnections.find((conn) => conn.id === event.currentTarget.value);
          if (chosen) onPatch({ connectionId: "", targetConnection: chosen.name, database: "" });
        }}
      >
        {!biConnection && !own && <option value="" disabled>{biConnections.length ? "Choose a connection" : "No connections yet"}</option>}
        {own && <option value="own" disabled>{ownName}</option>}
        {biConnections.map((conn) => <option key={conn.id} value={conn.id}>{conn.name}</option>)}
      </select>
      {own && <p className="bi-hint">This older chart is linked directly to DBX and keeps working. Convert it in Connections, or choose a connection here.</p>}
      {biConnection && panel.database && (
        <p className="bi-hint">
          This chart uses its own database, {panel.database}.{" "}
          <button type="button" className="link-btn" onClick={() => onPatch({ database: "" })}>Use the connection's database</button>
        </p>
      )}
      {linked?.connected === false && (
        <p className="bi-hint">DBX does not open connections for plugins. Open {linked.name} in DBX, then press refresh.</p>
      )}
      <button type="button" className="btn subtle small" onClick={onOpenConnections}>{biConnections.length ? "Manage connections" : "Create a connection"}</button>
    </Field>
  );
}

function ConfigFields({
  panel,
  columns,
  onPatch,
  onPaletteForAll,
  onLocaleForAll,
  filters,
  result,
  dashboard,
  dashboards,
  metrics,
  inDashboard,
  onRunPreview,
  connection,
}: {
  panel: Panel;
  columns: string[];
  onPatch: (patch: Partial<Panel>) => void;
  onPaletteForAll?: (palette: string) => void;
  onLocaleForAll?: (locale: string) => void;
  filters: PanelFilterDef[];
  result?: QueryResult;
  dashboard: Dashboard;
  dashboards: Dashboard[];
  metrics: Metric[];
  /** False for a chart that has not been added yet; it lands on the open tab. */
  inDashboard: boolean;
  onRunPreview: (panel: Panel) => void;
  /** Shown beside the query of a filter. */
  connection: ReactNode;
}) {
  const config = panel.config;
  const theme = useChartColors();
  const colors = paletteColors(theme, config.palette);
  const ownColors = hasOwnColors(panel.chartType, config);
  const chartType = panel.chartType;
  const supports = (key: keyof PanelConfig) => supportsConfig(chartType, key);
  const automatic = { ...config, clickFilter: undefined };
  const automaticFilters = [...new Set((chartType === "table"
    ? (config.columns?.length ? config.columns : columns.map((_, index) => index)).map((index) => cellClickFilter(automatic, filters, columns[index]))
    : [chartClickFilter(chartType, automatic, filters, columns)]
  ).flatMap((filter) => (filter ? [filter.label || filterKey(filter)] : [])))];
  const patchConfig = (patch: Partial<PanelConfig>) => onPatch({ config: { ...config, ...patch } });

  function moveColumn(from: number, to: number) {
    const next = [...(config.columns ?? [])];
    if (from < 0 || to < 0 || from >= next.length || to >= next.length || from === to) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    patchConfig({ columns: next });
  }

  return (
    <>
      {!(inDashboard && chartType === "filter") && <Field label="Chart type">
        <div className="ed-segment" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(64px, 1fr))" }}>
          {CHART_TYPES.map((type) => (
            <button
              type="button"
              key={type}
              className={`ed-option${chartType === type ? " active" : ""}`}
              onClick={() => { if (type !== chartType) onPatch({ chartType: type, config: configForType(type, config) }); }}
            >{CHART_LABELS[type]}</button>
          ))}
        </div>
      </Field>}

      {inDashboard && <TabField value={panel.tabId} dashboard={dashboard} onChange={(tabId) => onPatch({ tabId })} />}

      {supports("palette") && (
        <Field label="Color palette">
          <PaletteField
            theme={theme}
            value={ownColors ? "" : config.palette ?? DEFAULT_PALETTE}
            onChange={(palette) => onPatch({ config: withPalette(config, palette) })}
          />
          {ownColors
            ? <p className="bi-hint">This chart has its own colors. Choose a palette to replace them.</p>
            : onPaletteForAll && (
              <button type="button" className="btn subtle small" onClick={() => onPaletteForAll(config.palette ?? DEFAULT_PALETTE)}>Use for all charts in this dashboard</button>
            )}
        </Field>
      )}
      {supports("colors") && (
        <Field label="Custom colors">
          <ColorListField label="Custom colors" value={config.colors} fallback={colors.series} onChange={(value) => patchConfig({ colors: value })} />
        </Field>
      )}
      {(supports("legend") || supports("showLabels")) && (
        <div className="ed-style-row">
          {supports("legend") && (
            <Toggle label="Legend" value={showsLegend(chartType, config, config.stacked || (config.colorColumn ?? -1) >= 0 || chartType === "statetimeline" ? 2 : 1)} onChange={(value) => patchConfig({ legend: value })} />
          )}
          {supports("showLabels") && (
            <Toggle label="Labels" value={showsLabels(chartType, config)} onChange={(value) => patchConfig({ showLabels: value })} />
          )}
        </div>
      )}
      {supports("sort") && (
        <Field label="Sort">
          <Segmented
            value={config.sort ?? "none"}
            onChange={(value) => patchConfig({ sort: value })}
            options={[{ value: "none", label: "None" }, { value: "asc", label: "Asc" }, { value: "desc", label: "Desc" }]}
          />
        </Field>
      )}
      {supports("limit") && defaultLimit(chartType) > 0 && (
        <Field label="Items to show">
          <select aria-label="Items to show" value={config.limit ?? ""} onChange={(e: ChangeEvent<HTMLSelectElement>) => patchConfig({ limit: e.currentTarget.value === "" ? undefined : Number(e.currentTarget.value) })}>
            <option value="">Default (top {defaultLimit(chartType)})</option>
            {limitChoices(chartType, config.limit).map((count) => <option key={count} value={count}>Top {count}</option>)}
            <option value={0}>All</option>
          </select>
          {supports("groupOther") && <Toggle label="Join the rest as Other" value={config.groupOther !== false} onChange={(value) => patchConfig({ groupOther: value ? undefined : false })} />}
          {config.limit == null && !supports("groupOther") && <p className="bi-hint">Hours, dates and other sequences are always shown in full by default.</p>}
        </Field>
      )}
      {supports("limit") && !defaultLimit(chartType) && (
        <Field label={chartType === "drivers" ? "Influencers to show" : chartType === "network" || chartType === "chord" ? "Links to show" : "Row limit"}>
          <input type="number" min={1} max={2000} placeholder={chartType === "drivers" ? "10" : chartType === "network" || chartType === "chord" ? "300" : undefined} value={config.limit ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({
            limit: Number(e.currentTarget.value) || undefined,
          })} />
        </Field>
      )}
      {supports("axisTitleX") && (
        <Field label="X axis title">
          <input value={config.axisTitleX ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ axisTitleX: e.currentTarget.value })} />
        </Field>
      )}
      {supports("axisTitleY") && (
        <Field label="Y axis title">
          <input value={config.axisTitleY ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ axisTitleY: e.currentTarget.value })} />
        </Field>
      )}
      {supports("opacity") && (
        <Field label="Opacity">
          <RangeField value={config.opacity ?? 1} onChange={(value) => patchConfig({ opacity: value })} min={0.1} max={1} step={0.1} />
        </Field>
      )}

      {chartType === "filter" && (
        <FilterFields
          key={panel.id}
          value={config.filters ?? []}
          all={filters}
          data={{ columns, rows: resultRows(result), truncated: result?.truncated }}
          onChange={(filters) => patchConfig({ filters })}
        />
      )}

      {chartType !== "text" && chartType !== "filter" && (
        <>
          <Field label="Title">
            <input value={panel.title} placeholder="Panel title" aria-label="Panel title" onChange={(e: ChangeEvent<HTMLInputElement>) => onPatch({ title: e.currentTarget.value })} />
          </Field>
          <MetricField value={config.metric} metrics={metrics} onChange={(metric) => patchConfig({ metric })} />
          <Field label="Padding">
            <RangeField value={config.padding ?? 4} onChange={(value) => patchConfig({ padding: value })} min={0} max={32} step={2} suffix="px" />
          </Field>
          <Field label="Title position">
            <Segmented
              value={config.titlePosition ?? "top"}
              onChange={(value) => patchConfig({ titlePosition: value })}
              options={[{ value: "none", label: "None" }, { value: "top", label: "Top" }, { value: "bottom", label: "Bottom" }]}
            />
          </Field>
          {config.titlePosition !== "none" && (
            <>
              <Segmented value={config.titleAlign ?? "left"} onChange={(value) => patchConfig({ titleAlign: value })} options={ALIGNMENTS} />
              <div className="ed-style-row">
                <button type="button" className={`ed-option${config.titleBold ? " active" : ""}`} onClick={() => patchConfig({ titleBold: !config.titleBold })}>B</button>
                <button type="button" className={`ed-option${config.titleItalic ? " active" : ""}`} onClick={() => patchConfig({ titleItalic: !config.titleItalic })}>I</button>
                <button type="button" className={`ed-option${config.titleStrikethrough ? " active" : ""}`} onClick={() => patchConfig({ titleStrikethrough: !config.titleStrikethrough })}>S</button>
                <ColorField value={config.titleColor ?? ""} onChange={(value) => patchConfig({ titleColor: value })} />
                <input type="number" min={8} max={32} value={config.titleSize ?? 12} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ titleSize: Number(e.currentTarget.value) })} />
              </div>
            </>
          )}
        </>
      )}

      {chartType === "mermaid" && <DiagramFields panel={panel} columns={columns} onPatch={onPatch} />}

      {chartType === "text" && <TextFields config={config} onChange={patchConfig} />}

      {chartType === "kpi" && (
        <>
          <ColumnSelect columns={columns} value={config.column ?? 0} onChange={(value) => patchConfig({ column: value })} label="Value" />
          {config.compare !== "previous_row" && (
            <Field label="Aggregation">
              <Segmented value={config.agg ?? "sum"} onChange={(agg) => patchConfig({ agg })} options={KPI_AGG_OPTIONS} columns={6} />
            </Field>
          )}
          <CompareField config={config} columns={columns} onChange={patchConfig} />
        </>
      )}

      {(chartType === "bar" || chartType === "line" || chartType === "area") && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X-Axis" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Y-Axis" />
          <AggSelect value={config.yAgg ?? "sum"} onChange={(value) => patchConfig({ yAgg: value })} />
          {chartType === "bar" && (
            <Field label="Style">
              <Segmented value={config.barOrientation ?? "vertical"} onChange={(value) => patchConfig({ barOrientation: value })} options={[{ value: "vertical", label: "Vertical" }, { value: "horizontal", label: "Horizontal" }]} />
            </Field>
          )}
          {chartType === "line" && (
            <Field label="Style">
              <Segmented value={config.lineFill ? "area" : "line"} onChange={(value) => patchConfig({ lineFill: value === "area" })} options={[{ value: "line", label: "Line" }, { value: "area", label: "Area" }]} />
            </Field>
          )}
          <Field label="Stacking">
            <Segmented
              value={config.stacked ? "stacked" : "single"}
              onChange={(value) => patchConfig({ stacked: value === "stacked" })}
              options={[{ value: "single", label: "Single" }, { value: "stacked", label: "Stacked" }]}
            />
          </Field>
          {config.stacked && (
            <ColumnSelect columns={columns} value={config.seriesColumn ?? 2} onChange={(value) => patchConfig({ seriesColumn: value })} label="Series" />
          )}
          {(chartType === "line" || chartType === "area") && (
            <>
              <div className="ed-style-row">
                <Toggle label="Smooth" value={config.smooth ?? true} onChange={(value) => patchConfig({ smooth: value })} />
              </div>
              <Field label="Area opacity">
                <RangeField value={config.areaOpacity ?? 0.3} onChange={(value) => patchConfig({ areaOpacity: value })} min={0.05} max={1} step={0.05} />
              </Field>
            </>
          )}
          {!config.stacked && !(chartType === "bar" && config.barOrientation === "horizontal") && <RangeFields config={config} slider={hasSlider(chartType, config)} onChange={patchConfig} />}
        </>
      )}

      {chartType === "pie" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Name" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Value" />
          <Field label="Style">
            <Segmented value={config.pieMode ?? "donut"} onChange={(value) => patchConfig({ pieMode: value })} options={[{ value: "donut", label: "Donut" }, { value: "pie", label: "Full Pie" }]} />
            <RangeField value={config.donutThickness ?? 45} onChange={(value) => patchConfig({ donutThickness: value })} min={10} max={80} step={1} suffix="%" />
          </Field>
          <Field label="Label mode">
            <Segmented
              value={config.labelMode ?? "name"}
              onChange={(value) => patchConfig({ labelMode: value })}
              options={[{ value: "name", label: "Name" }, { value: "value", label: "Value" }, { value: "percent", label: "Percent" }]}
            />
          </Field>
          <Field label="Min angle">
            <input type="number" min={0} max={90} value={config.minAngle ?? 0} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ minAngle: Number(e.currentTarget.value) || 0 })} />
          </Field>
        </>
      )}

      {chartType === "combo" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Category" />
          <ColumnSelect columns={columns} value={config.barColumn ?? 1} onChange={(value) => patchConfig({ barColumn: value })} label="Bar value" />
          <ColumnSelect columns={columns} value={config.lineColumn ?? 2} onChange={(value) => patchConfig({ lineColumn: value })} label="Line value" />
          <Field label="Secondary axis">
            <Segmented
              value={config.secondaryAxis !== false ? "on" : "off"}
              onChange={(value) => patchConfig({ secondaryAxis: value === "on" })}
              options={[{ value: "on", label: "On" }, { value: "off", label: "Off" }]}
            />
          </Field>
          <Field label="Bar color"><ColorField value={config.barColor ?? ""} fallback={colors.series[0]} onChange={(value) => patchConfig({ barColor: value })} /></Field>
          <Field label="Line color"><ColorField value={config.lineColor ?? ""} fallback={colors.series[1]} onChange={(value) => patchConfig({ lineColor: value })} /></Field>
          <div className="ed-style-row">
            <Toggle label="Smooth line" value={config.lineSmooth ?? true} onChange={(value) => patchConfig({ lineSmooth: value })} />
          </div>
          <Field label="Bar opacity">
            <RangeField value={config.barOpacity ?? 1} onChange={(value) => patchConfig({ barOpacity: value })} min={0.1} max={1} step={0.1} />
          </Field>
        </>
      )}

      {chartType === "scatter" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X-Axis" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Y-Axis" />
          <ColumnSelect columns={columns} value={config.sizeColumn ?? -1} onChange={(value) => patchConfig({ sizeColumn: value })} label="Size" allowNone />
          <ColumnSelect columns={columns} value={config.colorColumn ?? -1} onChange={(value) => patchConfig({ colorColumn: value })} label="Color group" allowNone />
          <Field label="Symbol size (min, max)">
            <TextField
              value={`${config.symbolSizeRange?.[0] ?? 6}, ${config.symbolSizeRange?.[1] ?? 30}`}
              onChange={(text) => {
                const [min, max] = text.split(",").map((item) => Number(item.trim()) || 0);
                if (min > 0 && max >= min) patchConfig({ symbolSizeRange: [min, max] });
              }}
            />
          </Field>
          <Field label="Group colors">
            <ColorListField label="Group colors" value={config.colorScale} fallback={config.colors?.length ? config.colors : colors.series} onChange={(colorScale) => patchConfig({ colorScale })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Trend line" value={config.trendLine ?? false} onChange={(value) => patchConfig({ trendLine: value })} />
          </div>
        </>
      )}

      {(chartType === "funnel" || chartType === "treemap" || chartType === "waterfall") && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Label" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Value" />
          {chartType === "funnel" && (
            <>
              <Field label="Gap">
                <input type="number" min={0} max={40} value={config.gap ?? 0} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ gap: Number(e.currentTarget.value) || 0 })} />
              </Field>
              <Field label="Label mode">
                <Segmented
                  value={config.labelMode ?? "name"}
                  onChange={(value) => patchConfig({ labelMode: value })}
                  options={[{ value: "name", label: "Name" }, { value: "value", label: "Value" }, { value: "percent", label: "Percent" }]}
                />
              </Field>
            </>
          )}
          {chartType === "treemap" && (
            <>
              <div className="ed-style-row">
                <Toggle label="Breadcrumb" value={config.breadcrumb ?? false} onChange={(value) => patchConfig({ breadcrumb: value })} />
                <Toggle label="Zoom" value={config.roam ?? false} onChange={(value) => patchConfig({ roam: value })} />
              </div>
            </>
          )}
          {chartType === "waterfall" && (
            <>
              <Field label="Positive color"><ColorField value={config.positiveColor ?? ""} fallback={colors.series[0]} onChange={(value) => patchConfig({ positiveColor: value })} /></Field>
              <Field label="Negative color"><ColorField value={config.negativeColor ?? ""} fallback={colors.critical} onChange={(value) => patchConfig({ negativeColor: value })} /></Field>
              <div className="ed-style-row">
                <Toggle label="Show total" value={config.showTotal ?? false} onChange={(value) => patchConfig({ showTotal: value })} />
              </div>
            </>
          )}
        </>
      )}

      {chartType === "heatmap" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X-Axis" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Y-Axis" />
          <ColumnSelect columns={columns} value={config.valueColumn ?? 2} onChange={(value) => patchConfig({ valueColumn: value })} label="Heat value" />
          <Field label="Color range">
            <ColorListField label="Color range" value={config.colorRange} fallback={colors.ramp} onChange={(colorRange) => patchConfig({ colorRange })} />
          </Field>
          <Field label="Min">
            <NumberField value={config.min} onChange={(min) => patchConfig({ min })} />
          </Field>
          <Field label="Max">
            <NumberField value={config.max} onChange={(max) => patchConfig({ max })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Cell labels" value={config.cellLabels ?? false} onChange={(value) => patchConfig({ cellLabels: value })} />
          </div>
        </>
      )}

      {chartType === "histogram" && (
        <>
          <ColumnSelect columns={columns} value={config.valueColumn ?? 0} onChange={(value) => patchConfig({ valueColumn: value })} label="Value" />
          <Field label="Bins">
            <input type="number" min={2} max={50} value={config.bins ?? 10} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ bins: Math.max(2, Math.min(50, Number(e.currentTarget.value) || 10)) })} />
          </Field>
          <Field label="Min">
            <NumberField value={config.min} onChange={(min) => patchConfig({ min })} />
          </Field>
          <Field label="Max">
            <NumberField value={config.max} onChange={(max) => patchConfig({ max })} />
          </Field>
          <Field label="Color">
            <ColorField value={config.colorRange?.[0] ?? ""} fallback={colors.series[0]} onChange={(value) => patchConfig({ colorRange: value ? [value] : undefined })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Density" value={config.densityMode ?? false} onChange={(value) => patchConfig({ densityMode: value })} />
          </div>
        </>
      )}

      {chartType === "gauge" && (
        <>
          <ColumnSelect columns={columns} value={config.valueColumn ?? 0} onChange={(value) => patchConfig({ valueColumn: value })} label="Value" />
          <Field label="Min">
            <NumberField value={config.min} placeholder="0" onChange={(min) => patchConfig({ min })} />
          </Field>
          <Field label="Max">
            <NumberField value={config.max} placeholder="100" onChange={(max) => patchConfig({ max })} />
          </Field>
          <Field label="Unit">
            <input value={config.unit ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ unit: e.currentTarget.value })} />
          </Field>
          <Field label="Precision">
            <input type="number" min={0} max={4} value={config.precision ?? 0} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ precision: Number(e.currentTarget.value) || 0 })} />
          </Field>
          <Field label="Thresholds (color up to 0–1)">
            <ThresholdField value={config.thresholds} onChange={(thresholds) => patchConfig({ thresholds })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Pointer" value={config.showPointer ?? true} onChange={(value) => patchConfig({ showPointer: value })} />
          </div>
        </>
      )}

      {chartType === "progress" && (
        <>
          <ColumnSelect columns={columns} value={config.valueColumn ?? 0} onChange={(value) => patchConfig({ valueColumn: value })} label="Value" />
          <ColumnSelect columns={columns} value={config.targetColumn ?? 1} onChange={(value) => patchConfig({ targetColumn: value })} label="Target" />
          <Field label="Max">
            <NumberField value={config.max} placeholder="100" onChange={(max) => patchConfig({ max })} />
          </Field>
          <Field label="Target label">
            <input value={config.targetLabel ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ targetLabel: e.currentTarget.value })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Show percent" value={config.showPercent ?? false} onChange={(value) => patchConfig({ showPercent: value })} />
          </div>
          <Field label="Thresholds (color up to 0–1)">
            <ThresholdField value={config.thresholds} onChange={(thresholds) => patchConfig({ thresholds })} />
          </Field>
        </>
      )}

      {chartType === "sunburst" && (
        <>
          <Field label="Level columns">
            {(config.levelColumns ?? [0, 1, 2]).map((col, i) => (
              <ColumnSelect key={i} columns={columns} value={col} onChange={(value) => {
                const next = [...(config.levelColumns ?? [0, 1, 2])];
                next[i] = value;
                patchConfig({ levelColumns: next });
              }} label={`Level ${i + 1}`} />
            ))}
            <button type="button" className="btn subtle small" onClick={() => patchConfig({ levelColumns: [...(config.levelColumns ?? [0, 1, 2]), 0] })}>Add level</button>
            {(config.levelColumns ?? []).length > 2 && (
              <button type="button" className="btn subtle small" onClick={() => patchConfig({ levelColumns: (config.levelColumns ?? []).slice(0, -1) })}>Remove last level</button>
            )}
          </Field>
        </>
      )}

      {chartType === "radar" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Metric name" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Value" />
          <Field label="Max">
            <NumberField value={config.max} placeholder="auto" onChange={(max) => patchConfig({ max })} />
          </Field>
          <Field label="Area opacity">
            <RangeField value={config.areaOpacity ?? 0.2} onChange={(value) => patchConfig({ areaOpacity: value })} min={0.05} max={1} step={0.05} />
          </Field>
        </>
      )}

      {chartType === "boxplot" && (
        <>
          <ColumnSelect columns={columns} value={config.categoryColumn ?? 0} onChange={(value) => patchConfig({ categoryColumn: value })} label="Category" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Value" />
        </>
      )}

      {chartType === "bullet" && (
        <>
          <ColumnSelect columns={columns} value={config.categoryColumn ?? 0} onChange={(value) => patchConfig({ categoryColumn: value })} label="Category" />
          <ColumnSelect columns={columns} value={config.valueColumn ?? 1} onChange={(value) => patchConfig({ valueColumn: value })} label="Actual value" />
          <ColumnSelect columns={columns} value={config.targetColumn ?? 2} onChange={(value) => patchConfig({ targetColumn: value })} label="Target" />
          <Field label="Max">
            <NumberField value={config.max} placeholder="auto" onChange={(max) => patchConfig({ max })} />
          </Field>
          <Field label="Thresholds (color up to 0–1)">
            <ThresholdField value={config.thresholds} onChange={(thresholds) => patchConfig({ thresholds })} />
          </Field>
        </>
      )}

      {chartType === "sankey" && (
        <>
          <ColumnSelect columns={columns} value={config.sourceColumn ?? 0} onChange={(value) => patchConfig({ sourceColumn: value })} label="Source" />
          <ColumnSelect columns={columns} value={config.targetColumn ?? 1} onChange={(value) => patchConfig({ targetColumn: value })} label="Target" />
          <ColumnSelect columns={columns} value={config.valueColumn ?? 2} onChange={(value) => patchConfig({ valueColumn: value })} label="Weight" />
        </>
      )}

      {chartType === "calendar" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Date" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Value" />
          <Field label="Cell size">
            <input type="number" min={8} max={40} value={config.calendarCellSize ?? 14} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ calendarCellSize: Math.max(8, Math.min(40, Number(e.currentTarget.value) || 14)) })} />
          </Field>
          <Field label="Color range">
            <ColorListField label="Color range" value={config.colorRange} fallback={colors.ramp} onChange={(colorRange) => patchConfig({ colorRange })} />
          </Field>
          <Field label="Min">
            <NumberField value={config.min} onChange={(min) => patchConfig({ min })} />
          </Field>
          <Field label="Max">
            <NumberField value={config.max} onChange={(max) => patchConfig({ max })} />
          </Field>
        </>
      )}

      {chartType === "wordcloud" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Word" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Weight" />
        </>
      )}

      {chartType === "gantt" && (
        <>
          <ColumnSelect columns={columns} value={config.categoryColumn ?? 0} onChange={(value) => patchConfig({ categoryColumn: value })} label="Task" />
          <ColumnSelect columns={columns} value={config.startColumn ?? 1} onChange={(value) => patchConfig({ startColumn: value })} label="Start date" />
          <ColumnSelect columns={columns} value={config.endColumn ?? 2} onChange={(value) => patchConfig({ endColumn: value })} label="End date" />
        </>
      )}

      {chartType === "packedbubble" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Y" />
          <ColumnSelect columns={columns} value={config.sizeColumn ?? -1} onChange={(value) => patchConfig({ sizeColumn: value })} label="Size" allowNone />
          <ColumnSelect columns={columns} value={config.colorColumn ?? -1} onChange={(value) => patchConfig({ colorColumn: value })} label="Color group" allowNone />
          <Field label="Symbol size (min, max)">
            <TextField
              value={`${config.symbolSizeRange?.[0] ?? 10}, ${config.symbolSizeRange?.[1] ?? 50}`}
              onChange={(text) => {
                const [min, max] = text.split(",").map((item) => Number(item.trim()) || 0);
                if (min > 0 && max >= min) patchConfig({ symbolSizeRange: [min, max] });
              }}
            />
          </Field>
        </>
      )}

      {chartType === "sparkline" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X-Axis" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Y-Axis" />
          <div className="ed-style-row">
            <Toggle label="Smooth" value={config.smooth ?? true} onChange={(value) => patchConfig({ smooth: value })} />
          </div>
          <Field label="Area opacity">
            <RangeField value={config.areaOpacity ?? 0.3} onChange={(value) => patchConfig({ areaOpacity: value })} min={0} max={1} step={0.05} />
          </Field>
        </>
      )}

      {chartType === "map" && (
        <>
          <Field label="Map type">
            <Segmented
              value={config.mapType ?? "choropleth"}
              onChange={(value) => patchConfig({ mapType: value })}
              options={[
                { value: "choropleth", label: "Choropleth" },
                { value: "bubble", label: "Bubble" },
                { value: "effect", label: "Effect" },
                { value: "flow", label: "Flow" },
                { value: "heatmap", label: "Heatmap" },
                { value: "3d", label: "3D (trial)" },
              ]}
            />
          </Field>
          
          {!["choropleth", "3d"].includes(config.mapType ?? "choropleth") && (
            <Field label="Place by">
              <Segmented value={config.placeBy ?? "coordinates"} onChange={(placeBy) => patchConfig({ placeBy })} options={[{ value: "coordinates", label: "Coordinates" }, { value: "region", label: "Region name" }]} />
            </Field>
          )}
          {!placedByRegion(config) && config.mapType !== "flow" && (
            <>
              <ColumnSelect columns={columns} value={config.latitudeColumn ?? 0} onChange={(value) => patchConfig({ latitudeColumn: value })} label="Latitude" />
              <ColumnSelect columns={columns} value={config.longitudeColumn ?? 1} onChange={(value) => patchConfig({ longitudeColumn: value })} label="Longitude" />
            </>
          )}
          {!placedByRegion(config) && config.mapType === "flow" && (
            <>
              <ColumnSelect columns={columns} value={config.fromLatColumn ?? 0} onChange={(value) => patchConfig({ fromLatColumn: value })} label="From latitude" />
              <ColumnSelect columns={columns} value={config.fromLonColumn ?? 1} onChange={(value) => patchConfig({ fromLonColumn: value })} label="From longitude" />
              <ColumnSelect columns={columns} value={config.toLatColumn ?? 2} onChange={(value) => patchConfig({ toLatColumn: value })} label="To latitude" />
              <ColumnSelect columns={columns} value={config.toLonColumn ?? 3} onChange={(value) => patchConfig({ toLonColumn: value })} label="To longitude" />
            </>
          )}
          {(config.mapType !== "heatmap" || placedByRegion(config)) && (
            <ColumnSelect columns={columns} value={mapColumns(config).name} onChange={(value) => patchConfig({ regionColumn: value })} label={config.mapType === "flow" ? "From name" : placedByRegion(config) ? "Region" : "Name"} />
          )}
          {config.mapType === "flow" && (
            <ColumnSelect columns={columns} value={mapColumns(config).toName} onChange={(value) => patchConfig({ toNameColumn: value })} label="To name" />
          )}
          <ColumnSelect columns={columns} value={mapColumns(config).value} onChange={(value) => patchConfig(config.mapType === "bubble" || config.mapType === "effect" ? { sizeColumn: value } : { yColumn: value })} label="Value" />

          {(config.mapType === "bubble" || config.mapType === "effect") && (
            <Field label="Symbol size (min, max)">
              <TextField
                value={`${config.symbolSizeRange?.[0] ?? 8}, ${config.symbolSizeRange?.[1] ?? 34}`}
                onChange={(text) => {
                  const [min, max] = text.split(",").map((item) => Number(item.trim()) || 0);
                  if (min > 0 && max >= min) patchConfig({ symbolSizeRange: [min, max] });
                }}
              />
            </Field>
          )}
          {config.mapType === "heatmap" && (
            <>
              <Field label="Point size">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={config.pointSize ?? 5}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ pointSize: Number(e.currentTarget.value) })}
                />
              </Field>
              <Field label="Blur size">
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={config.blurSize ?? 6}
                  onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ blurSize: Number(e.currentTarget.value) })}
                />
              </Field>
            </>
          )}
          
          <Field label="Map region">
            <select
              value={mapRegionOf(config.mapRegion)}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => patchConfig({ mapRegion: e.currentTarget.value })}
            >
              {Object.entries(MAP_REGIONS).map(([key, { label }]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </Field>
          {mapRegionOf(config.mapRegion) === "indonesia-districts" && placedByRegion(config) && config.mapType !== "flow" && config.mapType !== "heatmap" && (
            <div className="ed-style-row">
              <Toggle label="Start at the provinces, click to open one" value={config.mapDrill ?? false} onChange={(value) => patchConfig({ mapDrill: value || undefined })} />
            </div>
          )}
          {placedByRegion(config) && config.mapType !== "flow" && (
            <AggSelect value={config.yAgg ?? "sum"} onChange={(yAgg) => patchConfig({ yAgg })} />
          )}
          {mapRegionOf(config.mapRegion) === "indonesia-districts" && !drillsDown(config) && (
            <Field label="Province">
              <select value={config.mapProvince ?? ""} onChange={(e: ChangeEvent<HTMLSelectElement>) => patchConfig({ mapProvince: e.currentTarget.value || undefined })}>
                <option value="">All provinces</option>
                {PROVINCES.map((province) => <option key={province} value={province}>{province}</option>)}
              </select>
            </Field>
          )}
          <Field label="Zoom and move">
            <Segmented value={config.mapRoam ?? "both"} onChange={(mapRoam) => patchConfig({ mapRoam })} options={[{ value: "both", label: "Both" }, { value: "zoom", label: "Zoom" }, { value: "move", label: "Move" }, { value: "none", label: "Off" }]} />
          </Field>
          <Field label="Start zoom">
            <NumberField value={config.mapZoom} placeholder="1" onChange={(mapZoom) => patchConfig({ mapZoom })} />
          </Field>
          <Field label="Smallest zoom">
            <NumberField value={config.minZoom} placeholder="1" onChange={(minZoom) => patchConfig({ minZoom })} />
          </Field>
          <Field label="Largest zoom">
            <NumberField value={config.maxZoom} placeholder="20" onChange={(maxZoom) => patchConfig({ maxZoom })} />
          </Field>
          <Field label="Color scale">
            <Segmented value={config.mapScale ?? "continuous"} onChange={(mapScale) => patchConfig({ mapScale })} options={[{ value: "continuous", label: "Smooth" }, { value: "steps", label: "Steps" }]} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Zoom buttons" value={config.mapControls ?? true} onChange={(mapControls) => patchConfig({ mapControls })} />
            <Toggle label="Color legend" value={config.legend ?? true} onChange={(legend) => patchConfig({ legend })} />
          </div>
          
          <div className="ed-style-row">
            <Toggle label="Show labels" value={config.showLabels ?? false} onChange={(value) => patchConfig({ showLabels: value })} />
          </div>
          
          <Field label="Color range">
            <ColorListField label="Color range" value={config.colorRange} fallback={colors.ramp} onChange={(colorRange) => patchConfig({ colorRange })} />
          </Field>
          <Field label="Min">
            <NumberField value={config.min} onChange={(min) => patchConfig({ min })} />
          </Field>
          <Field label="Max">
            <NumberField value={config.max} onChange={(max) => patchConfig({ max })} />
          </Field>
        </>
      )}

      {chartType === "candlestick" && (() => {
        const at = candleColumns(config, columns);
        return (
          <>
            <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(xColumn) => patchConfig({ xColumn })} label="Date" />
            <ColumnSelect columns={columns} value={at.open} onChange={(openColumn) => patchConfig({ openColumn })} label="Open" />
            <ColumnSelect columns={columns} value={at.high} onChange={(highColumn) => patchConfig({ highColumn })} label="High" />
            <ColumnSelect columns={columns} value={at.low} onChange={(lowColumn) => patchConfig({ lowColumn })} label="Low" />
            <ColumnSelect columns={columns} value={at.close} onChange={(closeColumn) => patchConfig({ closeColumn })} label="Close" />
            <ColumnSelect columns={columns} value={at.volume} allowNone onChange={(volumeColumn) => patchConfig({ volumeColumn })} label="Volume" />
            <RangeFields config={config} slider={hasSlider(chartType, config)} onChange={patchConfig} />
            <Field label="Price goes up"><ColorField value={config.positiveColor ?? ""} fallback={colors.good} onChange={(value) => patchConfig({ positiveColor: value || undefined })} /></Field>
            <Field label="Price goes down"><ColorField value={config.negativeColor ?? ""} fallback={colors.critical} onChange={(value) => patchConfig({ negativeColor: value || undefined })} /></Field>
            <div className="ed-style-row">
              <Toggle label="Highest and lowest" value={config.showExtremes ?? true} onChange={(showExtremes) => patchConfig({ showExtremes })} />
            </div>
          </>
        );
      })()}

      {chartType === "pareto" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(xColumn) => patchConfig({ xColumn })} label="Category" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(yColumn) => patchConfig({ yColumn })} label="Value" />
          <AggSelect value={config.yAgg ?? "sum"} onChange={(yAgg) => patchConfig({ yAgg })} />
          <Field label="Cutoff (%)">
            <NumberField value={config.cutoff} placeholder="80" onChange={(cutoff) => patchConfig({ cutoff })} />
          </Field>
          <Field label="Bar color">
            <ColorField value={config.barColor ?? ""} fallback={colors.series[0]} onChange={(value) => patchConfig({ barColor: value || undefined })} />
          </Field>
          <Field label="Line color">
            <ColorField value={config.lineColor ?? ""} fallback={colors.series[1]} onChange={(value) => patchConfig({ lineColor: value || undefined })} />
          </Field>
        </>
      )}

      {chartType === "cohort" && (
        <>
          <ColumnSelect columns={columns} value={config.categoryColumn ?? 0} onChange={(categoryColumn) => patchConfig({ categoryColumn })} label="Cohort" />
          <ColumnSelect columns={columns} value={config.periodColumn ?? 1} onChange={(periodColumn) => patchConfig({ periodColumn })} label="Period (0, 1, 2…)" />
          <ColumnSelect columns={columns} value={config.valueColumn ?? 2} onChange={(valueColumn) => patchConfig({ valueColumn })} label="Number still there" />
          <Field label="Cells show">
            <Segmented value={config.cohortMode ?? "percent"} onChange={(cohortMode) => patchConfig({ cohortMode })} options={[{ value: "percent", label: "Share" }, { value: "value", label: "Number" }]} />
          </Field>
          <Field label="Color range">
            <ColorListField label="Color range" value={config.colorRange} fallback={colors.ramp} onChange={(colorRange) => patchConfig({ colorRange })} />
          </Field>
          <Field label="Min">
            <NumberField value={config.min} onChange={(min) => patchConfig({ min })} />
          </Field>
          <Field label="Max">
            <NumberField value={config.max} onChange={(max) => patchConfig({ max })} />
          </Field>
        </>
      )}

      {chartType === "tree" && (
        <>
          <ColumnSelect columns={columns} value={config.nodeColumn ?? 0} onChange={(nodeColumn) => patchConfig({ nodeColumn })} label="Id" />
          <ColumnSelect columns={columns} value={config.parentColumn ?? 1} onChange={(parentColumn) => patchConfig({ parentColumn })} label="Id of the one above (manager)" />
          <ColumnSelect columns={columns} value={(config.nameColumn ?? 2) < columns.length ? config.nameColumn ?? 2 : -1} allowNone onChange={(nameColumn) => patchConfig({ nameColumn })} label="Name" />
          <ColumnSelect columns={columns} value={(config.detailColumn ?? 3) < columns.length ? config.detailColumn ?? 3 : -1} allowNone onChange={(detailColumn) => patchConfig({ detailColumn })} label="Second line" />
          <Field label="Layout">
            <Segmented value={config.treeLayout ?? "horizontal"} onChange={(treeLayout) => patchConfig({ treeLayout })} options={[{ value: "horizontal", label: "Left to right" }, { value: "vertical", label: "Top down" }]} />
          </Field>
          <Field label="Open levels">
            <NumberField value={config.treeDepth} placeholder="Auto" onChange={(treeDepth) => patchConfig({ treeDepth })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Zoom and move" value={config.roam ?? true} onChange={(roam) => patchConfig({ roam })} />
          </div>
        </>
      )}

      {chartType === "decomposition" && (
        <>
          <ColumnSelect columns={columns} value={config.valueColumn ?? columns.length - 1} onChange={(valueColumn) => patchConfig({ valueColumn })} label="Amount" />
          <ColumnSelect columns={columns} value={config.compareColumn ?? -1} allowNone onChange={(compareColumn) => patchConfig({ compareColumn: compareColumn < 0 ? undefined : compareColumn })} label="Amount before" />
          <ColumnsField columns={columns} value={config.splitColumns} onChange={(splitColumns) => patchConfig({ splitColumns })} label="Split by" hint="Without a choice: every column with text, the strongest one first." />
          <Field label="Open levels">
            <NumberField value={config.treeDepth} placeholder="2" onChange={(treeDepth) => patchConfig({ treeDepth })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Lower is better" value={config.lowerIsBetter ?? false} onChange={(lowerIsBetter) => patchConfig({ lowerIsBetter })} />
          </div>
        </>
      )}

      {chartType === "drivers" && (
        <>
          <ColumnSelect columns={columns} value={config.valueColumn ?? 0} onChange={(valueColumn) => patchConfig({ valueColumn })} label="Outcome to explain" />
          <Field label="Outcome is">
            <TextField value={config.outcomeValue ?? ""} onChange={(outcomeValue) => patchConfig({ outcomeValue: outcomeValue || undefined })} />
            <p className="bi-hint">For a column with text, such as <code>resigned</code>. Leave it empty for numbers and yes/no.</p>
          </Field>
          <ColumnsField columns={columns} value={config.factorColumns} onChange={(factorColumns) => patchConfig({ factorColumns })} label="Explained by" hint="Without a choice: every other column." />
          <Field label="Raises the outcome"><ColorField value={config.positiveColor ?? ""} fallback={colors.series[0]} onChange={(value) => patchConfig({ positiveColor: value || undefined })} /></Field>
          <Field label="Lowers the outcome"><ColorField value={config.negativeColor ?? ""} fallback={colors.series[1]} onChange={(value) => patchConfig({ negativeColor: value || undefined })} /></Field>
        </>
      )}

      {(chartType === "network" || chartType === "chord") && (
        <>
          <ColumnSelect columns={columns} value={config.sourceColumn ?? 0} onChange={(sourceColumn) => patchConfig({ sourceColumn })} label="From" />
          <ColumnSelect columns={columns} value={config.targetColumn ?? 1} onChange={(targetColumn) => patchConfig({ targetColumn })} label="To" />
          <ColumnSelect columns={columns} value={(config.valueColumn ?? 2) < columns.length ? config.valueColumn ?? 2 : -1} allowNone onChange={(valueColumn) => patchConfig({ valueColumn })} label="Amount" />
        </>
      )}
      {chartType === "network" && (
        <>
          <ColumnSelect columns={columns} value={config.colorColumn ?? -1} allowNone onChange={(colorColumn) => patchConfig({ colorColumn })} label="Group of the from column" />
          <Field label="Layout">
            <Segmented value={config.networkLayout ?? "force"} onChange={(networkLayout) => patchConfig({ networkLayout })} options={[{ value: "force", label: "Free" }, { value: "circular", label: "Circle" }]} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Arrows" value={config.directed ?? true} onChange={(directed) => patchConfig({ directed })} />
            <Toggle label="Zoom and move" value={config.roam ?? true} onChange={(roam) => patchConfig({ roam })} />
          </div>
        </>
      )}

      {chartType === "statetimeline" && (
        <>
          <ColumnSelect columns={columns} value={config.categoryColumn ?? 0} onChange={(categoryColumn) => patchConfig({ categoryColumn })} label="Item" />
          <ColumnSelect columns={columns} value={config.startColumn ?? 1} onChange={(startColumn) => patchConfig({ startColumn })} label="Start" />
          <ColumnSelect columns={columns} value={config.stateColumn ?? 2} onChange={(stateColumn) => patchConfig({ stateColumn })} label="State" />
          <ColumnSelect columns={columns} value={config.endColumn ?? -1} allowNone onChange={(endColumn) => patchConfig({ endColumn })} label="End" />
          <p className="bi-hint">Without an end, a state lasts until the next one of the same item.</p>
        </>
      )}

      {chartType === "parallel" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(xColumn) => patchConfig({ xColumn })} label="Name of a line" />
          <ColumnSelect columns={columns} value={config.colorColumn ?? -1} allowNone onChange={(colorColumn) => patchConfig({ colorColumn })} label="Color by" />
          <ColumnsField columns={columns} value={config.axisColumns} onChange={(axisColumns) => patchConfig({ axisColumns })} label="Axes" hint="Without a choice: every column with numbers, up to 10." />
        </>
      )}

      {chartType === "rose" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(xColumn) => patchConfig({ xColumn })} label="Category" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(yColumn) => patchConfig({ yColumn })} label="Value" />
          <AggSelect value={config.yAgg ?? "sum"} onChange={(yAgg) => patchConfig({ yAgg })} />
          <Field label="Labels show">
            <Segmented value={config.labelMode ?? "name"} onChange={(labelMode) => patchConfig({ labelMode })} options={[{ value: "name", label: "Name" }, { value: "value", label: "Value" }, { value: "percent", label: "Percent" }]} />
          </Field>
        </>
      )}

      {chartType === "mixed" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X-Axis" />
          
          <Field label="Series Configuration">
            <div className="space-y-2">
              {(config.mixedConfig ?? []).map((seriesConfig, index) => (
                <div key={index} className="border rounded p-2" style={{ borderColor: "var(--color-border, #d9dee8)", background: "var(--color-muted, #f6f8fa)" }}>
                  <div className="flex gap-2 mb-2">
                    <span className="text-sm font-medium">Series {index + 1}</span>
                    <button
                      type="button"
                      className="btn subtle small ml-auto"
                      onClick={() => {
                        const newConfig = [...(config.mixedConfig ?? [])];
                        newConfig.splice(index, 1);
                        patchConfig({ mixedConfig: newConfig });
                      }}
                    >
                      Remove
                    </button>
                  </div>
                  
                  <div className="grid grid-cols-2 gap-2">
                    <ColumnSelect
                      columns={columns}
                      value={seriesConfig.column}
                      onChange={(value) => {
                        const newConfig = [...(config.mixedConfig ?? [])];
                        newConfig[index] = { ...newConfig[index], column: value };
                        patchConfig({ mixedConfig: newConfig });
                      }}
                      label="Column"
                    />
                    
                    <Field label="Type">
                      <select
                        value={seriesConfig.type}
                        onChange={(e: ChangeEvent<HTMLSelectElement>) => {
                          const newConfig = [...(config.mixedConfig ?? [])];
                          newConfig[index] = { ...newConfig[index], type: e.currentTarget.value as "bar" | "line" | "area" };
                          patchConfig({ mixedConfig: newConfig });
                        }}
                      >
                        <option value="bar">Bar</option>
                        <option value="line">Line</option>
                        <option value="area">Area</option>
                      </select>
                    </Field>
                    
                    <Field label="Axis">
                      <select
                        value={seriesConfig.axis ?? "primary"}
                        onChange={(e: ChangeEvent<HTMLSelectElement>) => {
                          const newConfig = [...(config.mixedConfig ?? [])];
                          newConfig[index] = { ...newConfig[index], axis: e.currentTarget.value as "primary" | "secondary" };
                          patchConfig({ mixedConfig: newConfig });
                        }}
                      >
                        <option value="primary">Primary</option>
                        <option value="secondary">Secondary</option>
                      </select>
                    </Field>
                    
                    <Field label="Color">
                      <ColorField
                        value={seriesConfig.color ?? ""}
                        onChange={(value) => {
                          const newConfig = [...(config.mixedConfig ?? [])];
                          newConfig[index] = { ...newConfig[index], color: value };
                          patchConfig({ mixedConfig: newConfig });
                        }}
                      />
                    </Field>
                    
                    <div className="col-span-2">
                      <Toggle
                        label="Show Labels"
                        value={seriesConfig.showLabels ?? false}
                        onChange={(value) => {
                          const newConfig = [...(config.mixedConfig ?? [])];
                          newConfig[index] = { ...newConfig[index], showLabels: value };
                          patchConfig({ mixedConfig: newConfig });
                        }}
                      />
                    </div>
                    
                    {(seriesConfig.type === "line" || seriesConfig.type === "area") && (
                      <div className="col-span-2">
                        <Toggle
                          label="Smooth"
                          value={seriesConfig.smooth ?? false}
                          onChange={(value) => {
                            const newConfig = [...(config.mixedConfig ?? [])];
                            newConfig[index] = { ...newConfig[index], smooth: value };
                            patchConfig({ mixedConfig: newConfig });
                          }}
                        />
                      </div>
                    )}
                    
                    {seriesConfig.type === "area" && (
                      <Field label="Opacity">
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.1}
                          value={seriesConfig.opacity ?? 0.3}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => {
                            const newConfig = [...(config.mixedConfig ?? [])];
                            newConfig[index] = { ...newConfig[index], opacity: Number(e.currentTarget.value) };
                            patchConfig({ mixedConfig: newConfig });
                          }}
                        />
                      </Field>
                    )}
                    
                    {seriesConfig.type === "bar" && (
                      <Field label="Bar Width (%)">
                        <input
                          type="number"
                          min={10}
                          max={100}
                          value={parseInt(seriesConfig.barWidth ?? "60")}
                          onChange={(e: ChangeEvent<HTMLInputElement>) => {
                            const newConfig = [...(config.mixedConfig ?? [])];
                            newConfig[index] = { ...newConfig[index], barWidth: `${e.currentTarget.value}%` };
                            patchConfig({ mixedConfig: newConfig });
                          }}
                        />
                      </Field>
                    )}
                  </div>
                </div>
              ))}
              
              <button
                type="button"
                className="btn subtle small w-full"
                onClick={() => {
                  const newConfig = [
                    ...(config.mixedConfig ?? []),
                    {
                      column: columns.length > 1 ? 1 : 0,
                      type: "bar" as const,
                      axis: "primary" as const,
                      showLabels: false,
                      opacity: 1,
                    }
                  ];
                  patchConfig({ mixedConfig: newConfig });
                }}
              >
                + Add Series
              </button>
            </div>
          </Field>
        </>
      )}

      {chartType === "table" && (
        <>
          <Field label="Mode">
            <Segmented value={config.tableMode ?? "plain"} onChange={(value) => patchConfig({ tableMode: value })} options={[{ value: "plain", label: "Plain" }, { value: "pivot", label: "Pivot" }]} />
          </Field>
          <Field label="Scroll">
            <Segmented value={config.tableScroll ?? "vertical"} onChange={(value) => patchConfig({ tableScroll: value })} options={[{ value: "vertical", label: "Vertical" }, { value: "horizontal", label: "Horizontal" }]} />
          </Field>
          <Field label="Rows per page">
            <input type="number" min={1} max={200} value={config.pageSize ?? 50} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ pageSize: Math.max(1, Math.min(200, Number(e.currentTarget.value) || 50)) })} />
          </Field>
          <Field label="Row height">
            <input type="number" min={16} max={80} value={config.rowHeight ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({ rowHeight: Number(e.currentTarget.value) || undefined })} />
          </Field>
          <div className="ed-style-row">
            <Toggle label="Show totals" value={config.showTotals ?? false} onChange={(value) => patchConfig({ showTotals: value })} />
          </div>
          {config.tableMode === "pivot" ? (
            <>
              <ColumnSelect columns={columns} value={config.pivotRowCol ?? 0} onChange={(value) => patchConfig({ pivotRowCol: value })} label="Row" />
              <ColumnSelect columns={columns} value={config.pivotColCol ?? 1} onChange={(value) => patchConfig({ pivotColCol: value })} label="Column" />
              <ColumnSelect columns={columns} value={config.pivotValueCol ?? 2} onChange={(value) => patchConfig({ pivotValueCol: value })} label="Value" />
              <AggSelect value={config.pivotAgg ?? "sum"} onChange={(value) => patchConfig({ pivotAgg: value })} />
            </>
          ) : (
            <Field label="Visible columns">
              <div className="column-list">
                {(config.columns ?? []).map((index, position) => (
                  <div className="ed-filter" key={`${index}-${position}`}>
                    <span className="column-name">{columns[index] || `Column ${index + 1}`}</span>
                    <button type="button" aria-label="Move column left" onClick={() => moveColumn(position, position - 1)}>↑</button>
                    <button type="button" aria-label="Move column right" onClick={() => moveColumn(position, position + 1)}>↓</button>
                    <button type="button" aria-label="Remove column" onClick={() => patchConfig({ columns: (config.columns ?? []).filter((_, i) => i !== position) })}>×</button>
                  </div>
                ))}
              </div>
              <select value="" onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                const index = Number(event.currentTarget.value);
                if (!Number.isNaN(index)) patchConfig({ columns: [...(config.columns ?? []), index] });
              }}>
                <option value="">+ Add column</option>
                {columns.map((name, index) => <option key={`${name}-${index}`} value={index}>{name || `Column ${index + 1}`}</option>)}
              </select>
            </Field>
          )}
        </>
      )}

      {supports("format") && (
        <Field label={chartType === "table" ? "Number separators" : chartType === "combo" ? "Bar number format" : "Number format"}>
          {chartType === "table"
            ? <LocaleSelect value={config.format?.locale} onChange={(locale) => patchConfig({ format: locale ? { locale } : undefined })} />
            : <FormatField value={config.format} onChange={(format) => patchConfig({ format })} />}
          {onLocaleForAll && (
            <button type="button" className="btn subtle small" onClick={() => onLocaleForAll(config.format?.locale ?? "")}>Use these separators for all charts</button>
          )}
        </Field>
      )}
      {supports("lineFormat") && (
        <Field label="Line number format">
          <FormatField label="Line number format" withLocale={false} value={config.lineFormat} onChange={(format) => patchConfig({ lineFormat: format && { ...format, locale: config.format?.locale } })} />
        </Field>
      )}
      {supports("columnFormats") && <ColumnFormatsField value={config.columnFormats} columns={columns} onChange={(columnFormats) => patchConfig({ columnFormats })} />}
      {supports("colorRules") && config.tableMode !== "pivot" && <ColorRulesField value={config.colorRules} columns={columns} onChange={(colorRules) => patchConfig({ colorRules })} />}
      {supports("drill") && config.tableMode !== "pivot" && (
        <DrillField panel={panel} columns={columns} dashboard={dashboard} dashboards={dashboards} onChange={(drill) => patchConfig({ drill })} />
      )}
      {supports("clickFilter") && !config.drill && config.tableMode !== "pivot" && (
        <ClickFilterField
          type={chartType}
          value={config.clickFilter}
          filters={filters}
          automatic={automaticFilters}
          onChange={(clickFilter) => patchConfig({ clickFilter })}
        />
      )}

      {chartType !== "text" && chartType !== "filter" && needsQuery(panel) && (
        <ChartFiltersField
          panel={panel}
          bar={dashboardFilters(dashboard.panels.filter((item) => item.chartType === "filter"))}
          onChange={(filters) => patchConfig({ filters })}
        />
      )}

      {needsQuery(panel) && (
      <>
      <div className="inspector-divider" />
      {connection}

      <Field label={chartType === "filter" ? "Query for the options" : "Read-only SQL"}>
        <textarea rows={5} placeholder={chartType === "filter" ? "SELECT DISTINCT region FROM sales" : undefined} spellCheck={false} value={panel.sql} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onPatch({ sql: e.currentTarget.value })} />
      </Field>
      {chartType === "filter" && <button type="button" className="btn subtle small" disabled={!panel.sql.trim()} onClick={() => onRunPreview(panel)}>Load options</button>}
      <Field label={`Rows to load (up to ${MAX_ROWS.toLocaleString()})`}>
        <NumberField value={config.maxRows} placeholder={String(DEFAULT_MAX_ROWS)} onChange={(maxRows) => patchConfig({ maxRows })} />
        {result?.truncated && (
          <p className="bi-hint warn">The query returned more rows than this, so totals can be too low. Group the data in SQL with SUM and GROUP BY, or load more rows.</p>
        )}
      </Field>
      {chartType !== "filter" && <p className="bi-hint">Use <code>{'{{column}}'}</code>, <code>{'{{column_from}}'}</code> and <code>{'{{column_to}}'}</code> for filter values.</p>}
      </>
      )}
    </>
  );
}
