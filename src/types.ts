export type ChartType =
  | "text"
  | "kpi"
  | "table"
  | "bar"
  | "line"
  | "area"
  | "pie"
  | "combo"
  | "scatter"
  | "gauge"
  | "funnel"
  | "treemap"
  | "waterfall"
  | "heatmap"
  | "histogram"
  | "progress"
  | "sunburst"
  | "radar"
  | "boxplot"
  | "bullet"
  | "sankey"
  | "calendar"
  | "wordcloud"
  | "gantt"
  | "packedbubble"
  | "sparkline"
  | "map"
  | "mixed"
  | "pareto"
  | "candlestick"
  | "cohort"
  | "tree"
  | "decomposition"
  | "drivers"
  | "network"
  | "chord"
  | "statetimeline"
  | "parallel"
  | "rose"
  | "mermaid"
  | "filter";

export type Aggregation = "sum" | "avg" | "count" | "min" | "max" | "last";

/** How numbers are written; without style, compact or decimals they stay as they are. */
export interface NumberFormat {
  /** percent writes 25 as 25%, ratio writes 0.25 as 25%. */
  style?: "number" | "currency" | "percent" | "ratio";
  currency?: string;
  decimals?: number;
  /** 1.2M instead of 1,200,000. */
  compact?: boolean;
  /** Decides the separators; empty follows the system. */
  locale?: string;
}

export interface ColorRule {
  column: number;
  op: "<" | "<=" | ">" | ">=" | "=" | "!=";
  value?: number | string;
  /** Compares with this column of the same row instead of `value`. */
  compareColumn?: number;
  color: "good" | "warning" | "critical";
}

export interface MixedSeriesConfig {
  column: number;
  type: "bar" | "line" | "area";
  axis: "primary" | "secondary";
  stack?: string;
  color?: string;
  showLabels?: boolean;
  opacity?: number;
  smooth?: boolean;
  showSymbols?: boolean;
  symbolSize?: number;
  /** CSS width of the bars, such as "60%". */
  barWidth?: string;
}

export interface PanelFilterDef {
  /** Placeholder/storage key. Legacy filters only had `column`. */
  key?: string;
  /** Column used to derive enum options when `options` is empty. */
  column: string;
  label?: string;
  type: "enum" | "multi_enum" | "date_range" | "number_range" | "text_contains";
  options?: string[];
  defaultValue?: string;
  searchable?: boolean;
  dependsOn?: string;
  /** Column of the filter's query to show instead of the value, such as a name for an id. */
  labelColumn?: string;
  /** Charts it changes wait until something is chosen, and the title names the choice. */
  required?: boolean;
}

