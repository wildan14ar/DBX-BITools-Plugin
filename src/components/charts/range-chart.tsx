import { useMemo, useRef } from "react";
import type { EChartsType } from "echarts/core";
import type { PanelConfig } from "../../types";
import ZoomChart from "./zoom-chart";

interface Range { start?: number; end?: number }
type Option = Record<string, unknown> & { dataZoom?: object[] };

/** A chart with a slider below it. The range someone chose survives a refresh. */
export default function RangeChart({ config, option, onSelect }: { config: PanelConfig; option: Option; onSelect?: (name: string) => void }) {
  const range = useRef<Range | null>(null);
  const startedAt = useRef(config.visiblePoints);
  const shown = useMemo(() => {
    // Another starting point begins at its own range again.
    if (startedAt.current !== config.visiblePoints) { startedAt.current = config.visiblePoints; range.current = null; }
    return range.current && option.dataZoom ? { ...option, dataZoom: option.dataZoom.map((zoom) => ({ ...zoom, ...range.current })) } : option;
  }, [option, config.visiblePoints]);

  function setUp(chart: EChartsType) {
    chart.on("datazoom", () => {
      const { start, end } = (chart.getOption() as { dataZoom: Range[] }).dataZoom[0];
      range.current = { start, end };
    });
  }
  function reset(chart: EChartsType) {
    range.current = null;
    chart.setOption(option as Parameters<EChartsType["setOption"]>[0], true);
  }
  return <ZoomChart kind="range" option={shown} buttons onSelect={onSelect} onReady={setUp} onReset={reset} />;
}
