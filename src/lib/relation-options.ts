import type { ChartColors } from "./chart-colors";
import { showsLabels, showsLegend } from "./chart-config";
import { escapeHtml } from "./cohort-option";
import { formatNumber, toNumber } from "./format";
import { naturalOrder } from "./natural-order";
import type { PanelConfig } from "../types";

const text = (value: unknown) => String(value ?? "").trim();
/** More lines than this are a ball of wool; the strongest ones stay. */
export const MAX_LINKS = 300;

export interface Link { source: string; target: string; value: number }

/** One link per pair, strongest first. Without a value column every row counts as one. */
export function linksOf(config: PanelConfig, rows: unknown[][], directed: boolean): Link[] {
  const [from, to, amount] = [config.sourceColumn ?? 0, config.targetColumn ?? 1, config.valueColumn ?? 2];
  const counts = amount < 0 || amount >= (rows[0]?.length ?? 0);
  const links = new Map<string, Link>();
  for (const row of rows) {
    let [source, target] = [text(row[from]), text(row[to])];
    const value = counts ? 1 : toNumber(row[amount]) ?? 0;
    if (!source || !target || value <= 0) continue;
    // Without a direction A–B and B–A are the same pair.
    if (!directed && target < source) [source, target] = [target, source];
    const key = JSON.stringify([source, target]);
    const known = links.get(key);
    if (known) known.value += value;
    else links.set(key, { source, target, value });
  }
  return [...links.values()].sort((a, b) => b.value - a.value);
}

const paletteOf = (config: PanelConfig, colors: ChartColors) => (config.colors?.length ? config.colors : colors.series);

/**
 * Places dots so that linked ones are near each other (Fruchterman–Reingold).
 * ECharts can do this too, but then its dots leave the panel; places that are
 * given are fitted into it. The same links always give the same picture.
 */
export function placeDots(names: string[], links: Link[]): Array<{ x: number; y: number }> {
  const count = names.length;
  const at = new Map(names.map((name, index) => [name, index]));
  const pairs = links.map(({ source, target }) => [at.get(source)!, at.get(target)!]).filter(([a, b]) => a !== b);
  // Plain arrays and no helper per pair: this loop runs millions of times.
  const [x, y, moveX, moveY] = Array.from({ length: 4 }, () => new Float64Array(count));
  for (let i = 0; i < count; i += 1) {
    const [angle, radius] = [(i / count) * 2 * Math.PI, 1 + (i % 3) * 0.1];
    x[i] = Math.cos(angle) * radius;
    y[i] = Math.sin(angle) * radius;
  }
  const near = 2 / Math.sqrt(count);
  // Every round compares all dots with each other, so many dots get fewer rounds.
  const rounds = Math.round(Math.min(250, Math.max(30, 5_000_000 / (count * count))));
  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < count; i += 1) { moveX[i] = -x[i] * near; moveY[i] = -y[i] * near; }
    for (let a = 0; a < count; a += 1) {
      for (let b = a + 1; b < count; b += 1) {
        const [dx, dy] = [x[a] - x[b], y[a] - y[b]];
        const push = (near * near) / Math.max(1e-4, dx * dx + dy * dy);
        moveX[a] += dx * push; moveY[a] += dy * push;
        moveX[b] -= dx * push; moveY[b] -= dy * push;
      }
    }
    for (const [a, b] of pairs) {
      const [dx, dy] = [x[a] - x[b], y[a] - y[b]];
      const pull = Math.sqrt(dx * dx + dy * dy) / near;
      moveX[a] -= dx * pull; moveY[a] -= dy * pull;
      moveX[b] += dx * pull; moveY[b] += dy * pull;
    }
    const step = 0.2 * (1 - round / rounds);
    for (let i = 0; i < count; i += 1) {
      const length = Math.sqrt(moveX[i] ** 2 + moveY[i] ** 2) || 1;
      const part = Math.min(length, step) / length;
      x[i] += moveX[i] * part;
      y[i] += moveY[i] * part;
    }
  }
  // Panels are wider than tall.
  return names.map((_, i) => ({ x: x[i] * 1.3, y: y[i] }));
}

