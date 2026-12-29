// Shared with the sidecar, which serves it to agents as bitools://chart-config.
import catalog from "../../engine/src/chart-config.json";
import { withDefaults } from "../dashboard";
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
  const next: PanelConfig = withDefaults(type, Object.fromEntries(kept));
  if (type === "text") next.titlePosition = "none";
  else if (next.titlePosition === "none") next.titlePosition = "top";
  return next;
}

/** These charts have no axis, so without labels their categories are anonymous. */
const LABELLED: ChartType[] = ["pie", "funnel", "treemap", "sunburst", "wordcloud", "cohort", "network", "chord", "statetimeline", "rose"];

export function showsLabels(type: ChartType, config: PanelConfig): boolean {
  return config.showLabels ?? LABELLED.includes(type);
}

export function showsLegend(type: ChartType, config: PanelConfig, seriesCount = 1): boolean {
  return config.legend ?? (type === "combo" || seriesCount > 1);
}

export const DEFAULT_MAX_ROWS = 1000;
/** DBX returns no more than this per query. */
export const MAX_ROWS = 5000;

export function maxRowsOf(config: PanelConfig): number {
  const rows = Math.round(Number(config.maxRows));
  return rows > 0 ? Math.min(rows, MAX_ROWS) : DEFAULT_MAX_ROWS;
}

const COLOR_KEYS = ["colors", "colorScale", "colorRange", "barColor", "lineColor", "positiveColor", "negativeColor"] as const;

/** True when a chart sets its own colors, which win over its palette. */
export function hasOwnColors(type: ChartType, config: PanelConfig): boolean {
  return COLOR_KEYS.some((key) => supportsConfig(type, key) && !!config[key]?.length);
}

/** Switches a chart to a palette, dropping the colors that would hide it. */
export function withPalette(config: PanelConfig, palette: string): PanelConfig {
  const next: PanelConfig = { ...config, palette };
  for (const key of COLOR_KEYS) delete next[key];
  return next;
}