export interface PanelConfig {
  content?: string;
  /** Mermaid text of a diagram, with `${column}` for values of the query. */
  diagram?: string;
  /** Look of a text panel; without it the whole text has one heading level. */
  textStyle?: "section" | "note" | "callout";
  textSize?: "small" | "medium" | "large";
  /** Meaning of a callout. */
  tone?: "info" | "good" | "warning" | "critical";
  level?: string;
  color?: string;
  align?: string;
  valign?: string;
  padding?: number;
  column?: number;
  agg?: Aggregation;
  columns?: number[];
  tableScroll?: string;
  tableMode?: string;
  pivotRowCol?: number;
  pivotColCol?: number;
  pivotValueCol?: number;
  pivotAgg?: Aggregation;
  xColumn?: number;
  yColumn?: number;
  yAgg?: Aggregation;
  pieMode?: string;
  donutThickness?: number;
  lineFill?: boolean;
  barOrientation?: string;
  seriesColumn?: number;
  stacked?: boolean;
  barColumn?: number;
  lineColumn?: number;
  secondaryAxis?: boolean;
  sizeColumn?: number;
  colorColumn?: number;
  /** Configuration for mixed/combination chart - allows multiple series with different types */
  mixedConfig?: MixedSeriesConfig[];
  thresholds?: Array<{ value: number; color: string }>;
  valueColumn?: number;
  targetColumn?: number;
  min?: number;
  max?: number;
  bins?: number;
  /** Id from PALETTES; the color settings below win over it. */
  palette?: string;
  colors?: string[];
  legend?: boolean;
  showLabels?: boolean;
  axisTitleX?: string;
  axisTitleY?: string;
  sort?: "asc" | "desc" | "none";
  /** Items to show: the largest ones. Empty uses the default of the chart type, 0 shows all. */
  limit?: number;
  /** Joins the items beyond the limit into "Other"; on unless false. */
  groupOther?: boolean;
  opacity?: number;
  smooth?: boolean;
  areaOpacity?: number;
  labelMode?: "name" | "value" | "percent";
  minAngle?: number;
  barColor?: string;
  lineColor?: string;
  lineSmooth?: boolean;
  barOpacity?: number;
  symbolSizeRange?: [number, number];
  colorScale?: string[];
  trendLine?: boolean;
  unit?: string;
  precision?: number;
  showPointer?: boolean;
  gap?: number;
  breadcrumb?: boolean;
  roam?: boolean;
  levels?: number;
  positiveColor?: string;
  negativeColor?: string;
  showTotal?: boolean;
  cellLabels?: boolean;
  colorRange?: string[];
  densityMode?: boolean;
  targetLabel?: string;
  showPercent?: boolean;
  pageSize?: number;
  showTotals?: boolean;
  rowHeight?: number;
  filters?: PanelFilterDef[];
  /** Rows the query may return; see DEFAULT_MAX_ROWS. */
  maxRows?: number;
  format?: NumberFormat;
  /** Table formats by column index. */
  columnFormats?: Record<string, NumberFormat>;
  /** Format of the line in a combo chart. */
  lineFormat?: NumberFormat;
  colorRules?: ColorRule[];
  /** Filter key a click sets; empty matches by column name, "none" turns it off. */
  clickFilter?: string;
  /** Where a click leads instead of filtering: a dashboard, a tab, or a tab of another dashboard. */
  drill?: {
    dashboardId?: string;
    tabId?: string;
    /** Result column that fills a filter of the target, by filter key; the others match by name. */
    params?: Record<string, string>;
  };
  /** Id of the metric this panel shows; its definition appears at the title. */
  metric?: string;
  compare?: "none" | "previous_row" | "previous_column" | "target_column";
  compareColumn?: number;
  compareLabel?: string;
  lowerIsBetter?: boolean;
  sparkline?: boolean;
  /** Sunburst: hierarchical levels from successive columns. */
  levelColumns?: number[];
  /** Radar: columns to plot as axes; without them the first numeric columns. */
  radarColumns?: number[];
  /** Box plot / bullet / packed bubble / gantt / map columns. */
  categoryColumn?: number;
  endColumn?: number;
  taskColumn?: number;
  startColumn?: number;
  sourceColumn?: number;
  weightColumn?: number;
  latitudeColumn?: number;
  longitudeColumn?: number;
  regionColumn?: number;
  /** Map flow: start and end of each arrow. */
  fromLatColumn?: number;
  fromLonColumn?: number;
  toLatColumn?: number;
  toLonColumn?: number;
  toNameColumn?: number;
  /** Map heatmap: dot and blur in pixels. */
  pointSize?: number;
  blurSize?: number;
  /** Sunburst label depth; calendar cell shape; bullet orientation. */
  levelsDeep?: number;
  calendarCellSize?: number;
  /** Map: a key of MAP_REGIONS. */
  mapRegion?: string;
  /** Map: shows the districts of one province only. */
  mapProvince?: string;
  /** Map: whether points and arrows are placed by coordinates or by the name of a region. */
  placeBy?: "coordinates" | "region";
  /** Map: zoom to start with and its limits, where 1 shows the whole area. */
  mapZoom?: number;
  minZoom?: number;
  maxZoom?: number;
  /** Map: [longitude, latitude] in the middle at the start. */
  mapCenter?: [number, number];
  mapRoam?: "both" | "zoom" | "move" | "none";
  mapControls?: boolean;
  /** Map: a smooth color scale, or classes with about as many values each. */
  mapScale?: "continuous" | "steps";
  /** Map visualization type: choropleth (colored regions), bubble (sized circles), effect (ripple), flow (arrows), heatmap (density) or 3d (raised regions). */
  mapType?: "choropleth" | "bubble" | "effect" | "flow" | "heatmap" | "3d";
  /** Map of the districts: starts at the provinces, and a click opens one. */
  mapDrill?: boolean;
  /** Line, bar, area and candlestick: periods of the moving averages, a slider for the range, and how many items it shows at first. */
  movingAverages?: number[];
  rangeSlider?: boolean;
  visiblePoints?: number;
  /** Candlestick: the columns; without them they are found by name. */
  openColumn?: number;
  closeColumn?: number;
  lowColumn?: number;
  highColumn?: number;
  volumeColumn?: number;
  /** Candlestick: marks the highest and lowest price in view. */
  showExtremes?: boolean;
  /** Pareto: the share in percent that the most important items make up. */
  cutoff?: number;
  /** Cohort: the column with the number of the period, and what a cell says. */
  periodColumn?: number;
  cohortMode?: "percent" | "value";
  /** Tree: id of a row, id of the row above it, and its texts; -1 for none. */
  nodeColumn?: number;
  parentColumn?: number;
  nameColumn?: number;
  detailColumn?: number;
  treeLayout?: "horizontal" | "vertical";
  /** Tree: levels that are open at the start. */
  treeDepth?: number;
  /** Decomposition: the columns to split by; without them every column with text. */
  splitColumns?: number[];
  /** Drivers: the columns that may explain the outcome, and the text that counts as the outcome. */
  factorColumns?: number[];
  outcomeValue?: string;
  /** Network: where the dots go, and whether a link has a direction. */
  networkLayout?: "force" | "circular";
  directed?: boolean;
  /** State timeline: the column with the state. */
  stateColumn?: number;
  /** Parallel coordinates: the columns to draw as axes; without them the numeric ones. */
  axisColumns?: number[];
  showRegionLabels?: boolean;
  titlePosition?: string;
  titleAlign?: string;
  titleBold?: boolean;
  titleItalic?: boolean;
  titleStrikethrough?: boolean;
  titleColor?: string;
  titleSize?: number;
}

