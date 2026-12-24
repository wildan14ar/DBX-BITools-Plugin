import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { toPng } from "html-to-image";
import { GridLayout, useContainerWidth } from "react-grid-layout";
import { toast, Toaster } from "sonner";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import ConnectionMapPage from "./components/ConnectionMapPage";
import ConnectionsPage from "./components/ConnectionsPage";
import HistoryPage from "./components/HistoryPage";
import Inspector from "./components/Inspector";
import { BrandIcon, SidebarIcon } from "./components/icons";
import PanelCard from "./components/PanelCard";
import type { PanelActions } from "./components/PanelCard";
import RefreshMenu from "./components/RefreshMenu";
import ResizablePane from "./components/ResizablePane";
import Sidebar from "./components/Sidebar";
import { useDashboardWorkspace } from "./hooks/useDashboardWorkspace";
import { prepareChartsForExport } from "./lib/chart-registry";
import { dashboardPdf, dashboardPng, dataUrlBytes, saveExport } from "./lib/export-dashboard";
import { dataFile, resultTable } from "./lib/export-data";
import type { DataFormat } from "./lib/export-data";
import type { Panel } from "./types";
import "./styles.css";

export default function App() {
  const w = useDashboardWorkspace();
  const { containerRef, mounted } = useContainerWidth();
  const [gridWidth, setGridWidth] = useState(0);
  const [exporting, setExporting] = useState(false);

  /** The dashboard on screen; the connection pages take its place. */
  const shownDashboard = w.mapping || w.connectionPage || w.historyPage ? null : w.activeDashboard;

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setGridWidth(node.getBoundingClientRect().width));
    observer.observe(node);
    setGridWidth(node.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [containerRef, shownDashboard]);

  const activePanels = w.activeDashboard?.panels ?? [];
  const inspectorPanel = w.editorTarget === "none" ? null : w.selectedPanel;
  const gridLayout = useMemo(() => {
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    return [...activePanels]
      .sort((a, b) => a.y - b.y || a.x - b.x)
      .map((panel) => {
        const pw = Math.min(Math.max(panel.w, 1), 12);
        const ph = Math.min(Math.max(panel.h, 1), 12);
        const px = Math.min(Math.max(panel.x, 0), 12 - pw);
        let py = 0;
        while (placed.some((item) =>
          py < item.y + item.h && py + ph > item.y && px < item.x + item.w && px + pw > item.x
        )) py += 1;
        placed.push({ x: px, y: py, w: pw, h: ph });
        return { i: panel.id, x: px, y: py, w: pw, h: ph, static: !w.editing };
      });
  }, [activePanels, w.editing]);

  useEffect(() => {
    if (w.notice) toast(w.notice, { id: "bitools-notice" });
  }, [w.notice]);

  useEffect(() => {
    const first = Object.entries(w.errors)[0];
    if (!first) return;
    const title = w.activeDashboard?.panels.find((panel) => panel.id === first[0])?.title || "Panel";
    toast.error(`${title}: ${first[1]}`, { id: "bitools-panel-error" });
  }, [w.errors, w.activeDashboard?.panels]);

  const handlers = {
    edit: (panel: Panel) => w.editPanel(panel.id),
    remove: w.removePanelById,
    downloadImage: (panel: Panel) => void handleDownloadPanel(panel),
    downloadData: handleDownloadData,
    setFilterValue: w.setFilterValue,
    setFilterValues: w.setActiveFilters,
    duplicate: (panel: Panel) => w.copyPanel(panel.id),
  };
  const latestHandlers = useRef<PanelActions>(handlers);
  useLayoutEffect(() => { latestHandlers.current = handlers; });
  const panelActions = useMemo<PanelActions>(() => ({
    edit: (panel) => latestHandlers.current.edit(panel),
    remove: (panel) => latestHandlers.current.remove(panel),
    downloadImage: (panel) => latestHandlers.current.downloadImage(panel),
    downloadData: (panel, format) => latestHandlers.current.downloadData(panel, format),
    setFilterValue: (key, value) => latestHandlers.current.setFilterValue(key, value),
    setFilterValues: (values) => latestHandlers.current.setFilterValues(values),
    duplicate: (panel) => latestHandlers.current.duplicate(panel),
  }), []);

  function renderPanel(panel: Panel) {
    return (
      <PanelCard
        panel={panel}
        editable={w.editing}
        result={w.results[panel.id]}
        filterValues={w.activeFilterValues}
        filters={w.dashboardFilters}
        busy={w.busy[panel.id]}
        selected={w.selectedPanelId === panel.id}
        actions={panelActions}
      />
    );
  }

  function downloadJson(json: string, name: string) {
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handleExportDashboard(id: string) {
    const title = w.dashboards.find((dashboard) => dashboard.id === id)?.title ?? "dashboard";
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dashboard";
    downloadJson(w.exportData(id), `bitools-${slug}-${new Date().toISOString().slice(0, 10)}.json`);
  }

  function handleExportAll() {
    downloadJson(w.exportData(), `bitools-backup-${new Date().toISOString().slice(0, 10)}.json`);
  }

  async function handleExportImage(format: "png" | "pdf") {
    const node = containerRef.current;
    if (!node || !w.activeDashboard) return;
    setExporting(true);
    try {
      const slug = w.activeDashboard.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "dashboard";
      const saved = format === "png"
        ? await saveExport(`${slug}.png`, dataUrlBytes(await dashboardPng(node)), "image/png")
        : await saveExport(`${slug}.pdf`, new Uint8Array(await (await dashboardPdf(node)).arrayBuffer()), "application/pdf");
      if (saved) toast.success(`Dashboard exported as ${format.toUpperCase()}.`, { id: "bitools-notice" });
    } catch {
      toast.error("Dashboard export failed.", { id: "bitools-notice" });
    } finally {
      setExporting(false);
    }
  }

  async function handleImport(file: File) {
    await w.importData(await file.text());
  }

  async function handleDownloadPanel(panel: Panel) {
    const node = document.querySelector<HTMLElement>(`[data-panel-id="${panel.id}"]`);
    if (!node) return;
    const cleanup = prepareChartsForExport();
    try {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      for (const options of [{ pixelRatio: 2 }, { pixelRatio: 2, skipFonts: true }]) {
        try {
          const url = await toPng(node, options);
          const slug = panel.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "panel";
          await saveExport(`${slug}.png`, dataUrlBytes(url), "image/png");
          return;
        } catch {
          // try the next capture strategy
        }
      }
    } finally {
      cleanup();
    }
  }

  function handleDownloadData(panel: Panel, format: DataFormat) {
    const table = resultTable(w.results[panel.id]);
    if (!table.length) {
      toast("No data to download yet.", { id: "bitools-notice" });
      return;
    }
    const url = URL.createObjectURL(dataFile(table, format));
    const slug = panel.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "panel";
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}.${format}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <div className="app">
      <Toaster position="top-center" theme="system" />
      <div className="app-body">
        <Sidebar
          collapsed={!w.sidebarOpen}
          autoRename={w.lastCreated}
          onExportDashboard={handleExportDashboard}
        onExportAll={handleExportAll}
        onDuplicateDashboard={w.copyDashboard}
        historyOpen={w.historyPage}
        onOpenHistory={w.openHistory}
        onAddPanel={w.addPanelFromMenu}
        onImportBackup={handleImport}
        connectionsOpen={!!w.connectionPage}
        onOpenConnections={() => void w.openConnections()}
        folders={w.folders}
        dashboards={w.dashboards}
        activeDashboardId={shownDashboard?.id ?? ""}
        draggedFolderId={w.draggedFolderId}
        draggedDashboardId={w.draggedDashboardId}
        folderDropId={w.folderDropId}
        dashboardDropId={w.dashboardDropId}
        rootDrop={w.rootDrop}
        dropInside={w.dropInside}
        collapsedFolderIds={w.collapsedFolderIds}
        onSelectDashboard={w.focusDashboard}
        onAddDashboard={w.addDashboard}
        onAddFolder={w.addFolder}
        onRenameDashboard={w.renameDashboard}
        onDeleteDashboard={w.deleteDashboard}
        onRenameFolder={w.renameFolder}
        onDeleteFolder={w.deleteFolder}
        onToggleFolder={w.toggleFolder}
        onFolderDragStart={w.folderDragStart}
        onFolderDragOver={w.folderDragOver}
        onFolderDrop={w.folderDrop}
        onDashboardDragStart={w.dashboardDragStart}
        onDashboardDragOver={w.dashboardDragOver}
        onDashboardDrop={w.dashboardDrop}
        onRootDragOver={w.rootDragOver}
        onRootDrop={w.dropOnRoot}
      />

      {w.mapping ? (
        <ConnectionMapPage
          mode={w.mapping.mode}
          sources={w.mapping.sources}
          connections={w.connections}
          databaseOptions={w.databaseOptions}
          onLoadDatabases={(id) => void w.loadDatabases(id)}
          onReload={async () => { await w.reloadConnections(); }}
          onToggleSidebar={w.toggleSidebar}
          onCancel={w.closePages}
          onApply={w.applyMapping}
        />
      ) : w.connectionPage ? (
        <ConnectionsPage
          biConnections={w.biConnections}
          sources={w.connectionRows}
          connections={w.connections}
          databaseOptions={w.databaseOptions}
          onLoadDatabases={(id) => void w.loadDatabases(id)}
          onReload={async () => { await w.reloadConnections(); }}
          onToggleSidebar={w.toggleSidebar}
          onSave={w.saveConnections}
        />
      ) : w.historyPage ? (
        <HistoryPage dashboards={w.dashboards} editing={w.editing} onRestore={w.restoreVersion} onToggleSidebar={w.toggleSidebar} />
      ) : (
      <div className="workspace">
        <header className="topbar">
          <button
            type="button"
            className="crumb home"
            aria-label="Toggle sidebar"
            title="Toggle sidebar"
            onClick={w.toggleSidebar}
          ><SidebarIcon /></button>
          {w.activeDashboard ? (
            w.editing ? (
              <input
                className="doc-title editing"
                value={w.activeDashboard.title}
                aria-label="Dashboard title"
                onChange={(event: ChangeEvent<HTMLInputElement>) => w.patchActive({ title: event.currentTarget.value })}
              />
            ) : (
              <span className="doc-title view">{w.activeDashboard.title}</span>
            )
          ) : null}
          <div className="top-actions">
            {w.activeDashboard && (
              <>
                <button
                  type="button"
                  className="btn subtle"
                  disabled={exporting}
                  title="Export the whole dashboard as a PNG image"
                  onClick={() => void handleExportImage("png")}
                >{exporting ? "Exporting…" : "PNG"}</button>
                <button
                  type="button"
                  className="btn subtle"
                  disabled={exporting}
                  title="Export the whole dashboard as a PDF"
                  onClick={() => void handleExportImage("pdf")}
                >PDF</button>
              </>
            )}
            {w.activeDashboard && (
              w.editing ? (
                <>
                  <button type="button" className="btn subtle" onClick={w.cancelEdit}>Cancel</button>
                  <button type="button" className="btn primary" onClick={w.saveEdit}>Save</button>
                  <RefreshMenu
                    disabled={!w.ready}
                    intervalMs={w.dashboardRefreshMs}
                    onIntervalChange={w.setDashboardRefresh}
                    onUseForAll={w.applyRefreshToAll}
                    onRefreshAll={w.runAll}
                  />
                </>
              ) : (
                <>
                  <button type="button" className="btn subtle" onClick={w.startEdit} disabled={!w.ready}>Edit</button>
                  <RefreshMenu
                    disabled={!w.ready}
                    intervalMs={w.dashboardRefreshMs}
                    onIntervalChange={w.setDashboardRefresh}
                    onUseForAll={w.applyRefreshToAll}
                    onRefreshAll={w.runAll}
                  />
                </>
              )
            )}
          </div>
        </header>

        <div className="body">
          <main className="content">
            {!w.activeDashboard ? (
              <section className="home">
                <div className="home-card">
                  <div className="home-mark"><BrandIcon size={22} /></div>
                  <h1>Welcome to BITools</h1>
                  <p>
                    Build dashboards on top of your DBX connections. Select a dashboard from the
                    sidebar, or create one to start adding charts and queries.
                  </p>
                  <button type="button" className="btn primary" onClick={() => w.addDashboard()}>
                    + Create a dashboard
                  </button>
                </div>
              </section>
            ) : (
              <>
                <div ref={containerRef} className="dashboard-canvas">
                <div className="rgl-wrap">
                  {mounted && (
                    <GridLayout
                      className="layout"
                      layout={gridLayout}
                      gridConfig={{ cols: 12, rowHeight: 56, margin: [12, 12] }}
                      width={gridWidth}
                      dragConfig={{
                        enabled: w.editing,
                        bounded: false,
                        threshold: 3,
                        handle: ".card-head",
                        cancel: "button, input, select, textarea",
                      }}
                      resizeConfig={{ enabled: w.editing, handles: ["se"] }}
                      onLayoutChange={(layout) => { if (w.editing) w.updateLayout(layout); }}
                    >
                      {activePanels.map((panel) => (
                        <div key={panel.id} className="rgl-panel">{renderPanel(panel)}</div>
                      ))}
                    </GridLayout>
                  )}
                </div>
                </div>
              </>
            )}
          </main>

          {w.activeDashboard && w.editing && (
            <ResizablePane label="chart config">
              <Inspector
                selectedPanel={inspectorPanel}
                connections={w.connections}
                biConnections={w.biConnections}
                columns={w.selectedColumns}
                result={inspectorPanel ? w.results[inspectorPanel.id] : undefined}
                filterValues={w.activeFilterValues}
                onFilterValueChange={w.setFilterValue}
                onOpenConnections={() => void w.openConnections()}
                onSavePanel={w.savePanelEdit}
                onRunPreview={w.runPanel}
                onCreatePanel={w.createPanelFrom}
                onPatch={w.patchSelected}
                onPaletteForAll={w.setPaletteForAll}
                onLocaleForAll={w.setLocaleForAll}
                filters={w.dashboardFilters}
              />
            </ResizablePane>
          )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
