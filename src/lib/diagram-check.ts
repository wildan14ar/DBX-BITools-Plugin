import { LIGHT_COLORS } from "./chart-colors";
import { drawDiagram, fillDiagram } from "./diagram";
import { DIAGRAM_PLACEHOLDER } from "./diagram-default";

/** What a value outside quotes can be; the query has not run yet, so nobody knows which. */
const SAMPLES = ["Sample", 3, "2026-01-05", "5d"];
/** Every mix of samples is tried up to this many columns. */
const MAX_BARE = 3;

/** Columns that stand outside quotes and are no id: only for these the kind of value matters. */
function bareColumns(diagram: string): string[] {
  const bare = new Set<string>();
  for (const line of diagram.split("\n")) {
    for (const match of line.matchAll(DIAGRAM_PLACEHOLDER)) {
      const quoted = (line.slice(0, match.index).match(/"/g)?.length ?? 0) % 2 === 1;
      if (!quoted && !/:id\s*$/i.test(match[1])) bare.add(match[1].trim().toLowerCase());
    }
  }
  return [...bare];
}

/**
 * Draws the diagram the way a panel does, with one made-up row for its
 * placeholders. Returns the mistake, or an empty text when it can be drawn.
 */
export async function diagramProblem(diagram: string): Promise<string> {
  const names = [...new Set([...diagram.matchAll(DIAGRAM_PLACEHOLDER)].map((match) => match[1].trim().replace(/\s*:id$/i, "").toLowerCase()))];
  const bare = bareColumns(diagram);
  const mixes = bare.length > MAX_BARE
    ? SAMPLES.map((sample) => bare.map(() => sample))
    : bare.reduce<unknown[][]>((all) => all.flatMap((mix) => SAMPLES.map((sample) => [...mix, sample])), [[]]);
  let problem = "";
  for (const mix of mixes) {
    // The names differ, so that no two boxes of a sample are the same.
    const row = names.map((name, index) => {
      const sample = bare.includes(name) ? mix[bare.indexOf(name)] : "Sample";
      return sample === "Sample" ? `Sample${index + 1}` : sample;
    });
    try {
      await drawDiagram(fillDiagram(diagram, { columns: names.map((name) => ({ name })), rows: [row] }), LIGHT_COLORS, "#262d3d");
      return "";
    } catch (error) {
      problem ||= (error as Error).message;
    }
  }
  // With many loose values the right mix may not have been tried; the panel status tells after saving.
  return bare.length > MAX_BARE ? "" : problem;
}
