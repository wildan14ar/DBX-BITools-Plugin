import { cellClickFilter, chartClickFilter, clickValues } from "./click-filter";
import { dashboardFilters, valueKeys } from "./filters";
import type { Dashboard, Panel } from "../types";

export interface DrillTarget {
  dashboard: Dashboard;
  tabId: string;
}

/** Where a click on this panel leads; null when it has no target or the target is gone. */
export function drillTarget(panel: Panel, current: Dashboard, dashboards: Dashboard[]): DrillTarget | null {
  const { drill } = panel.config;
  if (!drill || (!drill.dashboardId && !drill.tabId)) return null;
  const dashboard = drill.dashboardId ? dashboards.find((item) => item.id === drill.dashboardId) : current;
  if (!dashboard) return null;
  const tab = dashboard.tabs?.find((item) => item.id === drill.tabId);
  // A link inside a dashboard only means something with a tab to go to.
  if (dashboard.id === current.id && !tab) return null;
  return { dashboard, tabId: tab?.id ?? "" };
}

/**
 * The filter values the target opens with: those both dashboards share, then
 * what the clicked mark or row stands for.
 */
export function drillValues(
  panel: Panel,
  target: Dashboard,
  current: Dashboard,
  active: Record<string, string>,
  /** What the target is filtered by now. */
  stored: Record<string, string>,
  columns: string[],
  row: unknown[] | undefined,
): Record<string, string> {
  const filters = dashboardFilters(target.panels);
  const same = target.id === current.id;
  const values: Record<string, string> = {};
  if (!same) {
    for (const key of filters.flatMap(valueKeys)) if (active[key] !== undefined) values[key] = active[key];
  }
  if (!row) return values;
  const clicked = panel.chartType === "table"
    ? columns.map((column, index) => ({ filter: cellClickFilter(panel.config, filters, column), index }))
    : [{ filter: chartClickFilter(panel.chartType, panel.config, filters, columns), index: panel.config.xColumn ?? 0 }];
  for (const { filter, index } of clicked) {
    if (!filter) continue;
    // Without its own current value a click sets the filter, it never clears it.
    const others = Object.fromEntries(Object.entries({ ...stored, ...values }).filter(([key]) => !valueKeys(filter).includes(key)));
    const next = clickValues(filter, filters, row[index], others);
    if (!next) continue;
    for (const [key, value] of Object.entries(next)) {
      // Another column of the same row may already have set a dependent filter.
      if (value || !clicked.some((item) => item.filter && item.filter !== filter && valueKeys(item.filter).includes(key))) values[key] = value;
    }
  }
  return values;
}
