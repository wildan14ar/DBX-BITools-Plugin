import { normalizeState } from "../dashboard";
import { stableKey } from "./merge";
import type { Dashboard, Folder, PluginState } from "../types";

/** An earlier version of a dashboard, kept by the sidecar outside the plugin storage. */
export interface DashboardVersion {
  id: string;
  dashboardId: string;
  title: string;
  panels: number;
  /** When this version was replaced, in milliseconds. */
  savedAt: number;
  /** Who replaced it. */
  source: "ai" | "you";
}

const content = (dashboard: Dashboard) => stableKey([dashboard.title, dashboard.panels]);

/** Dashboards whose title or panels a save replaced or removed; moving one in the sidebar does not count. */
export function replacedDashboards(before: PluginState, after: PluginState): Dashboard[] {
  if (before === after) return [];
  const next = new Map(after.dashboards.map((dashboard) => [dashboard.id, dashboard]));
  return before.dashboards.filter((dashboard) => {
    const now = next.get(dashboard.id);
    return now !== dashboard && (!now || content(now) !== content(dashboard)) && dashboard.panels.length > 0;
  });
}

function invoke(method: string, params: unknown): Promise<unknown> {
  const host = window.dbxPlugin;
  return host.invoke ? host.invoke(method, params) : Promise.reject(new Error("This DBX version cannot reach the BITools engine."));
}

/** Best effort: a missing version must never stop a save. */
export async function keepVersions(dashboards: Dashboard[]): Promise<void> {
  for (const dashboard of dashboards) {
    try { await invoke("history/add", { dashboard }); } catch { return; }
  }
}

export async function listVersions(): Promise<DashboardVersion[]> {
  const result = await invoke("history/list", {}) as { versions?: DashboardVersion[] } | null;
  return Array.isArray(result?.versions) ? result.versions : [];
}

export async function readVersion(version: DashboardVersion, folders: Folder[]): Promise<Dashboard | null> {
  const result = await invoke("history/get", { dashboardId: version.dashboardId, versionId: version.id }) as { dashboard?: unknown } | null;
  return normalizeState({ folders, dashboards: [result?.dashboard] }).dashboards[0] ?? null;
}
