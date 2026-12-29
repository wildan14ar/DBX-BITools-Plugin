import { aggregate } from "./aggregate";
import type { ChartColors } from "./chart-colors";
import { showsLabels } from "./chart-config";
import { escapeHtml } from "./cohort-option";
import { formatNumber } from "./format";
import { topItems } from "./top-items";
import type { PanelConfig } from "../types";

/** Petals of the same angle whose area shows the value. */
export function roseOption(config: PanelConfig, rows: unknown[][], colors: ChartColors): Record<string, unknown> | null {
  const [xIdx, yIdx] = [config.xColumn ?? 0, config.yColumn ?? 1];
  const groups = new Map<string, unknown[]>();
  for (const row of rows) {
    const name = String(row[xIdx] ?? "");
    groups.set(name, [...(groups.get(name) ?? []), row[yIdx]]);
  }
  const whole: unknown[][] = [...groups].map(([name, values]) => { const row: unknown[] = []; row[xIdx] = name; row[yIdx] = aggregate(values, config.yAgg ?? "sum"); return row; });
  const items = topItems(config, "rose", whole, xIdx, yIdx).rows
    .map((row) => ({ name: String(row[xIdx]), amount: Number(row[yIdx]) || 0 })).filter((item) => item.amount > 0);
  if (!items.length) return null;
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const hasLegend = config.legend ?? false;
  const write = (value: number) => formatNumber(value, config.format ?? {});
  const share = (value: number) => `${Math.round((value / total) * 1000) / 10}%`;
  return {
    animationDuration: 600, title: { show: false }, color: config.colors?.length ? config.colors : colors.series,
    legend: { show: hasLegend, type: "scroll", top: 0, textStyle: { fontSize: 9 } },
    tooltip: { trigger: "item", formatter: ({ data }: { data: (typeof items)[number] }) => `<b>${escapeHtml(data.name)}</b>: ${escapeHtml(write(data.amount))} (${share(data.amount)})` },
    series: [{
      type: "pie", roseType: "area", radius: ["0%", "74%"], center: ["50%", hasLegend ? "56%" : "50%"],
      // The radius follows the value, so its root makes the area true to the amount.
      data: items.map((item) => ({ ...item, value: Math.sqrt(item.amount) })),
      itemStyle: { borderColor: colors.surface, borderWidth: 1, borderRadius: 3, opacity: config.opacity ?? 1 },
      label: {
        show: showsLabels("rose", config), fontSize: 9,
        formatter: ({ data }: { data: (typeof items)[number] }) => (config.labelMode === "value" ? write(data.amount) : config.labelMode === "percent" ? share(data.amount) : data.name),
      },
      labelLine: { length: 6, length2: 6 },
    }],
  };
}
