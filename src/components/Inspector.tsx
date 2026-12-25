import { biConnectionOf, usualConnection } from "../lib/connections";
import { useState } from "react";
import type { ChangeEvent } from "react";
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
import { ColorField, ColorListField, Field, ListField, NumberField, PaletteField, RangeField, Segmented, TextField, ThresholdField } from "./editor/controls";
import { ClickFilterField, ColorRulesField, ColumnFormatsField, CompareField, DateDefaultField, DrillField, FormatField, LocaleSelect, MetricField, TabField } from "./editor/data-fields";
import { cellClickFilter, chartClickFilter } from "../lib/click-filter";
import { DEFAULT_PALETTE, paletteColors } from "../lib/chart-colors";
import { useChartColors } from "../lib/chart-theme";
import { configForType, DEFAULT_MAX_ROWS, hasOwnColors, MAX_ROWS, showsLabels, showsLegend, supportsConfig, withPalette } from "../lib/chart-config";
import { filterKey, isSafeColumn } from "../lib/filters";

const CHART_LABELS: Record<ChartType, string> = {
  text: "Text", kpi: "KPI", table: "Table", bar: "Bar",
  line: "Line", area: "Area", pie: "Pie",
  combo: "Combo", scatter: "Scatter", gauge: "Gauge", funnel: "Funnel",
  treemap: "Treemap", waterfall: "Waterfall", heatmap: "Heatmap",
  histogram: "Histogram", progress: "Progress", filter: "Filter",
};
const LEVELS = ["p", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
const ALIGNMENTS = [
  { value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" },
] as const;
const VALIGNMENTS = [
  { value: "top", label: "Top" }, { value: "center", label: "Center" }, { value: "bottom", label: "Bottom" },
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
  onFilterValueChange: (key: string, value: string) => void;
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

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <button type="button" className={`ed-option${value ? " active" : ""}`} onClick={() => onChange(!value)}>{label}</button>
  );
}

function AggSelect({ value, onChange }: { value: Aggregation; onChange: (value: Aggregation) => void }) {
  return (
    <Field label="Aggregation">
      <Segmented value={value} onChange={onChange} options={AGG_OPTIONS} columns={5} />
    </Field>
  );
}

export default function Inspector({
  selectedPanel,
  connections,
  biConnections,
  columns,
  result,
  filterValues,
  onFilterValueChange,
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

  function applyPatch(patch: Partial<Panel>) {
    if (selectedPanel) onPatch(patch);
    else setDraft({ ...current, ...patch });
  }

  return (
    <aside className="inspector">
      <div className="inspector-head">Chart Config</div>

      {current.chartType !== "text" && (
        <ConnectionField
          panel={current}
          connections={connections}
          biConnections={biConnections}
          onOpenConnections={onOpenConnections}
          onPatch={applyPatch}
        />
      )}

      <div className="config-preview">
        {current.chartType !== "text" && <PanelTitle title={current.title} config={current.config} metric={metrics.find((metric) => metric.id === current.config.metric)} />}
        {!result?.rows?.length ? (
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
              onFilterValueChange={onFilterValueChange}
            />
          </div>
        )}
      </div>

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

  function updateFilter(index: number, patch: Partial<PanelFilterDef>) {
    const filters = [...(config.filters ?? [])];
    filters[index] = { ...filters[index], ...patch };
    patchConfig({ filters });
  }

  function moveColumn(from: number, to: number) {
    const next = [...(config.columns ?? [])];
    if (from < 0 || to < 0 || from >= next.length || to >= next.length || from === to) return;
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    patchConfig({ columns: next });
  }

  return (
    <>
      <Field label="Chart type">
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
      </Field>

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
            <Toggle label="Legend" value={showsLegend(chartType, config, config.stacked || (config.colorColumn ?? -1) >= 0 ? 2 : 1)} onChange={(value) => patchConfig({ legend: value })} />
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
      {supports("limit") && (
        <Field label="Row limit">
          <input type="number" min={1} max={2000} value={config.limit ?? ""} onChange={(e: ChangeEvent<HTMLInputElement>) => patchConfig({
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

      {chartType !== "text" && (
        <>
          <Field label="Title">
            <input value={panel.title} placeholder="Panel title" aria-label="Panel title" onChange={(e: ChangeEvent<HTMLInputElement>) => onPatch({ title: e.currentTarget.value })} />
          </Field>
          {chartType !== "filter" && <MetricField value={config.metric} metrics={metrics} onChange={(metric) => patchConfig({ metric })} />}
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

      {chartType === "text" && (
        <>
          <Field label="Content">
            <textarea rows={4} value={config.content ?? ""} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => patchConfig({ content: e.currentTarget.value })} />
          </Field>
          <Field label="Heading level">
            <Segmented value={config.level ?? "p"} onChange={(value) => patchConfig({ level: value })} options={LEVELS.map((level) => ({ value: level, label: level === "p" ? "T" : level.toUpperCase() }))} columns={7} />
          </Field>
          <Field label="Text color"><ColorField value={config.color ?? ""} onChange={(value) => patchConfig({ color: value })} /></Field>
          <Field label="Alignment"><Segmented value={config.align ?? "left"} onChange={(value) => patchConfig({ align: value })} options={ALIGNMENTS} /></Field>
          <Field label="Vertical alignment"><Segmented value={config.valign ?? "top"} onChange={(value) => patchConfig({ valign: value })} options={VALIGNMENTS} /></Field>
        </>
      )}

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
        <DrillField value={config.drill} dashboard={dashboard} dashboards={dashboards} onChange={(drill) => patchConfig({ drill })} />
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

      {chartType !== "text" && (
        <Field label="Filters">
          {(config.filters ?? []).map((filter, index) => {
            const key = filter.key || filter.column;
            return (
              <div className="bi-filter-def" key={index}>
                <div className="ed-filter">
                  <TextField commitOnBlur value={key} placeholder="key ({{key}})" aria-label="Filter key" onChange={(text) => updateFilter(index, { key: text.trim() })} />
                  <input value={filter.label ?? ""} placeholder="label" onChange={(e: ChangeEvent<HTMLInputElement>) => updateFilter(index, { label: e.currentTarget.value })} />
                  <button type="button" aria-label="Remove filter" onClick={() => patchConfig({ filters: (config.filters ?? []).filter((_, i) => i !== index) })}>×</button>
                </div>
                {!isSafeColumn(filter.column || key) && (
                  <p className="bi-hint">This column is not applied. Quote names with spaces or symbols, for example <code>"order date"</code>.</p>
                )}
                <div className="bi-filter-row">
                  <TextField commitOnBlur value={filter.column} placeholder="SQL column" aria-label="Filter column" aria-invalid={!isSafeColumn(filter.column || key)} onChange={(text) => updateFilter(index, { column: text.trim() })} />
                  <select value={filter.type} onChange={(e: ChangeEvent<HTMLSelectElement>) => updateFilter(index, { type: e.currentTarget.value as PanelFilterDef["type"] })}>
                    <option value="enum">Enum</option>
                    <option value="multi_enum">Multi select</option>
                    <option value="date_range">Date range</option>
                    <option value="number_range">Number range</option>
                    <option value="text_contains">Text contains</option>
                  </select>
                </div>
                {(filter.type === "enum" || filter.type === "multi_enum") && (
                  <ListField
                    value={filter.options}
                    label="Filter options"
                    placeholder="options, comma separated (blank = from result)"
                    onChange={(options) => updateFilter(index, { options })}
                  />
                )}
                {filter.type === "date_range" && (
                  <div className="bi-date-default">
                    <DateDefaultField value={filter.defaultValue} onChange={(defaultValue) => updateFilter(index, { defaultValue })} />
                  </div>
                )}
                <div className={`ed-filter${filter.type === "date_range" ? " single" : ""}`}>
                  {filter.type !== "date_range" && <TextField commitOnBlur value={filter.defaultValue ?? ""} placeholder={filter.type.endsWith("_range") ? "default from..to" : "default value"} aria-label="Default value" onChange={(text) => updateFilter(index, { defaultValue: text.trim() })} />}
                  <input value={filter.dependsOn ?? ""} placeholder="depends on key" onChange={(e: ChangeEvent<HTMLInputElement>) => updateFilter(index, { dependsOn: e.currentTarget.value })} />
                  {filter.type !== "date_range" && <button
                    type="button"
                    className={`ed-option${filter.searchable ? " active" : ""}`}
                    title="Searchable options"
                    onClick={() => updateFilter(index, { searchable: !filter.searchable })}
                  >S</button>}
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className="btn subtle small"
            onClick={() => patchConfig({ filters: [...(config.filters ?? []), {
              key: columns[0] ?? "", column: columns[0] ?? "", label: columns[0] ?? "", type: "enum", options: [],
            }] })}
          >+ Add filter</button>
        </Field>
      )}

      {chartType !== "text" && (
      <>
      <div className="inspector-divider" />

      <Field label="Read-only SQL">
        <textarea rows={5} spellCheck={false} value={panel.sql} onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onPatch({ sql: e.currentTarget.value })} />
      </Field>
      <Field label={`Rows to load (up to ${MAX_ROWS.toLocaleString()})`}>
        <NumberField value={config.maxRows} placeholder={String(DEFAULT_MAX_ROWS)} onChange={(maxRows) => patchConfig({ maxRows })} />
        {result?.truncated && (
          <p className="bi-hint warn">The query returned more rows than this, so totals can be too low. Group the data in SQL with SUM and GROUP BY, or load more rows.</p>
        )}
      </Field>
      <p className="bi-hint">Use <code>{'{{column}}'}</code>, <code>{'{{column_from}}'}</code> and <code>{'{{column_to}}'}</code> for filter values.</p>
      </>
      )}
    </>
  );
}
