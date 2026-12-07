import type { PanelFilterDef } from "../../types";

interface FilterChartProps {
  filters: PanelFilterDef[];
  values: Record<string, string>;
  columns: string[];
  rows: unknown[][];
  onChange: (key: string, value: string) => void;
}

export default function FilterChart({ filters, values, columns, rows, onChange }: FilterChartProps) {
  return (
    <div className="bi-filters">
      {filters.map((filter, index) => {
        const key = filter.key || filter.column;
        const label = filter.label || key;
        if (!key) return null;
        const source = filter.column || key;
        const columnIndex = columns.indexOf(source);
        const options = filter.options?.length
          ? filter.options
          : columnIndex >= 0
            ? [...new Set(rows.map((row) => row[columnIndex]).filter(Boolean).map(String))]
            : [];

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
              <input
                type="text"
                placeholder="Contains…"
                value={values[key] ?? ""}
                onChange={(e) => onChange(key, e.target.value)}
              />
            </div>
          );
        }

        return (
          <div className="bi-field" key={`${key}-${index}`}>
            <span className="bi-field-label">{label}</span>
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
