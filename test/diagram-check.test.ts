import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { BUNDLE, stamp } from "../scripts/build-diagram-check";
import { diagramProblem } from "../src/lib/diagram-check";
import { DIAGRAM_EXAMPLES } from "../src/lib/diagram";

test("the checker in the engine is up to date (bun run build:checker)", () => {
  expect(readFileSync(BUNDLE, "utf8").split("\n", 1)[0]).toBe(stamp());
});

test("every example and every diagram of the skill passes", async () => {
  const skill = readFileSync(new URL("../engine/src/skills/mermaid.md", import.meta.url), "utf8");
  const blocks = [...skill.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((match) => match[1]);
  for (const diagram of [...DIAGRAM_EXAMPLES.map((example) => example.diagram), ...blocks]) expect([diagram, await diagramProblem(diagram)]).toEqual([diagram, ""]);
});

test("values that must be numbers, dates or durations are not taken for a mistake", async () => {
  for (const diagram of [
    'pie\n  "${label}" : ${n}', "gantt\n  dateFormat YYYY-MM-DD\n  section S\n    ${task} :${start}, ${length}",
    "xychart-beta\n  x-axis [a, b]\n  bar [${a}, ${b}]", "journey\n  section S\n    ${step}: ${score}: ${who}", "sankey-beta\n${a},${b},${n}",
    'flowchart TD\n  e${id}["${name}"]\n  e${manager} --> e${id}', "timeline\n  ${year} : ${event}",
  ]) expect([diagram, await diagramProblem(diagram)]).toEqual([diagram, ""]);
});

test("a mistake is found with its line, also beside placeholders", async () => {
  expect(await diagramProblem('flowchart LR\n  a["${name}"] --> b\n  C[[ --> D')).toContain("line 3");
  expect(await diagramProblem('flowchart LR\n  a["${name}] --> b')).toContain("line 2");
  expect(await diagramProblem("Order -> Ship")).toContain("The first line must name");
  expect(await diagramProblem("")).toContain("empty");
});
