import { normalizeState } from "../dashboard";
import { backupSchema } from "./validation";
import type { PluginState } from "../types";

export const BACKUP_APP = "io.github.wildan14ar.bitools";
const LEGACY_BACKUP_APPS = ["io.github.wildan14ar.dbx-bi"];
const MAX_BACKUP_BYTES = 2_000_000;

export type BackupKind = "full" | "dashboard";

export interface ParsedBackup {
  kind: BackupKind;
  state: PluginState;
}

export function createBackup(state: PluginState, dashboardId?: string): string {
  const kind: BackupKind = dashboardId ? "dashboard" : "full";
  const dashboards = dashboardId
    ? state.dashboards.filter((dashboard) => dashboard.id === dashboardId)
    : state.dashboards;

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
    return { kind, state };
  } catch {
    return null;
  }
}

/**
 * A full backup replaces the workspace. A dashboard backup only adds what is
 * missing and leaves other dashboards' filters and the settings alone.
 */
export function mergeBackup(current: PluginState, backup: ParsedBackup): PluginState {
  const incoming = backup.state;
  if (backup.kind === "full") return incoming;
  const added = incoming.dashboards.filter((dashboard) => !current.dashboards.some((item) => item.id === dashboard.id));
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
    activeDashboardId: incoming.dashboards[0]?.id ?? current.activeDashboardId,
    filterValues,
  };
}
