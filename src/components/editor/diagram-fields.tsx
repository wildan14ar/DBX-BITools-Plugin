import { useRef } from "react";
import { DIAGRAM_EXAMPLES } from "../../lib/diagram";
import { fillsDiagram } from "../../lib/diagram-default";
import type { Panel, PanelConfig } from "../../types";
import { Field, Toggle } from "./controls";

export function DiagramFields({ panel, columns, onPatch }: { panel: Panel; columns: string[]; onPatch: (patch: Partial<Panel>) => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  const { config } = panel;
  const text = config.diagram ?? "";
  const patch = (next: Partial<PanelConfig>) => onPatch({ config: { ...config, ...next } });

  function insert(column: string) {
    const [start, end] = [area.current?.selectionStart ?? text.length, area.current?.selectionEnd ?? text.length];
    patch({ diagram: `${text.slice(0, start)}\${${column}}${text.slice(end)}` });
  }

  return (
    <>
      <Field label="Diagram (Mermaid)">
        <textarea ref={area} className="diagram-text" aria-label="Diagram" rows={10} spellCheck={false} value={text} onChange={(event) => patch({ diagram: event.currentTarget.value })} />
      </Field>
      <Field label="Start from an example">
        <select
          value=""
          onChange={(event) => {
            const example = DIAGRAM_EXAMPLES[Number(event.currentTarget.value)];
            onPatch({ config: { ...config, diagram: example.diagram }, ...(example.sql ? { sql: example.sql } : {}) });
          }}
        >
          <option value="" disabled>Replaces the diagram above</option>
          {DIAGRAM_EXAMPLES.map((example, index) => <option key={example.label} value={index}>{example.label}</option>)}
        </select>
      </Field>
      {fillsDiagram(text) ? (
        <>
          <p className="bi-hint">Lines with <code>{"${column}"}</code> are written once for every row. Put text in quotes, as in <code>{'["${name}"]'}</code>, and use <code>{"${name:id}"}</code> where a box needs an id. Indent a line to repeat it within the group above it.</p>
          {columns.length > 0 && (
            <div className="diagram-columns" role="group" aria-label="Insert a column">
              {columns.map((column) => <button key={column} type="button" className="btn subtle small" title={`Insert \${${column}}`} onMouseDown={(event) => event.preventDefault()} onClick={() => insert(column)}>{column}</button>)}
            </div>
          )}
        </>
      ) : <p className="bi-hint">Write <code>{"${column}"}</code> to draw the rows of a query. The query field appears below once the diagram has one.</p>}
      <div className="ed-style-row">
        <Toggle label="Zoom and move" value={config.roam ?? true} onChange={(roam) => patch({ roam })} />
      </div>
    </>
  );
}
