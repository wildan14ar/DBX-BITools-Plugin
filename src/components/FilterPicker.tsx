import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { createPortal } from "react-dom";
import { DATE_PRESETS, presetLabel, presetOf, presetRange, resolveDates } from "../lib/dates";
import { filterLabel, filterText, monthDays, monthName } from "../lib/filter-text";
import { dependentFilters, filterKey, filterOptions, formatList, isIsoDate, parseList, valueKeys, valueLabels } from "../lib/filters";
import type { PanelFilterDef } from "../types";
import { CalendarIcon, CheckIcon, ChevronDownIcon, SearchIcon } from "./icons";

/** Filter values are stored up to this length. */
const MAX_VALUE = 500;
const MAX_LISTED = 200;
const SEARCH_FROM = 8;

export interface FilterData {
  columns: string[];
  rows: unknown[][];
  truncated?: boolean;
  busy?: boolean;
  error?: string;
}

interface PaneProps {
  filter: PanelFilterDef;
  /** Filters of the dashboard, for the ones that depend on each other. */
  filters: PanelFilterDef[];
  values: Record<string, string>;
  data: FilterData;
  /** What to apply when the pane closes; null while it is not valid or not changed. */
  stage: (next: string[] | null) => void;
  /** Applies at once and closes. */
  apply: (next: string[]) => void;
}

function Actions({ onClear, onApply, disabled }: { onClear: () => void; onApply: () => void; disabled?: boolean }) {
  return (
    <div className="pick-actions">
      <button type="button" className="btn subtle small" onClick={onClear}>Clear</button>
      <button type="button" className="btn primary small" disabled={disabled} onClick={onApply}>Apply</button>
    </div>
  );
}

function ListPane({ filter, filters, values, data, stage, apply }: PaneProps) {
  const many = filter.type === "multi_enum";
  const stored = values[filterKey(filter)] ?? "";
  const [opened] = useState(() => (many ? parseList(stored) : stored ? [stored] : []));
  const [picked, setPicked] = useState(opened);
  const [search, setSearch] = useState("");
  const [cursor, setCursor] = useState(-1);
  const list = useRef<HTMLDivElement | null>(null);

  const options = filterOptions(filter, filters, values, data.columns, data.rows);
  const labels = useMemo(() => valueLabels(filter, data.columns, data.rows), [filter, data.columns, data.rows]);
  // What is already chosen comes first, also when the query no longer returns it.
  const all = [...opened, ...options.filter((option) => !opened.includes(option))];
  const found = all.filter((option) => `${labels[option] ?? ""}\n${option}`.toLowerCase().includes(search.trim().toLowerCase()));
  const listed = found.slice(0, MAX_LISTED);
  const text = formatList(picked);
  const tooLong = text.length > MAX_VALUE;

  function pick(option: string) {
    if (!many) return apply([option]);
    const next = picked.includes(option) ? picked.filter((item) => item !== option) : [...picked, option];
    setPicked(next);
    const value = formatList(next);
    stage(value.length > MAX_VALUE ? null : [value]);
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next = Math.min(listed.length - 1, Math.max(0, cursor + (event.key === "ArrowDown" ? 1 : -1)));
      setCursor(next);
      list.current?.querySelectorAll("[role=option]")[next]?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      const option = listed[cursor] ?? (listed.length === 1 ? listed[0] : undefined);
      if (option !== undefined) pick(option);
    }
  }

  const empty = data.error ? `The options could not be loaded: ${data.error}`
    : data.busy ? "Loading options…"
      : search ? "Nothing found."
        : !data.columns.length ? "No options loaded yet."
          : `No options. The filter's query has no column named ${filter.column || filterKey(filter)}, or it is empty.`;

  return (
    <div className="pick-list" onKeyDown={onKeyDown}>
      {(all.length > SEARCH_FROM || filter.searchable) && (
        <label className="pick-search">
          <SearchIcon />
          <input data-autofocus type="text" aria-label={`Search ${filterLabel(filter)}`} placeholder={`Search ${all.length.toLocaleString()} options`} value={search} onChange={(event) => { setSearch(event.target.value); setCursor(-1); }} />
        </label>
      )}
      <div className="pick-options" role="listbox" aria-multiselectable={many} aria-label={filterLabel(filter)} ref={list}>
        {!many && !search && !filter.required && (
          <button type="button" className={`pick-option${stored ? "" : " on"}`} onClick={() => apply([""])}><i><CheckIcon /></i><span>All</span></button>
        )}
        {listed.map((option, index) => {
          const on = picked.includes(option);
          return (
            <button key={option} type="button" role="option" aria-selected={on} title={option} className={`pick-option${many ? " many" : ""}${on ? " on" : ""}${index === cursor ? " cursor" : ""}`} onClick={() => pick(option)}>
              <i><CheckIcon /></i><span>{labels[option] ?? option}</span>{labels[option] && labels[option] !== option && <small>{option}</small>}
            </button>
          );
        })}
        {!listed.length && <p className="pick-note">{empty}</p>}
        {found.length > listed.length && <p className="pick-note">{(found.length - listed.length).toLocaleString()} more. Search to narrow the list.</p>}
      </div>
      {data.truncated && !filter.options?.length && <p className="pick-note">Only the first {data.rows.length.toLocaleString()} rows were read. Use SELECT DISTINCT to list every option.</p>}
      {tooLong && <p className="pick-note warn">Too many selected to save. Choose fewer, or leave it on All.</p>}
      {many && <Actions onClear={() => apply([""])} onApply={() => apply([text])} disabled={tooLong} />}
    </div>
  );
}

