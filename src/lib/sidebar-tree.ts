import type { Dashboard, Folder } from "../types";

export interface FolderNode {
  folder: Folder;
  dashboards: Dashboard[];
  folders: FolderNode[];
  /** Dashboards in it, those of its subfolders included. */
  count: number;
}

export type RootNode = { kind: "folder"; node: FolderNode } | { kind: "dashboard"; dashboard: Dashboard };

const MAX_DEPTH = 20;

/** The tree of the sidebar. A search keeps matching dashboards, and everything in a folder that matches itself. */
export function sidebarTree(folders: Folder[], dashboards: Dashboard[], query = ""): RootNode[] {
  const q = query.trim().toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(q);
  const inside = (id: string, all: boolean) => dashboards.filter((item) => item.folderId === id && (all || matches(item.title)));

  function build(folder: Folder, all: boolean, depth: number): FolderNode | null {
    const shown = all || matches(folder.name);
    const own = inside(folder.id, shown);
    const nested = depth >= MAX_DEPTH ? [] : folders
      .filter((item) => item.parentId === folder.id)
      .flatMap((item) => build(item, shown, depth + 1) ?? []);
    if (!shown && !own.length && !nested.length) return null;
    return { folder, dashboards: own, folders: nested, count: own.length + nested.reduce((sum, item) => sum + item.count, 0) };
  }

  const roots: Array<{ order: number; node: RootNode }> = [
    ...folders.filter((folder) => folder.parentId === "").flatMap((folder) => {
      const node = build(folder, !q, 0);
      return node ? [{ order: folder.order, node: { kind: "folder" as const, node } }] : [];
    }),
    ...inside("", !q).map((dashboard) => ({ order: dashboard.order, node: { kind: "dashboard" as const, dashboard } })),
  ];
  return roots.sort((a, b) => a.order - b.order).map((item) => item.node);
}

/** The dashboards of a tree from top to bottom. */
export function dashboardsInTree(nodes: RootNode[]): Dashboard[] {
  const all = (node: FolderNode): Dashboard[] => [...node.dashboards, ...node.folders.flatMap(all)];
  return nodes.flatMap((item) => (item.kind === "folder" ? all(item.node) : [item.dashboard]));
}