/** Who is connected to whom: dots that attract each other when they are linked. */
export function networkOption(config: PanelConfig, rows: unknown[][], colors: ChartColors): Record<string, unknown> | null {
  const directed = config.directed ?? true;
  const links = linksOf(config, rows, directed).slice(0, config.limit || MAX_LINKS);
  if (!links.length) return null;
  const totals = new Map<string, { value: number; links: number }>();
  for (const { source, target, value } of links) {
    for (const name of new Set([source, target])) {
      const own = totals.get(name) ?? { value: 0, links: 0 };
      totals.set(name, { value: own.value + value, links: own.links + 1 });
    }
  }
  const groupIdx = config.colorColumn ?? -1;
  const groupOf = new Map<string, string>();
  if (groupIdx >= 0) for (const row of rows) { const name = text(row[config.sourceColumn ?? 0]); if (name && !groupOf.has(name)) groupOf.set(name, text(row[groupIdx])); }
  const groups = naturalOrder([...totals.keys()].map((name) => groupOf.get(name) ?? "").filter(Boolean));
  const tiles = paletteOf(config, colors);
  const most = Math.max(...[...totals.values()].map((item) => item.value));
  const heaviest = links[0].value;
  const circular = config.networkLayout === "circular";
  const places = circular ? [] : placeDots([...totals.keys()], links);
  const hasLegend = groups.length > 0 && showsLegend("network", config, groups.length);
  const write = (value: number) => escapeHtml(formatNumber(value, config.format ?? {}));
  const size = (value: number) => 8 + 26 * Math.sqrt(value / most);

  return {
    animationDuration: 500, animationDurationUpdate: 300, title: { show: false }, color: tiles,
    legend: { show: hasLegend, type: "scroll", top: 0, textStyle: { fontSize: 9 }, data: groups },
    tooltip: {
      trigger: "item",
      formatter: ({ dataType, data }: { dataType: string; data: { name: string; source: string; target: string; value: number; links: number } }) => dataType === "edge"
        ? `${escapeHtml(data.source)} ${directed ? "→" : "–"} ${escapeHtml(data.target)}: <b>${write(data.value)}</b>`
        : `<b>${escapeHtml(data.name)}</b><br>${write(data.value)} in ${data.links} connection${data.links === 1 ? "" : "s"}`,
    },
    series: [{
      type: "graph", layout: circular ? "circular" : "none",
      // The names stand outside a circle.
      ...(circular ? { left: "18%", right: "18%", top: "18%", bottom: "18%" } : { preserveAspect: true, left: 30, right: 70, top: hasLegend ? 44 : 24, bottom: 24 }),
      roam: (config.roam ?? true) ? "move" : false, scaleLimit: { min: 0.3, max: 10 },
      ...(circular ? { circular: { rotateLabel: true } } : {}),
      categories: groups.map((name) => ({ name })),
      data: [...totals].map(([name, own], index) => ({
        name, ...places[index], value: own.value, links: own.links, symbolSize: circular ? Math.max(6, size(own.value) * 0.6) : size(own.value),
        ...(groupOf.get(name) ? { category: groups.indexOf(groupOf.get(name)!) } : { itemStyle: { color: groups.length ? colors.muted : tiles[0] } }),
      })),
      links: links.map((link) => ({ ...link, lineStyle: { width: 1 + 4 * (link.value / heaviest) } })),
      edgeSymbol: ["none", directed ? "arrow" : "none"], edgeSymbolSize: 6,
      lineStyle: { color: colors.muted, opacity: 0.45, curveness: directed || circular ? 0.15 : 0 },
      itemStyle: { borderColor: colors.surface, borderWidth: 1 },
      label: { show: showsLabels("network", config), position: "right", fontSize: 9 },
      labelLayout: { hideOverlap: true },
      emphasis: { focus: "adjacency", label: { show: true } },
    }],
  };
}

/** How much goes back and forth between the members of one group. */
export function chordOption(config: PanelConfig, rows: unknown[][], colors: ChartColors): Record<string, unknown> | null {
  const links = linksOf(config, rows, true).slice(0, config.limit || MAX_LINKS);
  if (!links.length) return null;
  const names = [...new Set(links.flatMap(({ source, target }) => [source, target]))];
  const hasLegend = config.legend ?? false;
  const write = (value: unknown) => escapeHtml(formatNumber(value, config.format ?? {}));
  return {
    animationDuration: 500, title: { show: false }, color: paletteOf(config, colors),
    legend: { show: hasLegend, type: "scroll", top: 0, textStyle: { fontSize: 9 }, data: names },
    tooltip: {
      trigger: "item",
      formatter: ({ dataType, name, data, value }: { dataType: string; name: string; value: unknown; data: Link }) => dataType === "edge"
        ? `${escapeHtml(data.source)} → ${escapeHtml(data.target)}: <b>${write(data.value)}</b>`
        : `<b>${escapeHtml(name)}</b>: ${write(value)}`,
    },
    series: [{
      type: "chord", clockwise: true, minAngle: 2, padAngle: 2,
      center: ["50%", hasLegend ? "55%" : "50%"], radius: hasLegend ? ["62%", "68%"] : ["68%", "74%"],
      data: names.map((name) => ({ name })), links,
      label: { show: showsLabels("chord", config), fontSize: 9 },
      itemStyle: { borderColor: colors.surface, borderWidth: 1 },
      lineStyle: { color: "source", opacity: 0.35 },
      emphasis: { focus: "adjacency", lineStyle: { opacity: 0.7 } },
    }],
  };
}
