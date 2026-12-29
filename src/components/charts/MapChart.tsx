import { useEffect, useMemo, useRef, useState } from "react";
import type { EChartsType } from "echarts/core";
import { resultRows } from "../../lib/chart";
import { load3d } from "../../lib/chart-3d";
import { mapTypeOf, unknownRegions } from "../../lib/map-option";
import type { PanelConfig, QueryResult } from "../../types";
import ZoomChart from "./zoom-chart";

interface View { zoom?: number; center?: unknown }
const viewOf = (chart: EChartsType): View => (chart.getOption() as { geo?: View[] }).geo?.[0] ?? {};

/** A map with zoom buttons. The place someone zoomed to survives a refresh. */
export default function MapChart({ config, option, result, onSelect, onBack }: {
  config: PanelConfig;
  option: Record<string, unknown>;
  result?: QueryResult;
  /** Called with the name of a clicked region or point. */
  onSelect?: (name: string) => void;
  /** Leaves the province that is open. */
  onBack?: () => void;
}) {
  const is3d = mapTypeOf(config) === "3d";
  const [state3d, setState3d] = useState<"loading" | "ready" | "failed">("loading");
  useEffect(() => {
    if (!is3d) return;
    let current = true;
    load3d().then(() => { if (current) setState3d("ready"); }, () => { if (current) setState3d("failed"); });
    return () => { current = false; };
  }, [is3d]);
  const view = useRef<View | null>(null);
  // Another area or starting point begins at its own view again.
  const start = JSON.stringify([config.mapRegion, config.mapProvince, config.mapZoom, config.minZoom, config.maxZoom, config.mapCenter]);
  const startedAt = useRef(start);
  const shown = useMemo(() => {
    if (startedAt.current !== start) { startedAt.current = start; view.current = null; }
    return view.current && option.geo ? { ...option, geo: { ...(option.geo as object), ...view.current } } : option;
  }, [option, start]);
  const unknown = useMemo(() => unknownRegions(config, resultRows(result)), [config, result]);
  const zooms = ["both", "zoom"].includes(config.mapRoam ?? "both");

  function setUp(chart: EChartsType) {
    chart.on("georoam", () => {
      const { zoom, center } = viewOf(chart);
      view.current = { zoom, center };
    });
  }

  function reset(chart: EChartsType) {
    view.current = null;
    chart.setOption(option as Parameters<EChartsType["setOption"]>[0], true);
  }

  if (is3d && state3d !== "ready") {
    return <p className="bi-map-message" data-animating={state3d === "loading" ? "" : undefined}>{state3d === "failed" ? "This window cannot show 3D maps. Choose another map type." : "Loading the 3D map…"}</p>;
  }
  return (
    <ZoomChart key={is3d ? "3d" : "flat"} kind={is3d ? "map3D" : "geo"} option={shown} buttons={zooms && (config.mapControls ?? true)} onSelect={onSelect} onReady={setUp} onReset={reset}>
      {onBack && (
        <div className="bi-map-path">
          <button type="button" className="no-export" onClick={onBack}>← Indonesia</button>
          <span>{config.mapProvince}</span>
        </div>
      )}
      {unknown.length > 0 && (
        <p className="bi-map-note" title={unknown.join(", ")}>
          Not on this map: {unknown.slice(0, 3).join(", ")}{unknown.length > 3 ? ` and ${unknown.length - 3} more` : ""}
        </p>
      )}
    </ZoomChart>
  );
}
