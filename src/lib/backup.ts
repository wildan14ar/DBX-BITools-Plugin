import { normalizeState } from "../dashboard";
import { biConnectionOf, connectionSources, sameName, usedConnections } from "./connections";
import type { ConnectionInfo, ConnectionSource } from "./connections";
import { backupSchema } from "./validation";
import type { Dashboard, DbConnection, PluginState } from "../types";

export const BACKUP_APP = "io.github.wildan14ar.bitools";
const LEGACY_BACKUP_APPS = ["io.github.wildan14ar.dbx-bi"];
const MAX_BACKUP_BYTES = 10_000_000;

export type BackupKind = "full" | "dashboard";

export interface ParsedBackup {
  kind: BackupKind;
  state: PluginState;
  /** Connections as they were where the backup was made; empty in older backups. */
  connections: ConnectionInfo[];
}

export function createBackup(state: PluginState, dashboardId?: string, connections: DbConnection[] = []): string {
  const kind: BackupKind = dashboardId ? "dashboard" : "full";
  const dashboards = dashboardId
    ? state.dashboards.filter((dashboard) => dashboard.id === dashboardId)
    : state.dashboards;

  const biConnections = dashboardId ? usedBiConnections(state, dashboards) : state.biConnections;

  return JSON.stringify(
    {
      app: BACKUP_APP,
      schemaVersion: 1,
      kind,
      exportedAt: new Date().toISOString(),
      folders: JSON.parse(JSON.stringify(state.folders)),
      dashboards: JSON.parse(JSON.stringify(dashboards)),
      activeDashboardId: dashboardId ?? state.activeDashboardId,
      filterValues: state.filterValues,
      collapsedFolderIds: state.collapsedFolderIds,
      refreshIntervalMs: state.refreshIntervalMs,
      defaultQueryConnectionId: state.defaultQueryConnectionId,
      biConnections,
      metrics: dashboardId ? usedMetrics(state, dashboards) : state.metrics,
      connections: usedConnections({ ...state, dashboards, biConnections }, connections),
    },
    null,
    2
  );
}

export function parseBackup(text: string): ParsedBackup | null {
  if (!text || text.length > MAX_BACKUP_BYTES) return null;
  try {
    const checked = backupSchema.safeParse(JSON.parse(text));
    if (!checked.success) return null;
    const raw = checked.data as Record<string, unknown>;
    if (raw.app !== BACKUP_APP && !LEGACY_BACKUP_APPS.includes(String(raw.app))) return null;
    const state = normalizeState(raw);
    if (!state.dashboards.length) return null;
    const kind: BackupKind = raw.kind === "dashboard" ? "dashboard" : "full";
    return { kind, state, connections: checked.data.connections ?? [] };
  } catch {
    return null;
  }
}

function usedMetrics(state: PluginState, dashboards: Dashboard[]) {
  const used = new Set(dashboards.flatMap((dashboard) => dashboard.panels.map((panel) => panel.config.metric)));
  return state.metrics.filter((metric) => used.has(metric.id));
}

function usedBiConnections(state: PluginState, dashboards: Dashboard[]) {
  const panels = dashboards.flatMap((dashboard) => dashboard.panels);
  return state.biConnections.filter((bi) => panels.some((panel) => biConnectionOf(panel, [bi])));
}

/**
 * Reduces a dashboard backup to what is new here. BITools connections that
 * already exist here, by id or name, are used as they are.
 */
export function prepareImport(current: PluginState, backup: ParsedBackup): ParsedBackup {
  if (backup.kind === "full") return backup;
  const { state } = backup;
  const local = (name: string) => {
    const bi = state.biConnections.find((conn) => sameName(conn.name, name));
    return current.biConnections.find((conn) => conn.id === bi?.id) ??
      current.biConnections.find((conn) => sameName(conn.name, name));
  };
  const dashboards = incomingDashboards(current, backup);
  return {
    ...backup,
    state: {
      ...state,
      biConnections: usedBiConnections(state, dashboards).map((bi) => local(bi.name) ?? bi),
      dashboards: dashboards.map((dashboard) => ({
        ...dashboard,
        panels: dashboard.panels.map((panel) => {
          const found = biConnectionOf(panel, state.biConnections) && local(panel.targetConnection!);
          return found ? { ...panel, targetConnection: found.name } : panel;
        }),
      })),
    },
  };
}

/** The connections an import has to ask about; ones that already exist here are settled. */
export function importSources(current: PluginState, backup: ParsedBackup): ConnectionSource[] {
  const sources = connectionSources(backup.state, backup.connections);
  if (backup.kind === "full") return sources;
  return sources.filter((source) => !current.biConnections.some((bi) => source.key === `bi:${bi.id}`));
}

/** The dashboards an import would bring in. */
function incomingDashboards(current: PluginState, backup: ParsedBackup) {
  if (backup.kind === "full") return backup.state.dashboards;
  return backup.state.dashboards.filter((dashboard) => !current.dashboards.some((item) => item.id === dashboard.id));
}

/**
 * A full backup replaces the workspace. A dashboard backup only adds what is
 * missing and leaves other dashboards' filters and the settings alone.
 */
export function mergeBackup(current: PluginState, backup: ParsedBackup): PluginState {
  const incoming = backup.state;
  // Backups from before the metric dictionary must not empty it.
  if (backup.kind === "full") return incoming.metrics.length ? incoming : { ...incoming, metrics: current.metrics };
  const added = incomingDashboards(current, backup);
  const filterValues = { ...current.filterValues };
  for (const { id } of added) {
    if (incoming.filterValues[id]) filterValues[id] = incoming.filterValues[id];
  }
  return {
    ...current,
    folders: [
      ...current.folders,
      ...incoming.folders.filter((folder) => !current.folders.some((item) => item.id === folder.id)),
    ],
    dashboards: [...current.dashboards, ...added],
    biConnections: [
      ...current.biConnections,
      ...incoming.biConnections.filter((bi) => !current.biConnections.some((item) => item.id === bi.id || sameName(item.name, bi.name))),
    ],
    metrics: [
      ...current.metrics,
      ...incoming.metrics.filter((metric) => !current.metrics.some((item) => item.id === metric.id || sameName(item.name, metric.name))),
    ],
    activeDashboardId: incoming.dashboards[0]?.id ?? current.activeDashboardId,
    filterValues,
  };
}
