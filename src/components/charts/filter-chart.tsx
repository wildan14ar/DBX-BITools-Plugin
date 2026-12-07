import { useEffect, useState } from "react";
import type { PanelFilterDef } from "../../types";

interface FilterChartProps {
  filters: PanelFilterDef[];
  values: Record<string, string>;
  columns: string[];
  rows: unknown[][];
  onChange: (key: string, value: string) => void;
}

export default function FilterChart({ filters, values, columns, rows, onChange }: FilterChartProps) {
  const [search, setSearch] = useState<Record<string, string>>({});

  useEffect(() => {
    for (const filter of filters) {
      const key = filter.key || filter.column;
      if (key && filter.defaultValue && !values[key]) onChange(key, filter.defaultValue);
    }
  }, [filters, values, onChange]);

  const columnIndex = (name: string) => columns.indexOf(name);

  return (
    <div className="bi-filters">
      {filters.map((filter, index) => {
        const key = filter.key || filter.column;
        const label = filter.label || key;
        if (!key) return null;
        const source = filter.column || key;
        let sourceRows = rows;
        if (filter.dependsOn) {
          const parent = filters.find((item) => (item.key || item.column) === filter.dependsOn);
          const parentValue = values[filter.dependsOn];
          if (parent && parentValue) {
            const parentIndex = columnIndex(parent.column || parent.key || "");
            sourceRows = rows.filter((row) => String(row[parentIndex] ?? "") === parentValue);
          }
        }
        const indexOfSource = columnIndex(source);
        let options = filter.options?.length
          ? filter.options
          : indexOfSource >= 0
            ? [...new Set(sourceRows.map((row) => row[indexOfSource]).filter(Boolean).map(String))]
            : [];
        const query = (search[key] ?? "").toLowerCase();
        if (query && (filter.searchable || filter.type === "multi_enum")) {
          options = options.filter((option) => option.toLowerCase().includes(query));
        }

        if (filter.type === "date_range" || filter.type === "number_range") {
          const type = filter.type === "date_range" ? "date" : "number";
          return (
            <div className="bi-field" key={`${key}-${index}`}>
              <span className="bi-field-label">{label}</span>
              <div className="bi-date-range">
                <input type={type} value={values[`${key}_from`] ?? ""} onChange={(e) => onChange(`${key}_from`, e.target.value)} />
                <span>—</span>
                <input type={type} value={values[`${key}_to`] ?? ""} onChange={(e) => onChange(`${key}_to`, e.target.value)} />
              </div>
            </div>
          );
        }

        if (filter.type === "multi_enum") {
          const selected = (values[key] ?? "").split(",").map((item) => item.trim()).filter(Boolean);
          return (
            <div className="bi-field" key={`${key}-${index}`}>
              <span className="bi-field-label">{label}</span>
              {filter.searchable && (
                <input type="text" placeholder="Search…" value={search[key] ?? ""} onChange={(e) => setSearch((prev) => ({ ...prev, [key]: e.target.value }))} />
              )}
              <div className="bi-multi-options">
                {options.map((option) => {
                  const checked = selected.includes(option);
                  return (
                    <label key={option} className="bi-multi-option">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onChange(
                          key,
                          (checked ? selected.filter((item) => item !== option) : [...selected, option]).join(",")
                        )}
                      />
                      {option}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        }

        if (filter.type === "text_contains") {
          return (
            <div className="bi-field" key={`${key}-${index}`}>
              <span className="bi-field-label">{label}</span>
              <input type="text" placeholder="Contains…" value={values[key] ?? ""} onChange={(e) => onChange(key, e.target.value)} />
            </div>
          );
        }

        return (
          <div className="bi-field" key={`${key}-${index}`}>
            <span className="bi-field-label">{label}</span>
            {filter.searchable && (
              <input type="text" placeholder="Search…" value={search[key] ?? ""} onChange={(e) => setSearch((prev) => ({ ...prev, [key]: e.target.value }))} />
            )}
            <select value={values[key] ?? ""} onChange={(e) => onChange(key, e.target.value)}>
              <option value="">All</option>
              {options.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </div>
        );
      })}
    </div>
  );
}
