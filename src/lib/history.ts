import { normalizeState } from "../dashboard";
import { stableKey } from "./merge";
import type { Dashboard, Folder, Panel, PluginState } from "../types";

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

const content = (dashboard: Dashboard) => stableKey([dashboard.title, dashboard.panels, dashboard.tabs]);

/** Dashboards whose title or panels a save replaced or removed; moving one in the sidebar does not count. */
export function replacedDashboards(before: PluginState, after: PluginState): Dashboard[] {
  if (before === after) return [];
  const next = new Map(after.dashboards.map((dashboard) => [dashboard.id, dashboard]));
  return before.dashboards.filter((dashboard) => {
    const now = next.get(dashboard.id);
    return now !== dashboard && (!now || content(now) !== content(dashboard)) && dashboard.panels.length > 0;
  });
}

/** Ids of panels that are new, or that ask or show something else than before. */
export function changedPanels(before: Dashboard[], after: Dashboard[]): string[] {
  const key = (panel: Panel) => stableKey([panel.sql, panel.chartType, panel.targetConnection, panel.config.maxRows]);
  const known = new Map(before.flatMap((dashboard) => dashboard.panels.map((panel) => [panel.id, key(panel)])));
  return after.flatMap((dashboard) => dashboard.panels.filter((panel) => known.get(panel.id) !== key(panel)).map((panel) => panel.id));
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
