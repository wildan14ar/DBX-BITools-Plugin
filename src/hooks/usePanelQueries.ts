import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { createQueue } from "../lib/async";
import { maxRowsOf } from "../lib/chart-config";
import { missingConnectionMessage, resolveTarget } from "../lib/connections";
import { resolveDates } from "../lib/dates";
import { needsQuery } from "../lib/filter-text";
import { panelRun, reportRun } from "../lib/panel-status";
import { applyFilters, renderSql } from "../lib/sql";
import { queryResultSchema } from "../lib/validation";
import type { BiConnection, Dashboard, DbConnection, Panel, PanelFilterDef, QueryResult } from "../types";

export const TRANSIENT_QUERY_ERROR = /error sending request|connection reset|timed? ?out|temporarily unavailable|fetch failed|ECONNRESET|ETIMEDOUT|\b50[234]\b/i;

const MAX_PARALLEL_QUERIES = 4;
const CHANGE_DEBOUNCE_MS = 400;
const RETRY_DELAYS_MS = [400, 1200];

interface PanelQueryOptions {
  ready: boolean;
  editing: boolean;
  activeDashboard: Dashboard | null;
  selectedPanel: Panel | null;
  connections: DbConnection[];
  biConnections: BiConnection[];
  dashboardFilters: PanelFilterDef[];
  filterValues: Record<string, string>;
  /** Panels that wait for a required filter, with its name. */
  waiting: Record<string, string>;
  refreshIntervalMs: number;
  setNotice: (notice: string) => void;
}

function without<T>(record: Record<string, T>, key: string): Record<string, T> {
  if (!(key in record)) return record;
  const next = { ...record };
  delete next[key];
  return next;
}

/**
 * Runs panel queries: on load, when a panel's request changes, and on the
 * refresh interval. Panels outside the screen wait until they are scrolled to.
 */