export interface Panel {
  id: string;
  chartType: ChartType;
  title: string;
  /** The tab it is on; "*" for every tab, without one the first. */
  tabId?: string;
  connectionId: string;
  targetConnection?: string;
  database?: string;
  sql: string;
  config: PanelConfig;
  x: number;
  y: number;
  w: number;
  h: number;
  // Legacy v0.1–0.4 mapping, kept so old saved dashboards still render.
  labelColumn?: string;
  valueColumn?: string;
}

export interface DashboardTab {
  id: string;
  title: string;
}

/** The agreed definition of a number, used by people and AI tools alike. */
export interface Metric {
  id: string;
  name: string;
  /** What it counts and what it leaves out, in words. */
  definition: string;
  /** SQL expression or query. */
  sql?: string;
  unit?: string;
  target?: string;
  lowerIsBetter?: boolean;
}

export interface Dashboard {
  id: string;
  title: string;
  folderId: string;
  order: number;
  panels: Panel[];
  tabs?: DashboardTab[];
  /** Own auto-refresh interval, 0 for off; without it the workspace interval applies. */
  refreshIntervalMs?: number;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string; // "" = root
  order: number;
}

/** A named connection inside BITools that points at a DBX connection and database. */
export interface BiConnection {
  id: string;
  /** Panels refer to it by this name through `targetConnection`. */
  name: string;
  connectionId: string;
  /** DBX connection name or id given by an MCP tool, until the workbench finds its connectionId. */
  connectionName?: string;
  database: string;
}

export interface PluginState {
  folders: Folder[];
  dashboards: Dashboard[];
  activeDashboardId: string;
  filterValues: Record<string, Record<string, string>>;
  collapsedFolderIds: string[];
  refreshIntervalMs: number;
  defaultQueryConnectionId?: string;
  biConnections: BiConnection[];
  metrics: Metric[];
}

export interface DbConnection {
  id: string;
  name: string;
  database?: string;
  schema?: string;
  dialect?: string;
  dbType?: string;
  connected?: boolean;
}

export interface ResultColumn {
  name?: string;
  dataType?: string;
}

export interface QueryResult {
  columns: ResultColumn[];
  rows: unknown[][];
  databases?: string[];
  truncated?: boolean;
  elapsedMs?: number;
}

export interface SeriesPoint {
  label: string;
  value: number;
}

export interface HostCapabilities {
  connectionsApi?: boolean;
  dataApi?: boolean;
  storage?: boolean;
  fileTransfer?: { beginSave?: boolean; /** Files dropped from the OS: only on the desktop. */ drop?: boolean };
}

export interface DbxFileTransfer {
  beginSave?: (args: { name: string; contentType?: string; size?: number }) => Promise<{ handleId: string; chunkBytes?: number } | null>;
  write?: (handleId: string, offset: number, data: Uint8Array) => Promise<{ written?: number; nextOffset?: number }>;
  finish?: (handleId: string) => Promise<void>;
  cancel?: (handleId: string) => Promise<void>;
}

export interface DbxHost {
  ready: Promise<unknown>;
  context?: { connectionId?: string };
  capabilities?: HostCapabilities;
  getConnections?: () => Promise<DbConnection[]>;
  queryData?: (args: {
    connectionId: string;
    database?: string;
    sql: string;
    maxRows: number;
  }) => Promise<QueryResult>;
  storage?: {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<void>;
    delete?: (key: string) => Promise<void>;
  };
  fileTransfer?: DbxFileTransfer;
  /** Calls a method of the sidecar. */
  invoke?: (method: string, params: unknown) => Promise<unknown>;
}

declare global {
  interface Window {
    dbxPlugin: DbxHost;
  }
}
