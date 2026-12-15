import { useEffect, useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import { toast } from "sonner";
import {
  DEFAULT_TITLE,
  addPanel,
  createDashboard,
  createFolder,
  createPanel,
  isDescendant,
  moveDashboard,
  moveFolderInto,
  movePanel,
  normalizeState,
  removePanel,
  updatePanel,
} from "../dashboard";
import { createBackup, parseBackup } from "../lib/backup";
import { resultColumns } from "../lib/chart";
import { applyFilters, renderSql } from "../lib/sql";
import { filterValueSchema, queryResultSchema } from "../lib/validation";
import type { ChartType, Dashboard, DbConnection, Folder, Panel, PanelFilterDef, PluginState, QueryResult } from "../types";

export const TRANSIENT_QUERY_ERROR = /error sending request|connection reset|timed? ?out|temporarily unavailable|fetch failed|ECONNRESET|ETIMEDOUT|\b50[234]\b/i;

const STORAGE_KEY = "dashboard";
const META_KEY = "dashboard:meta";
const CHUNK_KEY = "dashboard:chunk:";
const CHUNK_CHARS = 150_000;
const MAX_SINGLE_VALUE_BYTES = 200_000;

type HostStorage = NonNullable<NonNullable<typeof window.dbxPlugin>["storage"]>;

async function readStoredState(storage: HostStorage): Promise<unknown> {
  const meta = await storage.get(META_KEY);
  const count = meta && typeof meta === "object" ? Number((meta as { count?: number }).count) : 0;
  if (!Number.isFinite(count) || count <= 0) return storage.get(STORAGE_KEY);
  const parts: string[] = [];
  for (let index = 0; index < count; index += 1) {
    parts.push(String(await storage.get(`${CHUNK_KEY}${index}`) ?? ""));
  }
  try {
    return JSON.parse(parts.join(""));
  } catch {
    return storage.get(STORAGE_KEY);
  }
}

async function writeStoredState(storage: HostStorage, state: unknown): Promise<void> {
  const text = JSON.stringify(state);
  if (new TextEncoder().encode(text).length <= MAX_SINGLE_VALUE_BYTES) {
    await storage.set(STORAGE_KEY, state);
    return;
  }
  const previous = await storage.get(META_KEY);
  const previousCount = previous && typeof previous === "object" ? Number((previous as { count?: number }).count) : 0;
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += CHUNK_CHARS) {
    chunks.push(text.slice(index, index + CHUNK_CHARS));
  }
  for (let index = 0; index < chunks.length; index += 1) {
    await storage.set(`${CHUNK_KEY}${index}`, chunks[index]);
  }
  for (let index = chunks.length; index < previousCount; index += 1) {
    try { await storage.delete?.(`${CHUNK_KEY}${index}`); } catch { /* best effort */ }
  }
  await storage.set(META_KEY, { count: chunks.length });
}

