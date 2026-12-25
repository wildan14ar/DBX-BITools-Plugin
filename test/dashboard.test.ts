import { expect, test } from "bun:test";
import {
  CHART_TYPES,
  addPanel,
  createDashboard,
  defaultConfig,
  createFolder,
  createPanel,
  isDescendant,
  dropDashboard,
  moveDashboard,
  moveFolderInto,
  movePanel,
  normalizeState,
  removePanel,
  updatePanel,
} from "../src/dashboard";
import type { ChartType, QueryResult } from "../src/types";
import { aggregate } from "../src/lib/chart";

test("chart defaults are complete and match the inspector options", () => {
  expect(defaultConfig("table")).toMatchObject({ tableMode: "plain", pivotAgg: "sum", columns: [], padding: 4 });
  expect(defaultConfig("text").content).toBe("New text");
  expect(defaultConfig("filter").filters).toEqual([]);
  expect(defaultConfig("line")).toMatchObject({ lineFill: false, xColumn: 0 });
  expect(defaultConfig("bar").titlePosition).toBe("top");
});

test("MCP-created panels pick up missing config defaults when loaded", () => {
  const state = normalizeState({
    dashboards: [{ id: "d", title: "D", panels: [{ id: "p", chartType: "table", config: { tableMode: "plain" } }] }],
  });
  expect(state.dashboards[0].panels[0].config).toMatchObject({
    tableMode: "plain", pivotColCol: 1, pivotAgg: "sum", padding: 4, titlePosition: "top",
  });

  const legacy = normalizeState({
    dashboards: [{ id: "d2", title: "D2", panels: [{ id: "p2", chartType: "table", config: { tableMode: "normal" } }] }],
  });
  expect(legacy.dashboards[0].panels[0].config.tableMode).toBe("plain");
});

test("adds, updates, removes and reorders panels without mutating the input", () => {
  const panels = addPanel(addPanel([], "bar", "conn-1"), "kpi", "conn-1");
  const [first, second] = panels;
  expect(updatePanel(panels, first.id, { title: "Revenue" })[0].title).toBe("Revenue");
  expect(panels[0].title).toBe("");
  expect(movePanel(panels, first.id, second.id)[0].id).toBe(second.id);
  expect(removePanel(panels, first.id)).toHaveLength(1);
  expect(panels[0].w).toBe(6);
  expect(panels[0].h).toBe(4);
  expect(panels[1].y).toBe(4);
});

test("creates every ported chart type with default config", () => {
  expect(CHART_TYPES).toHaveLength(17);
  for (const type of CHART_TYPES) {
    const panel = createPanel(type);
    expect(panel.chartType).toBe(type);
    expect(panel.config).toBeTruthy();
  }
  expect(createPanel("unknown" as ChartType).chartType).toBe("bar");
});

test("normalizes the new state and keeps folders, dashboards, filters and active id", () => {
  const folder = createFolder("Sales");
  const dashboard = createDashboard("Revenue", folder.id);
  const state = normalizeState({
    folders: [folder, { id: folder.id, name: "Duplicate" }],
    dashboards: [dashboard, { type: "bad" }],
    activeDashboardId: dashboard.id,
    filterValues: { created_from: "2026-01-01", status: "paid" },
    collapsedFolderIds: [folder.id, folder.id],
  });
  expect(state.folders).toHaveLength(1);
  expect(state.folders[0].name).toBe("Sales");
  expect(state.dashboards).toHaveLength(1);
  expect(state.activeDashboardId).toBe(dashboard.id);
  expect(state.filterValues[dashboard.id]).toEqual({ created_from: "2026-01-01", status: "paid" });
  expect(state.collapsedFolderIds).toEqual([folder.id]);
});

test("keeps filter values scoped per dashboard and fills legacy filter keys", () => {
  const state = normalizeState({
    dashboards: [
      { id: "d1", title: "One", panels: [{ id: "p1", chartType: "filter", config: { filters: [{ column: "status", type: "enum" }] } }] },
      { id: "d2", title: "Two", panels: [] },
    ],
    activeDashboardId: "d2",
    filterValues: { d1: { status: "paid" }, d2: { distributor: "Auctus" } },
  });
  expect(state.filterValues).toEqual({ d1: { status: "paid" }, d2: { distributor: "Auctus" } });
  expect(state.dashboards[0].panels[0].config.filters?.[0].key).toBe("status");
});

