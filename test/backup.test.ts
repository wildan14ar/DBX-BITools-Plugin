import { expect, test } from "bun:test";
import { createBackup, mergeBackup, parseBackup } from "../src/lib/backup";
import { normalizeState } from "../src/dashboard";

const source = normalizeState({
  folders: [
    { id: "f1", name: "Sales", parentId: "", order: 1 },
    { id: "f2", name: "Archive", parentId: "", order: 2 },
  ],
  dashboards: [
    { id: "d1", title: "Revenue", folderId: "f1", order: 2, panels: [] },
    { id: "d2", title: "Cost", folderId: "f2", order: 3, panels: [] },
  ],
  activeDashboardId: "d1",
  filterValues: { d1: { status: "paid" }, d2: { status: "unpaid" } },
  collapsedFolderIds: [],
  refreshIntervalMs: 10000,
});

test("exports only the selected dashboard", () => {
  const parsed = parseBackup(createBackup(source, "d2"));
  expect(parsed?.kind).toBe("dashboard");
  expect(parsed?.state.dashboards).toHaveLength(1);
  expect(parsed?.state.dashboards[0].title).toBe("Cost");
  expect(parsed?.state.filterValues.d1).toEqual({ status: "paid" });
  expect(parsed?.state.filterValues.d2).toEqual({ status: "unpaid" });
  expect(parsed?.state.refreshIntervalMs).toBe(10000);
});

test("still reads an older full backup on import", () => {
  const parsed = parseBackup(createBackup(source));
  expect(parsed?.kind).toBe("full");
  expect(parsed?.state.dashboards).toHaveLength(2);
});

test("accepts both current and legacy plugin ids", () => {
  const current = createBackup(source);
  expect(JSON.parse(current).app).toBe("io.github.wildan14ar.bitools");
  expect(parseBackup(current)).not.toBeNull();
  const legacy = current.replace("io.github.wildan14ar.bitools", "io.github.wildan14ar.dbx-bi");
  expect(parseBackup(legacy)?.state.dashboards).toHaveLength(2);
});

test("rejects invalid or foreign backup text", () => {
  expect(parseBackup("not json")).toBeNull();
  expect(parseBackup('{"app":"other.plugin","folders":[],"dashboards":[]}')).toBeNull();
});

test("importing one dashboard leaves other filters and settings alone", () => {
  const backup = parseBackup(createBackup(source, "d2"))!;
  const current = normalizeState({
    dashboards: [{ id: "d1", title: "Revenue", panels: [] }],
    filterValues: { d1: { status: "mine" } },
    refreshIntervalMs: 60000,
  });
  const merged = mergeBackup(current, backup);
  expect(merged.dashboards.map((item) => item.id)).toEqual(["d1", "d2"]);
  expect(merged.filterValues).toEqual({ d1: { status: "mine" }, d2: { status: "unpaid" } });
  expect(merged.refreshIntervalMs).toBe(60000);
  expect(merged.activeDashboardId).toBe("d2");
});
