import { dashboardFilters, filterKey, valueKeys } from "./filters";
import { filterLabel, filterText, isPlainText } from "./filter-text";
import { reachesChart } from "./sql";
import { ALL_TABS, tabOf, tabPanels } from "./tabs";
import type { Dashboard, Panel, PanelFilterDef } from "../types";

/** The required filters; the control in the filter bar decides, not a copy of it on a chart. */
function requiredFilters(panels: Panel[]): PanelFilterDef[] {
  const inBar = panels.filter((panel) => panel.chartType === "filter");
  return dashboardFilters([...inBar, ...panels.filter((panel) => panel.chartType !== "filter")]).filter((filter) => filter.required);
}

/**
 * The names of the required filters without a value that each panel waits for.
 * A filter holds back only the charts it changes, on the tabs where it can be
 * chosen: a list of users on the first tab must not wait for its own detail tab.
 */
export function waitingPanels(dashboard: Dashboard, values: Record<string, string>): Record<string, string> {
  const missing = requiredFilters(dashboard.panels).filter((filter) => valueKeys(filter).every((key) => !values[key]));
  const waiting: Record<string, string> = {};
  if (!missing.length) return waiting;
  const has = (panel: Panel, key: string) => (panel.config.filters ?? []).some((filter) => filterKey(filter) === key);
  for (const panel of dashboard.panels) {
    if (panel.chartType === "filter" || isPlainText(panel)) continue;
    const names = missing.filter((filter) => {
      const key = filterKey(filter);
      const tabs = dashboard.panels.filter((item) => item.chartType === "filter" && has(item, key)).map((item) => tabOf(dashboard, item));
      const chosenHere = !tabs.length || tabs.includes(ALL_TABS) || tabs.includes(tabOf(dashboard, panel));
      return chosenHere && (reachesChart(panel.sql, filter) || has(panel, key));
    }).map(filterLabel);
    if (names.length) waiting[panel.id] = names.join(", ");
  }
  return waiting;
}

/** The title with what the required filters are set to: "User detail: Budi". */
export function subjectTitle(dashboard: Dashboard, values: Record<string, string>, labels: Record<string, Record<string, string>> = {}, tabId = ""): string {
  // On a dashboard with tabs, only the tab with the filter is about that one record.
  const subject = requiredFilters(tabPanels(dashboard, tabId || dashboard.tabs?.[0]?.id || "")).map((filter) => filterText(filter, values, false, labels[filterKey(filter)])).filter(Boolean).join(", ");
  return subject ? `${dashboard.title}: ${subject}` : dashboard.title;
}
