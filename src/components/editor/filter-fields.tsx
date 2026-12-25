import { useState } from "react";
import type { ReactNode } from "react";
import { filterLabel, listsFromQuery, toDefault } from "../../lib/filter-text";
import { defaultValues, filterKey, filterOptions, isSafeColumn, resultColumnName } from "../../lib/filters";
import { reachesChart } from "../../lib/sql";
import type { Panel, PanelFilterDef } from "../../types";
import FilterPicker from "../FilterPicker";
import type { FilterData } from "../FilterPicker";
import { CalendarIcon, ChevronDownIcon, ListIcon, NumberIcon, SearchIcon, TrashIcon } from "../icons";
import { Field, Segmented, TextField } from "./controls";

const TYPES: Array<{ value: PanelFilterDef["type"]; label: string; icon: ReactNode }> = [
  { value: "enum", label: "One option", icon: <ChevronDownIcon /> },
  { value: "multi_enum", label: "Several options", icon: <ListIcon /> },
  { value: "date_range", label: "Dates", icon: <CalendarIcon /> },
  { value: "number_range", label: "Numbers", icon: <NumberIcon /> },
  { value: "text_contains", label: "Text", icon: <SearchIcon /> },
];
const isList = (type: PanelFilterDef["type"]) => type === "enum" || type === "multi_enum";

function FilterEditor({ filter, others, data, onChange }: {
  filter: PanelFilterDef;
  /** Other filters this one can follow. */
  others: PanelFilterDef[];
  data: FilterData;
  onChange: (patch: Partial<PanelFilterDef>) => void;
}) {
  const key = filterKey(filter);
  const [fixed, setFixed] = useState(!!filter.options?.length);
  const named = { ...filter, key: key || "value", required: false };
  const column = filter.column || key;
  const found = filterOptions({ ...filter, options: undefined, dependsOn: undefined }, [], {}, data.columns, data.rows);

  return (
    <div className="filter-form">
      <Field label="Name">
        <input value={filter.label ?? ""} placeholder={key ? filterLabel({ ...filter, label: "" }) : "Region"} aria-label="Filter name" onChange={(event) => onChange({ label: event.target.value })} />
      </Field>
      <Field label="Type">
        <div className="filter-types">
          {TYPES.map((type) => (
            <button key={type.value} type="button" className={`ed-option${filter.type === type.value ? " active" : ""}`} aria-pressed={filter.type === type.value}
              onClick={() => onChange({ type: type.value, ...(isList(type.value) && isList(filter.type) ? {} : type.value === filter.type ? {} : { defaultValue: "" }) })}
            >{type.icon}{type.label}</button>
          ))}
        </div>
      </Field>
      <Field label="Column it filters">
        <TextField commitOnBlur value={filter.column} placeholder="region or o.region" aria-label="Filter column" aria-invalid={!!column && !isSafeColumn(column)}
          onChange={(text) => onChange({ column: text.trim(), ...(filter.key ? {} : { key: resultColumnName(text.trim()) }) })} />
        {data.columns.length > 0 && !data.columns.includes(resultColumnName(column)) && listsFromQuery(filter) && (
          <div className="filter-suggest">
            {data.columns.slice(0, 8).map((name) => <button key={name} type="button" onClick={() => onChange({ column: /^\w+$/.test(name) ? name : `"${name}"`, ...(filter.key ? {} : { key: name }) })}>{name}</button>)}
          </div>
        )}
        {column && !isSafeColumn(column) && <p className="bi-hint warn">This column is not applied. Put names with spaces or symbols in quotes, for example <code>"order date"</code>.</p>}
      </Field>
      {isList(filter.type) && (
        <Field label="Options">
          <Segmented value={fixed ? "fixed" : "query"} options={[{ value: "query", label: "From the query below" }, { value: "fixed", label: "My own list" }]}
            onChange={(source) => { setFixed(source === "fixed"); if (source === "query") onChange({ options: [] }); else if (!filter.options?.length) onChange({ options: found.slice(0, 200) }); }} />
          {fixed ? (
            <OptionLines value={filter.options ?? []} onChange={(options) => onChange({ options })} />
          ) : (
            <p className="bi-hint">{found.length ? `${found.length.toLocaleString()} options: ${found.slice(0, 4).join(", ")}${found.length > 4 ? "…" : ""}` : "Write a query that returns this column, such as SELECT DISTINCT region FROM sales."}</p>
          )}
        </Field>
      )}
      {isList(filter.type) && !fixed && (data.columns.length > 1 || filter.labelColumn) && (
        <Field label="Show as">
          <select aria-label="Show as" value={filter.labelColumn ?? ""} onChange={(event) => onChange({ labelColumn: event.target.value || undefined })}>
            <option value="">The value itself</option>
            {data.columns.filter((name) => name !== resultColumnName(column)).map((name) => <option key={name} value={name}>{name}</option>)}
            {filter.labelColumn && !data.columns.includes(filter.labelColumn) && <option value={filter.labelColumn}>{filter.labelColumn}{data.columns.length ? " (not found)" : ""}</option>}
          </select>
          <p className="bi-hint">Shows a name in the list, while the charts are filtered by {resultColumnName(column) || "the value"}.</p>
        </Field>
      )}
      <Field label="Choice">
        <Segmented value={filter.required ? "required" : "optional"} options={[{ value: "optional", label: "Optional" }, { value: "required", label: "Required" }]}
          onChange={(choice) => onChange({ required: choice === "required" || undefined })} />
        {filter.required && <p className="bi-hint">For a detail page. Charts wait until something is chosen, and the title names it. In Edit mode they also run without a choice.</p>}
      </Field>
      <Field label="Default">
        <FilterPicker field="Default" emptyText={isList(filter.type) ? "All" : "None"} filter={named} filters={[]} values={defaultValues(named)} data={data}
          onChange={(patch) => onChange({ defaultValue: toDefault(named, { ...defaultValues(named), ...patch }) })} />
      </Field>
      {isList(filter.type) && (others.length > 0 || filter.dependsOn) && (
        <Field label="Options follow">
          <select aria-label="Options follow" value={filter.dependsOn ?? ""} onChange={(event) => onChange({ dependsOn: event.target.value })}>
            <option value="">No other filter</option>
            {others.map((other) => <option key={filterKey(other)} value={filterKey(other)}>{filterLabel(other)}</option>)}
            {filter.dependsOn && !others.some((other) => filterKey(other) === filter.dependsOn) && <option value={filter.dependsOn}>{filter.dependsOn} (not found)</option>}
          </select>
          {filter.dependsOn && <p className="bi-hint">Lists only what belongs to the chosen value. The query must return both columns.</p>}
        </Field>
      )}
      <details className="filter-more">
        <summary>Name in SQL</summary>
        <TextField commitOnBlur value={key} placeholder="region" aria-label="Filter key" onChange={(text) => onChange({ key: text.trim() })} />
        <p className="bi-hint">Charts with this column are filtered automatically. To place the value yourself, write <code>{filter.type.endsWith("_range") ? `{{${key || "key"}_from}} and {{${key || "key"}_to}}` : `{{${key || "key"}}}`}</code> in their SQL.</p>
      </details>
    </div>
  );
}