function DatePane({ filter, values, stage, apply }: PaneProps) {
  const [fromKey, toKey] = valueKeys(filter);
  const preset = values[fromKey] === values[toKey] ? presetOf(values[fromKey]) : "";
  const [range, setRange] = useState<[string, string]>(() => {
    const dates = resolveDates({ _from: values[fromKey] ?? "", _to: values[toKey] ?? "" });
    return [dates._from, dates._to];
  });
  const [from, to] = range;
  const [month, setMonth] = useState(() => {
    const shown = [to, from].find(isIsoDate);
    const now = new Date();
    return shown ? { year: Number(shown.slice(0, 4)), month: Number(shown.slice(5, 7)) - 1 } : { year: now.getFullYear(), month: now.getMonth() };
  });
  const [today] = presetRange("today")!;
  const valid = range.every((date) => !date || isIsoDate(date));
  const ordered = (next: [string, string]): [string, string] => (next[0] && next[1] && next[0] > next[1] ? [next[1], next[0]] : next);

  function change(next: [string, string]) {
    setRange(next);
    stage(next.every((date) => !date || isIsoDate(date)) ? ordered(next) : null);
  }

  function chooseDay(day: string) {
    if (!from || to || !isIsoDate(from)) change([day, ""]);
    else change(ordered([from, day]));
  }

  const step = (by: number) => setMonth(({ year, month: current }) => {
    const next = new Date(year, current + by, 1);
    return { year: next.getFullYear(), month: next.getMonth() };
  });

  return (
    <div className="pick-dates">
      <div className="pick-presets" aria-label="Quick periods">
        {DATE_PRESETS.map((item) => (
          <button key={item} type="button" className={`pick-option${item === preset ? " on" : ""}`} title={presetRange(item)!.join(" – ")} onClick={() => apply([`@${item}`, `@${item}`])}><span>{presetLabel(item)}</span></button>
        ))}
      </div>
      <div className="pick-calendar">
        <div className="pick-range">
          {range.map((date, index) => (
            <input key={index} type="text" inputMode="numeric" placeholder={index ? "End date" : "Start date"} title="YYYY-MM-DD" aria-label={index ? "End date" : "Start date"} aria-invalid={!!date && !isIsoDate(date)} value={date}
              onChange={(event) => change(index ? [from, event.target.value.trim()] : [event.target.value.trim(), to])}
              onKeyDown={(event) => { if (event.key === "Enter" && valid) apply(ordered(range)); }} />
          ))}
        </div>
        <div className="pick-month">
          <button type="button" aria-label="Previous month" onClick={() => step(-1)}>‹</button>
          <strong>{monthName(month.year, month.month)}</strong>
          <button type="button" aria-label="Next month" onClick={() => step(1)}>›</button>
        </div>
        <div className="pick-days">
          {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((name) => <span key={name}>{name}</span>)}
          {monthDays(month.year, month.month).map((day, index) => day ? (
            <button key={day} type="button" aria-label={day} aria-pressed={day === from || day === to}
              className={[day === from || day === to ? "edge" : "", from && to && day > from && day < to ? "between" : "", day === today ? "today" : ""].join(" ")}
              onClick={() => chooseDay(day)}>{Number(day.slice(8))}</button>
          ) : <span key={`blank-${index}`} />)}
        </div>
        <Actions onClear={() => apply(["", ""])} onApply={() => apply(ordered(range))} disabled={!valid} />
      </div>
    </div>
  );
}

function NumberPane({ filter, values, stage, apply }: PaneProps) {
  const [range, setRange] = useState(() => valueKeys(filter).map((key) => values[key] ?? ""));
  const ordered = (next: string[]) => (next[0] && next[1] && Number(next[0]) > Number(next[1]) ? [next[1], next[0]] : next);
  return (
    <div className="pick-form">
      <div className="pick-range">
        {["Minimum", "Maximum"].map((name, index) => (
          <input key={name} data-autofocus={index ? undefined : true} type="number" step="any" placeholder={name} aria-label={name} value={range[index]}
            onChange={(event) => { const next = range.map((item, i) => (i === index ? event.target.value : item)); setRange(next); stage(ordered(next)); }}
            onKeyDown={(event) => { if (event.key === "Enter") apply(ordered(range)); }} />
        ))}
      </div>
      <Actions onClear={() => apply(["", ""])} onApply={() => apply(ordered(range))} />
    </div>
  );
}

