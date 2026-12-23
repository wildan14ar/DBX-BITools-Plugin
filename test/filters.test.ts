import { expect, test } from "bun:test";
import { defaultValues, dependentFilters, filterOptions, formatList, parseList, resultColumnName } from "../src/lib/filters";
import type { PanelFilterDef } from "../src/types";

test("lists round-trip, also when values contain commas", () => {
  expect(parseList("paid, void,")).toEqual(["paid", "void"]);
  for (const items of [["a", "b"], ["PT Maju, Tbk", "CV A"], ["[x]"], []]) {
    expect(parseList(formatList(items))).toEqual(items);
  }
});

test("reads defaults for single values and ranges", () => {
  expect(defaultValues({ key: "s", column: "s", type: "enum", defaultValue: "paid" })).toEqual({ s: "paid" });
  expect(defaultValues({ key: "d", column: "d", type: "date_range", defaultValue: "2026-01-01..2026-01-31" }))
    .toEqual({ d_from: "2026-01-01", d_to: "2026-01-31" });
  expect(defaultValues({ key: "n", column: "n", type: "number_range", defaultValue: "..500" })).toEqual({ n_to: "500" });
});

const region: PanelFilterDef = { key: "region", column: "o.region", type: "multi_enum" };
const city: PanelFilterDef = { key: "city", column: '"city"', type: "enum", dependsOn: "region" };
const shop: PanelFilterDef = { key: "shop", column: "shop", type: "enum", dependsOn: "city" };
const filters = [region, city, shop];

test("options follow a multi-select parent and keep 0 and false", () => {
  const rows = [["West", "A", 0], ["East", "B", false], ["North", "C", null]];
  const columns = ["region", "city", "shop"];
  expect(filterOptions(city, filters, { region: "West,East" }, columns, rows)).toEqual(["A", "B"]);
  expect(filterOptions(city, filters, {}, columns, rows)).toEqual(["A", "B", "C"]);
  expect(filterOptions(shop, filters, {}, columns, rows)).toEqual(["0", "false"]);
  expect(filterOptions(city, filters, { region: "West" }, ["city"], [["A"]])).toEqual(["A"]);
});

test("finds dependents through the chain without looping", () => {
  expect(dependentFilters(filters, "region")).toEqual([city, shop]);
  expect(dependentFilters([{ ...region, dependsOn: "shop" }, city, shop], "region")).toEqual([city, shop]);
});

test("strips quotes and table names for result lookups", () => {
  expect(["status", "o.status", '"order date"', "o.[a b]"].map(resultColumnName)).toEqual(["status", "status", "order date", "a b"]);
});
