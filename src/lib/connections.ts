import { isPlainText } from "./filter-text";
import { normalizeState } from "../dashboard";
import type { BiConnection, DbConnection, Panel, PluginState } from "../types";

type Binding = Pick<Panel, "connectionId" | "targetConnection">;
type Target = { connectionId: string; database: string };

/** What a backup records about a connection: enough to recognize it, never how to reach it. */
export interface ConnectionInfo {
  id: string;
  name: string;
  dialect?: string;
}

/** One connection that panels refer to, which may not exist in this DBX. */
export interface ConnectionSource {
  key: string;
  id: string;
  /** Name in DBX, used to recognize the connection elsewhere. */
  name: string;
  /** Name in BITools, when the panels go through a BITools connection. */
  alias?: string;
  dialect: string;
  databases: string[];
  /** The database, when every panel names the same one. */
  sharedDatabase: string;
  dashboards: string[];
  panels: number;
}

export const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const dialectOf = (conn: DbConnection) => (conn.dialect ?? conn.dbType ?? "").toLowerCase();

/**
 * A named target wins, then the panel's own connection. Anything missing or
 * ambiguous gives "", so the panel does not silently query another database.
 */
export function findConnectionId(panel: Binding, connections: DbConnection[]): string {
  const own = connections.some((conn) => conn.id === panel.connectionId) ? panel.connectionId : "";
  if (panel.targetConnection) {
    const named = connections.filter((conn) => sameName(conn.name, panel.targetConnection!));
    if (named.length === 1) return named[0].id;
    return own;
  }
  return own;
}

/** The BITools connection a panel uses; its name wins over a DBX connection with the same name. */
export function biConnectionOf(panel: Binding, biConnections: BiConnection[]): BiConnection | undefined {
  const name = panel.targetConnection;
  return name ? biConnections.find((conn) => sameName(conn.name, name)) : undefined;
}

/** The connection for a new chart: that of the last chart beside it, or the only one there is. */
export function usualConnection(panels: Panel[], biConnections: BiConnection[]): string {
  const used = panels.map((panel) => biConnectionOf(panel, biConnections)).filter((conn) => !!conn).at(-1);
  return (used ?? (biConnections.length === 1 ? biConnections[0] : undefined))?.name ?? "";
}

/** Where a panel's query goes. An empty connectionId means it has nowhere to go. */
export function resolveTarget(
  panel: Binding & Pick<Panel, "database">,
  biConnections: BiConnection[],
  connections: DbConnection[]
): Target {
  const bi = biConnectionOf(panel, biConnections);
  if (!bi) return { connectionId: findConnectionId(panel, connections), database: panel.database ?? "" };
  const exists = connections.some((conn) => conn.id === bi.connectionId);
  return { connectionId: exists ? bi.connectionId : "", database: panel.database || bi.database };
}

/** Why a panel has no connection to query. */
export function missingConnectionMessage(panel: Binding, connections: DbConnection[], biConnections: BiConnection[] = []): string {
  const bi = biConnectionOf(panel, biConnections);
  if (bi) return `BITools connection "${bi.name}" is not linked to a DBX connection. Link it in Connections in the sidebar.`;
  const name = panel.targetConnection;
  if (!name && !panel.connectionId) return "Choose a connection in Chart Config.";
  const problem = name && connections.some((conn) => sameName(conn.name, name))
    ? `Several DBX connections are named "${name}".`
    : name ? `Connection "${name}" was not found in DBX.` : "This panel's connection was not found in DBX.";
  return `${problem} Choose one in Connections in the sidebar.`;
}

/** Links a connection that an MCP tool pointed at a DBX connection by name; an ambiguous name stays unlinked. */
function linkByName({ connectionName, ...bi }: BiConnection, connections: DbConnection[]): BiConnection {
  if (!connectionName) return bi;
  const id = findConnectionId({ connectionId: connectionName, targetConnection: connectionName }, connections);
  return id ? { ...bi, connectionId: id } : { ...bi, connectionName };
}

/**
 * Normalizes a stored state and binds its panels to the available connections.
 * MCP calls always carry the plugin's own connection, which cannot run SQL, so
 * those ids count as "not chosen". Unknown ids are kept for the user to match.
 */
export function resolveState(
  saved: unknown,
  connections: DbConnection[],
  fallback: string,
  pluginIds: string[] = []
): PluginState {
  const stored = normalizeState(saved);
  // Without a connection list nothing can be resolved; keep the saved ids.
  if (!connections.length) return stored;
  const state = { ...stored, biConnections: stored.biConnections.map((bi) => linkByName(bi, connections)) };
  const preferred = connections.some((conn) => conn.id === state.defaultQueryConnectionId)
    ? state.defaultQueryConnectionId!
    : fallback;
  return {
    ...state,
    defaultQueryConnectionId: preferred,
    dashboards: state.dashboards.map((dashboard) => ({
      ...dashboard,
      panels: dashboard.panels.map((panel) => {
        if (biConnectionOf(panel, state.biConnections)) return { ...panel, connectionId: "" };
        const viaMcp = pluginIds.includes(panel.connectionId);
        const chosen = viaMcp ? { ...panel, connectionId: "" } : panel;
        // Older MCP panels that named no connection always used the default one.
        const legacy = viaMcp && !panel.targetConnection ? preferred : "";
        return { ...chosen, connectionId: findConnectionId(chosen, connections) || legacy || chosen.connectionId };
      }),
    })),
  };
}

