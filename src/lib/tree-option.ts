import type { ChartColors } from "./chart-colors";
import { escapeHtml } from "./cohort-option";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "").trim();
/** Braces and bars are markup in a label. */
const plain = (value: string) => value.replace(/[{}|]/g, " ");

export interface TreeNode {
  name: string;
  detail: string;
  children: TreeNode[];
  /** Everyone below, at any depth. */
  below: number;
}

/**
 * The rows as trees. A row whose parent is empty, itself or not in the result is
 * at the top, and a loop is cut at its first row, so that no row gets lost.
 */
export function treeOf(config: PanelConfig, rows: unknown[][]): TreeNode[] {
  const at = (row: unknown[], column: number) => (column >= 0 ? text(row[column]) : "");
  const [id, parent, name, detail] = [config.nodeColumn ?? 0, config.parentColumn ?? 1, config.nameColumn ?? 2, config.detailColumn ?? 3];
  const byId = new Map<string, unknown[]>();
  for (const row of rows) if (at(row, id) && !byId.has(at(row, id))) byId.set(at(row, id), row);
  const under = new Map<string, string[]>();
  const tops: string[] = [];
  for (const [key, row] of byId) {
    const boss = at(row, parent);
    if (!boss || boss === key || !byId.has(boss)) tops.push(key);
    else under.set(boss, [...(under.get(boss) ?? []), key]);
  }
  const seen = new Set<string>();
  const grow = (key: string): TreeNode => {
    seen.add(key);
    const row = byId.get(key)!;
    const children = (under.get(key) ?? []).filter((child) => !seen.has(child)).map(grow);
    return { name: at(row, name) || key, detail: at(row, detail), children, below: children.reduce((sum, child) => sum + 1 + child.below, 0) };
  };
  const trees = tops.map(grow);
  for (const key of byId.keys()) if (!seen.has(key)) trees.push(grow(key));
  return trees;
}

/** Levels to open at the start: two, or fewer when their rows would not fit below each other. */
export function openLevels(trees: TreeNode[]): number {
  const below = (nodes: TreeNode[]) => nodes.flatMap((node) => node.children);
  return below(below(trees)).length > 30 ? 1 : 2;
}

export function treeOption(config: PanelConfig, rows: unknown[][], colors: ChartColors): Record<string, unknown> | null {
  const trees = treeOf(config, rows);
  if (!trees.length) return null;
  // Several tops hang on a node without a name, because a chart has one root.
  const single = trees.length === 1;
  const root = single ? trees[0] : { name: "", detail: "", children: trees, below: 0, symbolSize: 1 };
  const side = (position: string, align: string, verticalAlign = "middle") => ({ position, align, verticalAlign, distance: 6 });
  const vertical = config.treeLayout === "vertical";
  const twoLines = ({ data }: { data: TreeNode }) => (data.detail ? `${plain(data.name)}\n{detail|${plain(data.detail)}}` : plain(data.name));
  // Side by side there is room for one line per row only.
  const oneLine = ({ data }: { data: TreeNode }) => (data.detail ? `${plain(data.name)}  {detail|${plain(data.detail)}}` : plain(data.name));
  return {
    tooltip: {
      trigger: "item",
      formatter: ({ data }: { data: TreeNode }) => data.name
        ? [`<b>${escapeHtml(data.name)}</b>`, escapeHtml(data.detail), data.below ? `${data.children.length} directly below, ${data.below} in total` : ""].filter(Boolean).join("<br>")
        : "",
    },
    series: [{
      type: "tree", data: [root],
      orient: vertical ? "TB" : "LR",
      ...(vertical ? { top: 40, bottom: 44, left: 50, right: 50 } : { top: 8, bottom: 8, left: single ? 110 : 12, right: 180 }),
      roam: (config.roam ?? true) ? "move" : false, scaleLimit: { min: 0.3, max: 10 },
      labelLayout: { hideOverlap: true },
      initialTreeDepth: (config.treeDepth ?? openLevels(trees)) + (single ? 0 : 1),
      expandAndCollapse: true,
      symbol: "emptyCircle", symbolSize: 8,
      // A filled dot has more below it.
      itemStyle: { color: colors.series[0], borderColor: colors.series[0], borderWidth: 1.5 },
      lineStyle: { color: colors.muted, width: 1, opacity: 0.5 },
      label: {
        fontSize: 10, ...(vertical ? side("top", "center", "bottom") : side("left", "right")),
        formatter: twoLines,
        rich: { detail: { fontSize: 9, color: colors.muted, lineHeight: 12 } },
      },
      leaves: { label: vertical ? side("bottom", "center", "top") : { ...side("right", "left"), formatter: oneLine } },
      emphasis: { focus: "ancestor" },
      animationDuration: 400, animationDurationUpdate: 400,
    }],
  };
}
