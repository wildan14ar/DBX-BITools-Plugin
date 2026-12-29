import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import { flushSync } from "react-dom";
import { GridLayout, useContainerWidth } from "react-grid-layout";
import { Toaster } from "sonner";
import { errorText, notify } from "./lib/notify";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import ConnectionMapPage from "./components/ConnectionMapPage";
import ConnectionsPage from "./components/ConnectionsPage";
import HistoryPage from "./components/HistoryPage";
import MetricsPage from "./components/MetricsPage";
import ExportMenu from "./components/ExportMenu";
import Inspector from "./components/Inspector";
import { BrandIcon, SidebarIcon } from "./components/icons";
import FilterBar, { FilterSummary } from "./components/FilterBar";
import PanelCard from "./components/PanelCard";
import type { PanelActions } from "./components/PanelCard";
import { PresentBar, PresentMenu } from "./components/Presentation";
import type { PresentPlan } from "./components/Presentation";
import RefreshMenu from "./components/RefreshMenu";
import ResizablePane from "./components/ResizablePane";
import Sidebar from "./components/Sidebar";
import TabBar from "./components/TabBar";
import { dashboardsInTree, sidebarTree } from "./lib/sidebar-tree";
import { useDashboardWorkspace } from "./hooks/useDashboardWorkspace";
import { usePanelsOnScreen } from "./hooks/usePanelsOnScreen";
import { isChanged } from "./lib/filter-text";
import { drillTarget } from "./lib/drill";
import { subjectTitle } from "./lib/required";
import { ALL_TABS } from "./lib/tabs";
import { elementPdf, elementPng, fileSlug, saveExport } from "./lib/export-dashboard";
import type { ExportFormat } from "./lib/export-dashboard";
import { elementHtml } from "./lib/export-html";
import { dataFile, resultTable } from "./lib/export-data";
import type { DataFormat } from "./lib/export-data";
import type { Panel } from "./types";
import "./styles.css";

const FILE_TYPES: Record<ExportFormat, string> = { png: "image/png", pdf: "application/pdf", html: "text/html;charset=utf-8" };