const biKey = (bi: BiConnection) => `bi:${bi.id}`;

function biSource(bi: BiConnection, known: ConnectionInfo[]) {
  const info = known.find((conn) => conn.id === bi.connectionId);
  return { key: biKey(bi), id: bi.connectionId, name: info?.name ?? bi.connectionName ?? "", dialect: info?.dialect ?? "", alias: bi.name };
}

/** The connection a panel means, described with what is known where it was saved. */
function sourceOf(panel: Binding, known: ConnectionInfo[], defaultId: string, biConnections: BiConnection[] = []) {
  const bi = biConnectionOf(panel, biConnections);
  if (bi) return biSource(bi, known);
  const id = panel.connectionId || (panel.targetConnection ? "" : defaultId);
  const name = panel.targetConnection ?? "";
  const byId = known.find((conn) => conn.id === id);
  const info = name && !(byId && sameName(byId.name, name))
    ? known.find((conn) => sameName(conn.name, name)) ?? (byId && !known.some((conn) => sameName(conn.name, name)) ? byId : undefined)
    : byId;
  if (info) return { key: `id:${info.id}`, id: info.id, name: info.name, dialect: info.dialect ?? "" };
  return name
    ? { key: `name:${name.toLowerCase()}`, id: "", name, dialect: "" }
    : { key: `id:${id}`, id, name: "", dialect: "" };
}

/** Lists the BITools connections and every DBX connection the panels use directly. */
export function connectionSources(state: PluginState, known: ConnectionInfo[]): ConnectionSource[] {
  const sources = new Map<string, ConnectionSource>();
  for (const bi of state.biConnections) {
    sources.set(biKey(bi), { ...biSource(bi, known), databases: bi.database ? [bi.database] : [], sharedDatabase: bi.database, dashboards: [], panels: 0 });
  }
  for (const dashboard of state.dashboards) {
    for (const panel of dashboard.panels) {
      if (isPlainText(panel) || !panel.sql.trim()) continue;
      const found = sourceOf(panel, known, state.defaultQueryConnectionId ?? "", state.biConnections);
      if (!found.id && !found.name && !("alias" in found)) continue;
      const source = sources.get(found.key) ?? { ...found, databases: [], sharedDatabase: panel.database ?? "", dashboards: [], panels: 0 };
      source.panels += 1;
      if (!source.alias && (panel.database ?? "") !== source.sharedDatabase) source.sharedDatabase = "";
      if (!source.dashboards.includes(dashboard.title)) source.dashboards.push(dashboard.title);
      if (panel.database && !source.databases.includes(panel.database)) source.databases.push(panel.database);
      sources.set(found.key, source);
    }
  }
  return [...sources.values()];
}

/** The same connection, or the only one with that name and type; otherwise "". */
export function suggestConnection(source: ConnectionSource, connections: DbConnection[]): string {
  if (source.id && connections.some((conn) => conn.id === source.id)) return source.id;
  if (!source.name) return "";
  const named = connections.filter((conn) =>
    sameName(conn.name, source.name) &&
    (!source.dialect || !dialectOf(conn) || dialectOf(conn) === source.dialect.toLowerCase()));
  return named.length === 1 ? named[0].id : "";
}

/** Binds a panel to a DBX connection; its name stays only if it means that connection. */
function bindPanel(panel: Panel, id: string, connections: DbConnection[]): Panel {
  return findConnectionId(panel, connections) === id
    ? { ...panel, connectionId: id }
    : { ...panel, connectionId: id, targetConnection: "" };
}

/**
 * Binds panels to the chosen connections, by source key. A source left open
 * keeps its name, so it links up once a connection with that name exists.
 */
export function applyConnectionMap(
  state: PluginState,
  known: ConnectionInfo[],
  choices: Record<string, string>,
  connections: DbConnection[],
  databases: Record<string, string> = {}
): PluginState {
  const defaultId = state.defaultQueryConnectionId ?? "";
  const defaultChoice = defaultId
    ? choices[sourceOf({ connectionId: defaultId }, known, "").key] ||
      (connections.some((conn) => conn.id === defaultId) ? defaultId : "")
    : "";
  return {
    ...state,
    defaultQueryConnectionId: defaultChoice || undefined,
    biConnections: state.biConnections.map((bi) => ({
      ...bi,
      // Left open: keep an id from elsewhere, but do not use one that was not chosen.
      connectionId: choices[biKey(bi)] || (connections.some((conn) => conn.id === bi.connectionId) ? "" : bi.connectionId),
      database: databases[biKey(bi)] ?? bi.database,
    })),
    dashboards: state.dashboards.map((dashboard) => ({
      ...dashboard,
      panels: dashboard.panels.map((panel) => {
        if (isPlainText(panel) || biConnectionOf(panel, state.biConnections)) return panel;
        const source = sourceOf(panel, known, defaultId);
        const choice = choices[source.key];
        if (choice) return bindPanel(panel, choice, connections);
        // A name that exists here would bind the panel although nothing was chosen.
        const taken = connections.some((conn) => sameName(conn.name, source.name));
        return { ...panel, connectionId: source.id || panel.connectionId, targetConnection: taken ? "" : source.name };
      }),
    })),
  };
}

