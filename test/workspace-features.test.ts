import { expect, test } from "bun:test";
import { createDashboard, createPanel, duplicateDashboard, normalizeState } from "../src/dashboard";
import { createBackup, mergeBackup, parseBackup } from "../src/lib/backup";
import { DATE_PRESETS, isDateDefault, presetLabel, presetRange, resolveDates } from "../src/lib/dates";
import { drillTarget, drillValues } from "../src/lib/drill";
import { defaultValues } from "../src/lib/filters";
import { changedPanels, replacedDashboards } from "../src/lib/history";
import { mergeStates } from "../src/lib/merge";
import { panelRun } from "../src/lib/panel-status";
import { slidesOf } from "../src/lib/presentation";
import { addTab, moveTab, removeTab, tabOf, tabPanels } from "../src/lib/tabs";
import type { Dashboard, Panel, PanelFilterDef } from "../src/types";

const at = (text: string) => new Date(`${text}T13:00:00`);
const filter = (key: string, type: PanelFilterDef["type"] = "enum"): PanelFilterDef => ({ key, column: key, type });
const panel = (id: string, extra: Partial<Panel> = {}) => createPanel("bar", { id, ...extra });
const dashboard = (id: string, panels: Panel[], extra: Partial<Dashboard> = {}): Dashboard => ({ ...createDashboard(id), id, panels, ...extra });

test("every period has a label and dates, also across months, years and weeks", () => {
  for (const preset of DATE_PRESETS) {
    expect(presetLabel(preset)).not.toBe(preset);
    const range = presetRange(preset, at("2026-12-25"))!;
    expect(range[0] <= range[1]).toBe(true);
  }
  expect(presetRange("this_month", at("2024-02-10"))).toEqual(["2024-02-01", "2024-02-29"]);
  expect(presetRange("last_month", at("2026-01-31"))).toEqual(["2025-12-01", "2025-12-31"]);
  expect(presetRange("last_month", at("2026-03-31"))).toEqual(["2026-02-01", "2026-02-28"]);
  expect(presetRange("last_7_days", at("2026-01-03"))).toEqual(["2025-12-28", "2026-01-03"]);
  expect(presetRange("this_week", at("2026-12-27"))).toEqual(["2026-12-21", "2026-12-27"]);
  expect(presetRange("last_week", at("2026-12-21"))).toEqual(["2026-12-14", "2026-12-20"]);
  expect(presetRange("last_quarter", at("2026-02-01"))).toEqual(["2025-10-01", "2025-12-31"]);
  expect(presetRange("last_year", at("2026-02-01"))).toEqual(["2025-01-01", "2025-12-31"]);
  expect(presetRange("")).toBeNull();
});

test("a relative default is stored as a period and becomes dates when it is used", () => {
  const values = defaultValues({ ...filter("tgl", "date_range"), defaultValue: "@this_month" });
  expect(values).toEqual({ tgl_from: "@this_month", tgl_to: "@this_month" });
  expect(resolveDates({ ...values, region: "@home" }, at("2026-12-25"))).toEqual({ tgl_from: "2026-12-01", tgl_to: "2026-12-31", region: "@home" });
  const plain = { region: "Timur" };
  expect(resolveDates(plain)).toBe(plain);
  expect(["@today", "2025-01-01..", "2025-01-01..2025-02-01"].every(isDateDefault)).toBe(true);
  expect(["@soon", "today", "..", "1/2/2025"].some(isDateDefault)).toBe(false);
});

test("tabs split a dashboard, move and merge without losing panels", () => {
  const start = dashboard("d", [panel("a", { y: 0, h: 4 }), panel("b", { y: 4, h: 4 })]);
  expect(tabPanels(start, "")).toHaveLength(2);
  const added = addTab(start);
  const [first, second] = added.dashboard.tabs!;
  expect(added.tabId).toBe(second.id);
  expect(tabPanels(added.dashboard, first.id)).toHaveLength(2);
  const filled = { ...added.dashboard, panels: [...added.dashboard.panels, panel("c", { tabId: second.id, y: 1 }), panel("f", { tabId: "*" })] };
  expect(tabPanels(filled, second.id).map((item) => item.id)).toEqual(["c", "f"]);
  const moved = moveTab(filled, second.id, -1);
  expect(moved.tabs!.map((tab) => tab.id)).toEqual([second.id, first.id]);
  expect(tabOf(moved, moved.panels[0])).toBe(first.id);
  const merged = removeTab(filled, second.id).dashboard;
  expect(merged.tabs).toBeUndefined();
  expect(merged.panels).toHaveLength(4);
  expect(merged.panels[2].y).toBe(9);
  expect(merged.panels.every((item) => item.tabId === undefined)).toBe(true);
  const three = addTab(filled).dashboard;
  const two = removeTab(three, first.id);
  expect(two.dashboard.tabs).toHaveLength(2);
  expect(tabPanels(two.dashboard, two.tabId).map((item) => item.id)).toEqual(["a", "b", "c", "f"]);
});

