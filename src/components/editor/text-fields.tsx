import { useLayoutEffect, useRef } from "react";
import { formatText } from "../../lib/rich-text";
import type { FormatKind } from "../../lib/rich-text";
import type { PanelConfig } from "../../types";
import { ColorField, Field, Segmented } from "./controls";

const STYLES = [{ value: "section", label: "Section title" }, { value: "note", label: "Note" }, { value: "callout", label: "Callout" }] as const;
const TONES = [{ value: "info", label: "Info" }, { value: "good", label: "Good" }, { value: "warning", label: "Warning" }, { value: "critical", label: "Critical" }] as const;
const SIZES = [{ value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }] as const;
const LEVELS = ["p", "h1", "h2", "h3", "h4", "h5", "h6"] as const;
const ALIGNMENTS = [{ value: "left", label: "Left" }, { value: "center", label: "Center" }, { value: "right", label: "Right" }] as const;
const VALIGNMENTS = [{ value: "top", label: "Top" }, { value: "center", label: "Center" }, { value: "bottom", label: "Bottom" }] as const;
const TOOLS: Array<{ kind: FormatKind; label: string; title: string }> = [
  { kind: "bold", label: "B", title: "Bold (Ctrl+B)" }, { kind: "italic", label: "I", title: "Italic (Ctrl+I)" },
  { kind: "heading", label: "Heading", title: "Heading" }, { kind: "list", label: "• List", title: "Bulleted list" }, { kind: "link", label: "Link", title: "Link" },
];

function ContentField({ value, rich, onChange }: { value: string; rich: boolean; onChange: (value: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const select = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    if (!select.current || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(...select.current);
    select.current = null;
  }, [value]);
  const apply = (kind: FormatKind) => {
    if (!area.current) return;
    const next = formatText(value, area.current.selectionStart, area.current.selectionEnd, kind);
    select.current = [next.start, next.end];
    onChange(next.text);
  };
  return (
    <Field label="Content">
      {rich && (
        <div className="text-tools" role="toolbar" aria-label="Text formatting">
          {TOOLS.map((tool) => (
            <button key={tool.kind} type="button" className={`ed-option ${tool.kind}`} title={tool.title} aria-label={tool.title} onMouseDown={(event) => event.preventDefault()} onClick={() => apply(tool.kind)}>{tool.label}</button>
          ))}
        </div>
      )}
      <textarea
        ref={area}
        className="text-content"
        aria-label="Content"
        rows={rich ? 7 : 4}
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          const kind = ({ b: "bold", i: "italic" } as const)[event.key.toLowerCase() as "b" | "i"];
          if (!rich || !kind || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
          event.preventDefault();
          apply(kind);
        }}
      />
    </Field>
  );
}

export function TextFields({ config, onChange }: { config: PanelConfig; onChange: (patch: Partial<PanelConfig>) => void }) {
  const style = config.textStyle;
  return (
    <>
      <Field label="Style">
        <Segmented value={style ?? ("" as "note")} onChange={(textStyle) => onChange({ textStyle })} options={STYLES} />
        {!style && <small className="text-hint">This text has one look for everything. Choose a style to use bold, lists and links.</small>}
      </Field>
      {style === "callout" && <Field label="Meaning"><Segmented value={config.tone ?? "info"} onChange={(tone) => onChange({ tone })} options={TONES} /></Field>}
      <ContentField value={config.content ?? ""} rich={!!style} onChange={(content) => onChange({ content })} />
      <small className="text-hint">{"Write {column} to show a value from the first row of a query. The query field appears below once the text has one."}</small>
      {style === "section" && <small className="text-hint">The first line is the title. Lines below it become the description.</small>}
      {style
        ? <Field label="Size"><Segmented value={config.textSize ?? "medium"} onChange={(textSize) => onChange({ textSize })} options={SIZES} /></Field>
        : <Field label="Heading level"><Segmented value={config.level ?? "p"} onChange={(level) => onChange({ level })} options={LEVELS.map((level) => ({ value: level, label: level === "p" ? "T" : level.toUpperCase() }))} columns={7} /></Field>}
      <Field label="Text color"><ColorField value={config.color ?? ""} onChange={(color) => onChange({ color })} /></Field>
      <Field label="Alignment"><Segmented value={config.align ?? "left"} onChange={(align) => onChange({ align })} options={ALIGNMENTS} /></Field>
      <Field label="Vertical alignment"><Segmented value={config.valign ?? "top"} onChange={(valign) => onChange({ valign })} options={VALIGNMENTS} /></Field>
    </>
  );
}
