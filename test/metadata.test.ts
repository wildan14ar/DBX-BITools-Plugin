import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("store metadata and manifest are valid JSON", () => {
  expect(JSON.parse(read(".dbx-store.json")).name).toBe("BITools");
  expect(JSON.parse(read("manifest.json")).id).toBe("io.github.wildan14ar.bitools");
});

test("manifest, Cargo and lockfile share one version", () => {
  const { version } = JSON.parse(read("manifest.json"));
  expect(read("engine/Cargo.toml")).toContain(`version = "${version}"`);
  expect(read("engine/Cargo.lock")).toContain(`name = "bitools-engine"\nversion = "${version}"`);
});

test("the manifest declares exactly the tools the sidecar serves", () => {
  const manifest = JSON.parse(read("manifest.json"));
  const declared = manifest.contributions.flatMap((item: { tools?: object }) => Object.keys(item.tools ?? {}));
  const served = [...read("engine/src/tools/mod.rs").matchAll(/(?:read|write)\("(bitools_\w+)"/g)].map((match) => match[1]);
  expect(served.sort()).toEqual(declared.sort());
});
