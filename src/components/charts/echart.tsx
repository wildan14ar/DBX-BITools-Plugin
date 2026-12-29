import { useEffect, useLayoutEffect, useRef } from "react";
import { registerChart } from "../../lib/chart-registry";
import { chartTheme, onThemeChange } from "../../lib/chart-theme";
import * as echarts from "echarts/core";
import {
  BarChart as EBar,
  BoxplotChart,
  CandlestickChart,
  ChordChart,
  CustomChart,
  EffectScatterChart,
  FunnelChart,
  GaugeChart,
  GraphChart,
  HeatmapChart,
  LineChart as ELine,
  LinesChart,
  MapChart,
  ParallelChart,
  PieChart as EPie,
  RadarChart,
  SankeyChart,
  ScatterChart,
  SunburstChart,
  TreeChart,
  TreemapChart,
} from "echarts/charts";
import {
  CalendarComponent,
  DataZoomSliderComponent,
  GeoComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  MarkPointComponent,
  ParallelComponent,
  TitleComponent,
  TooltipComponent,
  VisualMapComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import "echarts-wordcloud";
import { BUNDLED_MAPS } from "../../lib/bundled-maps";
import { mapName } from "../../lib/map-option";

echarts.use([
  EBar, ELine, EPie, ScatterChart, GaugeChart, FunnelChart, TreemapChart, HeatmapChart,
  SunburstChart, RadarChart, BoxplotChart, CandlestickChart, SankeyChart, GraphChart, LinesChart, MapChart, CustomChart, EffectScatterChart, TreeChart, ChordChart, ParallelChart,
  GridComponent, TitleComponent, TooltipComponent, LegendComponent, VisualMapComponent, MarkLineComponent,
  MarkPointComponent, CalendarComponent, GeoComponent, DataZoomSliderComponent, ParallelComponent,
  CanvasRenderer,
]);
for (const [region, map] of Object.entries(BUNDLED_MAPS)) echarts.registerMap(mapName(region), map as unknown as Parameters<typeof echarts.registerMap>[1]);

/** Holds the canvases of a picture that is being drawn; see the font smoothing of .bi-echart in styles.css. */
let pictures: HTMLElement | null = null;
echarts.setPlatformAPI({
  createCanvas: () => {
    const canvas = document.createElement("canvas");
    pictures?.append(canvas);
    return canvas;
  },
});

/** Runs `draw` with its new canvases in the page, because a canvas outside of it knows no CSS and draws text with colored edges. */
function drawInPage(draw: () => HTMLCanvasElement): HTMLCanvasElement {
  pictures = document.createElement("div");
  pictures.className = "bi-echart-pictures";
  document.body.append(pictures);
  try {
    return draw();
  } finally {
    pictures.remove();
    pictures = null;
  }
}

export default function EChart({ option, onSelect, onReady }: {
  option: Record<string, unknown>;
  /** Called with the category of a clicked mark. */
  onSelect?: (name: string) => void;
  /** Called once with the chart itself. */
  onReady?: (chart: echarts.EChartsType) => void;
}) {
  const select = useRef(onSelect);
  useLayoutEffect(() => { select.current = onSelect; });
  const element = useRef<HTMLDivElement | null>(null);
  const chart = useRef<echarts.EChartsType | null>(null);

  useEffect(() => {
    if (!element.current) return;
    const host = element.current;
    chart.current = echarts.init(host, chartTheme(host));
    chart.current.on("click", (event) => { if (event.name) select.current?.(event.name); });
    onReady?.(chart.current);
    chart.current.on("finished", () => { delete host.dataset.animating; });
    const stopThemeWatch = onThemeChange(() => chart.current?.setTheme(chartTheme(host)));
    const resize = () => chart.current?.resize();
    const unregister = registerChart({
      resize,
      render: (pixelRatio) => {
        const instance = chart.current;
        if (!instance) return undefined;
        // ECharts leaves 3D layers out of a picture that is sharper than the screen.
        const flat = !(instance.getOption() as { series?: Array<{ type?: string }> }).series?.some((series) => series.type?.endsWith("3D"));
        return drawInPage(() => instance.renderToCanvas({ pixelRatio: flat ? pixelRatio : Math.min(pixelRatio, instance.getDevicePixelRatio()), backgroundColor: "transparent" }));
      },
      element: element.current,
    });
    const observer = new ResizeObserver(resize);
    observer.observe(element.current);
    window.addEventListener("resize", resize);
    // Scrolling moves the chart away from under its tooltip.
    const hideTip = () => chart.current?.dispatchAction({ type: "hideTip" });
    window.addEventListener("scroll", hideTip, true);
    return () => {
      unregister();
      stopThemeWatch();
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", hideTip, true);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chart.current || !element.current) return;
    const host = element.current;
    host.dataset.animating = "";
    // Ripples and moving arrows never finish, but an export need not wait for them.
    const timer = window.setTimeout(() => { delete host.dataset.animating; }, 1500);
    chart.current.setOption(option as Parameters<echarts.EChartsType["setOption"]>[0], true);
    return () => window.clearTimeout(timer);
  }, [option]);

  return <div className={`bi-echart${onSelect ? " clickable" : ""}`} ref={element} />;
}
