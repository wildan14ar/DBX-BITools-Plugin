import type {
  BiConnection,
  DashboardTab,
  Metric,
  Aggregation,
  ChartType,
  Dashboard,
  Folder,
  Panel,
  PanelConfig,
  PanelFilterDef,
  PluginState,
  QueryResult,
} from "./types";
import { DEFAULT_DIAGRAM } from "./lib/diagram-default";

export const CHART_TYPES: ChartType[] = [
  "text",
  "kpi",
  "table",
  "bar",
  "line",
  "area",
  "pie",
  "combo",
  "scatter",
  "gauge",
  "funnel",
  "treemap",
  "waterfall",
  "heatmap",
  "histogram",
  "progress",
  "sunburst",
  "radar",
  "boxplot",
  "bullet",
  "sankey",
  "calendar",
  "wordcloud",
  "gantt",
  "packedbubble",
  "sparkline",
  "map",
  "mixed",
  "pareto",
  "candlestick",
  "cohort",
  "tree",
  "decomposition",
  "drivers",
  "network",
  "chord",
  "statetimeline",
  "parallel",
  "rose",
  "mermaid",
  "filter",
];
const FILTER_TYPES: PanelFilterDef["type"][] = ["enum", "multi_enum", "date_range", "number_range", "text_contains"];
/** Far above any real dashboard; panels beyond it would be lost on load. */
const MAX_PANELS = 500;
export const DEFAULT_TITLE = "Untitled dashboard";
export const AGGREGATIONS: Aggregation[] = ["sum", "avg", "count", "min", "max"];

