import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { runLimited } from "../lib/async";
import { findConnectionId } from "../lib/connections";
import { applyFilters, renderSql } from "../lib/sql";
import { queryResultSchema } from "../lib/validation";
import type { Dashboard, DbConnection, Panel, PanelFilterDef, QueryResult } from "../types";

export const TRANSIENT_QUERY_ERROR = /error sending request|connection reset|timed? ?out|temporarily unavailable|fetch failed|ECONNRESET|ETIMEDOUT|\b50[234]\b/i;

const MAX_PARALLEL_QUERIES = 4;
const CHANGE_DEBOUNCE_MS = 400;
const RETRY_DELAYS_MS = [400, 1200];

interface PanelQueryOptions {
  ready: boolean;
  activeDashboard: Dashboard | null;
  selectedPanel: Panel | null;
  connections: DbConnection[];
  defaultConnection: string;
  dashboardFilters: PanelFilterDef[];
  filterValues: Record<string, string>;
  refreshIntervalMs: number;
  setNotice: (notice: string) => void;
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/** Runs panel queries: on load, when a panel's request changes, and on the refresh interval. */
export function usePanelQueries({
  ready, activeDashboard, selectedPanel, connections, defaultConnection,
  dashboardFilters, filterValues, refreshIntervalMs, setNotice,
}: PanelQueryOptions) {
  const [results, setResults] = useState<Record<string, QueryResult>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [databaseOptions, setDatabaseOptions] = useState<Record<string, string[]>>({});
  const databaseCache = useRef<Record<string, string[]>>({});
  /** Latest run per panel; an older run that finishes late is ignored. */
  const runs = useRef<Record<string, number>>({});
  /** Last request sent per panel, so unrelated changes do not query again. */
  const requested = useRef<Record<string, string>>({});
  const loadedDashboard = useRef("");
  const refreshing = useRef<{ dashboardId: string; done: Promise<void> } | null>(null);
  const activeDashboardId = activeDashboard?.id ?? "";

  function requestFor(panel: Panel) {
    if (panel.chartType === "text") return null;
    const rendered = renderSql(panel.sql, filterValues);
    const connectionId = findConnectionId(panel, connections, defaultConnection);
    const connection = connections.find((item) => item.id === connectionId);
    const dialect = (connection?.dialect ?? connection?.dbType ?? "").toLowerCase();
    return {
      connectionId,
      database: panel.database || undefined,
      // Keep the filter panel's own result unfiltered so its dropdown options stay complete.
      sql: panel.chartType === "filter"
        ? rendered
        : applyFilters(rendered, dashboardFilters, filterValues, panel.config.filters ?? [], dialect),
    };
  }

  async function runPanel(panel: Panel) {
    const run = (runs.current[panel.id] ?? 0) + 1;
    runs.current[panel.id] = run;
    const isLatest = () => runs.current[panel.id] === run;
    const request = requestFor(panel);
    requested.current[panel.id] = JSON.stringify(request);

    setErrors((prev) => without(prev, panel.id));
    if (!request) {
      setResults((prev) => without(prev, panel.id));
      setBusy((prev) => without(prev, panel.id));
      return;
    }
    const host = window.dbxPlugin;
    setNotice("");
    if (!host.capabilities?.dataApi || !host.queryData) {
      toast("Read-only queries need DBX 0.6+ (Host API 1.4).", { id: "dbx-data-api" });
      return;
    }
    if (!request.connectionId) {
      setErrors((prev) => ({ ...prev, [panel.id]: "Select an open DBX connection first." }));
      return;
    }
    setBusy((prev) => ({ ...prev, [panel.id]: true }));
    try {
      let result: QueryResult;
      for (let attempt = 0; ; attempt += 1) {
        try {
          result = await host.queryData({ ...request, maxRows: 200 });
          break;
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          if (!isLatest() || attempt >= RETRY_DELAYS_MS.length || !TRANSIENT_QUERY_ERROR.test(message)) throw error;
          await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
          if (!isLatest()) return;
        }
      }
      if (!isLatest()) return;
      const checked = queryResultSchema.safeParse(result);
      if (!checked.success) {
        setErrors((prev) => ({ ...prev, [panel.id]: "Unexpected query result from DBX." }));
        return;
      }
      const validated = checked.data as QueryResult;
      setResults((prev) => ({ ...prev, [panel.id]: validated }));
      if (validated.truncated) setNotice("Some panels were truncated at 200 rows.");
    } catch (e: unknown) {
      if (!isLatest()) return;
      const message = e instanceof Error ? e.message : String(e);
      const friendly = TRANSIENT_QUERY_ERROR.test(message)
        ? "Database is temporarily unreachable — retried twice. Refresh to try again."
        : message;
      setResults((prev) => without(prev, panel.id));
      setErrors((prev) => ({ ...prev, [panel.id]: friendly }));
    } finally {
      if (isLatest()) setBusy((prev) => without(prev, panel.id));
    }
  }

  // Timers and queued queries outlive a render; always use the current closures.
  const latest = useRef({ activeDashboard, requestFor, runPanel });
  useLayoutEffect(() => { latest.current = { activeDashboard, requestFor, runPanel }; });

  function runPanels(panels: Panel[]) {
    return runLimited(panels, MAX_PARALLEL_QUERIES, async ({ id }) => {
      // The panel may have changed, or its dashboard closed, while it was queued.
      const panel = latest.current.activeDashboard?.panels.find((item) => item.id === id);
      if (panel) await latest.current.runPanel(panel);
    });
  }

  /** Refreshes every panel; joins a refresh of the same dashboard that is still running. */
  function runAll(): Promise<void> {
    const dashboard = latest.current.activeDashboard;
    if (!dashboard) return Promise.resolve();
    if (refreshing.current?.dashboardId === dashboard.id) return refreshing.current.done;
    const current = {
      dashboardId: dashboard.id,
      done: runPanels(dashboard.panels).finally(() => {
        if (refreshing.current === current) refreshing.current = null;
      }),
    };
    refreshing.current = current;
    return current.done;
  }

  async function loadDatabases(connectionId: string, force = false) {
    if (!connectionId || (!force && databaseCache.current[connectionId])) return;
    const host = window.dbxPlugin;
    const conn = connections.find((item) => item.id === connectionId);
    if (!conn || !host.capabilities?.dataApi || !host.queryData) return;
    if (conn.connected === false) {
      const defaultDb = conn.database;
      if (defaultDb) setDatabaseOptions((prev) => ({ ...prev, [connectionId]: [defaultDb] }));
      if (force) setNotice(`Connection "${conn.name}" is closed. Open it in DBX, then refresh databases.`);
      return;
    }

    const dialect = (conn.dialect ?? conn.dbType ?? "").toLowerCase();
    const sql = dialect.includes("postgres")
      ? "SELECT datname FROM pg_database"
      : dialect.includes("clickhouse")
        ? "SELECT name FROM system.databases"
        : dialect.includes("mysql") || dialect.includes("mariadb")
          ? "SELECT SCHEMA_NAME FROM information_schema.SCHEMATA"
          : dialect.includes("mssql") || dialect.includes("sqlserver")
            ? "SELECT name FROM sys.databases"
            : dialect.includes("sqlite")
              ? "PRAGMA database_list"
              : "";

    let names: string[] = [];
    if (sql) {
      try {
        const result = await host.queryData({ connectionId, sql, maxRows: 100 });
        // Defensive: the plugin bridge normally returns columns/rows; some
        // hosts may expose a ready-made databases array.
        const direct = (result as QueryResult).databases;
        names = Array.isArray(direct)
          ? direct.map(String).filter(Boolean)
          : result.rows.map((row) => String(row[0] ?? "")).filter(Boolean);
        names = [...new Set(names)];
      } catch {
        // Keep the default database as a fallback and explain the real cause.
        if (force) setNotice(`Could not query databases on "${conn.name}". Open it in DBX and grant data access, then retry.`);
      }
    }
    if (!names.length && conn.database) names = [conn.database];
    if (names.length) {
      databaseCache.current[connectionId] = names;
      setDatabaseOptions((prev) => ({ ...prev, [connectionId]: names }));
    }
  }

  async function refreshDatabases(connectionId: string) {
    await loadDatabases(connectionId, true);
  }

  useEffect(() => {
    if (!ready || !selectedPanel) return;
    const byName = selectedPanel.targetConnection
      ? connections.find((conn) => conn.name.toLowerCase() === selectedPanel.targetConnection!.toLowerCase())
      : undefined;
    const id = byName?.id ?? selectedPanel.connectionId;
    if (id) void loadDatabases(id);
  }, [ready, selectedPanel?.connectionId, selectedPanel?.targetConnection, connections]);

  const requestsKey = useMemo(
    () => JSON.stringify((activeDashboard?.panels ?? []).map((panel) => [panel.id, requestFor(panel)])),
    [activeDashboard, connections, defaultConnection, dashboardFilters, filterValues]
  );

  // Load everything when a dashboard opens, then only panels whose request changed.
  useEffect(() => {
    if (!ready || !activeDashboardId) {
      loadedDashboard.current = "";
      return;
    }
    const opened = loadedDashboard.current !== activeDashboardId;
    if (opened) requested.current = {};
    loadedDashboard.current = activeDashboardId;
    const timer = window.setTimeout(() => {
      const { activeDashboard: dashboard, requestFor: request } = latest.current;
      void runPanels((dashboard?.panels ?? []).filter((panel) =>
        requested.current[panel.id] !== JSON.stringify(request(panel))));
    }, opened ? 0 : CHANGE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [ready, activeDashboardId, requestsKey]);

  // Auto-refresh is scoped to the selected dashboard only.
  useEffect(() => {
    if (!ready || !activeDashboardId || refreshIntervalMs <= 0) return;
    const timer = window.setInterval(() => { if (!document.hidden) void runAll(); }, refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [ready, activeDashboardId, refreshIntervalMs]);

  return { results, errors, busy, databaseOptions, refreshDatabases, runPanel, runAll };
}
