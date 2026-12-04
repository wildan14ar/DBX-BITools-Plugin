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
      {filters.map((filter) => {
        const key = filter.column;
        if (filter.type === "date_range") {
          return (
            <div className="bi-field" key={key}>
              <span className="bi-field-label">{key}</span>
              <div className="bi-date-range">
                <input type="date" value={values[`${key}_from`] ?? ""} onChange={(e) => onChange(`${key}_from`, e.target.value)} />
                <span>—</span>
                <input type="date" value={values[`${key}_to`] ?? ""} onChange={(e) => onChange(`${key}_to`, e.target.value)} />
              </div>
            </div>
          );
        }
        const index = columns.indexOf(key);
        const options = [...new Set(rows.map((row) => row[index]).filter(Boolean).map(String))];
        return (
          <div className="bi-field" key={key}>
            <span className="bi-field-label">{key}</span>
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