export default function App() {
  const w = useDashboardWorkspace();
  const { containerRef, mounted } = useContainerWidth();
  const [gridWidth, setGridWidth] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [plan, setPlan] = useState<PresentPlan | null>(null);
  const content = useRef<HTMLElement | null>(null);

  /** The dashboard on screen; the connection pages take its place. */
  const shownDashboard = w.mapping || w.connectionPage || w.historyPage || w.metricsPage ? null : w.activeDashboard;

  useEffect(() => {
    const node = containerRef.current;
    if (!node) return;
    const observer = new ResizeObserver(() => setGridWidth(node.getBoundingClientRect().width));
    observer.observe(node);
    setGridWidth(node.getBoundingClientRect().width);
    return () => observer.disconnect();
  }, [containerRef, shownDashboard]);

  // Filters have a bar of their own; the grid holds the rest.
  const activePanels = useMemo(() => w.shownPanels.filter((panel) => panel.chartType !== "filter"), [w.shownPanels]);
  const activeTab = w.activeDashboard?.tabs?.find((tab) => tab.id === w.activeTabId);
  const title = w.activeDashboard ? subjectTitle(w.activeDashboard, w.activeFilterValues, w.filterLabels, w.activeTabId) : "";
  const canvasKey = `${shownDashboard?.id ?? ""}/${w.activeTabId}`;
  usePanelsOnScreen(containerRef, mounted && shownDashboard ? `${canvasKey}/${activePanels.map((panel) => panel.id).join()}` : "", w.setPanelsOnScreen);
  /** The panel whose settings are open; only that one is marked. */
  const inspectorPanel = !w.editing || w.editorTarget === "none" ? null : w.selectedPanel;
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
    const first = Object.entries(w.errors)[0];
    if (!first) return;
    const title = w.activeDashboard?.panels.find((panel) => panel.id === first[0])?.title || "Panel";
    notify.error(`${title}: ${first[1]}`, "bitools-panel-error");
  }, [w.errors, w.activeDashboard?.panels]);

  const handlers = {
    edit: (panel: Panel) => w.editPanel(panel.id),
    remove: w.removePanelById,
    downloadImage: (panel: Panel) => void handleDownloadPanel(panel),
    downloadHtml: (panel: Panel) => void handleDownloadPanel(panel, "html"),
    downloadData: handleDownloadData,
    setFilterValues: w.setActiveFilters,
    duplicate: (panel: Panel) => w.copyPanel(panel.id),
    drill: w.drill,
    drawn: w.reportDrawn,
  };
  const latestHandlers = useRef<PanelActions>(handlers);
  useLayoutEffect(() => { latestHandlers.current = handlers; });
  const panelActions = useMemo<PanelActions>(() => ({
    edit: (panel) => latestHandlers.current.edit(panel),
    remove: (panel) => latestHandlers.current.remove(panel),
    downloadImage: (panel) => latestHandlers.current.downloadImage(panel),
    downloadHtml: (panel) => latestHandlers.current.downloadHtml(panel),
    downloadData: (panel, format) => latestHandlers.current.downloadData(panel, format),
    setFilterValues: (values) => latestHandlers.current.setFilterValues(values),
    duplicate: (panel) => latestHandlers.current.duplicate(panel),
    drill: (panel, row) => latestHandlers.current.drill(panel, row),
    drawn: (panel, error) => latestHandlers.current.drawn(panel, error),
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
        waiting={w.waiting[panel.id]}
        selected={inspectorPanel?.id === panel.id}
        drills={!!w.activeDashboard && !!drillTarget(panel, w.activeDashboard, w.dashboards)}
        metric={w.metrics.find((metric) => metric.id === panel.config.metric)}
        actions={panelActions}
      />
    );
  }

  /** Creates a file and saves it, with a notice for how it went. */
  async function saveFile(name: string, type: string, create: () => Promise<Uint8Array>, done: string) {
    try {
      if (await saveExport(name, await create(), type)) notify.success(done);
    } catch (error) {
      notify.error(`${name} could not be saved. ${errorText(error)}`);
    }
  }

  function saveJson(json: string, name: string) {
    return saveFile(name, "application/json", async () => new TextEncoder().encode(json), "Backup saved.");
  }

  function handleExportDashboard(id: string) {
    const title = w.dashboards.find((dashboard) => dashboard.id === id)?.title ?? "";
    void saveJson(w.exportData(id), `bitools-${fileSlug(title, "dashboard")}-${new Date().toISOString().slice(0, 10)}.json`);
  }

  function handleExportAll() {
    void saveJson(w.exportData(), `bitools-backup-${new Date().toISOString().slice(0, 10)}.json`);
  }

  /** The element as a file of this kind. */
  function drawFile(node: HTMLElement, format: ExportFormat, heading: string): Promise<Uint8Array> {
    if (format === "png") return elementPng(node);
    return format === "pdf" ? elementPdf(node) : elementHtml(node, heading);
  }

  async function handleExport(format: ExportFormat) {
    const node = containerRef.current;
    if (!node || !w.activeDashboard) return;
    const heading = [title, activeTab?.title].filter(Boolean).join(" · ");
    const done = `${activeTab ? `Tab "${activeTab.title}"` : "Dashboard"} exported as ${format.toUpperCase()}.`;
    // Drawn at once, because the file also says how the dashboard is filtered.
    flushSync(() => setExporting(true));
    try {
      await saveFile(`${fileSlug(heading, "dashboard")}.${format}`, FILE_TYPES[format], async () => {
        // Panels that were never scrolled to have not been loaded yet.
        await w.loadPanels(activePanels.map((panel) => panel.id));
        return drawFile(node, format, heading);
      }, done);
    } finally {
      setExporting(false);
    }
  }

  async function handleImport(file: File) {
    await w.importData(await file.text());
  }

  async function handleDownloadPanel(panel: Panel, format: ExportFormat = "png") {
    const node = document.querySelector<HTMLElement>(`[data-panel-id="${panel.id}"]`);
    if (!node) return;
    await saveFile(`${fileSlug(panel.title, "panel")}.${format}`, FILE_TYPES[format], async () => {
      await w.loadPanels([panel.id]);
      return drawFile(node, format, panel.title || title);
    }, format === "html" ? "Page saved." : "Image saved.");
  }

  function handleDownloadData(panel: Panel, format: DataFormat) {
    const table = resultTable(w.results[panel.id]);
    if (!table.length) {
      notify.info("No data to download yet.");
      return;
    }
    const file = dataFile(table, format);
    void saveFile(`${fileSlug(panel.title, "panel")}.${format}`, file.type, async () => new Uint8Array(await file.arrayBuffer()), "Data saved.");
  }

  function startPresenting(next: PresentPlan) {
    // Only works when DBX allows it; otherwise the presentation fills the plugin tab.
    document.documentElement.requestFullscreen?.().catch(() => undefined);
    w.startPresenting();
    w.presentSlide(next.slides[0].dashboardId, next.slides[0].tabId);
    setPlan(next);
  }

  function stopPresenting() {
    setPlan(null);
    w.stopPresenting();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }

  const exportScope = activeTab ? "this tab" : "the whole dashboard";

  return (
    <div className={`app${plan ? " presenting" : ""}`}>
      <Toaster position="bottom-center" theme="system" />
      <div className="app-body">
        <Sidebar
          collapsed={!w.sidebarOpen || !!plan}
          autoRename={w.lastCreated}
          onExportDashboard={handleExportDashboard}
        onExportAll={handleExportAll}
        onDuplicateDashboard={w.copyDashboard}
        historyOpen={w.historyPage}
        onOpenHistory={w.openHistory}
        metricsOpen={w.metricsPage}
        onOpenMetrics={w.openMetrics}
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
        onDragEnd={w.clearSidebarDrag}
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
      ) : w.metricsPage ? (
        <MetricsPage metrics={w.metrics} dashboards={w.dashboards} editing={w.editing} onSave={w.saveMetric} onRemove={w.removeMetric} onToggleSidebar={w.toggleSidebar} />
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
          {w.drillBack && w.drillFrom && !w.editing && (
            <button type="button" className="btn subtle drill-back" title={`Back to ${w.drillFrom.title}, filtered as it was`} onClick={w.drillBack}>← {w.drillFrom.id === w.activeDashboardId ? "Back" : w.drillFrom.title}</button>
          )}
          {w.activeDashboard ? (
            w.editing ? (
              <input
                className="doc-title editing"
                value={w.activeDashboard.title}
                aria-label="Dashboard title"
                onChange={(event: ChangeEvent<HTMLInputElement>) => w.patchActive({ title: event.currentTarget.value })}
              />
            ) : (
              <span className="doc-title view" title={title}>{title}</span>
            )
          ) : null}
          <div className="top-actions">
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
                  <ExportMenu scope={exportScope} disabled={!w.ready} exporting={exporting} onExport={(format) => void handleExport(format)} />
                  <PresentMenu dashboards={dashboardsInTree(sidebarTree(w.folders, w.dashboards))} current={w.activeDashboard} disabled={!w.ready} onStart={startPresenting} />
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

        {plan && <div className="present-title">{[title, activeTab?.title].filter(Boolean).join(" · ")}</div>}
        {w.activeDashboard && !plan && (
          <TabBar tabs={w.activeDashboard.tabs ?? []} activeId={w.activeTabId} editing={w.editing} onOpen={w.openTab} onEdit={w.editTabs} />
        )}

        {w.activeDashboard && !plan && (
          <FilterBar
            panels={w.shownPanels}
            filters={w.dashboardFilters}
            values={w.activeFilterValues}
            results={w.results}
            errors={w.errors}
            busy={w.busy}
            editing={w.editing}
            selectedId={inspectorPanel?.id ?? ""}
            changed={w.dashboardFilters.some((filter) => isChanged(filter, w.activeFilterValues))}
            onChange={w.setActiveFilters}
            onReset={w.resetFilters}
            onAdd={w.addFilter}
            onSelect={w.editPanel}
            onMove={w.moveFilter}
            onDuplicate={w.copyPanel}
            onRemove={w.removePanelById}
            onShown={w.setPanelsOnScreen}
          />
        )}

        <div className="body">
          <main className="content" ref={content}>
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
                <div ref={containerRef} className={`dashboard-canvas${exporting ? " exporting" : ""}`}>
                {(exporting || plan) && <FilterSummary filters={w.dashboardFilters} values={w.activeFilterValues} labels={w.filterLabels} />}
                <div className="rgl-wrap">
                  {mounted && (
                    <GridLayout
                      key={canvasKey}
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
                {activeTab && activePanels.every((panel) => panel.tabId === ALL_TABS) && <p className="tab-empty">This tab is empty. {w.editing ? "Charts you add now land here; the Tab setting moves existing ones." : "Press Edit to add charts."}</p>}
                </div>
              </>
            )}
          </main>

          {w.activeDashboard && w.editing && (
            <ResizablePane label="chart config" storageKey="bitools:config-width" defaultWidth={288} minWidth={240} limit={720}>
              <Inspector
                selectedPanel={inspectorPanel}
                connections={w.connections}
                biConnections={w.biConnections}
                columns={w.selectedColumns}
                result={inspectorPanel ? w.results[inspectorPanel.id] : undefined}
                filterValues={w.activeFilterValues}
                onFilterValues={w.setActiveFilters}
                onOpenConnections={() => void w.openConnections()}
                onSavePanel={w.savePanelEdit}
                onRunPreview={w.runPanel}
                onCreatePanel={w.createPanelFrom}
                onPatch={w.patchSelected}
                onPaletteForAll={w.setPaletteForAll}
                onLocaleForAll={w.setLocaleForAll}
                filters={w.dashboardFilters}
                dashboard={w.activeDashboard}
                dashboards={w.dashboards}
                metrics={w.metrics}
              />
            </ResizablePane>
          )}
          </div>
        </div>
      )}
      </div>
      {plan && (
        <PresentBar
          plan={plan}
          current={{ dashboardId: w.activeDashboardId, tabId: w.activeTabId }}
          scroller={content}
          onShow={(slide) => w.presentSlide(slide.dashboardId, slide.tabId)}
          onExit={stopPresenting}
        />
      )}
    </div>
  );
}
