import { useState } from "react";
import type { ReactNode } from "react";
import { DATE_PRESETS, presetLabel, presetOf, presetRange, resolveDates } from "../../lib/dates";
import {
  dependentFilters, filterKey, filterOptions, formatList, isIsoDate, parseList, valueKeys,
} from "../../lib/filters";
import type { PanelFilterDef } from "../../types";
import { CalendarIcon } from "../icons";

interface FilterChartProps {
  filters: PanelFilterDef[];
  values: Record<string, string>;
  columns: string[];
  rows: unknown[][];
  truncated?: boolean;
  onChange: (key: string, value: string) => void;
}

export default function FilterChart({ filters, values, columns, rows, truncated, onChange }: FilterChartProps) {
  const [search, setSearch] = useState<Record<string, string>>({});

  function change(filter: PanelFilterDef, key: string, value: string) {
    onChange(key, value);
    // A narrower parent can make the dependent selections impossible, so start them over.
    for (const child of dependentFilters(filters, filterKey(filter))) {
      for (const childKey of valueKeys(child)) if (values[childKey]) onChange(childKey, "");
    }
  }

  return (
    <div className="bi-filters">
      {filters.map((filter, index) => {
        const key = filterKey(filter);
        const label = filter.label || key;
        if (!key) return null;
        const query = (search[key] ?? "").toLowerCase();
        const matches = (option: string) => !query || !filter.searchable || option.toLowerCase().includes(query);
        const allOptions = filterOptions(filter, filters, values, columns, rows);
        const limited = truncated && !filter.options?.length;
        const field = (children: ReactNode) => (
          <div className="bi-field" key={`${key}-${index}`}>
            <span className="bi-field-label" title={label}>{label}</span>
            <div className="bi-field-body">
              {children}
              {limited && filter.type.endsWith("enum") && (
                <span className="bi-field-note">Options come from the first {rows.length.toLocaleString()} rows. Use SELECT DISTINCT to list them all.</span>
              )}
            </div>
          </div>
        );

        if (filter.type === "date_range" || filter.type === "number_range") {
          const isDate = filter.type === "date_range";
          const preset = isDate && values[`${key}_from`] === values[`${key}_to`] ? presetOf(values[`${key}_from`]) : "";
          const setRange = (first: string, last: string) => { change(filter, `${key}_from`, first); change(filter, `${key}_to`, last); };
          if (preset) {
            const [first, last] = presetRange(preset)!;
            return field(
              <div className="bi-date-range">
                <select aria-label={`${label} period`} title={`${first} — ${last}`} value={preset} onChange={(e) => {
                  if (e.target.value) setRange(`@${e.target.value}`, `@${e.target.value}`);
                  else setRange(first, last);
                }}>
                  {DATE_PRESETS.map((item) => <option key={item} value={item}>{presetLabel(item)}</option>)}
                  <option value="">Choose dates…</option>
                </select>
                <button type="button" className="bi-date-clear" aria-label={`Clear ${label}`} title="Clear range" onClick={() => setRange("", "")}>×</button>
              </div>
            );
          }
          // A tool may have set only one side to a relative period; show the date it stands for.
          const shown = isDate ? resolveDates({ _from: values[`${key}_from`] ?? "", _to: values[`${key}_to`] ?? "" }) : { _from: values[`${key}_from`] ?? "", _to: values[`${key}_to`] ?? "" };
          const { _from: from, _to: to } = shown;
          return field(
            <>
              <div className="bi-date-range">
                {isDate && (
                  <span className="bi-date-preset" title="Quick dates">
                    <CalendarIcon />
                    <select aria-label={`Quick dates for ${label}`} value="" onChange={(e) => { if (e.target.value) setRange(`@${e.target.value}`, `@${e.target.value}`); }}>
                      <option value="">Quick dates</option>
                      {DATE_PRESETS.map((item) => <option key={item} value={item}>{presetLabel(item)}</option>)}
                    </select>
                  </span>
                )}
                <input
                  type={isDate ? "text" : "number"}
                  inputMode={isDate ? "numeric" : undefined}
                  placeholder={isDate ? "YYYY-MM-DD" : "min"}
                  aria-label={`${label} from`}
                  value={from}
                  aria-invalid={isDate && !!from && !isIsoDate(from)}
                  onChange={(e) => change(filter, `${key}_from`, e.target.value)}
                />
                <span>—</span>
                <input
                  type={isDate ? "text" : "number"}
                  inputMode={isDate ? "numeric" : undefined}
                  placeholder={isDate ? "YYYY-MM-DD" : "max"}
                  aria-label={`${label} to`}
                  value={to}
                  aria-invalid={isDate && !!to && !isIsoDate(to)}
                  onChange={(e) => change(filter, `${key}_to`, e.target.value)}
                />
                {(from || to) && (
                  <button
                    type="button"
                    className="bi-date-clear"
                    aria-label={`Clear ${label}`}
                    title="Clear range"
                    onClick={() => setRange("", "")}
                  >×</button>
                )}
              </div>
            </>
          );
        }

        if (filter.type === "multi_enum") {
          const selected = parseList(values[key] ?? "");
          return field(
            <>
              {filter.searchable && (
                <input type="text" aria-label={`Search ${label}`} placeholder="Search…" value={search[key] ?? ""} onChange={(e) => setSearch((prev) => ({ ...prev, [key]: e.target.value }))} />
              )}
              {selected.length > 0 && (
                <button type="button" className="bi-filter-clear" onClick={() => change(filter, key, "")}>Clear selection</button>
              )}
              <div className="bi-multi-options">
                {allOptions.filter(matches).map((option) => {
                  const checked = selected.includes(option);
                  return (
                    <label key={option} className="bi-multi-option">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => change(
                          filter,
                          key,
                          formatList(checked ? selected.filter((item) => item !== option) : [...selected, option])
                        )}
                      />
                      {option}
                    </label>
                  );
                })}
              </div>
            </>
          );
        }

        if (filter.type === "text_contains") {
          return field(
            <>
              <div className="bi-date-range">
                <input type="text" aria-label={label} placeholder="Contains…" value={values[key] ?? ""} onChange={(e) => change(filter, key, e.target.value)} />
                {values[key] && <button type="button" className="bi-date-clear" aria-label={`Clear ${label}`} onClick={() => change(filter, key, "")}>×</button>}
              </div>
            </>
          );
        }

        // Keep the active value listed, otherwise the select would show "All" while still filtering.
        const active = values[key] ?? "";
        const enumOptions = allOptions.filter((option) => option === active || matches(option));
        if (active && !enumOptions.includes(active)) enumOptions.unshift(active);
        return field(
          <>
            {filter.searchable && (
              <input type="text" placeholder="Search…" value={search[key] ?? ""} onChange={(e) => setSearch((prev) => ({ ...prev, [key]: e.target.value }))} />
            )}
            <select aria-label={label} value={values[key] ?? ""} onChange={(e) => change(filter, key, e.target.value)}>
              <option value="">All</option>
              {enumOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </>
        );
      })}
    </div>
  );
}