/** Describes the connections a state uses, for a backup. */
export function usedConnections(state: PluginState, connections: DbConnection[]): ConnectionInfo[] {
  const ids = new Set(connectionSources(state, connections.map(connectionInfo)).map((source) => source.id));
  return connections.filter((conn) => ids.has(conn.id)).map(connectionInfo);
}

export function connectionInfo(conn: DbConnection): ConnectionInfo {
  return { id: conn.id, name: conn.name, dialect: dialectOf(conn) };
}

/** A BITools connection as edited on the Connections page. */
export interface BiConnectionEdit extends BiConnection {
  /** Source whose panels move to this new connection. */
  from?: string;
}

const mapPanels = (state: PluginState, change: (panel: Panel) => Panel): PluginState => ({
  ...state,
  dashboards: state.dashboards.map((dashboard) => ({ ...dashboard, panels: dashboard.panels.map(change) })),
});

/** Why the edited connections cannot be saved, or "". */
export function connectionEditError(edits: BiConnectionEdit[]): string {
  if (edits.some((edit) => !edit.name.trim())) return "Every BITools connection needs a name.";
  const twice = edits.find((edit, index) => edits.findIndex((item) => sameName(item.name.trim(), edit.name.trim())) !== index);
  return twice ? `The name "${twice.name.trim()}" is used twice.` : "";
}

/**
 * Applies rows saved on the Connections page; everything not mentioned stays as it is. Renames follow into the panels, and panels of a
 * removed connection keep querying the DBX connection it pointed at.
 */
export function applyConnectionEdits(
  state: PluginState,
  known: ConnectionInfo[],
  edits: BiConnectionEdit[],
  removedIds: string[],
  choices: Record<string, string>,
  connections: DbConnection[]
): PluginState {
  const before = state.biConnections;
  const sources = new Map(connectionSources({ ...state, defaultQueryConnectionId: undefined }, known).map((source) => [source.key, source]));
  const saved = edits.map(({ from: _from, ...edit }) => ({ ...edit, name: edit.name.trim(), database: edit.database.trim() }));

  const moved = mapPanels(state, (panel) => {
    if (isPlainText(panel)) return panel;
    const bi = biConnectionOf(panel, before);
    if (bi) {
      if (removedIds.includes(bi.id)) {
        return { ...panel, connectionId: bi.connectionId, targetConnection: "", database: panel.database || bi.database };
      }
      const edit = saved.find((item) => item.id === bi.id);
      return edit && edit.name !== panel.targetConnection ? { ...panel, targetConnection: edit.name } : panel;
    }
    const key = sourceOf(panel, known, "").key;
    const target = edits.find((edit) => edit.from === key);
    if (target) {
      // The shared database moves along, so it can be changed in one place.
      const shared = sources.get(key)?.sharedDatabase;
      return { ...panel, connectionId: "", targetConnection: target.name.trim(), database: shared ? "" : panel.database };
    }
    const bound = choices[key] ? bindPanel(panel, choices[key], connections) : panel;
    // A new connection must not capture panels that meant a DBX connection of that name.
    return bound.connectionId && saved.some((item) => sameName(item.name, bound.targetConnection ?? ""))
      ? { ...bound, targetConnection: "" }
      : bound;
  });
  return {
    ...moved,
    biConnections: [
      ...before.filter((bi) => !removedIds.includes(bi.id)).map((bi) => saved.find((item) => item.id === bi.id) ?? bi),
      ...saved.filter((item) => !before.some((bi) => bi.id === item.id)),
    ],
  };
}

/** Lists the databases, or "" for a kind of database that BITools does not know how to ask. */
export function databasesQuery(conn: DbConnection): string {
  const dialect = dialectOf(conn);
  if (dialect.includes("postgres")) return "SELECT datname FROM pg_database";
  if (dialect.includes("clickhouse")) return "SELECT name FROM system.databases";
  if (dialect.includes("mysql") || dialect.includes("mariadb")) return "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA";
  if (dialect.includes("mssql") || dialect.includes("sqlserver")) return "SELECT name FROM sys.databases";
  return dialect.includes("sqlite") ? "PRAGMA database_list" : "";
}

/** What to do when DBX refuses the first query on a connection; other errors only cost the suggestions. */
export function accessNote(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // DBX remembers a "no" until the BITools tab closes, and does not ask again.
  if (/was denied|NOT_GRANTED/i.test(message)) return "Access was denied in DBX. Reopen the BITools tab to be asked again.";
  if (/connection is not open/i.test(message)) return "Closed in DBX. Open it there to see its data.";
  return "";
}