/** One option per line, so that options may contain commas. */
function OptionLines({ value, onChange }: { value: string[]; onChange: (options: string[]) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <textarea rows={4} aria-label="Filter options" placeholder="One option per line" value={draft ?? value.join("\n")}
      onChange={(event) => { setDraft(event.target.value); onChange([...new Set(event.target.value.split("\n").map((line) => line.trim()).filter(Boolean))]); }}
      onBlur={() => setDraft(null)} />
  );
}

/** Settings of the filters in a filter panel. */
export function FilterFields({ value, all, data, onChange }: {
  value: PanelFilterDef[];
  all: PanelFilterDef[];
  data: FilterData;
  onChange: (filters: PanelFilterDef[]) => void;
}) {
  const [open, setOpen] = useState(0);
  const patch = (index: number, change: Partial<PanelFilterDef>) => onChange(value.map((filter, i) => (i === index ? { ...filter, ...change } : filter)));
  const editor = (filter: PanelFilterDef, index: number) => (
    <FilterEditor filter={filter} data={data} others={[...value, ...all].filter((other, i, list) => filterKey(other) && filterKey(other) !== filterKey(filter) && list.findIndex((item) => filterKey(item) === filterKey(other)) === i)} onChange={(change) => patch(index, change)} />
  );
  return (
    <>
      {value.length === 1 ? editor(value[0], 0) : value.map((filter, index) => (
        <div className="filter-def" key={index}>
          <div className="filter-def-head">
            <button type="button" aria-expanded={open === index} onClick={() => setOpen(open === index ? -1 : index)}>
              <span className="filter-def-name">{filterLabel(filter)}</span>
              <span className="filter-def-type">{TYPES.find((type) => type.value === filter.type)?.label}</span>
              <ChevronDownIcon />
            </button>
            <button type="button" aria-label={`Remove ${filterLabel(filter)}`} title="Remove" onClick={() => onChange(value.filter((_, i) => i !== index))}><TrashIcon /></button>
          </div>
          {open === index && editor(filter, index)}
        </div>
      ))}
      {!value.length && <button type="button" className="btn subtle small" onClick={() => onChange([{ key: "", column: "", type: "enum", options: [] }])}>+ Add filter</button>}
    </>
  );
}

/** Which filters of the dashboard change a chart, with a way to apply the ones that would not. */
export function ChartFiltersField({ panel, bar, onChange }: {
  panel: Panel;
  /** Filters that the bar shows. */
  bar: PanelFilterDef[];
  onChange: (filters: PanelFilterDef[]) => void;
}) {
  const own = panel.config.filters ?? [];
  const extra = own.filter((filter) => !bar.some((item) => filterKey(item) === filterKey(filter)));
  if (!bar.length && !extra.length) return null;
  const without = (key: string) => own.filter((filter) => filterKey(filter) !== key);
  return (
    <Field label="Filters on this chart">
      <div className="filter-use">
        {bar.map((filter) => {
          const key = filterKey(filter);
          const auto = reachesChart(panel.sql, filter);
          const forced = own.some((item) => filterKey(item) === key);
          return (
            <label key={key} title={auto ? "The query uses this column." : forced ? "Applied although the outer query does not name the column." : `The query does not use ${filter.column}.`}>
              <input type="checkbox" checked={auto || forced} disabled={auto} onChange={() => onChange(forced ? without(key) : [...own, filter])} />
              <span>{filterLabel(filter)}</span>
              <small>{auto ? "Automatic" : forced ? "Always" : "Not used"}</small>
            </label>
          );
        })}
        {extra.map((filter) => (
          <label key={filterKey(filter)} title="Declared on this chart, without a control in the filter bar.">
            <input type="checkbox" checked onChange={() => onChange(without(filterKey(filter)))} />
            <span>{filterLabel(filter)}</span>
            <small>Only here</small>
          </label>
        ))}
      </div>
      {bar.some((filter) => !reachesChart(panel.sql, filter)) && <p className="bi-hint">Tick a filter that is not used only if its table is in the query; the chart fails otherwise.</p>}
    </Field>
  );
}
