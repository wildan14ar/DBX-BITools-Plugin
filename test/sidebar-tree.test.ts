import { expect, test } from "bun:test";
import { dashboardsInTree, sidebarTree } from "../src/lib/sidebar-tree";
import type { Dashboard, Folder } from "../src/types";

const folder = (id: string, parentId = "", order = 0) => ({ id, name: id, parentId, order }) as Folder;
const board = (id: string, folderId = "", order = 0) => ({ id, title: id, folderId, order, panels: [] }) as unknown as Dashboard;
const folders = [folder("Sales", "", 2), folder("Regions", "Sales"), folder("HR", "", 1)];
const boards = [board("Omzet", "Sales"), board("Jakarta", "Regions"), board("Turnover", "HR"), board("Loose", "", 3)];
const titles = (query = "") => dashboardsInTree(sidebarTree(folders, boards, query)).map((item) => item.title);

test("folders and loose dashboards share one order and count what is nested", () => {
  const tree = sidebarTree(folders, boards);
  expect(titles()).toEqual(["Turnover", "Omzet", "Jakarta", "Loose"]);
  expect(tree.map((item) => (item.kind === "folder" ? item.node.count : 0))).toEqual([1, 2, 0]);
});

test("a search finds dashboards and everything in a folder that matches", () => {
  expect(titles("jak")).toEqual(["Jakarta"]);
  expect(titles(" SALES ")).toEqual(["Omzet", "Jakarta"]);
  expect(titles("zzz")).toEqual([]);
});

test("folders that contain each other do not hang the sidebar", () => {
  expect(sidebarTree([folder("a", "b"), folder("b", "a")], [])).toEqual([]);
  expect(sidebarTree([folder("Empty")], [])).toHaveLength(1);
});
