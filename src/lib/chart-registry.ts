export type ChartHandle = {
  resize: () => void;
  /** Draws the chart, without a background, on a new canvas. */
  render: (pixelRatio: number) => HTMLCanvasElement | undefined | Promise<HTMLCanvasElement | undefined>;
  /** The element already holds a sharp picture that an HTML file can take as it is. */
  vector?: boolean;
  element: HTMLElement;
};

const charts = new Set<ChartHandle>();

export function registerChart(handle: ChartHandle): () => void {
  charts.add(handle);
  return () => { charts.delete(handle); };
}

export function chartsIn(node: HTMLElement): ChartHandle[] {
  return [...charts].filter((chart) => node.contains(chart.element));
}
