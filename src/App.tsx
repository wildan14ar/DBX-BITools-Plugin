import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { toPng } from "html-to-image";
import { GridLayout, useContainerWidth } from "react-grid-layout";
import { toast, Toaster } from "sonner";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import FilterChart from "./components/charts/filter-chart";
import Inspector from "./components/Inspector";
import { BrandIcon, SidebarIcon } from "./components/icons";
import PanelCard from "./components/PanelCard";
import RefreshMenu from "./components/RefreshMenu";
import Sidebar from "./components/Sidebar";
import { useDashboardWorkspace } from "./hooks/useDashboardWorkspace";
import { resultColumns } from "./lib/chart";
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

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setGridWidth(node.getBoundingClientRect().width));
    observer.observe(node);
    setGridWidth(node.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [containerRef, w.activeDashboard]);

  const activePanels = w.activeDashboard?.panels ?? [];
  const filterPanels = activePanels.filter((panel) => panel.chartType === "filter");
  const chartPanels = activePanels.filter((panel) => panel.chartType !== "filter");
  const inspectorPanel = w.editorTarget === "none" ? null : w.selectedPanel;
  const gridLayout = useMemo(() => {
    const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
    return [...chartPanels]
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
  }, [chartPanels, w.editing]);

  useEffect(() => {
    if (w.notice) toast(w.notice, { id: "bitools-notice" });
  }, [w.notice]);

  useEffect(() => {
    const first = Object.entries(w.errors)[0];
    if (!first) return;
    const title = w.activeDashboard?.panels.find((panel) => panel.id === first[0])?.title || "Panel";
    toast.error(`${title}: ${first[1]}`, { id: "bitools-panel-error" });
  }, [w.errors, w.activeDashboard?.panels]);

  function renderPanel(panel: Panel) {
    return (
      <PanelCard
        panel={panel}
        editable={w.editing}
        canvasGrid={w.editing}
        result={w.results[panel.id]}
        refreshTick={w.refreshTick}
        filterValues={w.activeFilterValues}
        busy={w.busy[panel.id]}
        selected={w.selectedPanelId === panel.id}
        dragging={w.draggedId === panel.id}
        dropTarget={w.dropTargetId === panel.id}
        onSelect={() => w.selectPanel(panel.id)}
        onFilterValueChange={w.setFilterValue}
        onEdit={() => w.editPanel(panel.id)}
        onDelete={() => w.removePanelById(panel)}
        onDownload={() => void handleDownloadPanel(panel)}
        onDownloadData={(format) => handleDownloadData(panel, format)}
        onDragStart={(event) => w.dragStart(event, panel.id)}
        onDragOver={(event) => w.dragOver(event, panel.id)}
        onDrop={(event) => w.drop(event, panel.id)}
        onDragEnd={w.endDrag}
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
        onAddPanel={w.addPanelFromMenu}
        onImportBackup={handleImport}
        onAddTemplate={w.addTemplates}
        folders={w.folders}
        dashboards={w.dashboards}
        activeDashboardId={w.activeDashboardId}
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
                    panels={w.activeDashboard.panels}
                    selectedPanelId={w.selectedPanelId}
                    disabled={!w.ready}
                    intervalMs={w.refreshIntervalMs}
                    onIntervalChange={w.setRefreshIntervalMs}
                    onRefreshAll={w.runAll}
                    onRefreshPanel={w.runPanel}
                  />
                </>
              ) : (
                <>
                  <button type="button" className="btn subtle" onClick={w.startEdit} disabled={!w.ready}>Edit</button>
                  <RefreshMenu
                    panels={w.activeDashboard.panels}
                    selectedPanelId={w.selectedPanelId}
                    disabled={!w.ready}
                    intervalMs={w.refreshIntervalMs}
                    onIntervalChange={w.setRefreshIntervalMs}
                    onRefreshAll={w.runAll}
                    onRefreshPanel={w.runPanel}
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
                {filterPanels.length > 0 && (
                  <div className="filter-bar">
                    {filterPanels.map((panel) => (
                      <div className="filter-group" key={panel.id}>
                        <div className="filter-group-head">
                          <span>{panel.title || "Filters"}</span>
                          {w.editing && (
                            <button
                              type="button"
                              className="filter-edit"
                              title="Edit filter panel"
                              aria-label="Edit filter panel"
                              onClick={() => w.editPanel(panel.id)}
                            >⋯</button>
                          )}
                        </div>
                        <FilterChart
                          filters={panel.config.filters ?? []}
                          values={w.activeFilterValues}
                          columns={resultColumns(w.results[panel.id])}
                          rows={w.results[panel.id]?.rows ?? []}
                          onChange={w.setFilterValue}
                        />
                      </div>
                    ))}
                  </div>
                )}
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
                      {chartPanels.map((panel) => (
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
            <Inspector
              selectedPanel={inspectorPanel}
              connections={w.connections}
              columns={w.selectedColumns}
              databaseOptions={inspectorPanel ? (w.databaseOptions[inspectorPanel.connectionId] ?? []) : []}
              result={inspectorPanel ? w.results[inspectorPanel.id] : undefined}
              refreshTick={w.refreshTick}
              filterValues={w.activeFilterValues}
              defaultConnectionId={w.defaultConnection}
              onDefaultConnectionChange={w.setDefaultQueryConnection}
              onFilterValueChange={w.setFilterValue}
              onRefreshDatabases={w.refreshDatabases}
              onCreatePanel={w.createPanelFrom}
              onPatch={w.patchSelected}
            />
          )}
          </div>
        </div>
      </div>
    </div>
  );
}