const NUMERIC = /int|float|decimal|numeric|double|real|money|number/i;
const SAMPLE_SQL: Record<ChartType, string> = {
  text: "SELECT 1 AS value",
  kpi: "SELECT 1204 AS value",
  table: "SELECT 'paid' AS status, 1204 AS total UNION ALL SELECT 'refunded', 37",
  bar: "SELECT 'paid' AS label, 1204 AS value UNION ALL SELECT 'refunded', 37",
  line: "SELECT 'Jan' AS month, 12 AS value UNION ALL SELECT 'Feb', 19",
  area: "SELECT 'Jan' AS month, 12 AS value UNION ALL SELECT 'Feb', 19",
  pie: "SELECT 'paid' AS label, 1204 AS value UNION ALL SELECT 'refunded', 37",
  combo: "SELECT 'Jan' AS month, 12 AS actual, 10 AS target UNION ALL SELECT 'Feb', 19, 20",
  scatter: "SELECT 12 AS x, 19 AS y UNION ALL SELECT 19, 27",
  gauge: "SELECT 78 AS value",
  funnel: "SELECT 'Visit' AS step, 1000 AS n UNION ALL SELECT 'Signup', 420",
  treemap: "SELECT 'Paid' AS label, 1204 AS value UNION ALL SELECT 'Refunded', 37",
  waterfall: "SELECT 'Start' AS step, 100 AS delta UNION ALL SELECT 'Sales', 45",
  heatmap: "SELECT 'Mon' AS day, 'A' AS team, 5 AS n UNION ALL SELECT 'Mon', 'B', 8",
  histogram: "SELECT 12 AS value UNION ALL SELECT 19 UNION ALL SELECT 27",
  progress: "SELECT 78 AS value, 100 AS target",
  sunburst: "SELECT 'Category' AS parent, 'Sub A' AS child, 10 AS value UNION ALL SELECT 'Category', 'Sub B', 20",
  radar: "SELECT 'Speed' AS metric, 80 AS value UNION ALL SELECT 'Power', 65",
  boxplot: "SELECT 'A' AS category, 12 AS value UNION ALL SELECT 'A', 15",
  bullet: "SELECT 'Revenue' AS label, 2700 AS actual, 3000 AS target",
  sankey: "SELECT 'Coal' AS source, 'Electricity' AS target, 100 AS value UNION ALL SELECT 'Electricity', 'Homes', 60",
  calendar: "SELECT '2025-01-01' AS date, 12 AS value UNION ALL SELECT '2025-01-02', 19",
  wordcloud: "SELECT 'data' AS name, 100 AS weight UNION ALL SELECT 'dashboard', 80",
  gantt: "SELECT 'Design' AS task, '2025-01-01' AS start_date, '2025-01-15' AS end_date",
  packedbubble: "SELECT 5 AS x, 5 AS y, 30 AS size UNION ALL SELECT 15, 12, 50",
  sparkline: "SELECT 'Jan' AS month, 12 AS value UNION ALL SELECT 'Feb', 19",
  map: "SELECT 'Indonesia' AS region, 100 AS value UNION ALL SELECT 'Japan', 80",
  mixed: "SELECT 'Jan' AS month, 12 AS sales, 10 AS target, 8 AS forecast UNION ALL SELECT 'Feb', 19, 20, 15",
  pareto: "SELECT 'Late' AS cause, 120 AS n UNION ALL SELECT 'Damaged', 60 UNION ALL SELECT 'Lost', 20",
  candlestick: "SELECT '2026-01-05' AS date, 100 AS open, 108 AS close, 97 AS low, 111 AS high UNION ALL SELECT '2026-01-06', 108, 104, 101, 110 UNION ALL SELECT '2026-01-07', 104, 113, 103, 115",
  cohort: "SELECT '2026-01' AS cohort, 0 AS month, 40 AS active UNION ALL SELECT '2026-01', 1, 36 UNION ALL SELECT '2026-02', 0, 25",
  tree: "SELECT 1 AS id, NULL AS manager_id, 'Ani' AS name, 'Director' AS title UNION ALL SELECT 2, 1, 'Budi', 'Manager'",
  decomposition: "SELECT 'West' AS region, 'Online' AS channel, 120 AS sales UNION ALL SELECT 'West', 'Store', 80 UNION ALL SELECT 'East', 'Online', 45 UNION ALL SELECT 'East', 'Store', 70",
  drivers: "SELECT 'yes' AS late, 'JNE' AS courier, 12 AS distance",
  network: "SELECT 'Ani' AS source, 'Budi' AS target, 5 AS messages UNION ALL SELECT 'Budi', 'Citra', 3 UNION ALL SELECT 'Citra', 'Ani', 2",
  chord: "SELECT 'Sales' AS source, 'Finance' AS target, 12 AS moves UNION ALL SELECT 'Finance', 'Sales', 5 UNION ALL SELECT 'Sales', 'IT', 4",
  statetimeline: "SELECT 'Machine 1' AS machine, '2026-01-05 08:00' AS since, 'Running' AS state UNION ALL SELECT 'Machine 1', '2026-01-05 11:30', 'Down' UNION ALL SELECT 'Machine 1', '2026-01-05 12:15', 'Running' UNION ALL SELECT 'Machine 2', '2026-01-05 08:00', 'Idle' UNION ALL SELECT 'Machine 2', '2026-01-05 14:00', 'Running'",
  parallel: "SELECT 'Bandung' AS branch, 120 AS sales, 14 AS margin, 4.5 AS rating UNION ALL SELECT 'Bogor', 90, 19, 4.1 UNION ALL SELECT 'Depok', 150, 9, 3.8",
  rose: "SELECT 'Jan' AS month, 12 AS value UNION ALL SELECT 'Feb', 19 UNION ALL SELECT 'Mar', 8",
  mermaid: "SELECT 'Cart' AS source, 'Paid' AS target, 420 AS orders",
  filter: "SELECT 1 AS value",
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** Zero means auto-refresh is off. */
const isInterval = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

let sequence = 0;
export function uid(prefix: string): string {
  sequence += 1;
  return `${prefix}-${Date.now().toString(36)}-${sequence.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Fills in what a config leaves out. A text made before the text styles keeps the look it had. */
export function withDefaults(chartType: ChartType, config: PanelConfig): PanelConfig {
  const next = { ...defaultConfig(chartType), ...config };
  if (chartType === "text" && config.content !== undefined && !config.textStyle) delete next.textStyle;
  return next;
}

export function defaultConfig(chartType: ChartType): PanelConfig {
  switch (chartType) {
    case "text":
      return { content: "New text", textStyle: "note", align: "left", valign: "top", titlePosition: "none" };
    case "kpi":
      return { column: 0, agg: "sum", padding: 4, titlePosition: "top" };
    case "table":
      return {
        columns: [], tableMode: "plain", tableScroll: "vertical",
        pivotRowCol: 0, pivotColCol: 1, pivotValueCol: 2, pivotAgg: "sum",
        padding: 4, titlePosition: "top",
      };
    case "pie":
      return { xColumn: 0, yColumn: 1, pieMode: "donut", donutThickness: 45, padding: 4, titlePosition: "top" };
    case "filter":
      return { filters: [], padding: 4, titlePosition: "top" };
    case "area":
      return { xColumn: 0, yColumn: 1, yAgg: "sum", padding: 4, titlePosition: "top" };
    case "line":
      return { xColumn: 0, yColumn: 1, yAgg: "sum", lineFill: false, padding: 4, titlePosition: "top" };
    case "combo":
      return { xColumn: 0, barColumn: 1, lineColumn: 2, secondaryAxis: true, padding: 4, titlePosition: "top" };
    case "scatter":
      return { xColumn: 0, yColumn: 1, padding: 4, titlePosition: "top" };
    case "gauge":
      return { valueColumn: 0, min: 0, max: 100, padding: 4, titlePosition: "top" };
    case "funnel":
    case "treemap":
    case "waterfall":
      return { xColumn: 0, yColumn: 1, padding: 4, titlePosition: "top" };
    case "heatmap":
      return { xColumn: 0, yColumn: 1, valueColumn: 2, padding: 4, titlePosition: "top" };
    case "histogram":
      return { valueColumn: 0, bins: 10, padding: 4, titlePosition: "top" };
    case "progress":
      return { valueColumn: 0, targetColumn: 1, max: 100, padding: 4, titlePosition: "top" };
    case "sunburst":
      return { levelColumns: [0, 1, 2], padding: 4, titlePosition: "top" };
    case "radar":
      return { radarColumns: [], padding: 4, titlePosition: "top" };
    case "boxplot":
      return { categoryColumn: 0, yColumn: 1, padding: 4, titlePosition: "top" };
    case "bullet":
      return { categoryColumn: 0, valueColumn: 1, targetColumn: 2, padding: 4, titlePosition: "top" };
    case "sankey":
      return { sourceColumn: 0, targetColumn: 1, valueColumn: 2, padding: 4, titlePosition: "top" };
    case "calendar":
      return { xColumn: 0, yColumn: 1, calendarCellSize: 14, padding: 4, titlePosition: "top" };
    case "wordcloud":
      return { xColumn: 0, yColumn: 1, padding: 4, titlePosition: "top" };
    case "gantt":
      return { categoryColumn: 0, startColumn: 1, endColumn: 2, padding: 4, titlePosition: "top" };
    case "packedbubble":
      return { xColumn: 0, yColumn: 1, sizeColumn: 2, padding: 4, titlePosition: "top" };
    case "sparkline":
      return { xColumn: 0, yColumn: 1, padding: 4, titlePosition: "top" };
    case "map":
      // Which columns are used by default depends on the map type.
      return { mapType: "choropleth", mapRegion: "indonesia", padding: 4, titlePosition: "top" };
    case "candlestick":
      // The price columns are found by name.
      return { xColumn: 0, padding: 4, titlePosition: "top" };
    case "pareto":
      return { xColumn: 0, yColumn: 1, yAgg: "sum", padding: 4, titlePosition: "top" };
    case "cohort":
      return { categoryColumn: 0, periodColumn: 1, valueColumn: 2, padding: 4, titlePosition: "top" };
    case "tree":
      return { nodeColumn: 0, parentColumn: 1, nameColumn: 2, detailColumn: 3, padding: 4, titlePosition: "top" };
    case "decomposition":
      // The amount is the last column unless it is chosen.
      return { padding: 4, titlePosition: "top" };
    case "drivers":
      return { valueColumn: 0, padding: 4, titlePosition: "top" };
    case "network":
    case "chord":
      return { sourceColumn: 0, targetColumn: 1, valueColumn: 2, padding: 4, titlePosition: "top" };
    case "statetimeline":
      return { categoryColumn: 0, startColumn: 1, stateColumn: 2, endColumn: -1, padding: 4, titlePosition: "top" };
    case "parallel":
      return { xColumn: 0, padding: 4, titlePosition: "top" };
    case "rose":
      return { xColumn: 0, yColumn: 1, yAgg: "sum", padding: 4, titlePosition: "top" };
    case "mermaid":
      return { diagram: DEFAULT_DIAGRAM, padding: 4, titlePosition: "top" };
    case "mixed":
      return {
        xColumn: 0,
        mixedConfig: [
          { column: 1, type: "bar", axis: "primary", showLabels: false, opacity: 1 },
          { column: 2, type: "line", axis: "primary", showLabels: false, smooth: false, opacity: 1 },
        ],
        padding: 4,
        titlePosition: "top",
      };
    default:
      return { xColumn: 0, yColumn: 1, yAgg: "sum", barOrientation: "vertical", padding: 4, titlePosition: "top" };
  }
}

export function createPanel(chartType: ChartType = "bar", overrides: Partial<Panel> = {}): Panel {
  const kind = CHART_TYPES.includes(chartType) ? chartType : "bar";
  return {
    id: overrides.id || uid("panel"),
    chartType: kind,
    title: overrides.title ?? "",
    ...(overrides.tabId ? { tabId: overrides.tabId } : {}),
    connectionId: overrides.connectionId ?? "",
    targetConnection: overrides.targetConnection,
    database: overrides.database,
    sql: overrides.sql ?? SAMPLE_SQL[kind],
    config: overrides.config ?? defaultConfig(kind),
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    w: overrides.w ?? 6,
    h: overrides.h ?? 4,
    labelColumn: overrides.labelColumn,
    valueColumn: overrides.valueColumn,
  };
}

export function createFolder(name = "New folder", parentId = "", order = 0): Folder {
  return { id: uid("folder"), name, parentId, order };
}

export function isDescendant(folders: Folder[], folderId: string, ancestorId: string): boolean {
  if (!folderId || !ancestorId) return false;
  let cursor = folderId;
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    if (cursor === ancestorId) return true;
    seen.add(cursor);
    cursor = folders.find((folder) => folder.id === cursor)?.parentId ?? "";
  }
  return false;
}

// Dropping a folder onto another folder nests it. Moving into its own
// descendant is rejected to keep the tree acyclic.
export function moveFolderInto(folders: Folder[], fromId: string, parentId: string): Folder[] {
  if (fromId === parentId || isDescendant(folders, parentId, fromId)) return folders;
  return folders.map((folder) => folder.id === fromId ? { ...folder, parentId } : folder);
}


export function createDashboard(title = DEFAULT_TITLE, folderId = "", order = 0): Dashboard {
  return { id: uid("dashboard"), title, folderId, order, panels: [] };
}

export function addPanel(panels: Panel[], chartType: ChartType, targetConnection = "", tabId?: string): Panel[] {
  return [
    ...panels,
    createPanel(chartType, { targetConnection, tabId, x: 0, y: panels.length * 4, w: 6, h: 4 }),
  ];
}

const copyOf = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

/** Adds a copy of a panel below the others. */
export function duplicatePanel(panels: Panel[], id: string): Panel[] {
  const source = panels.find((panel) => panel.id === id);
  if (!source) return panels;
  const bottom = Math.max(...panels.map((panel) => panel.y + panel.h));
  return [...panels, {
    ...copyOf(source), id: uid("panel"), title: source.title && `${source.title} (copy)`, x: 0, y: bottom,
  }];
}

export function duplicateDashboard(source: Dashboard, order: number): Dashboard {
  const copy = copyOf(source);
  return {
    ...copy, id: uid("dashboard"), title: `${source.title} (copy)`, order,
    panels: copy.panels.map((panel) => ({ ...panel, id: uid("panel") })),
  };
}

export function updatePanel(panels: Panel[], id: string, patch: Partial<Panel>): Panel[] {
  return panels.map((panel) => (panel.id === id ? { ...panel, ...patch } : panel));
}

export function removePanel(panels: Panel[], id: string): Panel[] {
  return panels.filter((panel) => panel.id !== id);
}

export function movePanel(panels: Panel[], fromId: string, toId: string): Panel[] {
  const from = panels.findIndex((panel) => panel.id === fromId);
  const to = panels.findIndex((panel) => panel.id === toId);
  if (from < 0 || to < 0 || from === to) return panels;
  const next = [...panels];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

// A dashboard with folderId "" lives at the root. Dropping onto another
// dashboard reorders before it and adopts that dashboard's folder.
export function moveDashboard(
  dashboards: Dashboard[],
  id: string,
  target: { folderId: string; beforeId?: string }
): Dashboard[] {
  const existing = dashboards.find((dashboard) => dashboard.id === id);
  if (!existing) return dashboards;
  const next = dashboards.filter((dashboard) => dashboard.id !== id);
  const moved = { ...existing, folderId: target.folderId };
  let index = target.beforeId ? next.findIndex((dashboard) => dashboard.id === target.beforeId) : -1;
  if (index < 0) {
    index = next.length;
    for (let i = next.length - 1; i >= 0; i -= 1) {
      if (next[i].folderId === target.folderId) { index = i + 1; break; }
    }
  }
  next.splice(index, 0, moved);
  return next;
}

/** Puts a dashboard right before or after another one, in the folder of that one. */
export function dropDashboard(dashboards: Dashboard[], id: string, targetId: string, after: boolean): Dashboard[] {
  const target = dashboards.find((dashboard) => dashboard.id === targetId);
  if (!target || id === targetId) return dashboards;
  const siblings = dashboards.filter((dashboard) => dashboard.folderId === target.folderId && dashboard.id !== id);
  const beforeId = after ? siblings[siblings.indexOf(target) + 1]?.id : targetId;
  return moveDashboard(dashboards, id, { folderId: target.folderId, beforeId });
}

function normalizePanel(item: Record<string, unknown>, used: Set<string>, index: number): Panel {
  const wanted = typeof item.id === "string" && !used.has(item.id) ? item.id : undefined;
  const rawType = typeof item.chartType === "string" ? item.chartType : item.type;
  const chartType = CHART_TYPES.includes(rawType as ChartType) ? (rawType as ChartType) : "bar";
  const rawConfig = isRecord(item.config) ? { ...(item.config as PanelConfig) } : undefined;
  // Older workbench builds saved "normal" while the Inspector uses "plain".
  if (rawConfig?.tableMode === "normal") rawConfig.tableMode = "plain";
  if (rawConfig && Array.isArray(rawConfig.filters)) {
    rawConfig.filters = rawConfig.filters.filter(isRecord).map((filter) => {
      const value = filter as unknown as PanelFilterDef;
      const key = typeof value.key === "string" && value.key ? value.key : String(value.column ?? "");
      return {
        ...value,
        key,
        column: String(value.column ?? key),
        type: FILTER_TYPES.includes(value.type) ? value.type : "enum",
      };
    });
  }
  const panel = createPanel(chartType, {
    id: wanted,
    title: typeof item.title === "string" ? item.title : "",
    tabId: typeof item.tabId === "string" ? item.tabId : undefined,
    connectionId: typeof item.connectionId === "string" ? item.connectionId : "",
    database: typeof item.database === "string" ? item.database : undefined,
    targetConnection: typeof item.targetConnection === "string" ? item.targetConnection : undefined,
    sql: typeof item.sql === "string" ? item.sql : undefined,
    config: rawConfig ? withDefaults(chartType, rawConfig) : undefined,
    x: typeof item.x === "number" && Number.isFinite(item.x) ? item.x : 0,
    y: typeof item.y === "number" && Number.isFinite(item.y) ? item.y : index * 4,
    w: typeof item.w === "number" && Number.isFinite(item.w) ? item.w : 6,
    h: typeof item.h === "number" && Number.isFinite(item.h) ? item.h : 4,
    labelColumn: typeof item.labelColumn === "string" ? item.labelColumn : undefined,
    valueColumn: typeof item.valueColumn === "string" ? item.valueColumn : undefined,
  });
  used.add(panel.id);
  return panel;
}

function normalizeTabs(value: unknown): DashboardTab[] {
  const tabs: DashboardTab[] = [];
  for (const item of Array.isArray(value) ? value.slice(0, 20) : []) {
    if (!isRecord(item) || typeof item.id !== "string" || !item.id || tabs.some((tab) => tab.id === item.id)) continue;
    tabs.push({ id: item.id, title: typeof item.title === "string" && item.title.trim() ? item.title : `Tab ${tabs.length + 1}` });
  }
  return tabs;
}

function normalizeMetrics(value: unknown): Metric[] {
  const metrics: Metric[] = [];
  const text = (item: unknown) => (typeof item === "string" && item.trim() ? item : undefined);
  for (const item of Array.isArray(value) ? value.slice(0, 200) : []) {
    if (!isRecord(item) || typeof item.id !== "string" || metrics.some((metric) => metric.id === item.id)) continue;
    const name = text(item.name)?.trim();
    if (!name) continue;
    const [sql, unit, target] = [text(item.sql), text(item.unit), text(item.target)];
    metrics.push({
      id: item.id, name, definition: text(item.definition) ?? "",
      ...(sql && { sql }), ...(unit && { unit }), ...(target && { target }),
      ...(item.lowerIsBetter === true && { lowerIsBetter: true }),
    });
  }
  return metrics;
}

// Accepts the current shape and the older v0.2–0.4 { title, panels } shape.
export function normalizeState(value: unknown): PluginState {
  const raw = isRecord(value) ? value : {};
  const folders: Folder[] = [];
  const seenFolders = new Set<string>();
  const legacyGeneral = new Set<string>();
  const parentById = new Map<string, string>();
  const rawFolders = Array.isArray(raw.folders) ? raw.folders : [];

  for (const [index, item] of rawFolders.slice(0, 50).entries()) {
    if (!isRecord(item)) continue;
    const id = typeof item.id === "string" ? item.id : uid("folder");
    if (seenFolders.has(id)) continue;
    seenFolders.add(id);
    const name = typeof item.name === "string" && item.name.trim() ? item.name : "New folder";
    // Older versions forced a "General" folder; its dashboards move to root.
    if (name === "General") { legacyGeneral.add(id); continue; }
    parentById.set(id, typeof item.parentId === "string" ? item.parentId : "");
    folders.push({
      id,
      name,
      parentId: "",
      order: typeof item.order === "number" && Number.isFinite(item.order) ? item.order : index,
    });
  }
  for (const folder of folders) {
    const requested = parentById.get(folder.id) ?? "";
    folder.parentId =
      requested && requested !== folder.id && folders.some((item) => item.id === requested)
        ? requested
        : "";
  }
  // Break any cycles left in the saved tree.
  for (const folder of folders) {
    if (isDescendant(folders, folder.parentId, folder.id)) folder.parentId = "";
  }

  const newShape = Array.isArray(raw.dashboards);
  let rawDashboards: unknown[] = newShape ? (raw.dashboards as unknown[]) : [];
  if (!rawDashboards.length && (typeof raw.title === "string" || Array.isArray(raw.panels))) {
    rawDashboards = [{ title: raw.title, folderId: "", panels: raw.panels }];
  }

  const dashboards: Dashboard[] = [];
  const seenDashboards = new Set<string>();
  for (const [index, item] of rawDashboards.slice(0, 100).entries()) {
    if (!isRecord(item)) continue;
    if (newShape && typeof item.id !== "string") continue;
    const id = typeof item.id === "string" ? item.id : uid("dashboard");
    if (seenDashboards.has(id)) continue;
    seenDashboards.add(id);

    const usedPanels = new Set<string>();
    const rawPanels = Array.isArray(item.panels) ? item.panels : [];
    const panels = rawPanels
      .filter(isRecord)
      .slice(0, MAX_PANELS)
      .map((panel, index) => normalizePanel(panel, usedPanels, index));

    const tabs = normalizeTabs(item.tabs);
    dashboards.push({
      id,
      title: typeof item.title === "string" && item.title.trim() ? item.title : DEFAULT_TITLE,
      folderId:
        typeof item.folderId === "string" &&
        !legacyGeneral.has(item.folderId) &&
        folders.some((folder) => folder.id === item.folderId)
          ? item.folderId
          : "",
      order: typeof item.order === "number" && Number.isFinite(item.order) ? item.order : index,
      panels,
      ...(tabs.length ? { tabs } : {}),
      ...(isInterval(item.refreshIntervalMs) ? { refreshIntervalMs: item.refreshIntervalMs } : {}),
    });
  }
  // An empty workspace stays empty — the UI shows a home page instead of
  // silently creating a default dashboard.

  const active = raw.activeDashboardId;
  const filterValues: Record<string, Record<string, string>> = {};
  if (isRecord(raw.filterValues)) {
    const stored = raw.filterValues as Record<string, unknown>;
    const isNested = Object.values(stored).some((value) => isRecord(value));
    if (isNested) {
      for (const [dashboardId, bucket] of Object.entries(stored).slice(0, 100)) {
        if (!isRecord(bucket)) continue;
        const values: Record<string, string> = {};
        for (const [key, value] of Object.entries(bucket).slice(0, 100)) {
          if (typeof value === "string") values[key] = value;
        }
        if (Object.keys(values).length) filterValues[dashboardId] = values;
      }
    } else {
      // Older builds stored one flat map; move it into the active dashboard.
      const target = typeof raw.activeDashboardId === "string" && dashboards.some((item) => item.id === raw.activeDashboardId)
        ? raw.activeDashboardId
        : (dashboards[0]?.id ?? "");
      if (target) {
        const values: Record<string, string> = {};
        for (const [key, value] of Object.entries(stored).slice(0, 100)) {
          if (typeof value === "string") values[key] = value;
        }
        if (Object.keys(values).length) filterValues[target] = values;
      }
    }
  }

  const collapsedFolderIds = Array.isArray(raw.collapsedFolderIds)
    ? [...new Set(raw.collapsedFolderIds.filter((id): id is string => typeof id === "string"))].slice(0, 50)
    : [];

  const biConnections: BiConnection[] = [];
  for (const item of Array.isArray(raw.biConnections) ? raw.biConnections.slice(0, 100) : []) {
    if (!isRecord(item) || typeof item.id !== "string" || typeof item.name !== "string" || !item.name.trim()) continue;
    const name = item.name.trim();
    // Panels refer to connections by name, so a name can only mean one of them.
    if (biConnections.some((conn) => conn.id === item.id || conn.name.toLowerCase() === name.toLowerCase())) continue;
    biConnections.push({
      id: item.id,
      name,
      connectionId: typeof item.connectionId === "string" ? item.connectionId : "",
      ...(!item.connectionId && typeof item.connectionName === "string" && item.connectionName
        ? { connectionName: item.connectionName }
        : {}),
      database: typeof item.database === "string" ? item.database : "",
    });
  }

  return {
    folders,
    dashboards,
    activeDashboardId:
      typeof active === "string" && dashboards.some((item) => item.id === active)
        ? active
        : (dashboards[0]?.id ?? ""),
    filterValues,
    collapsedFolderIds,
    refreshIntervalMs:
      isInterval(raw.refreshIntervalMs) ? raw.refreshIntervalMs : 30000,
    defaultQueryConnectionId:
      typeof raw.defaultQueryConnectionId === "string" ? raw.defaultQueryConnectionId : undefined,
    biConnections,
    metrics: normalizeMetrics(raw.metrics),
  };
}

export function kpiFrom(result: QueryResult | undefined, valueKey = ""): number | null {
  const columns = result?.columns ?? [];
  const rows = result?.rows ?? [];
  const index = valueKey
    ? columns.findIndex((column) => column?.name === valueKey)
    : columns.findIndex((column) => NUMERIC.test(column?.dataType ?? ""));
  if (index < 0 || !Array.isArray(rows[0])) return null;
  const value = Number(rows[0][index]);
  return Number.isFinite(value) ? value : null;
}

export function tableFrom(
  result: QueryResult | undefined,
  limit = 20
): { columns: string[]; rows: unknown[][] } {
  const columns = result?.columns ?? [];
  const rows = result?.rows ?? [];
  return {
    columns: columns.map((column) => column?.name ?? ""),
    rows: rows.slice(0, limit),
  };
}
