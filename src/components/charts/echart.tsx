import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart as EBar, LineChart as ELine, PieChart as EPie } from "echarts/charts";
import { GridComponent, TitleComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";

echarts.use([EBar, ELine, EPie, GridComponent, TitleComponent, TooltipComponent, CanvasRenderer]);

export default function EChart({
  option,
  refreshTick = 0,
}: {
  option: Record<string, unknown>;
  refreshTick?: number;
}) {
  const element = useRef<HTMLDivElement | null>(null);
  const chart = useRef<echarts.EChartsType | null>(null);
  const previousTick = useRef(refreshTick);

  useEffect(() => {
    if (!element.current) return;
    chart.current = echarts.init(element.current);
    const resize = () => chart.current?.resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element.current);
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chart.current) return;
    if (previousTick.current !== refreshTick) {
      // Clear so ECharts replays the enter animation with the new result.
      chart.current.clear();
      previousTick.current = refreshTick;
    }
    chart.current.setOption(option as Parameters<echarts.EChartsType["setOption"]>[0], true);
  }, [option, refreshTick]);

  return <div className="bi-echart" ref={element} />;
}
