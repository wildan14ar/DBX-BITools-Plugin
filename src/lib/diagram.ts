import { DEFAULT_DIAGRAM, DIAGRAM_PLACEHOLDER, fillsDiagram } from "./diagram-default";
import type { ChartColors } from "./chart-colors";
import { resultColumns } from "./result-columns";
import type { QueryResult } from "../types";

const MAX_LENGTH = 300_000;

const code = (character: string) => `#${character.charCodeAt(0)};`;

/** Writes a value so that Mermaid can only read it as text, never as part of the drawing instructions. */
function asText(value: unknown, quoted: boolean): string {
  const text = String(value).replace(/^(\d{4}-\d\d-\d\d)T00:00:00(\.0+)?Z?$/, "$1").replace(/\s+/g, " ").trim();
  if (/^\d{4}-\d\d-\d\d[\d:.TZ +-]*$/.test(text)) return text;
  return text.replace(quoted ? /[#";`%]/g : /[#";`%:()[\]{}<>|]/g, code);
}

/** A name that every diagram accepts as an id; different values never get the same one. */
const asId = (value: unknown) => `id_${String(value).replace(/[^A-Za-z0-9]/g, (character) => `_${character.charCodeAt(0).toString(36)}_`)}`;

const indent = (line: string) => line.length - line.trimStart().length;

/**
 * Fills `${column}` placeholders. Lines with placeholders that follow each other
 * are a block, written once per row. A line that would come out the same again is
 * left out, unless a less indented line above it has changed; that makes groups.
 * Outside quotes an empty value leaves the line out: an arrow needs both its ends.
 */
export function fillDiagram(template: string, result: QueryResult | undefined): string {
  if (!fillsDiagram(template)) return template;
  const columns = resultColumns(result).map((name) => name.toLowerCase());
  const find = (name: string) => {
    const wanted = name.trim().toLowerCase();
    const index = columns.indexOf(wanted);
    if (index >= 0) return { index, id: false };
    const own = wanted.endsWith(":id") ? columns.indexOf(wanted.slice(0, -3).trim()) : -1;
    if (own >= 0) return { index: own, id: true };
    throw new Error(`The query has no column ${name.trim().replace(/:id$/i, "")}. It has: ${resultColumns(result).join(", ") || "none"}.`);
  };
  const write = (line: string, row: unknown[]): string | null => {
    let complete = true;
    const text = line.replace(DIAGRAM_PLACEHOLDER, (_match, name: string, at: number) => {
      const { index, id } = find(name);
      const value = row[index];
      const quoted = (line.slice(0, at).match(/"/g)?.length ?? 0) % 2 === 1;
      if (value === null || value === undefined || String(value).trim() === "") {
        if (!quoted) complete = false;
        return "–";
      }
      return id ? asId(value) : asText(value, quoted);
    });
    return complete ? text : null;
  };

  const lines = template.split(/\r?\n/);
  const filled: string[] = [];
  let length = 0;
  for (let start = 0; start < lines.length;) {
    if (!fillsDiagram(lines[start])) { filled.push(lines[start++]); continue; }
    let end = start;
    while (end < lines.length && fillsDiagram(lines[end])) end += 1;
    const block = lines.slice(start, end);
    const written = block.map(() => new Set<string>());
    for (const row of result?.rows ?? []) {
      block.forEach((line, index) => {
        const text = write(line, row);
        if (text === null || written[index].has(text)) return;
        written[index].add(text);
        block.forEach((below, other) => { if (other > index && indent(below) > indent(line)) written[other].clear(); });
        filled.push(text);
        length += text.length;
      });
      if (length > MAX_LENGTH) throw new Error("This diagram is too large to read. Group the data in SQL or select fewer rows.");
    }
    start = end;
  }
  return filled.join("\n");
}

export interface DrawnDiagram { svg: string; width: number; height: number }

/** The DBX look for Mermaid's own color names. */
function themeOf(colors: ChartColors, text: string) {
  const soft = (hex: string, share: number) => {
    const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16);
    const base = colors.dark ? 0x21 : 0xff;
    return `#${[1, 3, 5].map((at) => Math.round(base + (channel(at) - base) * share).toString(16).padStart(2, "0")).join("")}`;
  };
  const [first, second, third] = colors.series;
  const share = colors.dark ? 0.3 : 0.14;
  const cards = Object.fromEntries(Array.from({ length: 12 }, (_, index) => {
    const color = colors.series[index % colors.series.length];
    return [[`pie${index + 1}`, color], [`cScale${index}`, soft(color, share * 1.6)], [`cScaleLabel${index}`, text], [`cScalePeer${index}`, color]];
  }).flat());
  return {
    darkMode: colors.dark, background: colors.surface, fontFamily: "Arial, Helvetica, sans-serif", fontSize: "14px",
    primaryColor: soft(first, share), primaryBorderColor: first, primaryTextColor: text,
    secondaryColor: soft(second, share), secondaryBorderColor: second, secondaryTextColor: text,
    tertiaryColor: soft(third, share / 2), tertiaryBorderColor: colors.muted, tertiaryTextColor: text,
    lineColor: colors.muted, textColor: text, titleColor: text, edgeLabelBackground: colors.surface,
    // Left out, Mermaid derives these in the browser with CSS that older versions of WebKit do not know.
    mainBkg: soft(first, share), nodeBorder: first, nodeTextColor: text, arrowheadColor: colors.muted,
    flowchartEdgeLabelColor: text, erEdgeLabelColor: text, stateEdgeLabelColor: text,
    rowOdd: colors.dark ? "#2a2a2c" : "#ffffff", rowEven: soft(first, share / 3), erRowOddTextColor: text, erRowEvenTextColor: text,
    sectionBkgColor: soft(first, share / 2), kanbanColumn1: soft(first, share / 2), kanbanColumn2: soft(second, share / 2), kanbanColumnLabel1: text, kanbanColumnLabel2: text,
    noteBkgColor: soft(colors.series[3], share), noteBorderColor: colors.series[3], noteTextColor: text,
    pieTitleTextColor: text, pieLegendTextColor: text, pieSectionTextColor: "#1b1f27", pieStrokeColor: colors.surface, pieOuterStrokeColor: colors.surface, pieOpacity: "1",
    ...cards,
  };
}

/** Loads Mermaid when the first diagram is drawn; the other charts do not need it. */
export async function drawDiagram(text: string, colors: ChartColors, textColor: string): Promise<DrawnDiagram> {
  if (!text.trim()) throw new Error("The diagram is empty.");
  const { default: mermaid } = await import("mermaid");
  mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
  try {
    const { svg, width, height } = await mermaid.render("diagram", text, { config: { theme: "base", themeVariables: themeOf(colors, textColor) } });
    // On its own an SVG needs a size in pixels; Mermaid writes 100%.
    const sized = svg.replace(/^<svg\b[^>]*>/, (tag) => `${tag.slice(0, -1).replace(/\s(width|height)="[^"]*"/g, "")} width="${width}" height="${height}">`);
    return { svg: sized, width, height };
  } catch (error) {
    throw new Error(readable(error), { cause: error });
  }
}

function readable(error: unknown): string {
  const { code: kind, message } = error as { code?: string; message?: string };
  if (kind === "UNSUPPORTED_DIAGRAM") return "The first line must name the kind of diagram, such as flowchart LR, sequenceDiagram, erDiagram or gantt.";
  return message || "Mermaid could not draw this diagram.";
}

/** To start from. The ones with a query show how rows become a diagram. */
export const DIAGRAM_EXAMPLES: Array<{ label: string; diagram: string; sql?: string }> = [
  { label: "Flowchart", diagram: DEFAULT_DIAGRAM },
  {
    label: "Flow from data",
    diagram: 'flowchart LR\n  ${source:id}["${source}"] -->|"${orders}"| ${target:id}["${target}"]',
    sql: "SELECT 'Cart' AS source, 'Paid' AS target, 420 AS orders UNION ALL SELECT 'Paid', 'Shipped', 395 UNION ALL SELECT 'Paid', 'Refunded', 25",
  },
  { label: "Sequence", diagram: "sequenceDiagram\n  participant U as User\n  participant A as App\n  participant D as Database\n  U->>A: Open the dashboard\n  A->>D: Read-only query\n  D-->>A: Rows\n  A-->>U: Charts" },
  { label: "Tables (ER)", diagram: 'erDiagram\n  CUSTOMER ||--o{ ORDER : "places"\n  ORDER ||--|{ ORDER_LINE : "has"\n  CUSTOMER {\n    int id PK\n    string name\n  }\n  ORDER {\n    int id PK\n    int customer_id FK\n    date ordered_at\n  }' },
  {
    label: "Timeline from data",
    diagram: "gantt\n  dateFormat YYYY-MM-DD\n  section ${team}\n    ${task} :${start_date}, ${end_date}",
    sql: "SELECT 'Design' AS team, 'Sketch' AS task, '2026-01-05' AS start_date, '2026-01-12' AS end_date UNION ALL SELECT 'Design', 'Review', '2026-01-12', '2026-01-16' UNION ALL SELECT 'Build', 'App', '2026-01-14', '2026-02-02'",
  },
  {
    label: "Mind map from data",
    diagram: 'mindmap\n  root("Company")\n    ${division:id}["${division}"]\n      ${team:id}["${team}"]',
    sql: "SELECT 'Sales' AS division, 'Online' AS team UNION ALL SELECT 'Sales', 'Stores' UNION ALL SELECT 'Operations', 'Warehouse'",
  },
  { label: "States", diagram: "stateDiagram-v2\n  [*] --> Draft\n  Draft --> Submitted : submit\n  Submitted --> Approved : approve\n  Submitted --> Draft : reject\n  Approved --> [*]" },
];
