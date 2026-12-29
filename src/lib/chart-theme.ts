import { useEffect, useState } from "react";
import { DARK_COLORS, LIGHT_COLORS } from "./chart-colors";
import type { ChartColors } from "./chart-colors";
import { besidePointer } from "./tooltip-place";

type Rgb = [number, number, number];

/** Resolves any CSS color, including var() and oklch(), to RGB for the canvas renderer. */
function resolveColor(value: string): Rgb {
  const probe = document.createElement("span");
  probe.style.color = value;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const context = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!context) return [38, 45, 61];
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
  return [r, g, b];
}

const css = ([r, g, b]: Rgb) => `rgb(${r}, ${g}, ${b})`;

const isDark = ([r, g, b]: Rgb) => 0.299 * r + 0.587 * g + 0.114 * b < 128;

function readColors(): ChartColors {
  const card = resolveColor("var(--color-card, #ffffff)");
  return {
    ...(isDark(card) ? DARK_COLORS : LIGHT_COLORS),
    surface: css(card),
    muted: css(resolveColor("var(--color-muted-foreground, #6b7280)")),
  };
}

/** The data colors for the active DBX theme. */
export function useChartColors(): ChartColors {
  const [colors, setColors] = useState(readColors);
  useEffect(() => onThemeChange(() => {
    const next = readColors();
    // Keep the object when nothing changed, so charts are not redrawn.
    setColors((prev) => prev.surface === next.surface && prev.muted === next.muted ? prev : next);
  }), []);
  return colors;
}

const readText = () => css(resolveColor("var(--color-foreground, #262d3d)"));

/** The color of text in the active DBX theme. */
export function useTextColor(): string {
  const [color, setColor] = useState(readText);
  useEffect(() => onThemeChange(() => setColor(readText())), []);
  return color;
}

/** ECharts theme built from the DBX design tokens that are active right now, for the chart in `host`. */
export function chartTheme(host: HTMLElement): Record<string, unknown> {
  const text = css(resolveColor("var(--color-foreground, #262d3d)"));
  const muted = css(resolveColor("var(--color-muted-foreground, #6b7280)"));
  const border = css(resolveColor("var(--color-border, #e4e8ee)"));
  const card = resolveColor("var(--color-card, #ffffff)");
  const axis = {
    axisLine: { lineStyle: { color: border } },
    axisTick: { lineStyle: { color: border } },
    axisLabel: { color: muted },
    nameTextStyle: { color: muted },
    splitLine: { lineStyle: { color: border } },
  };
  return {
    darkMode: isDark(card),
    textStyle: { color: text },
    categoryAxis: { ...axis, splitLine: { show: false } },
    valueAxis: axis,
    line: { symbol: "circle", symbolSize: 6 },
    pie: { label: { color: text, textBorderWidth: 0 } },
    funnel: { label: { color: text, textBorderWidth: 0 } },
    legend: { textStyle: { color: text }, pageIconColor: text, pageIconInactiveColor: border, pageIconSize: 9, pageTextStyle: { color: muted, fontSize: 9 } },
    visualMap: { textStyle: { color: muted } },
    radar: { axisName: { color: muted }, axisLine: { lineStyle: { color: border } }, splitLine: { lineStyle: { color: border } }, splitArea: { show: false } },
    gauge: { axisLabel: { color: muted }, detail: { color: text } },
    tooltip: {
      backgroundColor: css(card), borderColor: border, textStyle: { color: text, fontSize: 12 },
      // In the body, because a panel cuts off what does not fit in it.
      appendTo: "body",
      position: (point: number[], _params: unknown, _box: unknown, _mark: unknown, size: { contentSize: number[] }) => {
        const { left, top } = host.getBoundingClientRect();
        const [x, y] = besidePointer([left + point[0], top + point[1]], size.contentSize, [window.innerWidth, window.innerHeight]);
        return [x - left, y - top];
      },
    },
  };
}

/** Calls back when DBX switches theme or changes its tokens. */
export function onThemeChange(callback: () => void): () => void {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-dbx-theme", "class", "style"],
  });
  return () => observer.disconnect();
}
