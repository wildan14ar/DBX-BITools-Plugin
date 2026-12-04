import type { ChangeEvent } from "react";
import { AGGREGATIONS, CHART_TYPES } from "../dashboard";
import type { Aggregation, ChartType, DbConnection, Panel, PanelConfig, PanelFilterDef } from "../types";
import { ColorField, Field, RangeField, Segmented } from "./editor/controls";

const CHART_LABELS: Record<ChartType, string> = {
  text: "Text", kpi: "KPI", table: "Table", bar: "Bar",
  line: "Line", area: "Area", pie: "Pie", filter: "Filter",
};
const LEVELS = ["p", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
const ALIGNMENTS = [
  { value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" },
] as const;
const VALIGNMENTS = [
  { value: "top", label: "Top" }, { value: "center", label: "Center" }, { value: "bottom", label: "Bottom" },
] as const;
const AGG_OPTIONS = AGGREGATIONS.map((value) => ({ value, label: value.toUpperCase() }));

interface InspectorProps {
  selectedPanel: Panel | null;
  connections: DbConnection[];
  columns: string[];
  onPatch: (patch: Partial<Panel>) => void;
  onRun: () => void;
  onRemove: () => void;
}

function ColumnSelect({
  columns, value, onChange, label,
}: {
  columns: string[];
  value: number;
  onChange: (index: number) => void;
  label: string;
}) {
  return (
    <Field label={label}>
      <select value={value} onChange={(event: ChangeEvent<HTMLSelectElement>) => onChange(Number(event.currentTarget.value))}>
        {columns.length === 0 && <option value={value}>Run query to load columns</option>}
        {columns.map((name, index) => <option key={`${name}-${index}`} value={index}>{name || `Column ${index + 1}`}</option>)}
      </select>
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

export default function Inspector({ selectedPanel, connections, columns, onPatch, onRun, onRemove }: InspectorProps) {
  if (!selectedPanel) {
    return (
      <aside className="inspector">
        <div className="inspector-head">Chart Config</div>
        <p className="inspector-empty">Select a panel to configure its chart and DBX connection.</p>
      </aside>
    );
  }

  const config = selectedPanel.config;
  const patchConfig = (patch: Partial<PanelConfig>) => onPatch({ config: { ...config, ...patch } });
  const chartType = selectedPanel.chartType;

  function updateFilter(index: number, patch: Partial<PanelFilterDef>) {
    const filters = [...(config.filters ?? [])];
    filters[index] = { ...filters[index], ...patch };
    patchConfig({ filters });
  }

  return (
    <aside className="inspector">
      <div className="inspector-head">Chart Config</div>

      <Field label="Chart type">
        <div className="ed-segment" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}>
          {CHART_TYPES.map((type) => (
            <button
              type="button"
              key={type}
              className={`ed-option${chartType === type ? " active" : ""}`}
              onClick={() => onPatch({ chartType: type })}
            >{CHART_LABELS[type]}</button>
          ))}
        </div>
      </Field>

      {chartType !== "text" && (
        <>
          <Field label="Title">
            <input
              value={selectedPanel.title}
              placeholder="Panel title"
              aria-label="Panel title"
              onChange={(event: ChangeEvent<HTMLInputElement>) => onPatch({ title: event.currentTarget.value })}
            />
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
              <Segmented
                value={config.titleAlign ?? "left"}
                onChange={(value) => patchConfig({ titleAlign: value })}
                options={ALIGNMENTS}
              />
              <div className="ed-style-row">
                <button type="button" className={`ed-option${config.titleBold ? " active" : ""}`} onClick={() => patchConfig({ titleBold: !config.titleBold })}>B</button>
                <button type="button" className={`ed-option${config.titleItalic ? " active" : ""}`} onClick={() => patchConfig({ titleItalic: !config.titleItalic })}>I</button>
                <button type="button" className={`ed-option${config.titleStrikethrough ? " active" : ""}`} onClick={() => patchConfig({ titleStrikethrough: !config.titleStrikethrough })}>S</button>
                <ColorField value={config.titleColor ?? ""} onChange={(value) => patchConfig({ titleColor: value })} />
                <input
                  type="number"
                  min={8}
                  max={32}
                  value={config.titleSize ?? 12}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => patchConfig({ titleSize: Number(event.currentTarget.value) })}
                />
              </div>
            </>
          )}
        </>
      )}

      {chartType === "text" && (
        <>
          <Field label="Content">
            <textarea rows={4} value={config.content ?? ""} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => patchConfig({ content: event.currentTarget.value })} />
          </Field>
          <Field label="Heading level">
            <Segmented
              value={config.level ?? "p"}
              onChange={(value) => patchConfig({ level: value })}
              options={LEVELS.map((level) => ({ value: level, label: level === "p" ? "T" : level.toUpperCase() }))}
              columns={7}
            />
          </Field>
          <Field label="Text color"><ColorField value={config.color ?? ""} onChange={(value) => patchConfig({ color: value })} /></Field>
          <Field label="Alignment"><Segmented value={config.align ?? "left"} onChange={(value) => patchConfig({ align: value })} options={ALIGNMENTS} /></Field>
          <Field label="Vertical alignment"><Segmented value={config.valign ?? "top"} onChange={(value) => patchConfig({ valign: value })} options={VALIGNMENTS} /></Field>
        </>
      )}

      {chartType === "kpi" && (
        <>
          <ColumnSelect columns={columns} value={config.column ?? 0} onChange={(value) => patchConfig({ column: value })} label="Value" />
          <AggSelect value={config.agg ?? "sum"} onChange={(value) => patchConfig({ agg: value })} />
        </>
      )}

      {(chartType === "bar" || chartType === "line" || chartType === "area") && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="X-Axis" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Y-Axis" />
          <AggSelect value={config.yAgg ?? "sum"} onChange={(value) => patchConfig({ yAgg: value })} />
          {chartType === "bar" && (
            <Field label="Style">
              <Segmented
                value={config.barOrientation ?? "vertical"}
                onChange={(value) => patchConfig({ barOrientation: value })}
                options={[{ value: "vertical", label: "Vertical" }, { value: "horizontal", label: "Horizontal" }]}
              />
            </Field>
          )}
          {(chartType === "line" || chartType === "area") && (
            <Field label="Style">
              <Segmented
                value={config.lineFill ? "area" : "line"}
                onChange={(value) => patchConfig({ lineFill: value === "area" })}
                options={[{ value: "line", label: "Line" }, { value: "area", label: "Area" }]}
              />
            </Field>
          )}
        </>
      )}

      {chartType === "pie" && (
        <>
          <ColumnSelect columns={columns} value={config.xColumn ?? 0} onChange={(value) => patchConfig({ xColumn: value })} label="Name" />
          <ColumnSelect columns={columns} value={config.yColumn ?? 1} onChange={(value) => patchConfig({ yColumn: value })} label="Value" />
          <Field label="Style">
            <Segmented
              value={config.pieMode ?? "donut"}
              onChange={(value) => patchConfig({ pieMode: value })}
              options={[{ value: "donut", label: "Donut" }, { value: "pie", label: "Full Pie" }]}
            />
            <RangeField value={config.donutThickness ?? 45} onChange={(value) => patchConfig({ donutThickness: value })} min={10} max={80} step={1} suffix="%" />
          </Field>
        </>
      )}

      {chartType === "table" && (
        <>
          <Field label="Mode">
            <Segmented
              value={config.tableMode ?? "plain"}
              onChange={(value) => patchConfig({ tableMode: value })}
              options={[{ value: "plain", label: "Plain" }, { value: "pivot", label: "Pivot" }]}
            />
          </Field>
          <Field label="Scroll">
            <Segmented
              value={config.tableScroll ?? "vertical"}
              onChange={(value) => patchConfig({ tableScroll: value })}
              options={[{ value: "vertical", label: "Vertical" }, { value: "horizontal", label: "Horizontal" }]}
            />
          </Field>
          {config.tableMode === "pivot" ? (
            <>
              <ColumnSelect columns={columns} value={config.pivotRowCol ?? 0} onChange={(value) => patchConfig({ pivotRowCol: value })} label="Row" />
              <ColumnSelect columns={columns} value={config.pivotColCol ?? 1} onChange={(value) => patchConfig({ pivotColCol: value })} label="Column" />
              <ColumnSelect columns={columns} value={config.pivotValueCol ?? 2} onChange={(value) => patchConfig({ pivotValueCol: value })} label="Value" />
              <AggSelect value={config.pivotAgg ?? "sum"} onChange={(value) => patchConfig({ pivotAgg: value })} />
            </>
          ) : (
            <Field label="Visible columns">
              <select
                multiple
                value={(config.columns ?? []).map(String)}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => patchConfig({ columns: [...event.currentTarget.selectedOptions].map((option) => Number(option.value)) })}
              >
                {columns.map((name, index) => <option key={`${name}-${index}`} value={index}>{name || `Column ${index + 1}`}</option>)}
              </select>
            </Field>
          )}
        </>
      )}

      {chartType !== "text" && (
        <Field label="Filters">
          {(config.filters ?? []).map((filter, index) => (
            <div className="ed-filter" key={index}>
              <input value={filter.column} placeholder="column" onChange={(event: ChangeEvent<HTMLInputElement>) => updateFilter(index, { column: event.currentTarget.value })} />
              <select value={filter.type} onChange={(event: ChangeEvent<HTMLSelectElement>) => updateFilter(index, { type: event.currentTarget.value as PanelFilterDef["type"] })}>
                <option value="date_range">Date range</option>
                <option value="enum">Enum</option>
              </select>
              <button type="button" aria-label="Remove filter" onClick={() => patchConfig({ filters: (config.filters ?? []).filter((_, i) => i !== index) })}>×</button>
            </div>
          ))}
          <button type="button" className="btn subtle small" onClick={() => patchConfig({ filters: [...(config.filters ?? []), { column: columns[0] ?? "", type: "enum" }] })}>+ Add filter</button>
        </Field>
      )}

      <div className="inspector-divider" />

      <Field label="DBX connection">
        <select value={selectedPanel.connectionId} onChange={(event: ChangeEvent<HTMLSelectElement>) => onPatch({ connectionId: event.currentTarget.value })}>
          <option value="">Select an open connection</option>
          {connections.map((conn) => <option key={conn.id} value={conn.id}>{conn.name} ({conn.dialect ?? conn.dbType})</option>)}
        </select>
      </Field>

      <Field label="Read-only SQL">
        <textarea rows={5} spellCheck={false} value={selectedPanel.sql} onChange={(event: ChangeEvent<HTMLTextAreaElement>) => onPatch({ sql: event.currentTarget.value })} />
      </Field>
      <p className="bi-hint">Use <code>{'{{column}}'}</code>, <code>{'{{column_from}}'}</code> and <code>{'{{column_to}}'}</code> for filter values.</p>

      <div className="inspector-actions">
        <button type="button" className="btn primary" onClick={onRun}>Run panel</button>
        <button type="button" className="btn subtle" onClick={onRemove}>Remove</button>
      </div>
    </aside>
  );
}