export function useDashboardWorkspace() {
  const [ready, setReady] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [activeDashboardId, setActiveDashboardId] = useState("");
  const [selectedPanelId, setSelectedPanelId] = useState("");
  const [defaultConnection, setDefaultConnection] = useState("");
  const [defaultQueryConnectionId, setDefaultQueryConnectionId] = useState("");
  const [connections, setConnections] = useState<DbConnection[]>([]);
  const [results, setResults] = useState<Record<string, QueryResult>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [filterValues, setFilterValues] = useState<Record<string, Record<string, string>>>({});
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<string[]>([]);
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(30000);
  const [databaseOptions, setDatabaseOptions] = useState<Record<string, string[]>>({});
  const [refreshTick, setRefreshTick] = useState(0);
  const databaseCache = useRef<Record<string, string[]>>({});
  const runAllRef = useRef<() => void>(() => {});
  const syncedStorage = useRef("");
  const panelSnapshot = useRef<string | null>(null);
  const [notice, setNotice] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [editorTarget, setEditorTarget] = useState<"none" | "create" | "panel">("none");
  const [lastCreated, setLastCreated] = useState<{
    kind: "folder" | "dashboard";
    id: string;
    name: string;
  } | null>(null);
  const [editing, setEditing] = useState(false);
  const editSnapshot = useRef<string | null>(null);
  const [draggedId, setDraggedId] = useState("");
  const [dropTargetId, setDropTargetId] = useState("");
  const [draggedFolderId, setDraggedFolderId] = useState("");
  const [draggedDashboardId, setDraggedDashboardId] = useState("");
  const [folderDropId, setFolderDropId] = useState("");
  const [dropInside, setDropInside] = useState(false);
  const [dashboardDropId, setDashboardDropId] = useState("");
  const [rootDrop, setRootDrop] = useState(false);

  const activeDashboard = dashboards.find((item) => item.id === activeDashboardId) ?? null;
  const activeFilterValues = filterValues[activeDashboardId] ?? {};
  const dashboardFilters = useMemo(() => {
    const seen = new Set<string>();
    const filters: PanelFilterDef[] = [];
    for (const panel of activeDashboard?.panels ?? []) {
      for (const filter of panel.config.filters ?? []) {
        const key = filter.key || filter.column;
        if (!key || seen.has(key)) continue;
        seen.add(key);
        filters.push({ ...filter, key, column: filter.column || key });
      }
    }
    return filters;
  }, [activeDashboard?.panels]);
  const selectedPanel = activeDashboard?.panels.find((panel) => panel.id === selectedPanelId) ?? null;
  const selectedColumns = useMemo(
    () => (selectedPanel ? resultColumns(results[selectedPanel.id]) : []),
    [selectedPanel, results]
  );

  function restoreFromStorage(saved: unknown, list: DbConnection[], first: string, fromMcp = false) {
    const state = normalizeState(saved) as PluginState;
    const preferred = state.defaultQueryConnectionId && list.some((conn) => conn.id === state.defaultQueryConnectionId)
      ? state.defaultQueryConnectionId
      : first;
    const restored = state.dashboards.map((dashboard) => ({
      ...dashboard,
      panels: dashboard.panels.map((panel) => {
        const byName = panel.targetConnection
          ? list.find((conn) => conn.name.toLowerCase() === panel.targetConnection!.toLowerCase())
          : undefined;
        const valid = panel.connectionId && list.some((conn) => conn.id === panel.connectionId);
        return {
          ...panel,
          connectionId: byName?.id ?? (valid ? panel.connectionId : preferred),
        };
      }),
    }));
    setDefaultQueryConnectionId(preferred);
    setDefaultConnection(preferred);
    setFolders(state.folders);
    setDashboards(restored);
    setFilterValues(state.filterValues);
    setCollapsedFolderIds(state.collapsedFolderIds);
    setRefreshIntervalMs(state.refreshIntervalMs);
    setActiveDashboardId(state.activeDashboardId);
    if (fromMcp) {
      const known = new Set(dashboards.flatMap((dashboard) => dashboard.panels.map((panel) => panel.id)));
      const added = restored.flatMap((dashboard) => dashboard.panels).filter((panel) => !known.has(panel.id));
      const newest = added.at(-1);
      const stillVisible = restored.some((dashboard) => dashboard.panels.some((panel) => panel.id === selectedPanelId));
      if (newest) {
        setSelectedPanelId(newest.id);
        setEditorTarget("panel");
        setActiveDashboardId(restored.find((dashboard) => dashboard.panels.some((panel) => panel.id === newest.id))?.id ?? state.activeDashboardId);
      } else if (!stillVisible) {
        setSelectedPanelId(restored.find((item) => item.id === state.activeDashboardId)?.panels[0]?.id ?? "");
      }
    } else {
      setSelectedPanelId(restored.find((item) => item.id === state.activeDashboardId)?.panels[0]?.id ?? "");
    }
    setConnections(list);
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const host = window.dbxPlugin;
      await host.ready;
      if (cancelled) return;

      let saved: unknown = null;
      if (host.capabilities?.storage && host.storage) saved = await readStoredState(host.storage);
      syncedStorage.current = JSON.stringify(saved ?? null);

      let list: DbConnection[] = [];
      if (host.capabilities?.connectionsApi && host.getConnections) {
        list = (await host.getConnections()).filter(
          (conn) => (conn.dbType ?? conn.dialect ?? "").toLowerCase() !== "plugin"
        );
      }
      const fromContext = host.context?.connectionId;
      const first =
        (fromContext && list.some((conn) => conn.id === fromContext) && fromContext) || list[0]?.id || "";

      restoreFromStorage(saved, list, first);
      setReady(true);
    })().catch((e: unknown) => {
      setNotice(e instanceof Error ? e.message : String(e));
    });
    return () => { cancelled = true; };
  }, []);

  function patchActive(patch: Partial<Dashboard>) {
    if (!editing) return;
    setDashboards((prev) => prev.map((dashboard) =>
      dashboard.id === activeDashboardId ? { ...dashboard, ...patch } : dashboard
    ));
  }

  function updateLayout(layout: ReadonlyArray<{ i: string; x: number; y: number; w: number; h: number }>) {
    if (!editing || !activeDashboard) return;
    const clamp = (value: number, min: number, max: number) =>
      Math.min(max, Math.max(min, Number.isFinite(value) ? Math.round(value) : min));
    const byId = new Map(layout.map((item) => [item.i, item]));
    const panels = activeDashboard.panels.map((panel) => {
      const item = byId.get(panel.id);
      if (!item) return panel;
      const h = clamp(item.h, 1, 12);
      const w = clamp(item.w, 1, 12);
      const next = {
        x: clamp(item.x, 0, 12 - w),
        y: clamp(item.y, 0, 200),
        w,
        h,
      };
      if (panel.x === next.x && panel.y === next.y && panel.w === next.w && panel.h === next.h) {
        return panel;
      }
      return { ...panel, ...next };
    });
    if (panels.every((panel, index) => panel === activeDashboard.panels[index])) return;
    patchActive({ panels });
  }

  function patchSelected(patch: Partial<Panel>) {
    if (!editing || !selectedPanel || !activeDashboard) return;
    patchActive({ panels: updatePanel(activeDashboard.panels, selectedPanel.id, patch) });
  }

  function toggleSidebar() { setSidebarOpen((value) => !value); }

  function setDefaultQueryConnection(id: string) {
    if (!connections.some((conn) => conn.id === id)) return;
    setDefaultQueryConnectionId(id);
    setDefaultConnection(id);
  }

  function selectPanel(id: string) {
    setSelectedPanelId(id);
    if (id) setEditorTarget("panel");
    const panel = activeDashboard?.panels.find((item) => item.id === id);
    panelSnapshot.current = editing && panel ? JSON.stringify(panel) : null;
  }

  function goHome() {
    setEditing(false);
    setActiveDashboardId("");
    setSelectedPanelId("");
    setEditorTarget("none");
    panelSnapshot.current = null;
    setNotice("");
  }

  function startEdit() {
    editSnapshot.current = JSON.stringify({
      folders,
      dashboards,
      activeDashboardId,
      filterValues,
      collapsedFolderIds,
      refreshIntervalMs,
    });
    panelSnapshot.current = selectedPanel ? JSON.stringify(selectedPanel) : null;
    setEditing(true);
    setEditorTarget("none");
    setNotice("");
  }

  function cancelEdit() {
    if (editSnapshot.current) {
      const snapshot = JSON.parse(editSnapshot.current) as {
        folders: Folder[];
        dashboards: Dashboard[];
        activeDashboardId: string;
        filterValues: Record<string, Record<string, string>>;
        collapsedFolderIds: string[];
        refreshIntervalMs: number;
      };
      setFolders(snapshot.folders);
      setDashboards(snapshot.dashboards);
      setActiveDashboardId(snapshot.activeDashboardId);
      setFilterValues(snapshot.filterValues);
      setCollapsedFolderIds(snapshot.collapsedFolderIds);
      setRefreshIntervalMs(snapshot.refreshIntervalMs);
      setSelectedPanelId(snapshot.dashboards[0]?.panels[0]?.id ?? "");
    }
    editSnapshot.current = null;
    panelSnapshot.current = null;
    setEditing(false);
    setEditorTarget("none");
  }

  async function saveEdit() {
    if (!(await save())) return;
    editSnapshot.current = null;
    panelSnapshot.current = null;
    setEditing(false);
    setEditorTarget("none");
  }

  function cancelPanelEdit() {
    if (!panelSnapshot.current || !activeDashboard || !selectedPanel) return;
    const original = JSON.parse(panelSnapshot.current) as Panel;
    setDashboards((prev) => prev.map((dashboard) => dashboard.id === activeDashboard.id
      ? { ...dashboard, panels: dashboard.panels.map((panel) => panel.id === original.id ? original : panel) }
      : dashboard));
    panelSnapshot.current = null;
    setNotice("Panel changes discarded.");
  }

  async function savePanelEdit() {
    if (!(await save())) return;
    panelSnapshot.current = selectedPanel ? JSON.stringify(selectedPanel) : null;
  }

  function exportData(dashboardId: string) {
    return createBackup({
      folders,
      dashboards,
      activeDashboardId,
      filterValues,
      collapsedFolderIds,
      refreshIntervalMs,
    }, dashboardId);
  }

  async function importData(text: string) {
    const backup = parseBackup(text);
    if (!backup) {
      setNotice("Invalid backup file.");
      return false;
    }
    const incoming = backup.state;
    const full = backup.kind === "full";
    const nextFolders = full
      ? incoming.folders
      : [...folders, ...incoming.folders.filter((folder) => !folders.some((item) => item.id === folder.id))];
    const nextDashboards = full
      ? incoming.dashboards
      : [
          ...dashboards,
          ...incoming.dashboards.filter((dashboard) => !dashboards.some((item) => item.id === dashboard.id)),
        ];
    const nextActive = full
      ? incoming.activeDashboardId
      : (incoming.dashboards.find((dashboard) => nextDashboards.some((item) => item.id === dashboard.id))?.id ?? activeDashboardId);

    const host = window.dbxPlugin;
    if (host.capabilities?.storage && host.storage) {
      await writeStoredState(host.storage, {
        folders: nextFolders,
        dashboards: nextDashboards,
        activeDashboardId: nextActive,
        filterValues: incoming.filterValues,
        collapsedFolderIds: incoming.collapsedFolderIds,
        refreshIntervalMs: incoming.refreshIntervalMs,
        defaultQueryConnectionId: incoming.defaultQueryConnectionId,
      });
    }
    setFolders(nextFolders);
    setDashboards(nextDashboards);
    setActiveDashboardId(nextActive);
    setSelectedPanelId(nextDashboards.find((item) => item.id === nextActive)?.panels[0]?.id ?? "");
    setFilterValues(incoming.filterValues);
    setCollapsedFolderIds(incoming.collapsedFolderIds);
    setRefreshIntervalMs(incoming.refreshIntervalMs);
    setEditing(false);
    setEditorTarget("none");
    setLastCreated(null);
    setNotice(full ? "Full backup imported." : "Dashboard imported into sidebar.");
    return true;
  }

  function editPanel(id: string) {
    if (!editing) startEdit();
    setSelectedPanelId(id);
    setEditorTarget("panel");
    const panel = activeDashboard?.panels.find((item) => item.id === id);
    panelSnapshot.current = panel ? JSON.stringify(panel) : null;
  }

  function focusDashboard(id: string, panelId?: string) {
    if (id !== activeDashboardId) {
      setEditing(false);
      editSnapshot.current = null;
      setEditorTarget("none");
    }
    setActiveDashboardId(id);
    setSelectedPanelId(panelId ?? dashboards.find((item) => item.id === id)?.panels[0]?.id ?? "");
    setNotice("");
  }

  function nextOrder() {
    return Math.max(0, ...folders.map((folder) => folder.order), ...dashboards.map((dashboard) => dashboard.order)) + 1;
  }

  function addDashboard(folderId = "") {
    const dashboard = {
      ...createDashboard(DEFAULT_TITLE, folderId, nextOrder()),
      panels: [],
    };
    setDashboards((prev) => [...prev, dashboard]);
    if (folderId) {
      setCollapsedFolderIds((prev) => prev.filter((id) => id !== folderId));
    }
    setLastCreated({ kind: "dashboard", id: dashboard.id, name: DEFAULT_TITLE });
    focusDashboard(dashboard.id);
  }

  function addFolder(parentId = "") {
    const folder = createFolder("New folder", parentId, nextOrder());
    setFolders((prev) => [...prev, folder]);
    if (parentId) {
      setCollapsedFolderIds((prev) => prev.filter((id) => id !== parentId));
    }
    setLastCreated({ kind: "folder", id: folder.id, name: folder.name });
  }

  function renameDashboard(id: string, title: string) {
    if (!title.trim()) return;
    setDashboards((prev) => prev.map((item) => item.id === id ? { ...item, title: title.trim() } : item));
  }

  function deleteDashboard(id: string) {
    setDashboards((prev) => prev.filter((item) => item.id !== id));
    if (activeDashboardId === id) goHome();
  }

  function renameFolder(id: string, name: string) {
    if (!name.trim()) return;
    setFolders((prev) => prev.map((folder) => folder.id === id ? { ...folder, name: name.trim() } : folder));
  }

  function deleteFolder(id: string) {
    const folder = folders.find((item) => item.id === id);
    const target = folder?.parentId ?? "";
    setFolders((prev) => prev
      .filter((item) => item.id !== id)
      .map((item) => item.parentId === id ? { ...item, parentId: target } : item));
    setDashboards((prev) => prev.map((item) => item.folderId === id ? { ...item, folderId: target } : item));
    setCollapsedFolderIds((prev) => prev.filter((folderId) => folderId !== id));
  }

  function toggleFolder(id: string) {
    setCollapsedFolderIds((prev) =>
      prev.includes(id) ? prev.filter((folderId) => folderId !== id) : [...prev, id]
    );
  }

  function add(chartType: ChartType) {
    if (!editing || !activeDashboard) return;
    const panels = addPanel(activeDashboard.panels, chartType, defaultConnection);
    patchActive({ panels });
    setSelectedPanelId(panels[panels.length - 1].id);
  }

  function addPanelFromMenu() {
    if (!activeDashboard) return;
    const panels = addPanel(activeDashboard.panels, "bar", defaultConnection);
    setDashboards((prev) => prev.map((dashboard) =>
      dashboard.id === activeDashboard.id ? { ...dashboard, panels } : dashboard
    ));
    setSelectedPanelId(panels[panels.length - 1].id);
    setEditing(true);
    setEditorTarget("create");
  }

  function createPanelFrom(panel: Panel) {
    if (!editing || !activeDashboard) return;
    const panels = [
      ...activeDashboard.panels,
      { ...panel, x: 0, y: activeDashboard.panels.length * 4, w: 6, h: 4 },
    ];
    patchActive({ panels });
    setSelectedPanelId(panel.id);
    setEditorTarget("panel");
    setNotice("Panel added to dashboard.");
  }

  function removeSelected() {
    if (!editing || !selectedPanel || !activeDashboard) return;
    const panels = removePanel(activeDashboard.panels, selectedPanel.id);
    patchActive({ panels });
    setSelectedPanelId(panels[0]?.id ?? "");
    setEditorTarget("none");
  }

  function removePanelById(panel: Panel) {
    if (!editing || !activeDashboard) return;
    const panels = removePanel(activeDashboard.panels, panel.id);
    patchActive({ panels });
    if (selectedPanelId === panel.id) {
      setSelectedPanelId(panels[0]?.id ?? "");
      setEditorTarget("none");
    }
  }

  function setFilterValue(key: string, value: string) {
    const checkedKey = filterValueSchema.safeParse(key);
    const checkedValue = filterValueSchema.safeParse(value);
    if (!activeDashboardId || !checkedKey.success || !checkedValue.success) return;
    setFilterValues((prev) => ({
      ...prev,
      [activeDashboardId]: { ...(prev[activeDashboardId] ?? {}), [key]: value },
    }));
  }

  function dragStart(event: DragEvent<HTMLDivElement>, panelId: string) {
    if (!editing) return;
    setDraggedId(panelId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", panelId);
  }

  function dragOver(event: DragEvent<HTMLElement>, panelId: string) {
    if (!draggedId || draggedId === panelId) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    setDropTargetId(panelId);
  }

  function drop(event: DragEvent<HTMLElement>, panelId: string) {
    event.preventDefault();
    if (draggedId && draggedId !== panelId && activeDashboard) {
      patchActive({ panels: movePanel(activeDashboard.panels, draggedId, panelId) });
    }
    setDraggedId("");
    setDropTargetId("");
  }

  function endDrag() { setDraggedId(""); setDropTargetId(""); }

  function clearSidebarDrag() {
    setDraggedFolderId("");
    setDraggedDashboardId("");
    setFolderDropId("");
    setDashboardDropId("");
    setDropInside(false);
    setRootDrop(false);
  }

  function rootIds() {
    return [...folders.filter((folder) => folder.parentId === "").map((folder) => folder.id),
      ...dashboards.filter((dashboard) => dashboard.folderId === "").map((dashboard) => dashboard.id)]
      .sort((a, b) => {
        const orderOf = (id: string) =>
          folders.find((folder) => folder.id === id)?.order ?? dashboards.find((dashboard) => dashboard.id === id)?.order ?? 0;
        return orderOf(a) - orderOf(b);
      });
  }

  function applyRootOrder(ids: string[]) {
    const rank = new Map(ids.map((id, index) => [id, index + 1]));
    setFolders((prev) => prev.map((folder) =>
      folder.parentId === "" && rank.has(folder.id)
        ? { ...folder, order: rank.get(folder.id)! }
        : folder));
    setDashboards((prev) => prev.map((dashboard) =>
      dashboard.folderId === "" && rank.has(dashboard.id)
        ? { ...dashboard, order: rank.get(dashboard.id)! }
        : dashboard));
  }

  function reorderRoot(dragId: string, beforeId: string) {
    const ids = rootIds();
    if (!ids.includes(beforeId) || dragId === beforeId) return;
    const next = ids.filter((id) => id !== dragId);
    next.splice(next.indexOf(beforeId), 0, dragId);
    applyRootOrder(next);
    setFolders((prev) => prev.map((folder) => folder.id === dragId && folder.parentId !== "" ? { ...folder, parentId: "" } : folder));
    setDashboards((prev) => prev.map((dashboard) => dashboard.id === dragId && dashboard.folderId !== "" ? { ...dashboard, folderId: "" } : dashboard));
  }

  function folderDragStart(event: DragEvent<HTMLElement>, id: string) {
    setDraggedFolderId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", `folder:${id}`);
  }

  function folderDragOver(event: DragEvent<HTMLElement>, id: string) {
    if ((!draggedFolderId && !draggedDashboardId) ||
        (draggedFolderId === id) ||
        (draggedFolderId && isDescendant(folders, id, draggedFolderId))) return;
    event.preventDefault();
    event.stopPropagation();
    const head = event.currentTarget.querySelector(".folder-head") ?? event.currentTarget;
    const rect = head.getBoundingClientRect();
    setDropInside(event.clientY > rect.top + rect.height * 0.45);
    setFolderDropId(id);
  }

  function folderDrop(event: DragEvent<HTMLElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    const source = draggedFolderId || draggedDashboardId;
    if (source && source !== id) {
      if (dropInside) {
        if (draggedFolderId) {
          setFolders((prev) => moveFolderInto(prev, draggedFolderId, id));
          setCollapsedFolderIds((prev) => prev.filter((folderId) => folderId !== id));
        } else {
          setDashboards((prev) => moveDashboard(prev, draggedDashboardId, { folderId: id }));
        }
      } else {
        reorderRoot(source, id);
      }
    }
    clearSidebarDrag();
  }

  function dashboardDragStart(event: DragEvent<HTMLElement>, id: string) {
    setDraggedDashboardId(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", `dashboard:${id}`);
  }

  function dashboardDragOver(event: DragEvent<HTMLElement>, id: string) {
    const source = draggedDashboardId || draggedFolderId;
    if (!source || source === id) return;
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setDropInside(event.clientY > rect.top + rect.height / 2);
    setDashboardDropId(id);
  }

  function dashboardDrop(event: DragEvent<HTMLElement>, id: string) {
    event.preventDefault();
    event.stopPropagation();
    const source = draggedDashboardId || draggedFolderId;
    if (source && source !== id) reorderRoot(source, id);
    clearSidebarDrag();
  }

  function rootDragOver(event: DragEvent<HTMLElement>) {
    if (!draggedDashboardId && !draggedFolderId) return;
    event.preventDefault();
    setRootDrop(true);
  }

  function dropOnRoot(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    const source = draggedDashboardId || draggedFolderId;
    if (source) {
      setFolders((prev) => prev.map((folder) => folder.id === source ? { ...folder, parentId: "" } : folder));
      setDashboards((prev) => prev.map((dashboard) => dashboard.id === source ? { ...dashboard, folderId: "" } : dashboard));
      applyRootOrder([...rootIds().filter((id) => id !== source), source]);
    }
    clearSidebarDrag();
  }

  async function runPanel(panel: Panel) {
    if (panel.chartType === "text") {
      setResults((prev) => { const next = { ...prev }; delete next[panel.id]; return next; });
      setErrors((prev) => { const next = { ...prev }; delete next[panel.id]; return next; });
      return;
    }
    const host = window.dbxPlugin;
    setErrors((prev) => { const next = { ...prev }; delete next[panel.id]; return next; });
    setNotice("");
    if (!host.capabilities?.dataApi || !host.queryData) {
      toast("Read-only queries need DBX 0.6+ (Host API 1.4).", { id: "dbx-data-api" });
      return;
    }
    const byName = panel.targetConnection
      ? connections.find((conn) => conn.name.toLowerCase() === panel.targetConnection!.toLowerCase())
      : undefined;
    const connectionId = byName?.id ??
      (connections.some((conn) => conn.id === panel.connectionId) ? panel.connectionId : defaultConnection);
    if (!connectionId) {
      setErrors((prev) => ({ ...prev, [panel.id]: "Select an open DBX connection first." }));
      return;
    }
    setBusy((prev) => ({ ...prev, [panel.id]: true }));
    try {
      const rendered = renderSql(panel.sql, activeFilterValues);
      // Keep the filter panel's own result unfiltered so its dropdown options stay complete.
      const sql = panel.chartType === "filter"
        ? rendered
        : applyFilters(rendered, dashboardFilters, activeFilterValues, panel.config.filters ?? []);
      let result: Awaited<ReturnType<NonNullable<typeof host.queryData>>>;
      const delays = [400, 1200];
      for (let attempt = 0; ; attempt += 1) {
        try {
          result = await host.queryData({
            connectionId,
            database: panel.database || undefined,
            sql,
            maxRows: 200,
          });
          break;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (attempt >= delays.length || !TRANSIENT_QUERY_ERROR.test(message)) throw error;
          await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
        }
      }
      const checked = queryResultSchema.safeParse(result);
      if (!checked.success) {
        setErrors((prev) => ({ ...prev, [panel.id]: "Unexpected query result from DBX." }));
        return;
      }
      const validated = checked.data as QueryResult;
      setResults((prev) => ({ ...prev, [panel.id]: validated }));
      setRefreshTick((tick) => tick + 1);
      if (validated.truncated) setNotice("Some panels were truncated at 200 rows.");
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      const friendly = TRANSIENT_QUERY_ERROR.test(message)
        ? "Database is temporarily unreachable — retried twice. Refresh to try again."
        : message;
      setResults((prev) => { const next = { ...prev }; delete next[panel.id]; return next; });
      setErrors((prev) => ({ ...prev, [panel.id]: friendly }));
    } finally {
      setBusy((prev) => ({ ...prev, [panel.id]: false }));
    }
  }

  async function runAll() {
    if (!activeDashboard) return;
    for (const panel of activeDashboard.panels) await runPanel(panel);
  }

  async function loadDatabases(connectionId: string, force = false) {
    if (!connectionId || (!force && databaseCache.current[connectionId])) return;
    const host = window.dbxPlugin;
    const conn = connections.find((item) => item.id === connectionId);
    if (!conn || !host.capabilities?.dataApi || !host.queryData) return;
    if (conn.connected === false) {
      const defaultDb = conn.database;
      if (defaultDb) setDatabaseOptions((prev) => ({ ...prev, [connectionId]: [defaultDb] }));
      if (force) setNotice(`Connection "${conn.name}" is closed. Open it in DBX, then refresh databases.`);
      return;
    }

    const dialect = (conn.dialect ?? conn.dbType ?? "").toLowerCase();
    const sql = dialect.includes("postgres")
      ? "SELECT datname FROM pg_database"
      : dialect.includes("clickhouse")
        ? "SELECT name FROM system.databases"
        : dialect.includes("mysql") || dialect.includes("mariadb")
          ? "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA"
          : dialect.includes("mssql") || dialect.includes("sqlserver")
            ? "SELECT name FROM sys.databases"
            : dialect.includes("sqlite")
              ? "PRAGMA database_list"
              : "";

    let names: string[] = [];
    if (sql) {
      try {
        const result = await host.queryData({ connectionId, sql, maxRows: 100 });
        // Defensive: the plugin bridge normally returns columns/rows; some
        // hosts may expose a ready-made databases array.
        const direct = (result as QueryResult).databases;
        names = Array.isArray(direct)
          ? direct.map(String).filter(Boolean)
          : result.rows.map((row) => String(row[0] ?? "")).filter(Boolean);
        names = [...new Set(names)];
      } catch {
        // Keep the default database as a fallback and explain the real cause.
        if (force) setNotice(`Could not query databases on "${conn.name}". Open it in DBX and grant data access, then retry.`);
      }
    }
    if (!names.length && conn.database) names = [conn.database];
    if (names.length) {
      databaseCache.current[connectionId] = names;
      setDatabaseOptions((prev) => ({ ...prev, [connectionId]: names }));
    }
  }

  async function refreshDatabases(connectionId: string) {
    await loadDatabases(connectionId, true);
  }

  useEffect(() => {
    if (!ready || !selectedPanel) return;
    const byName = selectedPanel.targetConnection
      ? connections.find((conn) => conn.name.toLowerCase() === selectedPanel.targetConnection!.toLowerCase())
      : undefined;
    const id = byName?.id ?? selectedPanel.connectionId;
    if (id) void loadDatabases(id);
  }, [ready, selectedPanel?.connectionId, selectedPanel?.targetConnection, connections]);

  useEffect(() => {
    runAllRef.current = () => { void runAll(); };
  });

  const panelsKey = activeDashboard
    ? JSON.stringify(activeDashboard.panels.map((panel) => ({
        id: panel.id,
        sql: panel.sql,
        connectionId: panel.connectionId,
        chartType: panel.chartType,
        config: panel.config,
      })))
    : "";
  const filtersKey = JSON.stringify(activeFilterValues);

  // Like Dashboard-BITools' usePanelData: load every panel automatically when
  // the selected dashboard, its SQL or its filter values change.
  useEffect(() => {
    if (!ready || !activeDashboardId) return;
    void runAllRef.current();
  }, [ready, activeDashboardId, panelsKey, filtersKey]);

  // Auto-refresh is scoped to the selected dashboard only.
  useEffect(() => {
    if (!ready || !activeDashboard || refreshIntervalMs <= 0) return;
    const timer = window.setInterval(() => runAllRef.current(), refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [ready, activeDashboardId, refreshIntervalMs]);

  // Persist sidebar/create/rename/drag changes without needing Edit → Save.
  const stateKey = JSON.stringify({
    folders, dashboards, activeDashboardId, filterValues, collapsedFolderIds, refreshIntervalMs,
    defaultQueryConnectionId,
  });
  useEffect(() => {
    if (!ready || editing) return;
    const timer = window.setTimeout(() => { void save(true); }, 400);
    return () => window.clearTimeout(timer);
  }, [ready, editing, stateKey]);

  // MCP tools write plugin storage directly; pick up their changes in the UI.
  useEffect(() => {
    if (!ready) return;
    const host = window.dbxPlugin;
    if (!host.capabilities?.storage || !host.storage) return;
    const storage = host.storage;
    const timer = window.setInterval(async () => {
      if (editing) return;
      try {
        const saved = await readStoredState(storage);
        const key = JSON.stringify(saved ?? null);
        if (key === syncedStorage.current) return;
        syncedStorage.current = key;
        restoreFromStorage(saved, connections, defaultConnection, true);
      } catch {
        // Storage may briefly be unavailable; the next tick retries.
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [ready, editing, connections, defaultConnection, dashboards, selectedPanelId]);

  async function save(silent = false): Promise<boolean> {
    const host = window.dbxPlugin;
    if (!host.capabilities?.storage || !host.storage) {
      if (!silent) setNotice("This host does not support plugin storage.");
      return false;
    }
    try {
      await writeStoredState(host.storage, {
        folders: JSON.parse(JSON.stringify(folders)),
        dashboards: JSON.parse(JSON.stringify(dashboards)),
        activeDashboardId,
        filterValues,
        collapsedFolderIds,
        refreshIntervalMs,
        defaultQueryConnectionId,
      });
      if (!silent) setNotice("Dashboards saved.");
      return true;
    } catch (error) {
      if (!silent) setNotice(`Save failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  return {
    ready, folders, dashboards, activeDashboardId, activeDashboard,
    selectedPanelId, selectedPanel, selectedColumns, connections, results, errors, busy,
    sidebarOpen, toggleSidebar, lastCreated,
    editing, editorTarget, filterValues, activeFilterValues, collapsedFolderIds, refreshIntervalMs, setRefreshIntervalMs,
    defaultConnection, setDefaultQueryConnection,
    databaseOptions, loadDatabases, refreshDatabases, refreshTick,
    notice, draggedId, dropTargetId,
    draggedFolderId, draggedDashboardId, folderDropId, dashboardDropId, rootDrop, dropInside,
    selectPanel, editPanel, focusDashboard, goHome, startEdit, cancelEdit, saveEdit,
    cancelPanelEdit, savePanelEdit,
    exportData, importData, addDashboard,
    addFolder, renameDashboard, deleteDashboard,
    renameFolder, deleteFolder, toggleFolder,
    add, addPanelFromMenu, createPanelFrom, removeSelected, removePanelById, setFilterValue, patchActive,
    patchSelected, updateLayout, dragStart, dragOver, drop, endDrag,
    folderDragStart, folderDragOver, folderDrop,
    dashboardDragStart, dashboardDragOver, dashboardDrop, rootDragOver, dropOnRoot,
    runPanel, runAll, save,
  };
}

export type DashboardWorkspace = ReturnType<typeof useDashboardWorkspace>;
