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

/** ECharts theme built from the DBX design tokens that are active right now. */
export function chartTheme(): Record<string, unknown> {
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
    darkMode: 0.299 * card[0] + 0.587 * card[1] + 0.114 * card[2] < 128,
    textStyle: { color: text },
    categoryAxis: { ...axis, splitLine: { show: false } },
    valueAxis: axis,
    legend: { textStyle: { color: text } },
    visualMap: { textStyle: { color: muted } },
    gauge: { axisLabel: { color: muted }, detail: { color: text } },
    tooltip: { backgroundColor: css(card), borderColor: border, textStyle: { color: text } },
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
