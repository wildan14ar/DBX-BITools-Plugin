import type { ChangeEvent } from "react";
import { filterKey } from "../../lib/filters";
import type { ChartType, ColorRule, NumberFormat, PanelConfig, PanelFilterDef } from "../../types";
import { Field, NumberField, TextField } from "./controls";

type Select = ChangeEvent<HTMLSelectElement>;

const STYLES = [
  { value: "", label: "As is" }, { value: "number", label: "Number" }, { value: "currency", label: "Currency" },
  { value: "percent", label: "Percent (25 → 25%)" }, { value: "ratio", label: "Percent (0.25 → 25%)" },
];
const CURRENCIES = ["IDR", "USD", "EUR", "SGD", "MYR", "JPY", "CNY", "GBP", "AUD"];
const LOCALES = [
  { value: "", label: "System separators" }, { value: "id-ID", label: "1.234,56 (Indonesia)" }, { value: "en-US", label: "1,234.56 (English)" },
];
const columnName = (columns: string[], index: number) => columns[index] || `Column ${index + 1}`;

function clean(format: NumberFormat): NumberFormat | undefined {
  const kept = Object.entries(format).filter(([, value]) => value !== undefined && value !== "" && value !== false);
  return kept.length ? Object.fromEntries(kept) as NumberFormat : undefined;
}

