import { useEffect, useMemo, useRef } from "react";
import type { EChartsType } from "echarts/core";
import { resultRows } from "../../lib/chart";
import { unknownRegions } from "../../lib/map-option";
import type { PanelConfig, QueryResult } from "../../types";
import EChart from "./echart";

interface View { zoom?: number; center?: unknown }
const viewOf = (chart: EChartsType): View => (chart.getOption() as { geo?: View[] }).geo?.[0] ?? {};

/**
 * A map with zoom buttons. The place someone zoomed to survives a refresh, and
 * the wheel keeps scrolling the dashboard unless Ctrl is held.
 */
export default function MapChart({ config, option, result, onSelect }: {
  config: PanelConfig;
  option: Record<string, unknown>;
  result?: QueryResult;
  /** Called with the name of a clicked region or point. */
  onSelect?: (name: string) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<EChartsType | null>(null);
  const view = useRef<View | null>(null);
  // Another area or starting point begins at its own view again.
  const start = JSON.stringify([config.mapRegion, config.mapProvince, config.mapZoom, config.minZoom, config.maxZoom, config.mapCenter]);
  const startedAt = useRef(start);
  const shown = useMemo(() => {
    if (startedAt.current !== start) { startedAt.current = start; view.current = null; }
    return view.current ? { ...option, geo: { ...(option.geo as object), ...view.current } } : option;
  }, [option, start]);
  const unknown = useMemo(() => unknownRegions(config, resultRows(result)), [config, result]);
  const roam = config.mapRoam ?? "both";
  const zooms = roam === "both" || roam === "zoom";

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      if (zooms && (event.ctrlKey || event.metaKey)) event.preventDefault(); // else the browser zooms the page
      else event.stopPropagation();
    };
    element.addEventListener("wheel", wheel, { capture: true, passive: false });
    return () => element.removeEventListener("wheel", wheel, { capture: true });
  }, [zooms]);

  function setUp(instance: EChartsType) {
    chart.current = instance;
    instance.on("georoam", () => {
      const { zoom, center } = viewOf(instance);
      view.current = { zoom, center };
    });
  }

  function zoomBy(zoom: number) {
    const instance = chart.current;
    instance?.dispatchAction({ type: "geoRoam", componentType: "geo", geoIndex: 0, zoom, originX: instance.getWidth() / 2, originY: instance.getHeight() / 2 });
  }

  function reset() {
    view.current = null;
    chart.current?.setOption(option as Parameters<EChartsType["setOption"]>[0], true);
  }

  return (
    <div className="bi-map" ref={box}>
      <EChart option={shown} onSelect={onSelect} onReady={setUp} />
      {zooms && (config.mapControls ?? true) && (
        <div className="bi-map-controls no-export" role="group" aria-label="Zoom the map">
          <button type="button" title="Zoom in (Ctrl + scroll)" aria-label="Zoom in" onClick={() => zoomBy(1.5)}>+</button>
          <button type="button" title="Zoom out (Ctrl + scroll)" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)}>−</button>
          <button type="button" title="Reset the view" aria-label="Reset the view" onClick={reset}>⟲</button>
        </div>
      )}
      {unknown.length > 0 && (
        <p className="bi-map-note" title={unknown.join(", ")}>
          Not on this map: {unknown.slice(0, 3).join(", ")}{unknown.length > 3 ? ` and ${unknown.length - 3} more` : ""}
        </p>
      )}
    </div>
  );
}
