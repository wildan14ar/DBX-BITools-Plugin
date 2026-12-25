import { expect, test } from "bun:test";
import { createDashboard, createPanel } from "../src/dashboard";
import { drillSources, drillValues } from "../src/lib/drill";
import { filterText } from "../src/lib/filter-text";
import { valueLabels } from "../src/lib/filters";
import { panelRun } from "../src/lib/panel-status";
import { subjectTitle, waitingPanels } from "../src/lib/required";
import { ALL_TABS } from "../src/lib/tabs";
import type { Dashboard, Panel, PanelConfig, PanelFilterDef } from "../src/types";

const user: PanelFilterDef = { key: "user_id", column: "user_id", label: "User", type: "enum", labelColumn: "name", required: true };
const panel = (id: string, sql: string, config: PanelConfig = {}, extra: Partial<Panel> = {}) => createPanel("table", { id, sql, config, ...extra });
const bar = (filters: PanelFilterDef[], tabId?: string) => createPanel("filter", { id: "bar", config: { filters }, tabId });
const page = (panels: Panel[], extra: Partial<Dashboard> = {}): Dashboard => ({ ...createDashboard("User detail"), id: "detail", panels, ...extra });
const list = page([], { id: "list" });
const orders = panel("orders", "SELECT day, total FROM orders WHERE user_id > 0");

test("charts wait for a required filter, except those it does not change", () => {
  const detail = page([bar([user]), orders, panel("all", "SELECT count(1) FROM shops"), createPanel("text", { id: "note" })]);
  expect(waitingPanels(detail, {})).toEqual({ orders: "User" });
  expect(waitingPanels(detail, { user_id: "" })).toEqual({ orders: "User" });
  expect(waitingPanels(detail, { user_id: "42" })).toEqual({});
  expect(waitingPanels(page([bar([{ ...user, required: undefined }]), orders]), {})).toEqual({});
  // A copy on a chart, made before the filter became optional, does not decide.
  expect(waitingPanels(page([panel("x", "SELECT 1 FROM a", { filters: [user] }), bar([{ ...user, required: undefined }])]), {})).toEqual({});
  const period: PanelFilterDef = { key: "day", column: "day", type: "date_range", required: true };
  expect(waitingPanels(page([bar([period, user]), orders]), {})).toEqual({ orders: "Day, User" });
  expect(waitingPanels(page([bar([period]), orders]), { day_from: "2026-01-01" })).toEqual({});
});

test("a required filter holds back only the tabs where it can be chosen", () => {
  const tabs = [{ id: "a", title: "Users" }, { id: "b", title: "Detail" }];
  const panels = [{ ...orders, id: "first", tabId: "a" }, { ...orders, id: "second", tabId: "b" }];
  expect(waitingPanels(page([bar([user], "b"), ...panels], { tabs }), {})).toEqual({ second: "User" });
  expect(Object.keys(waitingPanels(page([bar([user], ALL_TABS), ...panels], { tabs }), {}))).toEqual(["first", "second"]);
});

test("a click fills the mapped filter from any column, also a hidden one", () => {
  const detail = page([bar([user]), orders]);
  const table = (config: PanelConfig) => panel("users", "", { columns: [1], ...config });
  const click = (config: PanelConfig, columns: string[], row: unknown[], stored = { user_id: "7" }) => drillValues(table(config), detail, list, {}, stored, columns, row);
  const mapped = { drill: { dashboardId: "detail", params: { user_id: "ID" } } };
  expect(click(mapped, ["id", "name"], [42, "Budi"])).toEqual({ user_id: "42" });
  expect(click({ drill: { dashboardId: "detail" } }, ["user_id", "name"], [42, "Budi"])).toEqual({ user_id: "42" });
  // The mapping wins over a column with the same name, and the same row stays chosen.
  expect(click(mapped, ["user_id", "id"], [1, 42], { user_id: "42" })).toEqual({ user_id: "42" });
  const chart = createPanel("bar", { config: { xColumn: 1, drill: { dashboardId: "detail", params: { user_id: "id" } } } });
  expect(drillValues(chart, detail, list, {}, {}, ["id", "name", "n"], [42, "Budi", 5])).toEqual({ user_id: "42" });
  expect(drillSources(table(mapped), [user], ["name"])).toEqual([{ filter: user, index: -1 }]);
});

test("the user opened before never stays when the click brings no other", () => {
  const detail = page([bar([user, { key: "city", column: "city", type: "enum" }]), orders]);
  const click = (params: Record<string, string> | undefined, columns: string[], row: unknown[] | undefined, active = {}) =>
    drillValues(panel("users", "", { drill: { dashboardId: "detail", params } }), detail, list, active, { user_id: "7", city: "Bogor" }, columns, row);
  expect(click(undefined, ["id"], [42])).toEqual({ user_id: "" });
  expect(click({ user_id: "gone" }, ["id"], [42])).toEqual({ user_id: "" });
  expect(click({ user_id: "id", city: "town" }, ["id", "town"], [null, null])).toEqual({ user_id: "", city: "" });
  expect(click(undefined, ["id"], [42], { user_id: "9" })).toEqual({ user_id: "9" });
  // Without a row, such as a KPI, nothing was picked.
  expect(click(undefined, ["id"], undefined)).toEqual({});
});

test("names stand in for ids in the filter and the title", () => {
  const labels = valueLabels(user, ["user_id", "name"], [[42, "Budi"], [42, "Other"], [7, null], [8, " "]]);
  expect(labels).toEqual({ "42": "Budi" });
  expect(valueLabels(user, ["user_id"], [[42]])).toEqual({});
  expect(valueLabels({ ...user, options: ["42"] }, ["user_id", "name"], [[42, "Budi"]])).toEqual({});
  expect(filterText({ ...user, type: "multi_enum" }, { user_id: "42,7" }, false, labels)).toBe("Budi, 7");
  const detail = page([bar([user]), orders]);
  expect(subjectTitle(detail, { user_id: "42" }, { user_id: labels })).toBe("User detail: Budi");
  expect(subjectTitle(detail, { user_id: "99" }, { user_id: labels })).toBe("User detail: 99");
  expect(subjectTitle(detail, {})).toBe("User detail");
  // Other tabs show everybody, so the name does not belong in their title.
  const tabbed = page([bar([user], "b"), orders], { tabs: [{ id: "a", title: "All" }, { id: "b", title: "Detail" }] });
  expect(["a", "b", ""].map((tab) => subjectTitle(tabbed, { user_id: "42" }, { user_id: labels }, tab))).toEqual(["User detail", "User detail: Budi", "User detail"]);
});

test("a waiting panel is reported as such, not as a failure", () => {
  const run = panelRun("detail", orders, { waitingFor: "User" });
  expect(run).toMatchObject({ panelId: "orders", waitingFor: "User" });
  expect(run.error).toBeUndefined();
});
