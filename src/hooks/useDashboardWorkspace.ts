import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_TITLE,
  addPanel,
  createDashboard,
  createFolder,
  duplicateDashboard,
  duplicatePanel,
  removePanel,
  updatePanel,
} from "../dashboard";
import type { ConnectionMapRequest } from "../components/ConnectionMapPage";
import { createBackup, importSources, mergeBackup, parseBackup, prepareImport } from "../lib/backup";
import { resultColumns } from "../lib/chart";
import { readVersion } from "../lib/history";
import type { DashboardVersion } from "../lib/history";
import { supportsConfig, withPalette } from "../lib/chart-config";
import type { ParsedBackup } from "../lib/backup";
import { applyConnectionEdits, applyConnectionMap, connectionInfo, connectionSources, resolveState, usualConnection } from "../lib/connections";
import type { BiConnectionEdit, ConnectionSource } from "../lib/connections";
import { filterValuesSchema } from "../lib/validation";
import type { BiConnection, ChartType, Dashboard, DbConnection, Folder, Panel, PanelFilterDef, PluginState } from "../types";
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
  const pluginConnectionIds = useRef<string[]>([]);
  const [biConnections, setBiConnections] = useState<BiConnection[]>([]);
  /** The backup waiting for its connections to be matched. */
  const [mapping, setMapping] = useState<(ConnectionMapRequest & { backup: ParsedBackup }) | null>(null);
  /** What the open Connections page lists. */
  const [connectionPage, setConnectionPage] = useState(false);
  const [historyPage, setHistoryPage] = useState(false);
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
  const dashboardRefreshMs = activeDashboard?.refreshIntervalMs ?? refreshIntervalMs;
  const { results, errors, busy, databaseOptions, loadDatabases, runPanel, runAll } = usePanelQueries({
    ready, activeDashboard, selectedPanel, connections, biConnections,
    dashboardFilters, filterValues: activeFilterValues, refreshIntervalMs: dashboardRefreshMs, setNotice,
  });
  const selectedColumns = useMemo(
    () => (selectedPanel ? resultColumns(results[selectedPanel.id]) : []),
    [selectedPanel, results]
  );
  const sidebarDrag = useSidebarDrag({ folders, dashboards, setFolders, setDashboards, setCollapsedFolderIds });

  const workspace = useMemo<PluginState>(() => ({
    folders, dashboards, activeDashboardId, filterValues, collapsedFolderIds, refreshIntervalMs,
    defaultQueryConnectionId, biConnections,
  }), [folders, dashboards, activeDashboardId, filterValues, collapsedFolderIds, refreshIntervalMs, defaultQueryConnectionId, biConnections]);

  const sync = useStorageSync({
    ready,
    editing,
    current: workspace,
    resolve: (saved) => resolveState(saved, connections, defaultConnection, pluginConnectionIds.current),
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
    setBiConnections(state.biConnections);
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

  /** Lists the connections that can run SQL; plugin connections cannot. */
  async function fetchConnections(): Promise<DbConnection[]> {
    const host = window.dbxPlugin;
    if (!host.capabilities?.connectionsApi || !host.getConnections) return [];
    const all = await host.getConnections();
    const isPlugin = (conn: DbConnection) => (conn.dbType ?? conn.dialect ?? "").toLowerCase() === "plugin";
    const usable = all.filter((conn) => !isPlugin(conn));
    const own = host.context?.connectionId;
    pluginConnectionIds.current = all.filter(isPlugin).map((conn) => conn.id);
    if (own && !usable.some((conn) => conn.id === own)) pluginConnectionIds.current.push(own);
    return usable;
  }

  async function reloadConnections(): Promise<DbConnection[]> {
    try {
      const list = await fetchConnections();
      setConnections(list);
      return list;
    } catch (error) {
      setNotice(`Could not list connections: ${error instanceof Error ? error.message : String(error)}`);
      return connections;
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const host = window.dbxPlugin;
      await host.ready;
      if (cancelled) return;

      const saved = await sync.load();

      const list = await fetchConnections();
      const fromContext = host.context?.connectionId;
      const first =
        (fromContext && list.some((conn) => conn.id === fromContext) && fromContext) || list[0]?.id || "";

      if (cancelled) return;
      const state = resolveState(saved, list, first, pluginConnectionIds.current);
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

  function setPaletteForAll(palette: string) {
    if (!activeDashboard) return;
    patchActive({
      panels: activeDashboard.panels.map((panel) =>
        supportsConfig(panel.chartType, "palette") ? { ...panel, config: withPalette(panel.config, palette) } : panel),
    });
    setNotice("Palette set for every chart. Save to keep it.");
  }

  function setDashboardRefresh(ms: number) {
    setDashboards((prev) => prev.map((item) => item.id === activeDashboardId ? { ...item, refreshIntervalMs: ms } : item));
  }

  function applyRefreshToAll() {
    setRefreshIntervalMs(dashboardRefreshMs);
    setDashboards((prev) => prev.map(({ refreshIntervalMs: _own, ...item }) => item));
    setNotice("Every dashboard now uses this interval.");
  }

  function setLocaleForAll(locale: string) {
    if (!activeDashboard) return;
    patchActive({
      panels: activeDashboard.panels.map((panel) => supportsConfig(panel.chartType, "format")
        ? { ...panel, config: { ...panel.config, format: { ...panel.config.format, locale: locale || undefined } } } : panel),
    });
    setNotice("Separators set for every chart. Save to keep them.");
  }

  function toggleSidebar() { setSidebarOpen((value) => !value); }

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

  /** Without an id, exports the whole workspace. */
  function exportData(dashboardId?: string) {
    return createBackup(workspace, dashboardId, connections);
  }

  async function importData(text: string) {
    const parsed = parseBackup(text);
    if (!parsed) {
      setNotice("Invalid backup file.");
      return false;
    }
    const backup = prepareImport(workspace, parsed);
    if (!backup.state.dashboards.length) {
      setNotice("This dashboard already exists. Delete it first to import it again.");
      return false;
    }
    await reloadConnections();
    const sources = importSources(workspace, backup);
    // Without queries there is nothing to match, but replacing everything still needs a yes.
    if (!sources.length && backup.kind === "dashboard") return finishImport(backup);
    setNotice("");
    closePages();
    setMapping({ mode: backup.kind, sources, backup });
    return true;
  }

  async function applyMapping(choices: Record<string, string>, databases: Record<string, string>) {
    if (!mapping) return;
    const { backup } = mapping;
    const state = applyConnectionMap(backup.state, backup.connections, choices, connections, databases);
    if (await finishImport({ ...backup, state })) setMapping(null);
  }

  const connectionRows = useMemo(
    () => connectionPage ? connectionSources({ ...workspace, defaultQueryConnectionId: undefined }, connections.map(connectionInfo)) : [],
    [connectionPage, workspace, connections]
  );

  async function openConnections() {
    // Opening it again must not discard what is being edited there.
    if (connectionPage) return;
    await reloadConnections();
    setNotice("");
    closePages();
    setConnectionPage(true);
  }

  function openHistory() {
    setNotice("");
    closePages();
    setHistoryPage(true);
  }

  async function restoreVersion(version: DashboardVersion) {
    try {
      const dashboard = await readVersion(version, folders);
      if (!dashboard) throw new Error("this version cannot be read");
      setDashboards((prev) => prev.some((item) => item.id === dashboard.id)
        ? prev.map((item) => item.id === dashboard.id ? { ...dashboard, folderId: item.folderId, order: item.order } : item)
        : [...prev, dashboard]);
      focusDashboard(dashboard.id, dashboard.panels[0]?.id);
      setNotice(`Restored "${dashboard.title}".`);
    } catch (error) {
      setNotice(`Restore failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  function saveConnections(edits: BiConnectionEdit[], removedIds: string[], choices: Record<string, string>) {
    const next = applyConnectionEdits(workspace, connections.map(connectionInfo), edits, removedIds, choices, connections);
    setBiConnections(next.biConnections);
    setDashboards(next.dashboards);
    setNotice(editing ? "Connections updated. Save to keep them." : "Connections updated.");
  }

  async function finishImport(backup: ParsedBackup) {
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

  /** Leaves the pages that replace the dashboard, without applying them. */
  function closePages() {
    setHistoryPage(false);
    setMapping(null);
    setConnectionPage(false);
  }

  function focusDashboard(id: string, panelId?: string) {
    closePages();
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

  function copyDashboard(id: string) {
    const source = dashboards.find((item) => item.id === id);
    if (!source) return;
    const copy = duplicateDashboard(source, nextOrder());
    setDashboards((prev) => [...prev, copy]);
    if (filterValues[id]) setFilterValues((prev) => ({ ...prev, [copy.id]: { ...prev[id] } }));
    focusDashboard(copy.id, copy.panels[0]?.id);
    setNotice("Dashboard duplicated.");
  }

  function copyPanel(id: string) {
    if (!editing || !activeDashboard) return;
    const panels = duplicatePanel(activeDashboard.panels, id);
    patchActive({ panels });
    selectPanel(panels[panels.length - 1].id);
    setNotice("Panel duplicated below the others.");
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
    const panels = addPanel(activeDashboard.panels, chartType, usualConnection(activeDashboard.panels, biConnections));
    patchActive({ panels });
    setSelectedPanelId(panels[panels.length - 1].id);
  }

  function addPanelFromMenu() {
    if (!activeDashboard) return;
    closePages();
    const panels = addPanel(activeDashboard.panels, "bar", usualConnection(activeDashboard.panels, biConnections));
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

  function setActiveFilters(values: Record<string, string>) {
    if (!activeDashboardId || !filterValuesSchema.safeParse(values).success) return;
    setFilterValues((prev) => ({
      ...prev,
      [activeDashboardId]: { ...(prev[activeDashboardId] ?? {}), ...values },
    }));
  }

  const setFilterValue = (key: string, value: string) => setActiveFilters({ [key]: value });

  return {
    ready, folders, dashboards, activeDashboardId, activeDashboard,
    selectedPanelId, selectedPanel, selectedColumns, connections, results, errors, busy,
    sidebarOpen, toggleSidebar, lastCreated,
    editing, editorTarget, filterValues, activeFilterValues, collapsedFolderIds,
    dashboardRefreshMs, setDashboardRefresh, applyRefreshToAll, dashboardFilters,
    historyPage, openHistory, restoreVersion, copyDashboard, copyPanel, setActiveFilters, setLocaleForAll,
    databaseOptions,
    notice, ...sidebarDrag,
    selectPanel, editPanel, focusDashboard, goHome, startEdit, cancelEdit, saveEdit,
    cancelPanelEdit, savePanelEdit,
    exportData, importData, addDashboard,
    mapping, applyMapping, reloadConnections, 
    biConnections, connectionPage, connectionRows, openConnections, saveConnections, closePages,
    loadDatabases,
    addFolder, renameDashboard, deleteDashboard,
    renameFolder, deleteFolder, toggleFolder,
    add, addPanelFromMenu, createPanelFrom, removeSelected, removePanelById, setFilterValue, patchActive,
    patchSelected, setPaletteForAll, updateLayout,
    runPanel, runAll,
  };
}

export type DashboardWorkspace = ReturnType<typeof useDashboardWorkspace>;