export function LocaleSelect({ value = "", onChange }: { value?: string; onChange: (locale: string) => void }) {
  return (
    <select aria-label="Separators" value={value} onChange={(event: Select) => onChange(event.currentTarget.value)}>
      {LOCALES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
    </select>
  );
}

export function FormatField({ value = {}, onChange, withLocale = true, label = "Number format" }: {
  value?: NumberFormat;
  onChange: (format: NumberFormat | undefined) => void;
  withLocale?: boolean;
  label?: string;
}) {
  const patch = (change: NumberFormat) => onChange(clean({ ...value, ...change }));
  return (
    <>
      <div className="ed-format">
        <select aria-label={label} value={value.style ?? ""} onChange={(event: Select) => {
          const style = event.currentTarget.value as NumberFormat["style"] | "";
          patch(style ? { style, currency: style === "currency" ? value.currency ?? "IDR" : undefined }
            : { style: undefined, currency: undefined, compact: undefined, decimals: undefined });
        }}>
          {STYLES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
        {value.style === "currency" && (
          <select aria-label="Currency" value={value.currency ?? "IDR"} onChange={(event: Select) => patch({ currency: event.currentTarget.value })}>
            {[...new Set([value.currency ?? "IDR", ...CURRENCIES])].map((code) => <option key={code}>{code}</option>)}
          </select>
        )}
      </div>
      {value.style && (
        <div className="ed-format">
          <NumberField value={value.decimals} placeholder="Decimals: auto" onChange={(decimals) => patch({ decimals })} />
          <button type="button" className={`ed-option${value.compact ? " active" : ""}`} title="Write 1.2M instead of 1,200,000" onClick={() => patch({ compact: !value.compact })}>Short</button>
        </div>
      )}
      {withLocale && <LocaleSelect value={value.locale} onChange={(locale) => patch({ locale })} />}
    </>
  );
}

/** A format for each table column that needs one. */
export function ColumnFormatsField({ value = {}, columns, onChange }: {
  value?: Record<string, NumberFormat>;
  columns: string[];
  onChange: (formats: Record<string, NumberFormat> | undefined) => void;
}) {
  const used = Object.keys(value);
  const commit = (next: Record<string, NumberFormat>) => onChange(Object.keys(next).length ? next : undefined);
  const without = (key: string) => Object.fromEntries(Object.entries(value).filter(([item]) => item !== key));
  return (
    <Field label="Column formats">
      {used.map((key) => (
        <div className="ed-rule" key={key}>
          <div className="ed-rule-head">
            <span>{columnName(columns, Number(key))}</span>
            <button type="button" aria-label={`Remove format of ${columnName(columns, Number(key))}`} onClick={() => commit(without(key))}>×</button>
          </div>
          <FormatField withLocale={false} value={value[key]} onChange={(format) => commit(format ? { ...value, [key]: format } : without(key))} />
        </div>
      ))}
      <select aria-label="Add column format" value="" onChange={(event: Select) => {
        if (event.currentTarget.value) commit({ ...value, [event.currentTarget.value]: { style: "number" } });
      }}>
        <option value="">+ Format a column</option>
        {columns.map((_, index) => !used.includes(String(index)) && <option key={index} value={index}>{columnName(columns, index)}</option>)}
      </select>
    </Field>
  );
}

const OPS: ColorRule["op"][] = ["<", "<=", ">", ">=", "=", "!="];
const COLORS = [{ value: "good", label: "Green" }, { value: "warning", label: "Yellow" }, { value: "critical", label: "Red" }];

export function ColorRulesField({ value = [], columns, onChange }: {
  value?: ColorRule[];
  columns: string[];
  onChange: (rules: ColorRule[] | undefined) => void;
}) {
  const patch = (index: number, change: Partial<ColorRule>) =>
    onChange(value.map((rule, i) => (i === index ? { ...rule, ...change } : rule)));
  const options = columns.map((_, index) => <option key={index} value={index}>{columnName(columns, index)}</option>);
  return (
    <Field label="Cell colors">
      {value.map((rule, index) => {
        const byColumn = rule.compareColumn !== undefined && rule.compareColumn >= 0;
        return (
          <div className="ed-rule" key={index}>
            <div className="ed-rule-head">
              <span>Rule {index + 1}</span>
              <button type="button" aria-label={`Remove rule ${index + 1}`} onClick={() => {
                const next = value.filter((_, i) => i !== index);
                onChange(next.length ? next : undefined);
              }}>×</button>
            </div>
            <div className="ed-rule-row">
              <select aria-label="Column" value={rule.column} onChange={(event: Select) => patch(index, { column: Number(event.currentTarget.value) })}>
                {!columns.length && <option value={rule.column}>{columnName(columns, rule.column)}</option>}{options}
              </select>
              <select aria-label="Condition" value={rule.op} onChange={(event: Select) => patch(index, { op: event.currentTarget.value as ColorRule["op"] })}>
                {OPS.map((op) => <option key={op}>{op}</option>)}
              </select>
            </div>
            <div className="ed-rule-row">
              <select aria-label="Compare with" value={byColumn ? rule.compareColumn : -1} onChange={(event: Select) => {
                const column = Number(event.currentTarget.value);
                patch(index, { compareColumn: column < 0 ? undefined : column });
              }}>
                <option value={-1}>This value:</option>{options}
              </select>
              {!byColumn && <TextField value={String(rule.value ?? "")} aria-label="Value" placeholder="100" onChange={(text) => patch(index, { value: text.trim() })} />}
            </div>
            <select aria-label="Color" value={rule.color} onChange={(event: Select) => patch(index, { color: event.currentTarget.value as ColorRule["color"] })}>
              {COLORS.map((color) => <option key={color.value} value={color.value}>{color.label}</option>)}
            </select>
          </div>
        );
      })}
      <button type="button" className="btn subtle small" onClick={() => onChange([...value, { column: Math.max(0, columns.length - 1), op: "<", value: 0, color: "critical" }])}>+ Add color rule</button>
    </Field>
  );
}

export function ClickFilterField({ type, value, filters, automatic, onChange }: {
  type: ChartType;
  value?: string;
  filters: PanelFilterDef[];
  /** Labels of the filters that match a column by name. */
  automatic: string[];
  onChange: (value: string | undefined) => void;
}) {
  // Table cells always follow their own column.
  const choices = type === "table" ? [] : filters.map(filterKey);
  return (
    <Field label="Click to filter">
      <select aria-label="Click to filter" value={value ?? ""} onChange={(event: Select) => onChange(event.currentTarget.value || undefined)}>
        <option value="">Automatic: {automatic.length ? automatic.join(", ") : "no matching filter"}</option>
        <option value="none">Off</option>
        {choices.map((key) => <option key={key} value={key}>{key}</option>)}
        {value && value !== "none" && !choices.includes(value) && <option value={value}>{value} (not found)</option>}
      </select>
      <p className="bi-hint">{type === "table" ? "Clicking a cell" : "Clicking a mark"} filters the dashboard; clicking it again clears the filter. Works outside Edit mode.</p>
    </Field>
  );
}

const COMPARES = [
  { value: "none", label: "Nothing" }, { value: "previous_row", label: "The row before (last row is shown)" },
  { value: "previous_column", label: "Previous value in a column" }, { value: "target_column", label: "Target in a column" },
];

export function CompareField({ config, columns, onChange }: {
  config: PanelConfig;
  columns: string[];
  onChange: (patch: Partial<PanelConfig>) => void;
}) {
  const compare = config.compare ?? "none";
  const needsColumn = compare === "previous_column" || compare === "target_column";
  return (
    <Field label="Compare with">
      <select aria-label="Compare with" value={compare} onChange={(event: Select) => onChange({ compare: event.currentTarget.value as PanelConfig["compare"] })}>
        {COMPARES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
      {needsColumn && (
        <select aria-label="Comparison column" value={config.compareColumn ?? 1} onChange={(event: Select) => onChange({ compareColumn: Number(event.currentTarget.value) })}>
          {columns.length < 2 && <option value={config.compareColumn ?? 1}>Return a second column in SQL</option>}
          {columns.map((_, index) => <option key={index} value={index}>{columnName(columns, index)}</option>)}
        </select>
      )}
      {compare !== "none" && (
        <input aria-label="Comparison label" value={config.compareLabel ?? ""} placeholder={compare === "target_column" ? "of target" : "vs last month"} onChange={(event) => onChange({ compareLabel: event.currentTarget.value })} />
      )}
      <div className="ed-style-row">
        {compare !== "none" && (
          <button type="button" className={`ed-option${config.lowerIsBetter ? " active" : ""}`} onClick={() => onChange({ lowerIsBetter: !config.lowerIsBetter })}>Lower is better</button>
        )}
        <button type="button" className={`ed-option${config.sparkline ? " active" : ""}`} title="Needs a query that returns one row per period, oldest first" onClick={() => onChange({ sparkline: !config.sparkline })}>Trend line</button>
      </div>
    </Field>
  );
}
