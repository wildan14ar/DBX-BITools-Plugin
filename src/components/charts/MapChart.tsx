import { useEffect, useRef, useState } from "react";
import * as echarts from "echarts";
import type { PanelConfig, QueryResult } from "../../types";
import { useChartColors } from "../../lib/chart-theme";
import { resultRows } from "../../lib/chart";
import { registerChart } from "../../lib/chart-registry";
import { getBundledMap } from "../../lib/bundled-maps";

interface MapChartProps {
  config: PanelConfig;
  result?: QueryResult;
}

type MapType = "choropleth" | "bubble" | "effect" | "flow" | "heatmap";

export default function MapChart({ config, result }: MapChartProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const chartInstance = useRef<echarts.ECharts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mapName, setMapName] = useState<string | null>(null);
  const colors = useChartColors();

  const mapRegion = (config.mapRegion || "world").toLowerCase();

  useEffect(() => {
    const mapData = getBundledMap(mapRegion);
    if (!mapData) {
      setError(`Peta "${mapRegion}" tidak tersedia. Pilih "world" atau "indonesia".`);
      return;
    }
    const name = `map_${Date.now()}`;
    echarts.registerMap(name, mapData);
    setMapName(name);
  }, [mapRegion]);

  useEffect(() => {
    if (error || !chartRef.current || !mapName || !result?.rows?.length) return;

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
        option = buildBubbleOption(rows, mapName, config);
        break;
      case "effect":
        option = buildEffectOption(rows, mapName, config);
        break;
      case "flow":
        option = buildFlowOption(rows, mapName, config);
        break;
      case "heatmap":
        option = buildHeatmapOption(rows, mapName, config);
        break;
      default:
        option = buildChoroplethOption(rows, mapName, config);
    }

    chartInstance.current.setOption(option);
  }, [result, config, error, mapName, colors]);

  useEffect(() => {
    return () => {
      if ((chartRef.current as any)?.__unregister) {
        (chartRef.current as any).__unregister();
      }
      chartInstance.current?.dispose();
      chartInstance.current = null;
    };
  }, [mapName]);

  useEffect(() => {
    const handleResize = () => chartInstance.current?.resize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  if (error) {
    return (
      <div style={{ padding: 20, textAlign: "center" }}>
        <p style={{ color: "#dc2626" }}>{error}</p>
      </div>
    );
  }

  return <div ref={chartRef} style={{ width: "100%", height: "100%" }} />;
}

function buildChoroplethOption(
  rows: unknown[][],
  mapName: string,
  config: PanelConfig
): echarts.EChartsOption {
  const regionColumn = config.regionColumn ?? 0;
  const valueColumn = config.yColumn ?? 1;
  const showLabels = config.showLabels ?? false;
  const colorRange = config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];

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

function buildBubbleOption(rows: unknown[][], mapName: string, config: PanelConfig): echarts.EChartsOption {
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
  const colorRange = config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];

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
      inRange: { symbolSize: [10, 50], color: colorRange },
    },
    series: [{ name: "Value", type: "scatter", coordinateSystem: "geo", data, encode: { value: 2 } }],
  };
}

function buildEffectOption(rows: unknown[][], mapName: string, config: PanelConfig): echarts.EChartsOption {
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
  const colorRange = config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];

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
      inRange: { symbolSize: [10, 50], color: colorRange },
    },
    series: [{
      name: "Value", type: "effectScatter", coordinateSystem: "geo", data, encode: { value: 2 },
      rippleEffect: { brushType: "stroke", scale: 4 },
      showEffectOn: "render",
    }],
  };
}

function buildFlowOption(rows: unknown[][], mapName: string, config: PanelConfig): echarts.EChartsOption {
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
  const colorRange = config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];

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
      inRange: { color: colorRange },
    },
    series: [{
      name: "Flow", type: "lines", coordinateSystem: "geo",
      effect: { show: true, period: 4, trailLength: 0.4, symbol: "arrow", symbolSize: 6 },
      lineStyle: { color: "#1E90FF", width: 1, opacity: 0.6, curveness: 0.2 },
      data,
    }],
  };
}

function buildHeatmapOption(rows: unknown[][], mapName: string, config: PanelConfig): echarts.EChartsOption {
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
  const colorRange = config.colorRange || ["#313695", "#4575b4", "#74add1", "#abd9e9", "#fee090", "#fdae61", "#f46d43", "#d73027", "#a50026"];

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
      inRange: { color: colorRange },
    },
    series: [{
      name: "Heatmap", type: "heatmap", coordinateSystem: "geo", data,
      pointSize: config.pointSize ?? 5, blurSize: config.blurSize ?? 6,
    }],
  };
}
