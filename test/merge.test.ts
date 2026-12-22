import { expect, test } from "bun:test";
import { mergeStates, stableKey } from "../src/lib/merge";

const base = {
  refresh: 30000,
  filters: { d1: { status: "paid" } } as Record<string, Record<string, string>>,
  dashboards: [
    { id: "d1", title: "One", panels: [{ id: "p1", sql: "a", w: 6 }, { id: "p2", sql: "b", w: 6 }] },
    { id: "d2", title: "Two", panels: [] as Array<{ id: string; sql: string; w: number }> },
  ],
};
const copy = () => structuredClone(base);

test("stableKey ignores key order and undefined values", () => {
  expect(stableKey({ b: 1, a: { d: 1, c: 2 }, e: undefined })).toBe(stableKey({ a: { c: 2, d: 1 }, b: 1 }));
});

test("keeps edits from both sides, down to panel fields", () => {
  const local = copy();
  local.dashboards[0].panels[0].sql = "local";
  local.filters.d1.status = "unpaid";
  const remote = copy();
  remote.dashboards[0].panels[0].w = 12;
  remote.dashboards[0].panels.push({ id: "p3", sql: "mcp", w: 4 });
  remote.refresh = 5000;
  const merged = mergeStates(base, local, remote);
  expect(merged.dashboards[0].panels.map((panel) => panel.id)).toEqual(["p1", "p2", "p3"]);
  expect(merged.dashboards[0].panels[0]).toEqual({ id: "p1", sql: "local", w: 12 });
  expect(merged.filters.d1.status).toBe("unpaid");
  expect(merged.refresh).toBe(5000);
});

test("respects deletions on either side but keeps an item the other side edited", () => {
  const local = copy();
  local.dashboards[0].panels.splice(1, 1);
  const remote = copy();
  remote.dashboards.splice(1, 1);
  const merged = mergeStates(base, local, remote);
  expect(merged.dashboards.map((item) => item.id)).toEqual(["d1"]);
  expect(merged.dashboards[0].panels.map((item) => item.id)).toEqual(["p1"]);

  const edited = copy();
  edited.dashboards[1].title = "Edited";
  expect(mergeStates(base, edited, remote).dashboards.map((item) => item.title)).toEqual(["One", "Edited"]);
});

test("the local value wins a direct conflict", () => {
  const local = { ...copy(), refresh: 10000 };
  const remote = { ...copy(), refresh: 60000 };
  expect(mergeStates(base, local, remote).refresh).toBe(10000);
});
