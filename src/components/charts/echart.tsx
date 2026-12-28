import { useEffect, useLayoutEffect, useRef } from "react";
import { registerChart } from "../../lib/chart-registry";
import { chartTheme, onThemeChange } from "../../lib/chart-theme";
import * as echarts from "echarts/core";
import {
  BarChart as EBar,
  BoxplotChart,
  CustomChart,
  FunnelChart,
  GaugeChart,
  GraphChart,
  HeatmapChart,
  LineChart as ELine,
  LinesChart,
  MapChart,
  PieChart as EPie,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreemapChart,
} from "echarts/charts";
import {
  CalendarComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import "echarts-wordcloud";

echarts.use([
  EBar, ELine, EPie, ScatterChart, GaugeChart, FunnelChart, TreemapChart, HeatmapChart,
  SunburstChart, RadarChart, BoxplotChart, SankeyChart, GraphChart, LinesChart, MapChart, CustomChart,
  GridComponent, TitleComponent, TooltipComponent, LegendComponent, VisualMapComponent, MarkLineComponent,
  MarkPointComponent, CalendarComponent, GeoComponent,
  CanvasRenderer,
]);

export default function EChart({ option, onSelect }: {
  option: Record<string, unknown>;
  /** Called with the category of a clicked mark. */
  onSelect?: (name: string) => void;
}) {
  const select = useRef(onSelect);
  useLayoutEffect(() => { select.current = onSelect; });
  const element = useRef<HTMLDivElement | null>(null);
  const chart = useRef<echarts.EChartsType | null>(null);

  useEffect(() => {
    if (!element.current) return;
    chart.current = echarts.init(element.current, chartTheme());
    chart.current.on("click", (event) => { if (event.name) select.current?.(event.name); });
    const host = element.current;
    chart.current.on("finished", () => { delete host.dataset.animating; });
    const stopThemeWatch = onThemeChange(() => chart.current?.setTheme(chartTheme()));
    const resize = () => chart.current?.resize();
    const unregister = registerChart({
      resize,
      render: (pixelRatio) => chart.current?.renderToCanvas({ pixelRatio, backgroundColor: "transparent" }),
      element: element.current,
    });
    const observer = new ResizeObserver(resize);
    observer.observe(element.current);
    window.addEventListener("resize", resize);
    return () => {
      unregister();
      stopThemeWatch();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chart.current || !element.current) return;
    element.current.dataset.animating = "";
    chart.current.setOption(option as Parameters<echarts.EChartsType["setOption"]>[0], true);
  }, [option]);

  return <div className={`bi-echart${onSelect ? " clickable" : ""}`} ref={element} />;
}