test("tabs, links and metrics survive saving, backup, copying and merging", () => {
  const raw = {
    metrics: [{ id: "m", name: " Net ", definition: "x", unit: "" }, { id: "m", name: "Twice" }, { id: "n" }],
    dashboards: [{ id: "d", title: "D", tabs: [{ id: "t1", title: "A" }, { id: "t1", title: "B" }, { id: "t2" }],
      panels: [{ id: "p", chartType: "kpi", tabId: "t2", config: { metric: "m", drill: { tabId: "t1" } } }] }],
  };
  const state = normalizeState(raw);
  expect(state.metrics).toEqual([{ id: "m", name: "Net", definition: "x" }]);
  expect(state.dashboards[0].tabs).toEqual([{ id: "t1", title: "A" }, { id: "t2", title: "Tab 2" }]);
  expect(state.dashboards[0].panels[0]).toMatchObject({ tabId: "t2", config: { metric: "m", drill: { tabId: "t1" } } });
  expect("tabs" in normalizeState({ dashboards: [{ id: "x", panels: [{ id: "q" }] }] }).dashboards[0]).toBe(false);
  expect(normalizeState(JSON.parse(JSON.stringify(state)))).toEqual(state);

  const single = parseBackup(createBackup({ ...state, metrics: [...state.metrics, { id: "z", name: "Z", definition: "z" }] }, "d"))!;
  expect(single.state.metrics.map((metric) => metric.id)).toEqual(["m"]);
  const empty = normalizeState({});
  expect(mergeBackup(empty, single).metrics).toHaveLength(1);
  const old = parseBackup(createBackup({ ...state, metrics: [] }))!;
  expect(mergeBackup(state, old).metrics).toEqual(state.metrics);

  const copy = duplicateDashboard(state.dashboards[0], 2);
  expect(tabOf(copy, copy.panels[0])).toBe("t2");
  const local = { ...state, dashboards: [{ ...state.dashboards[0], tabs: [{ id: "t1", title: "Mine" }, { id: "t2", title: "Tab 2" }] }] };
  const remote = { ...state, metrics: [...state.metrics, { id: "ai", name: "AI", definition: "y" }] };
  const merged = mergeStates(state, local, remote);
  expect([merged.dashboards[0].tabs![0].title, merged.metrics.length]).toEqual(["Mine", 2]);
  expect(replacedDashboards(state, local)).toHaveLength(1);
});

test("a drill-down carries shared filters and what was clicked", () => {
  const target = dashboard("detail", [panel("f", { config: { filters: [filter("region"), filter("sales"), { ...filter("outlet"), dependsOn: "region" }, filter("tgl", "date_range")] } })]);
  const source = dashboard("sum", [], { tabs: [{ id: "a", title: "A" }, { id: "b", title: "B" }] });
  const bar = panel("bar", { config: { xColumn: 0, drill: { dashboardId: "detail" } } });
  expect(drillTarget(bar, source, [source, target])).toEqual({ dashboard: target, tabId: "" });
  expect(drillTarget(bar, source, [source])).toBeNull();
  expect(drillTarget(panel("x", { config: { drill: { tabId: "b" } } }), source, [source])?.tabId).toBe("b");
  expect(drillTarget(panel("x", { config: { drill: { tabId: "gone" } } }), source, [source])).toBeNull();
  const active = { tgl_from: "@this_month", tgl_to: "@this_month", region: "Barat", other: "1" };
  expect(drillValues(bar, target, source, active, { outlet: "Toko A" }, ["region", "net"], ["Timur", 5]))
    .toEqual({ tgl_from: "@this_month", tgl_to: "@this_month", region: "Timur", outlet: "" });
  // The clicked value is set, never toggled off.
  expect(drillValues(bar, target, source, { region: "Timur" }, { region: "Timur" }, ["region"], ["Timur"])).toMatchObject({ region: "Timur" });
  const table = createPanel("table", { config: { drill: { dashboardId: "detail" } } });
  expect(drillValues(table, target, source, {}, { outlet: "Lama" }, ["region", "outlet", "net", "sales"], ["Timur", "Toko B", 5, null]))
    .toEqual({ region: "Timur", outlet: "Toko B" });
  expect(drillValues(createPanel("kpi"), target, source, active, {}, ["net"], undefined)).toEqual({ tgl_from: "@this_month", tgl_to: "@this_month", region: "Barat" });
});

test("slides are the tabs with charts, in sidebar order", () => {
  const tabs = [{ id: "a", title: "A" }, { id: "b", title: "B" }];
  const one = dashboard("one", [panel("p")], { order: 2, tabs });
  const two = dashboard("two", [panel("q")], { order: 1, folderId: "f" });
  const all = [one, two, dashboard("none", [])];
  expect(slidesOf(all, one, "dashboard").map((slide) => slide.title)).toEqual(["one · A"]);
  expect(slidesOf(all, one, "all").map((slide) => slide.dashboardId)).toEqual(["two", "one"]);
  expect(slidesOf(all, two, "folder")).toHaveLength(1);
});

test("a run report has columns and counts but no data", () => {
  const run = panelRun("d", panel("p", { sql: "SELECT 1", targetConnection: "Gold" }), { columns: [{ name: "gaji", dataType: "int" }], rows: [[987654]], truncated: true });
  expect(run).toMatchObject({ dashboardId: "d", panelId: "p", rows: 1, truncated: true, columns: [{ name: "gaji", type: "int" }], connection: "Gold" });
  expect(JSON.stringify(run)).not.toContain("987654");
  expect(panelRun("d", panel("p"), "boom")).toMatchObject({ error: "boom" });
});

test("only panels that ask something else count as changed", () => {
  const before = [dashboard("d", [panel("a"), panel("b")])];
  const after = [dashboard("d", [{ ...before[0].panels[0], title: "New title" }, { ...before[0].panels[1], sql: "SELECT 2" }, panel("c")])];
  expect(changedPanels(before, after)).toEqual(["b", "c"]);
});
