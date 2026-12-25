import { cellClickFilter, chartClickFilter, clickValues } from "./click-filter";
import { dashboardFilters, filterKey, valueKeys } from "./filters";
import type { Dashboard, Panel, PanelFilterDef } from "../types";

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
 * Which result column fills which filter of the target: the ones set by hand,
 * then those with the same name. Index -1 is a column the result no longer has.
 */
export function drillSources(panel: Panel, filters: PanelFilterDef[], columns: string[]): Array<{ filter: PanelFilterDef; index: number }> {
  const params = panel.config.drill?.params ?? {};
  const chosen = filters.filter((filter) => params[filterKey(filter)])
    .map((filter) => ({ filter, index: columns.findIndex((column) => column.toLowerCase() === String(params[filterKey(filter)]).toLowerCase()) }));
  const named = panel.chartType === "table"
    ? columns.map((column, index) => ({ filter: cellClickFilter(panel.config, filters, column), index }))
    : [{ filter: chartClickFilter(panel.chartType, panel.config, filters, columns), index: panel.config.xColumn ?? 0 }];
  return [...chosen, ...named.flatMap(({ filter, index }) => (filter && !params[filterKey(filter)] ? [{ filter, index }] : []))];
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
  const clicked = drillSources(panel, filters, columns);
  const empty = (filter: PanelFilterDef) => { for (const key of valueKeys(filter)) values[key] = ""; };
  for (const { filter, index } of clicked) {
    // Without its own current value a click sets the filter, it never clears it.
    const others = Object.fromEntries(Object.entries({ ...stored, ...values }).filter(([key]) => !valueKeys(filter).includes(key)));
    const next = clickValues(filter, filters, row[index], others);
    if (!next) {
      if (panel.config.drill?.params?.[filterKey(filter)]) empty(filter);
      continue;
    }
    for (const [key, value] of Object.entries(next)) {
      // Another column of the same row may already have set a dependent filter.
      if (value || !clicked.some((item) => item.filter !== filter && valueKeys(item.filter).includes(key))) values[key] = value;
    }
  }
  // Without a new value, a required filter would still show what was opened before.
  if (!same) for (const filter of filters) if (filter.required && valueKeys(filter).every((key) => values[key] === undefined)) empty(filter);
  return values;
}
