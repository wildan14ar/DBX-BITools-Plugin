import type { ChangeEvent, ReactNode } from "react";

export function Field({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="ed-field">
      {label && <span className="ed-label">{label}</span>}
      {children}
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  columns,
}: {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
  columns?: number;
}) {
  return (
    <div className="ed-segment" style={{ gridTemplateColumns: `repeat(${columns ?? options.length}, minmax(0, 1fr))` }}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          className={`ed-option${value === option.value ? " active" : ""}`}
          onClick={() => onChange(option.value)}
        >{option.label}</button>
      ))}
    </div>
  );
}

export function RangeField({
  value, onChange, min, max, step, suffix,
}: {
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step: number;
  suffix?: string;
}) {
  return (
    <div className="ed-range">
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(Number(event.currentTarget.value))}
      />
      <span>{value}{suffix}</span>
    </div>
  );
}

export function ColorField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="ed-color">
      <input type="color" value={value || "#000000"} onChange={(event) => onChange(event.currentTarget.value)} />
      <input
        value={value}
        placeholder="#hex / color name"
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
      />
      {value && <button type="button" onClick={() => onChange("")}>reset</button>}
    </div>
  );
}
