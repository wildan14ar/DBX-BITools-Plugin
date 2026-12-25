import { expect, test } from "bun:test";
import { createPanel } from "../src/dashboard";
import { filterLabel, filterText, inBarOrder, isChanged, monthDays, moveInBar, needsQuery, toDefault } from "../src/lib/filter-text";
import { defaultValues } from "../src/lib/filters";
import { reachesChart } from "../src/lib/sql";
import type { PanelFilterDef } from "../src/types";

const dates: PanelFilterDef = { key: "d", column: "d", type: "date_range" };
const region: PanelFilterDef = { key: "region", column: "region", type: "enum" };

test("filters read as words", () => {
  expect(filterLabel({ ...region, key: "sales_type", column: "s.sales_type", label: "sales_type" })).toBe("Sales type");
  expect(filterLabel({ ...region, label: "Wilayah" })).toBe("Wilayah");
  expect(filterText(dates, { d_from: "@this_month", d_to: "@this_month" })).toBe("This month");
  expect(filterText(dates, { d_from: "2026-01-01", d_to: "2026-02-03" })).toBe("1 Jan – 3 Feb 2026");
  expect(filterText(dates, { d_from: "2025-12-31", d_to: "2026-02-03" })).toBe("31 Dec 2025 – 3 Feb 2026");
  expect(filterText(dates, { d_to: "2026-02-03" })).toBe("Until 3 Feb 2026");
  expect(filterText({ ...region, type: "multi_enum" }, { region: "a,b,c" })).toBe("a +2");
  expect(filterText({ ...region, type: "number_range" }, { region_from: "0" })).toBe("From 0");
  expect(filterText(region, {})).toBe("");
});

test("defaults round-trip and tell whether a reset helps", () => {
  for (const [filter, defaultValue] of [[dates, "@last_7_days"], [dates, "2026-01-01..2026-01-31"], [dates, "..2026-01-31"], [region, "West"], [region, ""]] as const) {
    const value = { ...filter, defaultValue };
    expect(toDefault(value, defaultValues(value))).toBe(defaultValue);
    expect(isChanged(value, defaultValues(value))).toBe(false);
  }
  expect(isChanged({ ...region, defaultValue: "West" }, { region: "" })).toBe(true);
});

test("only lists that come from SQL need a query", () => {
  const panel = (...filters: PanelFilterDef[]) => createPanel("filter", { config: { filters } });
  expect(needsQuery(panel(dates))).toBe(false);
  expect(needsQuery(panel({ ...region, options: ["a"] }))).toBe(false);
  expect(needsQuery(panel(dates, region))).toBe(true);
  expect(needsQuery(createPanel("bar"))).toBe(true);
  expect(needsQuery(createPanel("text"))).toBe(false);
});

test("moving a filter changes its place in the bar and nothing else", () => {
  const at = (id: string, x: number) => createPanel("filter", { id, x, y: 2 });
  const chart = createPanel("bar", { id: "chart", x: 0, y: 4 });
  const panels = [at("c", 8), chart, at("a", 0), at("b", 4)];
  const moved = moveInBar(panels, panels, "c", -1);
  expect(inBarOrder(moved).map((panel) => panel.id)).toEqual(["a", "c", "b"]);
  expect(moved[1]).toBe(chart);
  expect(moveInBar(panels, panels, "a", -1)).toBe(panels);
});

test("shows which filters reach a chart", () => {
  expect(reachesChart("SELECT region, SUM(x) FROM t GROUP BY region", region)).toBe(true);
  expect(reachesChart("SELECT SUM(x) FROM t", region)).toBe(false);
  expect(reachesChart("SELECT SUM(x) FROM t WHERE r = {{region}}", region)).toBe(true);
  expect(reachesChart("SELECT d, x FROM t", dates)).toBe(true);
});

test("a month starts on Monday", () => {
  const february = monthDays(2026, 1);
  expect(february.slice(0, 7)).toEqual([null, null, null, null, null, null, "2026-02-01"]);
  expect(february.at(-1)).toBe("2026-02-28");
});
