import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_TITLE,
  addPanel,
  createDashboard,
  createFolder,
  removePanel,
  updatePanel,
} from "../dashboard";
import { createBackup, mergeBackup, parseBackup } from "../lib/backup";
import { resultColumns } from "../lib/chart";
import { resolveState } from "../lib/connections";
import { filterValueSchema } from "../lib/validation";
import type { ChartType, Dashboard, DbConnection, Folder, Panel, PanelFilterDef, PluginState } from "../types";
import { usePanelQueries } from "./usePanelQueries";
import { useSidebarDrag } from "./useSidebarDrag";
import { useStorageSync } from "./useStorageSync";

const NO_FILTERS: Record<string, string> = {};

export function useDashboardWorkspace() {
  const [ready, setReady] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [dashboards, setDashboards] = useState<Dashboard[]>([]);
  const [activeDashboardId, setActiveDashboardId] = useState("");
  const [selectedPanelId, setSelectedPanelId] = useState("");
  const [defaultConnection, setDefaultConnection] = useState("");
  const [defaultQueryConnectionId, setDefaultQueryConnectionId] = useState("");
  const [connections, setConnections] = useState<DbConnection[]>([]);
  const [filterValues, setFilterValues] = useState<Record<string, Record<string, string>>>({});
  const [collapsedFolderIds, setCollapsedFolderIds] = useState<string[]>([]);
  const [refreshIntervalMs, setRefreshIntervalMs] = useState(30000);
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

  const activeDashboard = dashboards.find((item) => item.id === activeDashboardId) ?? null;
  const activeFilterValues = filterValues[activeDashboardId] ?? NO_FILTERS;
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
  const { results, errors, busy, databaseOptions, refreshDatabases, runPanel, runAll } = usePanelQueries({
    ready, activeDashboard, selectedPanel, connections, defaultConnection,
    dashboardFilters, filterValues: activeFilterValues, refreshIntervalMs, setNotice,
  });
  const selectedColumns = useMemo(
    () => (selectedPanel ? resultColumns(results[selectedPanel.id]) : []),
    [selectedPanel, results]
  );
  const sidebarDrag = useSidebarDrag({ folders, dashboards, setFolders, setDashboards, setCollapsedFolderIds });

  const workspace = useMemo<PluginState>(() => ({
    folders, dashboards, activeDashboardId, filterValues, collapsedFolderIds, refreshIntervalMs,
    defaultQueryConnectionId,
  }), [folders, dashboards, activeDashboardId, filterValues, collapsedFolderIds, refreshIntervalMs, defaultQueryConnectionId]);

  const sync = useStorageSync({
    ready,
    editing,
    current: workspace,
    resolve: (saved) => resolveState(saved, connections, defaultConnection),
    apply: applyWorkspace,
    onExternalChange: showExternalChange,
    setNotice,
  });

  function applyWorkspace(state: PluginState) {
    setFolders(state.folders);
    setDashboards(state.dashboards);
    setFilterValues(state.filterValues);
    setCollapsedFolderIds(state.collapsedFolderIds);
    setRefreshIntervalMs(state.refreshIntervalMs);
    setActiveDashboardId(state.activeDashboardId);
    setDefaultQueryConnectionId(state.defaultQueryConnectionId ?? "");
    setDefaultConnection((prev) => state.defaultQueryConnectionId || prev);
  }

  function firstPanelId(state: PluginState) {
    return state.dashboards.find((item) => item.id === state.activeDashboardId)?.panels[0]?.id ?? "";
  }

  function showExternalChange(state: PluginState) {
    applyWorkspace(state);
    const known = new Set(dashboards.flatMap((dashboard) => dashboard.panels.map((panel) => panel.id)));
    const newest = state.dashboards.flatMap((dashboard) => dashboard.panels).filter((panel) => !known.has(panel.id)).at(-1);
    if (newest) {
      setSelectedPanelId(newest.id);
      setEditorTarget("panel");
      setActiveDashboardId(state.dashboards.find((dashboard) => dashboard.panels.includes(newest))?.id ?? state.activeDashboardId);
    } else if (!state.dashboards.some((dashboard) => dashboard.panels.some((panel) => panel.id === selectedPanelId))) {
      setSelectedPanelId(firstPanelId(state));
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const host = window.dbxPlugin;
      await host.ready;
      if (cancelled) return;

      const saved = await sync.load();

      let list: DbConnection[] = [];
      if (host.capabilities?.connectionsApi && host.getConnections) {
        list = (await host.getConnections()).filter(
          (conn) => (conn.dbType ?? conn.dialect ?? "").toLowerCase() !== "plugin"
        );
      }
      const fromContext = host.context?.connectionId;
      const first =
        (fromContext && list.some((conn) => conn.id === fromContext) && fromContext) || list[0]?.id || "";

      if (cancelled) return;
      const state = resolveState(saved, list, first);
      sync.markLoaded(saved, state);
      setDefaultConnection(first);
      applyWorkspace(state);
      setSelectedPanelId(firstPanelId(state));
      setConnections(list);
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
    editSnapshot.current = JSON.stringify(workspace);
    panelSnapshot.current = selectedPanel ? JSON.stringify(selectedPanel) : null;
    setEditing(true);
    setEditorTarget("none");
    setNotice("");
  }

  function cancelEdit() {
    if (editSnapshot.current) {
      const snapshot = JSON.parse(editSnapshot.current) as PluginState;
      applyWorkspace(snapshot);
      setSelectedPanelId(firstPanelId(snapshot));
    }
    editSnapshot.current = null;
    panelSnapshot.current = null;
    setEditing(false);
    setEditorTarget("none");
  }

  async function saveEdit() {
    if (!(await sync.save())) return;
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
    if (!(await sync.save())) return;
    panelSnapshot.current = selectedPanel ? JSON.stringify(selectedPanel) : null;
    // Cancel goes back to what is saved, including changes merged from MCP tools.
    editSnapshot.current = JSON.stringify(sync.savedState());
  }

  function exportData(dashboardId: string) {
    return createBackup(workspace, dashboardId);
  }

  async function importData(text: string) {
    const backup = parseBackup(text);
    if (!backup) {
      setNotice("Invalid backup file.");
      return false;
    }
    const full = backup.kind === "full";
    const next = mergeBackup(workspace, backup);
    try {
      await sync.replace(next);
    } catch (error) {
      setNotice(`Import failed: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
    applyWorkspace(next);
    setSelectedPanelId(firstPanelId(next));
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

  return {
    ready, folders, dashboards, activeDashboardId, activeDashboard,
    selectedPanelId, selectedPanel, selectedColumns, connections, results, errors, busy,
    sidebarOpen, toggleSidebar, lastCreated,
    editing, editorTarget, filterValues, activeFilterValues, collapsedFolderIds, refreshIntervalMs, setRefreshIntervalMs,
    defaultConnection, setDefaultQueryConnection,
    databaseOptions, refreshDatabases,
    notice, ...sidebarDrag,
    selectPanel, editPanel, focusDashboard, goHome, startEdit, cancelEdit, saveEdit,
    cancelPanelEdit, savePanelEdit,
    exportData, importData, addDashboard,
    addFolder, renameDashboard, deleteDashboard,
    renameFolder, deleteFolder, toggleFolder,
    add, addPanelFromMenu, createPanelFrom, removeSelected, removePanelById, setFilterValue, patchActive,
    patchSelected, updateLayout,
    runPanel, runAll,
  };
}

export type DashboardWorkspace = ReturnType<typeof useDashboardWorkspace>;
