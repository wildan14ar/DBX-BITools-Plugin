import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import type { PanelConfig, QueryResult } from "../../types";
import { useChartColors } from "../../lib/chart-theme";
import { resultRows } from "../../lib/chart";
import { registerChart } from "../../lib/chart-registry";

interface MapChartProps {
  config: PanelConfig;
  result?: QueryResult;
}

type MapType = "choropleth" | "bubble" | "effect" | "flow" | "heatmap";

// Multiple CDN fallbacks for world map (tried in order)
const WORLD_MAP_URLS = [
  "https://cdn.jsdelivr.net/npm/echarts/map/json/world.json",
  "https://unpkg.com/echarts/map/json/world.json",
  "https://raw.githubusercontent.com/echarts-maps/echarts-countries-js/master/json/world.json",
  "https://fastly.jsdelivr.net/npm/echarts/map/json/world.json",
];

const INDONESIA_MAP_URLS = [
  "https://cdn.jsdelivr.net/npm/echarts/map/json/province/indonesia.json",
  "https://raw.githubusercontent.com/superpikar/indonesia-geojson/master/indonesia-province-simple.json",
];

export default function MapChart({ config, result }: MapChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapName, setMapName] = useState<string | null>(null);
  const [attemptedUrls, setAttemptedUrls] = useState<string[]>([]);
  const colors = useChartColors();

  const defaultUrls = config.mapRegion === "indonesia" || config.mapSourceUrl?.includes("indonesia")
    ? INDONESIA_MAP_URLS
    : WORLD_MAP_URLS;
  const urls = config.mapSourceUrl ? [config.mapSourceUrl] : defaultUrls;
  const regionColumn = config.regionColumn ?? 0;
  const valueColumn = config.yColumn ?? 1;
  const showLabels = config.showLabels ?? false;
  const colorRange = config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];

  const loadMap = async (urlList: string[]) => {
    setLoading(true);
    setError(null);
    setAttemptedUrls([]);

    for (const url of urlList) {
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const geoJson = await res.json();
        const name = `map_${Date.now()}`;
        echarts.registerMap(name, geoJson);
        setMapName(name);
        setLoading(false);
        return;
      } catch (err) {
        setAttemptedUrls((prev) => [...prev, url]);
        continue;
      }
    }
    setError(`Tidak dapat memuat peta. Coba URL GeoJSON lain di pengaturan.`);
    setLoading(false);
  };

  useEffect(() => {
    let cancelled = false;
    loadMap(urls).then(() => {
      if (cancelled) return;
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.mapSourceUrl, config.mapRegion]);

  useEffect(() => {
    if (loading || error || !chartRef.current || !mapName || !result?.rows?.length) return;

    if (!chartInstance.current) {
      chartInstance.current = echarts.init(chartRef.current);
      const unregister = registerChart({
        element: chartRef.current,
        resize: () => chartInstance.current?.resize(),
        render: (ratio) => {
          if (!chartInstance.current) return undefined;
          return chartInstance.current.renderToCanvas({
            width: chartRef.current!.clientWidth * ratio,
            height: chartRef.current!.clientHeight * ratio,
            backgroundColor: "#fff",
          }) as any;
        },
      });
      (chartRef.current as any).__unregister = unregister;
    }

    const rows = resultRows(result);
    let option: echarts.EChartsOption;

    switch (config.mapType as MapType) {
      case "bubble":
        option = buildBubbleOption(rows, mapName, config, colors);
        break;
      case "effect":
        option = buildEffectOption(rows, mapName, config, colors);
        break;
      case "flow":
        option = buildFlowOption(rows, mapName, config, colors);
        break;
      case "heatmap":
        option = buildHeatmapOption(rows, mapName, config, colors);
        break;
      default:
        option = buildChoroplethOption(rows, mapName, regionColumn, valueColumn, showLabels, colorRange, config);
    }

    chartInstance.current.setOption(option);
  }, [result, config, loading, error, mapName, colors]);

  useEffect(() => {
    return () => {
      if ((chartRef.current as any)?.__unregister) {
        (chartRef.current as any).__unregister();
      }
      chartInstance.current?.dispose();
    };
  }, []);

  useEffect(() => {
    const handleResize = () => chartInstance.current?.resize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  if (loading) {
    return <div style={{ padding: 20, textAlign: "center" }}>Memuat peta...</div>;
  }

  if (error) {
    return (
      <div style={{ padding: 20, textAlign: "center" }}>
        <p style={{ color: "#dc2626", marginBottom: 12 }}>{error}</p>
        {attemptedUrls.length > 0 && (
          <p style={{ fontSize: 11, color: "#666", marginBottom: 12 }}>
            URL yang dicoba: {attemptedUrls.length}
          </p>
        )}
        <button
          type="button"
          onClick={() => loadMap(urls)}
          style={{
            padding: "6px 16px",
            borderRadius: 6,
            border: "1px solid #d9dee8",
            background: "#fff",
            cursor: "pointer",
            fontSize: 13,
          }}
        >
          Coba lagi
        </button>
        <p style={{ fontSize: 11, color: "#888", marginTop: 12, maxWidth: 400, marginInline: "auto" }}>
          Tip: Atur <code>mapSourceUrl</code> di Chart Config ke URL GeoJSON yang bisa diakses dari jaringan Anda.
          Contoh peta Indonesia: <code>https://raw.githubusercontent.com/superpikar/indonesia-geojson/master/indonesia-province-simple.json</code>
        </p>
      </div>
    );
  }

  return <div ref={chartRef} style={{ width: "100%", height: "100%" }} />;
}

function buildChoroplethOption(
  rows: unknown[][],
  mapName: string,
  regionColumn: number,
  valueColumn: number,
  showLabels: boolean,
  colorRange: string[],
  config: PanelConfig
): echarts.EChartsOption {
  const data = rows.map((row) => ({
    name: String(row[regionColumn] || ""),
    value: Number(row[valueColumn]) || 0,
  }));

  const values = data.map((d) => d.value);
  const dataMin = config.min ?? Math.min(...values);
  const dataMax = config.max ?? Math.max(...values);

  return {
    tooltip: { trigger: "item", formatter: "{b}: {c}" },
    visualMap: {
      min: dataMin, max: dataMax, left: "left", top: "bottom",
      text: ["High", "Low"], calculable: true,
      inRange: { color: colorRange },
    },
    series: [{
      name: "Value", type: "map", map: mapName, roam: true,
      label: { show: showLabels },
      emphasis: { label: { show: true } },
      data,
    }],
  };
}

function buildBubbleOption(rows: unknown[][], mapName: string, config: PanelConfig, colors: any): echarts.EChartsOption {
  const latCol = config.latitudeColumn ?? 0;
  const lonCol = config.longitudeColumn ?? 1;
  const sizeCol = config.sizeColumn ?? 2;
  const nameCol = config.regionColumn ?? 3;

  const data = rows.map((row) => ({
    name: String(row[nameCol] || ""),
    value: [Number(row[lonCol]) || 0, Number(row[latCol]) || 0, Number(row[sizeCol]) || 0],
  }));

  const values = data.map((d) => d.value[2]);
  const dataMin = config.min ?? Math.min(...values);
  const dataMax = config.max ?? Math.max(...values);

  return {
    tooltip: { trigger: "item", formatter: (params: any) => `${params.name}<br/>${params.value[2]}` },
    geo: {
      map: mapName, roam: true,
      label: { show: config.showLabels ?? false },
      itemStyle: { areaColor: "#f3f3f3", borderColor: "#aaa" },
      emphasis: { itemStyle: { areaColor: "#eee" } },
    },
    visualMap: {
      min: dataMin, max: dataMax, calculable: true,
      inRange: { symbolSize: [10, 50], color: colorRange(config) },
    },
    series: [{ name: "Value", type: "scatter", coordinateSystem: "geo", data, encode: { value: 2 } }],
  };
}

function buildEffectOption(rows: unknown[][], mapName: string, config: PanelConfig, colors: any): echarts.EChartsOption {
  const latCol = config.latitudeColumn ?? 0;
  const lonCol = config.longitudeColumn ?? 1;
  const sizeCol = config.sizeColumn ?? 2;
  const nameCol = config.regionColumn ?? 3;

  const data = rows.map((row) => ({
    name: String(row[nameCol] || ""),
    value: [Number(row[lonCol]) || 0, Number(row[latCol]) || 0, Number(row[sizeCol]) || 0],
  }));

  const values = data.map((d) => d.value[2]);
  const dataMin = config.min ?? Math.min(...values);
  const dataMax = config.max ?? Math.max(...values);

  return {
    tooltip: { trigger: "item", formatter: (params: any) => `${params.name}<br/>${params.value[2]}` },
    geo: {
      map: mapName, roam: true,
      label: { show: config.showLabels ?? false },
      itemStyle: { areaColor: "#f3f3f3", borderColor: "#aaa" },
      emphasis: { itemStyle: { areaColor: "#eee" } },
    },
    visualMap: {
      min: dataMin, max: dataMax, calculable: true,
      inRange: { symbolSize: [10, 50], color: colorRange(config) },
    },
    series: [{
      name: "Value", type: "effectScatter", coordinateSystem: "geo", data, encode: { value: 2 },
      rippleEffect: { brushType: "stroke", scale: 4 },
      showEffectOn: "render",
    }],
  };
}

function buildFlowOption(rows: unknown[][], mapName: string, config: PanelConfig, colors: any): echarts.EChartsOption {
  const fromLatCol = config.fromLatColumn ?? 0;
  const fromLonCol = config.fromLonColumn ?? 1;
  const toLatCol = config.toLatColumn ?? 2;
  const toLonCol = config.toLonColumn ?? 3;
  const valueCol = config.yColumn ?? 4;

  const data = rows.map((row) => ({
    fromName: String(row[config.regionColumn ?? 5] || "Start"),
    toName: String(row[(config as any).toNameColumn ?? 6] || "End"),
    coords: [
      [Number(row[fromLonCol]) || 0, Number(row[fromLatCol]) || 0],
      [Number(row[toLonCol]) || 0, Number(row[toLatCol]) || 0],
    ],
    value: Number(row[valueCol]) || 0,
  }));

  const values = data.map((d) => d.value);
  const dataMin = config.min ?? Math.min(...values);
  const dataMax = config.max ?? Math.max(...values);

  return {
    tooltip: {
      trigger: "item",
      formatter: (params: any) => params.seriesType === "lines" ? `${params.data.fromName} → ${params.data.toName}<br/>${params.data.value}` : params.name,
    },
    geo: {
      map: mapName, roam: true,
      label: { show: config.showLabels ?? false },
      itemStyle: { areaColor: "#f3f3f3", borderColor: "#aaa" },
      emphasis: { itemStyle: { areaColor: "#eee" } },
    },
    visualMap: {
      min: dataMin, max: dataMax, calculable: true,
      inRange: { color: colorRange(config) },
    },
    series: [{
      name: "Flow", type: "lines", coordinateSystem: "geo",
      effect: { show: true, period: 4, trailLength: 0.4, symbol: "arrow", symbolSize: 6 },
      lineStyle: { color: "#1E90FF", width: 1, opacity: 0.6, curveness: 0.2 },
      data,
    }],
  };
}

function buildHeatmapOption(rows: unknown[][], mapName: string, config: PanelConfig, colors: any): echarts.EChartsOption {
  const latCol = config.latitudeColumn ?? 0;
  const lonCol = config.longitudeColumn ?? 1;
  const valueCol = config.yColumn ?? 2;

  const data = rows.map((row) => [
    Number(row[lonCol]) || 0,
    Number(row[latCol]) || 0,
    Number(row[valueCol]) || 0,
  ]);

  const values = data.map((d) => d[2]);
  const dataMin = config.min ?? Math.min(...values);
  const dataMax = config.max ?? Math.max(...values);

  return {
    tooltip: { trigger: "item", formatter: (params: any) => `${params.value[0]}, ${params.value[1]}<br/>Value: ${params.value[2]}` },
    geo: {
      map: mapName, roam: true,
      label: { show: config.showLabels ?? false },
      itemStyle: { areaColor: "#f3f3f3", borderColor: "#aaa" },
      emphasis: { itemStyle: { areaColor: "#eee" } },
    },
    visualMap: {
      min: dataMin, max: dataMax, calculable: true,
      orient: "horizontal", left: "center", bottom: "0%",
      inRange: { color: colorRange(config) },
    },
    series: [{
      name: "Heatmap", type: "heatmap", coordinateSystem: "geo", data,
      pointSize: config.pointSize ?? 5, blurSize: config.blurSize ?? 6,
    }],
  };
}

function colorRange(config: PanelConfig): string[] {
  return config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];
}
