import { useEffect, useRef } from "react";
import type { ReactNode } from "react";
import type { EChartsType } from "echarts/core";
import EChart from "./echart";

export type ZoomKind = "geo" | "tree" | "treemap" | "map3D";
type Rect = { x: number; y: number; width: number; height: number };

/** The treemap has no action to zoom by a factor, only one to place its whole. */
function zoomTreemap(chart: EChartsType, factor: number) {
  const { getModel } = chart as unknown as { getModel(): { getSeriesByIndex(index: number): { id: string; layoutInfo: Rect; getData(): { tree: { root: { getLayout(): Rect } } } } } };
  const series = getModel.call(chart).getSeriesByIndex(0);
  const { x, y, width, height } = series.getData().tree.root.getLayout();
  const frame = series.layoutInfo;
  const now = width / frame.width;
  const by = Math.min(10, Math.max(1, now * factor)) / now;
  const [middleX, middleY] = [frame.width / 2, frame.height / 2];
  chart.dispatchAction({
    type: "treemapRender", seriesId: series.id,
    // Back at its own size it also returns to its own place.
    rootRect: now * by <= 1.001 ? { x: 0, y: 0, width: frame.width, height: frame.height }
      : { x: middleX + (x - middleX) * by, y: middleY + (y - middleY) * by, width: width * by, height: height * by },
  });
}

function zoom3d(chart: EChartsType, factor: number) {
  const { distance = 100, minDistance = 0, maxDistance = Infinity } = (chart.getOption() as { series: Array<{ viewControl?: { distance?: number; minDistance?: number; maxDistance?: number } }> }).series[0].viewControl ?? {};
  chart.dispatchAction({ type: "map3DChangeCamera", seriesIndex: 0, distance: Math.min(maxDistance, Math.max(minDistance, distance / factor)) });
}

function zoomBy(chart: EChartsType, kind: ZoomKind, factor: number) {
  if (kind === "treemap") return zoomTreemap(chart, factor);
  if (kind === "map3D") return zoom3d(chart, factor);
  const origin = { zoom: factor, originX: chart.getWidth() / 2, originY: chart.getHeight() / 2 };
  chart.dispatchAction(kind === "geo" ? { type: "geoRoam", componentType: "geo", geoIndex: 0, ...origin } : { type: "treeRoam", seriesIndex: 0, ...origin });
}

/** A chart that zooms with buttons only: the wheel always scrolls the dashboard. */
export default function ZoomChart({ kind, option, buttons, onSelect, onReady, onReset, children }: {
  kind: ZoomKind;
  option: Record<string, unknown>;
  buttons: boolean;
  onSelect?: (name: string) => void;
  onReady?: (chart: EChartsType) => void;
  /** Draws the chart as it was; by default from its option. */
  onReset?: (chart: EChartsType) => void;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    // The 3D map would hold back the scrolling even with its zoom turned off.
    const pass = (event: WheelEvent) => event.stopPropagation();
    element.addEventListener("wheel", pass, { capture: true });
    return () => element.removeEventListener("wheel", pass, { capture: true });
  }, []);

  function reset(instance: EChartsType) {
    if (onReset) onReset(instance);
    else instance.setOption(option as Parameters<EChartsType["setOption"]>[0], true);
  }
  const on = (act: (instance: EChartsType) => void) => () => { if (chart.current) act(chart.current); };

  return (
    <div className="bi-map" ref={box}>
      <EChart option={option} onSelect={onSelect} onReady={(instance) => { chart.current = instance; onReady?.(instance); }} />
      {buttons && (
        <div className="bi-map-controls no-export" role="group" aria-label="Zoom the chart">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={on((instance) => zoomBy(instance, kind, 1.5))}>+</button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={on((instance) => zoomBy(instance, kind, 1 / 1.5))}>−</button>
          <button type="button" title="Reset the view" aria-label="Reset the view" onClick={on(reset)}>⟲</button>
        </div>
      )}
      {children}
    </div>
  );
}
