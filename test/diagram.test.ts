import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createPanel } from "../src/dashboard";
import { DARK_COLORS, LIGHT_COLORS } from "../src/lib/chart-colors";
import { DIAGRAM_EXAMPLES, drawDiagram, fillDiagram } from "../src/lib/diagram";
import { isPlainText, needsQuery } from "../src/lib/filter-text";
import { panelRun } from "../src/lib/panel-status";
import type { QueryResult } from "../src/types";

const result = (names: string[], ...rows: unknown[][]) => ({ columns: names.map((name) => ({ name })), rows }) as QueryResult;
const draw = async (text: string) => (await drawDiagram(text, LIGHT_COLORS, "#262d3d")).svg;
/** The texts in a drawing, without markup. */
const words = (svg: string) => svg.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ");

test("a diagram needs a query only when it has ${column}", () => {
  const plain = createPanel("mermaid");
  const live = createPanel("mermaid", { config: { diagram: 'flowchart LR\n a["${name}"]' } });
  const shapes = createPanel("mermaid", { config: { diagram: "flowchart LR\n a{x} --> b{{y}}" } });
  expect([plain, live, shapes].map(needsQuery)).toEqual([false, true, false]);
  expect(isPlainText(plain)).toBe(true);
  expect(isPlainText(live)).toBe(false);
});

test("lines are written per row, equal ones once", () => {
  const rows = result(["id", "name", "manager"], [1, "Ani", null], [2, "Budi", 1], [2, "Budi", 1]);
  expect(fillDiagram('flowchart TD\n  e${ID}["${name}"]\n  e${manager} --> e${id}\n  done', rows))
    .toBe('flowchart TD\n  e1["Ani"]\n  e2["Budi"]\n  e1 --> e2\n  done');
});

test("indented lines repeat within their group", () => {
  const rows = result(["div", "team"], ["Sales", "Admin"], ["Sales", "Shop"], ["IT", "Admin"]);
  expect(fillDiagram("mindmap\n  root\n    ${div}\n      ${team}", rows).split("\n").slice(2).map((line) => line.trim()))
    .toEqual(["Sales", "Admin", "Shop", "IT", "Admin"]);
});

test("ids are safe and differ for different values", () => {
  const ids = ["end", "a b", "a-b", "a_b", "Ümlaut"].map((value) => fillDiagram("${v:id}", result(["v"], [value])));
  expect(new Set(ids).size).toBe(5);
  for (const id of ids) expect(id).toMatch(/^id_[A-Za-z0-9_]+$/);
});

test("an empty value is a dash in text and leaves out an arrow", () => {
  expect(fillDiagram('a["${v}"]\na --> ${v}', result(["v"], [null]))).toBe('a["–"]');
});

test("an unknown column names the ones there are", () => {
  expect(() => fillDiagram("${nama}", result(["name", "n"], ["x", 1]))).toThrow("The query has no column nama. It has: name, n.");
});

test("values cannot change the drawing", async () => {
  const nasty = 'x"]; click a href "https://evil.example"\nstyle a fill:#f00; %%{init: {}}%% <script>alert(1)</script> `b` (c): d';
  for (const text of [
    'flowchart LR\n a["${v}"] -->|"${v}"| ${v:id}["${v}"]', "sequenceDiagram\n a->>b: ${v}", "gantt\n dateFormat YYYY-MM-DD\n section ${v}\n  ${v} :2026-01-01, 2026-01-09",
    "stateDiagram-v2\n s: ${v}", 'mindmap\n  root\n    a["${v}"]', 'pie\n "${v}" : 3', "timeline\n 2026 : ${v}", 'erDiagram\n a ||--o{ b : "${v}"',
  ]) {
    const svg = await draw(fillDiagram(text, result(["v"], [nasty])));
    expect(svg).not.toMatch(/<script|<a[\s>]|foreignObject/);
    expect(words(svg).replace(/ /g, "")).toContain("evil.example");
  }
});

test("times and midnight dates stay readable for a gantt", () => {
  const rows = result(["a", "b"], ["2026-01-05T00:00:00.000Z", "2026-01-05 08:30:00"]);
  expect(fillDiagram(":${a}, ${b}", rows)).toBe(":2026-01-05, 2026-01-05 08:30:00");
});

/** Reads `SELECT 'a' AS x, 1 AS y UNION ALL SELECT 'b', 2`, as the examples write it. */
function rowsOf(sql: string): QueryResult {
  const parts = sql.split(" UNION ALL ").map((part) => part.replace(/^SELECT /, "").split(", "));
  return result(parts[0].map((cell) => cell.split(" AS ")[1]), ...parts.map((cells) => cells.map((cell) => cell.split(" AS ")[0].replace(/^'|'$/g, ""))));
}

for (const example of DIAGRAM_EXAMPLES) {
  test(`the example ${example.label} draws in light and dark`, async () => {
    const text = fillDiagram(example.diagram, example.sql ? rowsOf(example.sql) : undefined);
    const [light, dark] = [await drawDiagram(text, LIGHT_COLORS, "#262d3d"), await drawDiagram(text, DARK_COLORS, "#eeeeee")];
    expect(light.svg.match(/^<svg\b[^>]*>/)![0]).toContain(` width="${light.width}" height="${light.height}"`);
    expect(light.svg.match(/^<svg\b[^>]*>/)![0].match(/ width=/g)).toHaveLength(1);
    expect(light.svg).not.toBe(dark.svg);
    // Older WebKit does not know these ways to derive a color.
    expect(light.svg).not.toMatch(/\(from |color-mix/);
  });
}

test("every example in the skill for AI tools draws", async () => {
  const skill = readFileSync(new URL("../engine/src/skills/mermaid.md", import.meta.url), "utf8");
  const blocks = [...skill.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((match) => match[1]);
  expect(blocks.length).toBe(5);
  for (const block of blocks) {
    const names = [...new Set([...block.matchAll(/\$\{(\w+)(?::id)?\}/g)].map((match) => match[1]))];
    const row = (n: number) => names.map((name) => name.endsWith("_date") ? `2026-0${n}-0${name.startsWith("end") ? 9 : 1}` : name === "manager_id" ? n - 1 || null : name === "id" ? n : `${name} ${n}`);
    expect(await draw(fillDiagram(block, result(names, row(1), row(2))))).toContain("<svg");
  }
});

test("a mistake names its line; a missing type is explained", async () => {
  expect(draw("flowchart LR\n A --> B\n C[[ --> D")).rejects.toThrow("line 3");
  expect(draw("halo dunia")).rejects.toThrow("The first line must name the kind of diagram");
  expect(draw("  ")).rejects.toThrow("The diagram is empty.");
});

test("the report of a diagram holds its text, so that a change is noticed", () => {
  const panel = createPanel("mermaid", { config: { diagram: "pie" } });
  expect(panelRun("d", panel, null)).toMatchObject({ diagram: "pie" });
  expect(panelRun("d", panel, "Error at line 1")).toMatchObject({ diagram: "pie", error: "Error at line 1" });
  expect(panelRun("d", createPanel("bar"), "x")).not.toHaveProperty("diagram");
});