export function usePanelQueries({
  ready, editing, activeDashboard, selectedPanel, connections, biConnections,
  dashboardFilters, filterValues, waiting, refreshIntervalMs, setNotice,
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
  /** Panels on or near the screen, as reported by the canvas. */
  const onScreen = useRef(new Set<string>());
  /** Panels to load wherever they are, because an AI tool just wrote them. */
  const wanted = useRef(new Set<string>());
  /** Panels a refresh still owes new data. */
  const stale = useRef(new Set<string>());
  const inFlight = useRef<Record<string, Promise<void>>>({});
  const queue = useRef(createQueue(MAX_PARALLEL_QUERIES));
  const refreshing = useRef<{ dashboardId: string; done: Promise<void> } | null>(null);
  const activeDashboardId = activeDashboard?.id ?? "";

  function requestFor(panel: Panel) {
    if (!needsQuery(panel) || waiting[panel.id]) return null;
    // Relative periods become dates here, so a refresh after midnight moves along.
    const values = resolveDates(filterValues);
    const rendered = renderSql(panel.sql, values);
    const { connectionId, database } = resolveTarget(panel, biConnections, connections);
    const connection = connections.find((item) => item.id === connectionId);
    const dialect = (connection?.dialect ?? connection?.dbType ?? "").toLowerCase();
    return {
      connectionId,
      database: database || undefined,
      // Keep the filter panel's own result unfiltered so its dropdown options stay complete.
      sql: panel.chartType === "filter"
        ? rendered
        : applyFilters(rendered, dashboardFilters, values, panel.config.filters ?? [], dialect),
      maxRows: maxRowsOf(panel.config),
    };
  }

  function runPanel(panel: Panel): Promise<void> {
    const run = queryPanel(panel);
    inFlight.current[panel.id] = run;
    return run;
  }

  async function queryPanel(panel: Panel) {
    const run = (runs.current[panel.id] ?? 0) + 1;
    runs.current[panel.id] = run;
    const isLatest = () => runs.current[panel.id] === run;
    const request = requestFor(panel);
    requested.current[panel.id] = JSON.stringify(request);
    stale.current.delete(panel.id);
    wanted.current.delete(panel.id);
    const report = (outcome: QueryResult | string | { waitingFor: string }) => reportRun(panelRun(activeDashboardId, panel, outcome));

    setErrors((prev) => without(prev, panel.id));
    if (!request) {
      if (waiting[panel.id]) report({ waitingFor: waiting[panel.id] });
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
      const message = missingConnectionMessage(panel, connections, biConnections);
      setErrors((prev) => ({ ...prev, [panel.id]: message }));
      report(message);
      return;
    }
    setBusy((prev) => ({ ...prev, [panel.id]: true }));
    try {
      let result: QueryResult;
      for (let attempt = 0; ; attempt += 1) {
        try {
          result = await host.queryData(request);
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
        report("Unexpected query result from DBX.");
        return;
      }
      const validated = checked.data as QueryResult;
      setResults((prev) => ({ ...prev, [panel.id]: validated }));
      report(validated);
    } catch (e: unknown) {
      if (!isLatest()) return;
      const message = e instanceof Error ? e.message : String(e);
      const friendly = TRANSIENT_QUERY_ERROR.test(message)
        ? "Database is temporarily unreachable — retried twice. Refresh to try again."
        : message;
      setResults((prev) => without(prev, panel.id));
      setErrors((prev) => ({ ...prev, [panel.id]: friendly }));
      report(message);
    } finally {
      if (isLatest()) setBusy((prev) => without(prev, panel.id));
    }
  }

  // Timers and queued queries outlive a render; always use the current closures.
  const latest = useRef({ activeDashboard, selectedPanel, requestFor, runPanel });
  useLayoutEffect(() => { latest.current = { activeDashboard, selectedPanel, requestFor, runPanel }; });

  const needsRun = (panel: Panel) =>
    stale.current.has(panel.id) || requested.current[panel.id] !== JSON.stringify(latest.current.requestFor(panel));
  // The selected panel is previewed in the Inspector, even when it is scrolled away.
  const isShown = (id: string) =>
    onScreen.current.has(id) || wanted.current.has(id) || (editing && latest.current.selectedPanel?.id === id);

  /** Runs what is out of date: the panels that are shown, or all of `ids`. */
  async function runNeeded(ids?: string[]): Promise<void> {
    const panels = latest.current.activeDashboard?.panels ?? [];
    await Promise.all(panels.filter((panel) => (ids ? ids.includes(panel.id) : isShown(panel.id)) && needsRun(panel))
      .map(({ id }) => queue.current(async () => {
        // The panel may have run, changed or scrolled away, or its dashboard closed, while it was queued.
        const panel = latest.current.activeDashboard?.panels.find((item) => item.id === id);
        if (panel && needsRun(panel) && (ids || isShown(id))) await latest.current.runPanel(panel);
      })));
  }

  /** Refreshes every panel, those off screen once they are scrolled to; joins a refresh that is still running. */
  function runAll(): Promise<void> {
    const dashboard = latest.current.activeDashboard;
    if (!dashboard) return Promise.resolve();
    if (refreshing.current?.dashboardId === dashboard.id) return refreshing.current.done;
    for (const panel of dashboard.panels) stale.current.add(panel.id);
    const current = {
      dashboardId: dashboard.id,
      done: runNeeded().finally(() => {
        if (refreshing.current === current) refreshing.current = null;
      }),
    };
    refreshing.current = current;
    return current.done;
  }

  /** Loads these panels wherever they are, for example before an export. */
  async function loadPanels(ids: string[]): Promise<void> {
    await runNeeded(ids);
    await Promise.all(ids.map((id) => inFlight.current[id]));
  }

  function setPanelsOnScreen(changes: Array<{ id: string; visible: boolean }>) {
    for (const { id, visible } of changes) {
      if (visible) onScreen.current.add(id);
      else onScreen.current.delete(id);
    }
    // Before a dashboard has opened, the effect below loads its first panels.
    if (loadedDashboard.current && changes.some((change) => change.visible)) void runNeeded();
  }

  /** Loads panels that an AI tool wrote as soon as they are here, so that it can see how they turned out. */
  function expectPanels(ids: string[]) {
    for (const id of ids) wanted.current.add(id);
  }

  async function loadDatabases(connectionId: string) {
    if (!connectionId || databaseCache.current[connectionId]) return;
    const host = window.dbxPlugin;
    const conn = connections.find((item) => item.id === connectionId);
    if (!conn || !host.capabilities?.dataApi || !host.queryData) return;
    if (conn.connected === false) {
      const defaultDb = conn.database;
      if (defaultDb) setDatabaseOptions((prev) => ({ ...prev, [connectionId]: [defaultDb] }));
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
        // Keep the default database as the only suggestion.
      }
    }
    if (!names.length && conn.database) names = [conn.database];
    if (names.length) {
      databaseCache.current[connectionId] = names;
      setDatabaseOptions((prev) => ({ ...prev, [connectionId]: names }));
    }
  }

  const requestsKey = useMemo(
    () => JSON.stringify((activeDashboard?.panels ?? []).map((panel) => [panel.id, requestFor(panel)])),
    [activeDashboard, connections, biConnections, dashboardFilters, filterValues, waiting]
  );

  // Load what is shown when a dashboard opens, then only panels whose request changed.
  useEffect(() => {
    if (!ready || !activeDashboardId) {
      loadedDashboard.current = "";
      return;
    }
    const opened = loadedDashboard.current !== activeDashboardId;
    if (opened) {
      requested.current = {};
      stale.current.clear();
    }
    loadedDashboard.current = activeDashboardId;
    const timer = window.setTimeout(() => void runNeeded(), opened ? 0 : CHANGE_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [ready, activeDashboardId, requestsKey]);

  // Auto-refresh is scoped to the selected dashboard only.
  useEffect(() => {
    if (!ready || !activeDashboardId || refreshIntervalMs <= 0) return;
    const timer = window.setInterval(() => { if (!document.hidden) void runAll(); }, refreshIntervalMs);
    return () => window.clearInterval(timer);
  }, [ready, activeDashboardId, refreshIntervalMs]);

  return { results, errors, busy, databaseOptions, loadDatabases, runPanel, runAll, loadPanels, setPanelsOnScreen, expectPanels };
}
