type ChartHandle = { resize: () => void };

const charts = new Set<ChartHandle>();

export function registerChart(handle: ChartHandle): () => void {
  charts.add(handle);
  return () => { charts.delete(handle); };
}

/** Force every ECharts instance to repaint before a full-dashboard capture. */
export function resizeAllCharts(): void {
  for (const chart of charts) {
    try {
      chart.resize();
    } catch {
      // instance was disposed between registration and export
    }
  }
}
