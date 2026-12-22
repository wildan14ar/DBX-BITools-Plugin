import { normalizeState } from "../dashboard";
import type { DbConnection, Panel, PluginState } from "../types";

/** A named target wins, then the panel's own connection, then the fallback. */
export function findConnectionId(
  panel: Pick<Panel, "connectionId" | "targetConnection">,
  connections: DbConnection[],
  fallback: string
): string {
  const name = panel.targetConnection?.toLowerCase();
  const byName = name ? connections.find((conn) => conn.name.toLowerCase() === name) : undefined;
  if (byName) return byName.id;
  return connections.some((conn) => conn.id === panel.connectionId) ? panel.connectionId : fallback;
}

/** Normalizes a stored state and binds its panels to the available connections. */
export function resolveState(saved: unknown, connections: DbConnection[], fallback: string): PluginState {
  const state = normalizeState(saved);
  // Without a connection list nothing can be resolved; keep the saved ids.
  if (!connections.length) return state;
  const preferred = connections.some((conn) => conn.id === state.defaultQueryConnectionId)
    ? state.defaultQueryConnectionId!
    : fallback;
  return {
    ...state,
    defaultQueryConnectionId: preferred,
    dashboards: state.dashboards.map((dashboard) => ({
      ...dashboard,
      panels: dashboard.panels.map((panel) => ({
        ...panel,
        connectionId: findConnectionId(panel, connections, preferred),
      })),
    })),
  };
}
