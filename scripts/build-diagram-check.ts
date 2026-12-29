/**
 * Bundles the diagram checker, with Mermaid in it, for the engine: it checks
 * diagrams of AI tools before they are saved. Run it after changing a diagram
 * file in src/lib or the version of Mermaid; a test tells when that was forgotten.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const SOURCES = ["diagram", "diagram-default", "diagram-check", "diagram-check-entry", "result-columns", "chart-colors"];
export const BUNDLE = `${root}engine/src/generated/diagram-check.js`;

/** Changes when the bundle no longer matches what it was made from. */
export function stamp(): string {
  const hash = createHash("sha256").update(JSON.parse(readFileSync(`${root}node_modules/mermaid/package.json`, "utf8")).version);
  for (const name of SOURCES) hash.update(readFileSync(`${root}src/lib/${name}.ts`, "utf8"));
  return `// ${hash.digest("hex")}`;
}

if (import.meta.main) {
  const built = await Bun.build({ entrypoints: [`${root}src/lib/diagram-check-entry.ts`], format: "iife", minify: true, target: "browser" });
  if (!built.success) throw new AggregateError(built.logs, "The diagram checker could not be built.");
  writeFileSync(BUNDLE, `${stamp()}\n${await built.outputs[0].text()}`);
}