test("migrates the old v0.4 panel shape", () => {
  const state = normalizeState({
    title: "Old board",
    panels: [{ id: "p1", type: "bar", labelColumn: "status", valueColumn: "total", sql: "SELECT 1" }],
  });
  expect(state.folders).toHaveLength(0);
  expect(state.dashboards[0].folderId).toBe("");
  expect(state.dashboards[0].title).toBe("Old board");
  expect(state.dashboards[0].panels[0].chartType).toBe("bar");
  expect(normalizeState(null).dashboards).toHaveLength(0);
  expect(normalizeState(null).activeDashboardId).toBe("");
});

test("nests folders and rejects cycles, and moves dashboards into folders", () => {
  const a = createFolder("A");
  const b = createFolder("B", a.id);
  expect(b.parentId).toBe(a.id);
  expect(isDescendant([a, b], b.id, a.id)).toBe(true);
  expect(moveFolderInto([a, b], a.id, b.id)).toEqual([a, b]);
  expect(moveFolderInto([a, b], b.id, "")[1].parentId).toBe("");
  expect(moveFolderInto([a, b], b.id, a.id)[1].parentId).toBe(a.id);

  const root = createDashboard("Root");
  const inside = createDashboard("Inside", a.id);
  const moved = moveDashboard([root, inside], root.id, { folderId: a.id, beforeId: inside.id });
  expect(moved[0].folderId).toBe(a.id);
  expect(moved[0].id).toBe(root.id);
  expect(moveDashboard(moved, root.id, { folderId: "" })[1].folderId).toBe("");
});

test("migrates the old General folder to root", () => {
  const state = normalizeState({
    folders: [{ id: "general-1", name: "General" }],
    dashboards: [{ id: "d1", title: "Old", folderId: "general-1", panels: [] }],
  });
  expect(state.folders).toHaveLength(0);
  expect(state.dashboards[0].folderId).toBe("");
});

test("aggregates KPI values", () => {
  const result: QueryResult = {
    columns: [{ name: "status", dataType: "text" }, { name: "total", dataType: "int8" }],
    rows: [["paid", 12], ["refunded", 3]],
  };
  expect(aggregate([result.rows[0][1], result.rows[1][1]], "sum")).toBe(15);
  expect(aggregate([result.rows[0][1], result.rows[1][1]], "max")).toBe(12);
});

test("keeps every filter type and the target connection when loading", () => {
  const types = ["enum", "multi_enum", "date_range", "number_range", "text_contains"];
  const state = normalizeState({ dashboards: [{ id: "d", title: "D", panels: [{
    id: "p", chartType: "filter", targetConnection: "Warehouse",
    config: { filters: [...types, "bogus"].map((type) => ({ key: type, column: type, type })) },
  }] }] });
  const panel = state.dashboards[0].panels[0];
  expect(panel.config.filters?.map((filter) => filter.type) as string[]).toEqual([...types, "enum"]);
  expect(panel.targetConnection).toBe("Warehouse");
});

test("a dashboard dropped on another one lands before or after it, in its folder", () => {
  const board = (id: string, folderId: string) => ({ ...createDashboard(id, folderId), id });
  const all = [board("a", "f"), board("x", "g"), board("b", "f"), board("c", "f")];
  const order = (id: string, target: string, after: boolean) =>
    dropDashboard(all, id, target, after).filter((item) => item.folderId === "f").map((item) => item.id).join("");
  expect(order("c", "a", false)).toBe("cab");
  expect(order("a", "b", true)).toBe("bac");
  expect(order("a", "c", true)).toBe("bca");
  expect(order("b", "a", true)).toBe("abc");
  expect(order("x", "a", true)).toBe("axbc");
  expect(dropDashboard(all, "a", "a", true)).toBe(all);
});
