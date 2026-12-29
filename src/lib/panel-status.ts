import type { Panel, QueryResult } from "../types";

/** How the last run of a panel went. Never holds rows, only their number. */
export interface PanelRun {
  dashboardId: string;
  panelId: string;
  /** What ran, so the sidecar can tell when the panel has changed since. */
  sql: string;
  connection: string;
  /** The text of a Mermaid diagram. */
  diagram?: string;
  at: number;
  error?: string;
  /** The required filters nobody has chosen yet; nothing ran. */
  waitingFor?: string;
  rows?: number;
  columns?: Array<{ name: string; type?: string }>;
  truncated?: boolean;
  elapsedMs?: number;
}

const SEND_AFTER_MS = 1500;
const waiting = new Map<string, PanelRun>();
let timer: ReturnType<typeof setTimeout> | undefined;

export function panelRun(dashboardId: string, panel: Panel, outcome: QueryResult | string | { waitingFor: string } | null): PanelRun {
  const run = { dashboardId, panelId: panel.id, sql: panel.sql, connection: panel.targetConnection ?? "", at: Date.now(), ...(panel.chartType === "mermaid" ? { diagram: panel.config.diagram ?? "" } : {}) };
  // Drawn without a query.
  if (!outcome) return run;
  if (typeof outcome === "string") return { ...run, error: outcome.slice(0, 1000) };
  if ("waitingFor" in outcome) return { ...run, ...outcome };
  return {
    ...run,
    rows: outcome.rows.length,
    columns: outcome.columns.slice(0, 100).map((column) => ({ name: column.name ?? "", type: column.dataType })),
    truncated: !!outcome.truncated,
    elapsedMs: outcome.elapsedMs,
  };
}

/** Tells the sidecar, a few runs at a time, so AI tools can see it. Best effort. */
export function reportRun(run: PanelRun): void {
  if (!window.dbxPlugin.invoke) return;
  waiting.set(run.panelId, run);
  timer ??= setTimeout(() => {
    timer = undefined;
    const runs = [...waiting.values()];
    waiting.clear();
    window.dbxPlugin.invoke?.("status/report", { runs }).catch(() => undefined);
  }, SEND_AFTER_MS);
}