function TextPane({ filter, values, stage, apply }: PaneProps) {
  const [text, setText] = useState(values[filterKey(filter)] ?? "");
  return (
    <div className="pick-form">
      <input data-autofocus type="text" maxLength={MAX_VALUE} placeholder="Contains…" aria-label={`${filterLabel(filter)} contains`} value={text}
        onChange={(event) => { setText(event.target.value); stage([event.target.value]); }}
        onKeyDown={(event) => { if (event.key === "Enter") apply([text]); }} />
      <Actions onClear={() => apply([""])} onApply={() => apply([text])} />
    </div>
  );
}

const PANES: Record<PanelFilterDef["type"], (props: PaneProps) => ReactNode> = {
  enum: ListPane, multi_enum: ListPane, date_range: DatePane, number_range: NumberPane, text_contains: TextPane,
};

/**
 * One filter as a button that shows its value and opens the choices. Clicking
 * beside the open pane keeps what was chosen; Escape drops it.
 */
export default function FilterPicker({ filter, filters, values, data, onChange, onSelect, field, emptyText = filter.required ? "Choose…" : "All" }: {
  filter: PanelFilterDef;
  filters: PanelFilterDef[];
  values: Record<string, string>;
  data: FilterData;
  onChange: (values: Record<string, string>) => void;
  /** Selects the filter instead of opening it, while the dashboard is edited. */
  onSelect?: () => void;
  /** Looks like a form field instead of a chip. */
  field?: string;
  emptyText?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const pane = useRef<HTMLDivElement | null>(null);
  const staged = useRef<string[] | null>(null);
  const label = field ?? filterLabel(filter);
  const labels = useMemo(() => valueLabels(filter, data.columns, data.rows), [filter, data.columns, data.rows]);
  const text = filterText(filter, values, false, labels);
  const Pane = PANES[filter.type];

  function commit(next: string[]) {
    const keys = valueKeys(filter);
    if (keys.every((key, index) => (values[key] ?? "") === (next[index] ?? ""))) return;
    const patch = Object.fromEntries(keys.map((key, index) => [key, next[index] ?? ""]));
    // A narrower parent can make the dependent selections impossible, so start them over.
    for (const child of dependentFilters(filters, filterKey(filter))) {
      for (const key of valueKeys(child)) if (values[key]) patch[key] = "";
    }
    onChange(patch);
  }

  function close(keep: boolean) {
    if (keep && staged.current) commit(staged.current);
    staged.current = null;
    setOpen(false);
  }

  const latest = useRef(close);
  useLayoutEffect(() => { latest.current = close; });

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const [button, box] = [trigger.current?.getBoundingClientRect(), pane.current];
      if (!button || !box) return;
      const below = window.innerHeight - button.bottom - 12;
      const above = button.top - 12;
      const up = below < Math.min(box.scrollHeight, 260) && above > below;
      box.style.maxHeight = `${Math.max(160, up ? above : below)}px`;
      box.style.minWidth = `${Math.max(field === undefined ? 200 : 0, button.width)}px`;
      box.style.left = `${Math.max(8, Math.min(button.left, window.innerWidth - box.offsetWidth - 8))}px`;
      box.style.top = up ? "" : `${button.bottom + 4}px`;
      box.style.bottom = up ? `${window.innerHeight - button.top + 4}px` : "";
    };
    place();
    pane.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const observer = new ResizeObserver(place);
    observer.observe(pane.current!);
    window.addEventListener("resize", place);
    document.addEventListener("scroll", place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      document.removeEventListener("scroll", place, true);
    };
  }, [open, field]);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (event.target instanceof Node && !pane.current?.contains(event.target) && !trigger.current?.contains(event.target)) latest.current(true);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      latest.current(false);
      trigger.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span className={`${field === undefined ? "filter-chip" : "filter-field"}${text ? " on" : filter.required ? " needed" : ""}${open ? " open" : ""}${data.error ? " failed" : ""}`}>
      <button
        ref={trigger}
        type="button"
        className="filter-main"
        aria-haspopup={onSelect ? undefined : "dialog"}
        aria-expanded={onSelect ? undefined : open}
        aria-label={`${label}: ${text || emptyText}`}
        title={data.error || filterText(filter, values, true, labels) || undefined}
        onClick={() => { if (onSelect) onSelect(); else if (open) close(true); else setOpen(true); }}
      >
        {field === undefined && filter.type === "date_range" && <CalendarIcon />}
        {field === undefined && <span className="filter-name">{label}</span>}
        <span className="filter-value">{text || emptyText}</span>
        {!(text && !onSelect && !filter.required) && <ChevronDownIcon />}
      </button>
      {text && !onSelect && !filter.required && <button type="button" className="filter-clear" aria-label={`Clear ${label}`} title="Clear" onClick={() => { staged.current = null; setOpen(false); commit(["", ""]); }}>×</button>}
      {open && createPortal(
        <div ref={pane} className="pick" role="dialog" aria-label={label}>
          <Pane filter={filter} filters={filters} values={values} data={data} stage={(next) => { staged.current = next; }} apply={(next) => { commit(next); staged.current = null; setOpen(false); trigger.current?.focus(); }} />
        </div>,
        document.body
      )}
    </span>
  );
}
