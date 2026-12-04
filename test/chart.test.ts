import { expect, test } from "bun:test";
import { buildChartOption } from "../src/lib/chart";
import type { QueryResult } from "../src/types";

const result: QueryResult = {
  columns: [{ name: "month", dataType: "text" }, { name: "value", dataType: "int8" }],
  rows: [["Jan", 12], ["Feb", 19]],
};

test("builds a bar option with category axis", () => {
  const option = buildChartOption({ xColumn: 0, yColumn: 1 }, "bar", result);
  expect(option?.tooltip).toEqual({ trigger: "axis" });
  expect(option?.xAxis).toMatchObject({ type: "category", data: ["Jan", "Feb"] });
});

test("builds line, area and pie options", () => {
  const line = buildChartOption({ xColumn: 0, yColumn: 1 }, "line", result);
  expect(JSON.stringify(line)).toContain('"type":"line"');
  const area = buildChartOption({ xColumn: 0, yColumn: 1 }, "area", result);
  expect(JSON.stringify(area)).toContain("areaStyle");
  const pie = buildChartOption({ xColumn: 0, yColumn: 1, pieMode: "donut", donutThickness: 50 }, "pie", result);
  expect(JSON.stringify(pie)).toContain('"type":"pie"');
});

test("returns null without rows", () => {
  expect(buildChartOption({}, "bar", undefined)).toBeNull();
});
