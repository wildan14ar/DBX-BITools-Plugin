import { uid } from "../dashboard";
import type { Dashboard, DashboardTab, Panel } from "../types";

/** `tabId` of a panel that shows on every tab, such as shared filters. */
export const ALL_TABS = "*";
export const MAX_TABS = 20;

/** The tab a panel is on; without a valid one it is on the first. Empty when the dashboard has no tabs. */
export function tabOf(dashboard: Dashboard, panel: Panel): string {
  const tabs = dashboard.tabs ?? [];
  if (!tabs.length) return "";
  if (panel.tabId === ALL_TABS || tabs.some((tab) => tab.id === panel.tabId)) return panel.tabId!;
  return tabs[0].id;
}

export function tabPanels(dashboard: Dashboard, tabId: string): Panel[] {
  if (!dashboard.tabs?.length) return dashboard.panels;
  return dashboard.panels.filter((panel) => {
    const own = tabOf(dashboard, panel);
    return own === ALL_TABS || own === tabId;
  });
}

const newTab = (title: string): DashboardTab => ({ id: uid("tab"), title });

/** Adds a tab. The first time, what is already there becomes the first tab. */
export function addTab(dashboard: Dashboard): { dashboard: Dashboard; tabId: string } {
  const tabs = dashboard.tabs?.length ? dashboard.tabs : [newTab("Tab 1")];
  const added = newTab(`Tab ${tabs.length + 1}`);
  return { dashboard: { ...dashboard, tabs: [...tabs, added] }, tabId: added.id };
}

export function renameTab(dashboard: Dashboard, id: string, title: string): Dashboard {
  return { ...dashboard, tabs: dashboard.tabs?.map((tab) => (tab.id === id ? { ...tab, title } : tab)) };
}

export function moveTab(dashboard: Dashboard, id: string, step: -1 | 1): Dashboard {
  const tabs = [...(dashboard.tabs ?? [])];
  const from = tabs.findIndex((tab) => tab.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= tabs.length) return dashboard;
  // Panels without a tab belong to the first one; pin them before another tab takes that place.
  const panels = dashboard.panels.map((panel) => ({ ...panel, tabId: tabOf(dashboard, panel) }));
  [tabs[from], tabs[to]] = [tabs[to], tabs[from]];
  return { ...dashboard, tabs, panels };
}

/** Removes a tab and moves its panels below those of the neighbouring tab. With one tab left there is nothing to switch. */
export function removeTab(dashboard: Dashboard, id: string): { dashboard: Dashboard; tabId: string } {
  const tabs = dashboard.tabs ?? [];
  const index = tabs.findIndex((tab) => tab.id === id);
  const target = tabs[index - 1] ?? tabs[index + 1];
  if (index < 0 || !target) return { dashboard, tabId: tabs[0]?.id ?? "" };
  const bottom = Math.max(0, ...tabPanels(dashboard, target.id).map((panel) => panel.y + panel.h));
  const left = tabs.filter((tab) => tab.id !== id);
  const panels = dashboard.panels.map((panel) => {
    const own = tabOf(dashboard, panel);
    const moved = own === id ? { ...panel, tabId: target.id, y: panel.y + bottom } : { ...panel, tabId: own };
    return left.length > 1 ? moved : { ...moved, tabId: undefined };
  });
  return { dashboard: { ...dashboard, tabs: left.length > 1 ? left : undefined, panels }, tabId: left.length > 1 ? target.id : "" };
}
