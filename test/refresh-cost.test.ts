import { expect, test } from "bun:test";
import { stableKey, stateKey } from "../src/lib/merge";
import { LIGHT_COLORS } from "../src/lib/chart-colors";
import { mapOption } from "../src/lib/map-option";
import { sameData } from "../src/lib/same-data";
import type { QueryResult } from "../src/types";

const result = (over: Partial<QueryResult> = {}) => ({ columns: [{ name: "a" }], rows: [["x", 1]], elapsedMs: 3, ...over }) as QueryResult;

test("a refresh with the same data counts as nothing new", () => {
  expect(sameData(result(), result({ elapsedMs: 90 }))).toBe(true);
  expect(sameData(undefined, undefined)).toBe(true);
});

test("a refresh with other data, columns or a cut-off is new", () => {
  expect(sameData(result(), result({ rows: [["x", 2]] }))).toBe(false);
  expect(sameData(result(), result({ rows: [] }))).toBe(false);
  expect(sameData(result(), result({ columns: [{ name: "b" }] }))).toBe(false);
  expect(sameData(result(), result({ truncated: true }))).toBe(false);
  expect(sameData(undefined, result())).toBe(false);
});

test("the key of a workspace is its stable key, and is worked out once", () => {
  let reads = 0;
  const state = { b: 1, get a() { reads += 1; return 2; } };
  expect(stateKey(state)).toBe(stableKey({ a: 2, b: 1 }));
  const before = reads;
  expect(stateKey(state)).toBe(stateKey(state));
  expect(reads).toBe(before);
  expect(stateKey({ a: 3, b: 1 })).not.toBe(stateKey(state));
  expect(stateKey(null)).toBe("null");
});

test("ripples are drawn apart from the map, so that they do not draw it again", () => {
  const layer = (mapType: "effect" | "bubble") => {
    const option = mapOption({ mapType, mapRegion: "indonesia" }, [["Jakarta", -6.2, 106.8, 5]], ["city", "lat", "lng", "value"], LIGHT_COLORS);
    return (option.series as Array<{ zlevel?: number }>)[0].zlevel ?? 0;
  };
  expect(layer("effect")).toBe(1);
  expect(layer("bubble")).toBe(0);
});
