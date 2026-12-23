// Shared with the sidecar, which serves it to agents as bitools://chart-config.
import catalog from "../../engine/src/chart-config.json";
import { defaultConfig } from "../dashboard";
import type { ChartType, PanelConfig } from "../types";

const CHART_CONFIG: Record<string, string[]> = catalog.chartConfig;
/** The same key means something else in another chart type, so it must not carry over. */
const TYPE_SPECIFIC = new Set(["min", "max", "thresholds", "colorRange"]);

export function supportsConfig(type: ChartType, key: keyof PanelConfig): boolean {
  return CHART_CONFIG[type]?.includes(key) ?? false;
}

/** Config for a panel that switches type: keeps only what the new type understands. */
export function configForType(type: ChartType, config: PanelConfig): PanelConfig {
  const kept = Object.entries(config).filter(([key]) =>
    catalog.commonConfig.includes(key) || (CHART_CONFIG[type]?.includes(key) && !TYPE_SPECIFIC.has(key)));
  const next: PanelConfig = { ...defaultConfig(type), ...Object.fromEntries(kept) };
  if (type === "text") next.titlePosition = "none";
  else if (next.titlePosition === "none") next.titlePosition = "top";
  return next;
}

export function showsLabels(type: ChartType, config: PanelConfig): boolean {
  // These charts have no axis, so without labels their categories are anonymous.
  return config.showLabels ?? (type === "pie" || type === "funnel" || type === "treemap");
}

export function showsLegend(type: ChartType, config: PanelConfig, seriesCount = 1): boolean {
  return config.legend ?? (type === "combo" || seriesCount > 1);
}
