import { useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { PALETTES, paletteColors } from "../../lib/chart-colors";
import type { ChartColors } from "../../lib/chart-colors";
import { formatList, parseList } from "../../lib/filters";

export function Field({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="ed-field">
      {label && <span className="ed-label">{label}</span>}
      {children}
    </div>
  );
}

/**
 * Text input for a value that is parsed, such as a list. Keeps the typed text
 * while focused, so separators and unfinished entries are not lost.
 */
export function TextField({
  value, onChange, commitOnBlur, ...input
}: {
  value: string;
  onChange: (text: string) => void;
  /** Report the text when editing ends instead of on every keystroke. */
  commitOnBlur?: boolean;
  type?: string;
  placeholder?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      {...input}
      value={draft ?? value}
      onChange={(event: ChangeEvent<HTMLInputElement>) => {
        setDraft(event.currentTarget.value);
        if (!commitOnBlur) onChange(event.currentTarget.value);
      }}
      onKeyDown={(event) => { if (commitOnBlur && event.key === "Enter") event.currentTarget.blur(); }}
      onBlur={() => {
        if (commitOnBlur && draft !== null && draft !== value) onChange(draft);
        setDraft(null);
      }}
    />
  );
}

function ListField({ value, onChange, placeholder, label }: {
  value?: string[];
  onChange: (items: string[]) => void;
  placeholder?: string;
  label?: string;
}) {
  return (
    <TextField
      value={formatList(value ?? [], ", ")}
      placeholder={placeholder}
      aria-label={label}
      onChange={(text) => onChange(parseList(text))}
    />
  );
}

/** Optional number: empty means "automatic", and 0 is a real value. */
export function NumberField({ value, onChange, placeholder = "auto" }: {
  value?: number;
  onChange: (value: number | undefined) => void;
  placeholder?: string;
}) {
  return (
    <TextField
      type="number"
      placeholder={placeholder}
      value={value === undefined ? "" : String(value)}
      onChange={(text) => onChange(text.trim() && Number.isFinite(Number(text)) ? Number(text) : undefined)}
    />
  );
}

export function ThresholdField({ value, onChange }: {
  value?: Array<{ value: number; color: string }>;
  onChange: (value: Array<{ value: number; color: string }>) => void;
}) {
  return (
    <TextField
      value={(value ?? []).map((item) => `${item.value}:${item.color}`).join(", ")}
      placeholder="0.6:#f00, 0.8:#fa0, 1:#0a0"
      aria-label="Thresholds"
      onChange={(text) => onChange(text.split(",").flatMap((part) => {
        const [limit, color] = part.split(":").map((item) => item.trim());
        return limit && color && Number.isFinite(Number(limit)) ? [{ value: Number(limit), color }] : [];
      }))}
    />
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

const isHex = (color: string) => /^#[0-9a-f]{6}$/i.test(color);

export function PaletteField({ value, theme, onChange }: {
  /** The active palette, or "" when the chart has its own colors. */
  value: string;
  theme: ChartColors;
  onChange: (id: string) => void;
}) {
  return (
    <div className="ed-palettes" role="group" aria-label="Color palette">
      {PALETTES.map(({ id, label }) => (
        <button
          type="button"
          key={id}
          className={`ed-palette${value === id ? " active" : ""}`}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          <span>{label}</span>
          <span className="ed-swatches">
            {paletteColors(theme, id).series.map((color) => <i key={color} style={{ background: color }} />)}
          </span>
        </button>
      ))}
    </div>
  );
}

/** Colors to pick one by one or type as a list; empty shows the palette in use. */
export function ColorListField({ value, fallback, label, onChange }: {
  value?: string[];
  fallback: string[];
  label: string;
  onChange: (colors: string[] | undefined) => void;
}) {
  const colors = value?.length ? value : fallback;
  return (
    <>
      <div className="ed-color-list">
        {colors.map((color, index) => (
          <input
            key={index}
            type="color"
            aria-label={`${label} ${index + 1}`}
            value={isHex(color) ? color : "#000000"}
            onChange={(event) => {
              const next = event.currentTarget.value;
              onChange(colors.map((item, i) => i === index ? next : item));
            }}
          />
        ))}
        {!!value?.length && <button type="button" onClick={() => onChange(undefined)}>reset</button>}
      </div>
      <ListField value={value} label={label} placeholder={fallback.join(", ")} onChange={onChange} />
    </>
  );
}

export function ColorField({ value, fallback, onChange }: {
  value: string;
  /** The color in use while the value is empty. */
  fallback?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="ed-color">
      <input type="color" value={value || fallback || "#000000"} onChange={(event) => onChange(event.currentTarget.value)} />
      <input
        value={value}
        placeholder={fallback ?? "#hex / color name"}
        onChange={(event: ChangeEvent<HTMLInputElement>) => onChange(event.currentTarget.value)}
      />
      {value && <button type="button" onClick={() => onChange("")}>reset</button>}
    </div>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <button type="button" className={`ed-option${value ? " active" : ""}`} onClick={() => onChange(!value)}>{label}</button>
  );
}
