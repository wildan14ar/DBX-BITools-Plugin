export type ChartHandle = {
  resize: () => void;
  getDataURL: (options: { type: "png"; pixelRatio: number; backgroundColor?: string }) => string;
  element: HTMLElement;
};

const charts = new Set<ChartHandle>();

export function registerChart(handle: ChartHandle): () => void {
  charts.add(handle);
  return () => { charts.delete(handle); };
}

/**
 * html-to-image reads a canvas with toDataURL(), which is unreliable for
 * ECharts' layered/offscreen canvases. Overlay each chart's own PNG snapshot
 * so the exported DOM contains a plain <img> instead.
 */
export function prepareChartsForExport(backgroundColor?: string): () => void {
  const overlays: HTMLImageElement[] = [];
  for (const chart of charts) {
    try {
      chart.resize();
      const url = chart.getDataURL({ type: "png", pixelRatio: 2, backgroundColor });
      if (!url || url === "data:,") continue;
      const image = document.createElement("img");
      image.src = url;
      image.className = "bi-export-snapshot";
      image.alt = "";
      chart.element.appendChild(image);
      overlays.push(image);
    } catch {
      // instance disposed or canvas tainted; leave the original chart in place
    }
  }
  return () => { for (const image of overlays) image.remove(); };
}
