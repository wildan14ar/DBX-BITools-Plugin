import { tabPanels } from "./tabs";
import type { Dashboard } from "../types";

export interface Slide {
  dashboardId: string;
  tabId: string;
  title: string;
}
export type PresentScope = "dashboard" | "folder" | "all";

/** Every tab that has something to show, in the order of the sidebar. */
export function slidesOf(dashboards: Dashboard[], current: Dashboard, scope: PresentScope): Slide[] {
  const chosen = scope === "dashboard" ? [current]
    : [...dashboards].sort((a, b) => a.order - b.order).filter((item) => scope === "all" || item.folderId === current.folderId);
  return chosen.flatMap((dashboard) => {
    const tabs = dashboard.tabs?.length ? dashboard.tabs : [{ id: "", title: "" }];
    return tabs.filter((tab) => tabPanels(dashboard, tab.id).length)
      .map((tab) => ({ dashboardId: dashboard.id, tabId: tab.id, title: [dashboard.title, tab.title].filter(Boolean).join(" · ") }));
  });
}
