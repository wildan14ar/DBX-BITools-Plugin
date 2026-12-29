import { aggregate } from "./aggregate";
import { areaOf, MAP_REGIONS, mapRegionOf, provinceOf, regionCenter, regionOnMap } from "./bundled-maps";
import type { ChartColors } from "./chart-colors";
import type { PanelConfig } from "../types";

/** Name under which the chart registers a bundled map. */
export const mapName = (map: string) => `bitools-${map}`;

const STEPS = 5;
const text = (value: unknown) => String(value ?? "").trim();
/** A number, or null for what is missing; an absent coordinate is not 0. */
function numeric(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export const mapTypeOf = (config: PanelConfig) => config.mapType ?? "choropleth";

/** True when the data names regions instead of giving coordinates. */
export const placedByRegion = (config: PanelConfig) => ["choropleth", "3d"].includes(mapTypeOf(config)) || config.placeBy === "region";

/** True when the map starts at the provinces, and a click on one opens its regencies and cities. */
export const drillsDown = (config: PanelConfig) =>
  !!config.mapDrill && mapRegionOf(config.mapRegion) === "indonesia-districts" && placedByRegion(config) && !["flow", "heatmap"].includes(mapTypeOf(config));

/** The config of a map that drills down, with this province open or, without one, all of them. */
export const openProvince = (config: PanelConfig, province: string): PanelConfig =>
  ({ ...config, mapProvince: province || undefined, ...(province ? { mapZoom: undefined, mapCenter: undefined } : {}) });

const frameOf = (config: PanelConfig) => (drillsDown(config) && !config.mapProvince ? MAP_REGIONS.indonesia : areaOf(config));

/** The region of the map that a name in the data belongs to. */
function regionOf(config: PanelConfig, name: string): string | undefined {
  if (!drillsDown(config)) return regionOnMap(areaOf(config).map, name);
  const district = regionOnMap("districts", name);
  if (!district) return undefined;
  return config.mapProvince ? regionOnMap(areaOf(config).map, district) : provinceOf(district);
}

/** A name that no part of the map has; one in another province than the open one is fine. */
const isUnknown = (config: PanelConfig, name: string) => (drillsDown(config) ? !regionOnMap("districts", name) : !regionOf(config, name));

/** The columns a map reads; the defaults follow the usual order for its type. */
export function mapColumns(config: PanelConfig) {
  const type = mapTypeOf(config);
  const byRegion = placedByRegion(config);
  if (type === "flow") return byRegion
    ? { name: config.regionColumn ?? 0, toName: config.toNameColumn ?? 1, value: config.yColumn ?? 2 }
    : { name: config.regionColumn ?? 5, toName: config.toNameColumn ?? 6, value: config.yColumn ?? 4 };
  const own = type === "bubble" || type === "effect" ? config.sizeColumn : config.yColumn;
  return { name: config.regionColumn ?? (byRegion ? 0 : 3), toName: -1, value: own ?? (byRegion ? 1 : 2) };
}

/** How far a map can be zoomed, where 1 shows all of it. */
export function zoomRange(config: PanelConfig) {
  const min = Math.max(0.1, config.minZoom ?? 1);
  const max = Math.max(min, config.maxZoom ?? 20);
  return { min, max, start: Math.min(max, Math.max(min, config.mapZoom ?? 1)) };
}

/** Values per region of the map, and the names in the data that it does not have. */
export function regionValues(config: PanelConfig, rows: unknown[][]) {
  const columns = mapColumns(config);
  const values = new Map<string, number[]>();
  const unknown = new Set<string>();
  for (const row of rows) {
    const name = text(row[columns.name]);
    const value = numeric(row[columns.value]);
    if (!name || value === null) continue;
    const own = regionOf(config, name);
    if (own) values.set(own, [...(values.get(own) ?? []), value]);
    else if (isUnknown(config, name)) unknown.add(name);
  }
  return { data: [...values].map(([name, items]) => ({ name, value: aggregate(items, config.yAgg ?? "sum") })), unknown: [...unknown] };
}

/** The names in the data that the map cannot place. */
export function unknownRegions(config: PanelConfig, rows: unknown[][]): string[] {
  if (!placedByRegion(config)) return [];
  if (mapTypeOf(config) !== "flow") return regionValues(config, rows).unknown;
  const { name, toName } = mapColumns(config);
  const names = new Set(rows.flatMap((row) => [text(row[name]), text(row[toName])]).filter(Boolean));
  return [...names].filter((item) => !regionOnMap(areaOf(config).map, item));
}

/** The row behind a clicked mark, which carries the name of the map rather than that of the data. */
export function rowOfMark(config: PanelConfig, rows: unknown[][], mark: string): unknown[] | undefined {
  const { name } = mapColumns(config);
  const byRegion = placedByRegion(config);
  return rows.find((row) => (byRegion ? regionOf(config, text(row[name])) : text(row[name])) === mark);
}

function points(config: PanelConfig, rows: unknown[][]) {
  if (placedByRegion(config)) {
    return regionValues(config, rows).data.map(({ name, value }) => ({ name, value: [...regionCenter(frameOf(config).map, name)!, value] }));
  }
  const columns = mapColumns(config);
  return rows.flatMap((row) => {
    const lat = numeric(row[config.latitudeColumn ?? 0]);
    const lon = numeric(row[config.longitudeColumn ?? 1]);
    if (lat === null || lon === null) return [];
    return [{ name: text(row[columns.name]), value: [lon, lat, numeric(row[columns.value]) ?? 0] }];
  });
}

function arrows(config: PanelConfig, rows: unknown[][]) {
  const columns = mapColumns(config);
  const byRegion = placedByRegion(config);
  const place = (row: unknown[], nameColumn: number, latColumn: number, lonColumn: number) => {
    const name = text(row[nameColumn]);
    if (byRegion) {
      const own = regionOnMap(areaOf(config).map, name);
      return own && { name: own, at: regionCenter(areaOf(config).map, own)! };
    }
    const lat = numeric(row[latColumn]);
    const lon = numeric(row[lonColumn]);
    return lat !== null && lon !== null && { name, at: [lon, lat] as [number, number] };
  };
  const all = rows.flatMap((row) => {
    const from = place(row, columns.name, config.fromLatColumn ?? 0, config.fromLonColumn ?? 1);
    const to = place(row, columns.toName, config.toLatColumn ?? 2, config.toLonColumn ?? 3);
    return from && to ? [{ from, to, value: numeric(row[columns.value]) ?? 0 }] : [];
  });
  const most = Math.max(...all.map((item) => Math.abs(item.value)), 0) || 1;
  return {
    lines: all.map(({ from, to, value }) => ({
      name: `${from.name || "Start"} → ${to.name || "End"}`, coords: [from.at, to.at], value,
      lineStyle: { width: 1 + (4 * Math.abs(value)) / most },
    })),
    ends: [...new Map(all.flatMap(({ from, to }) => [from, to]).map((end) => [end.at.join(), { name: end.name, value: end.at }])).values()],
  };
}

/** Classes that hold about as many values each, so that one very large value does not leave the rest in one color. */
function steps(values: number[]) {
  const sorted = [...new Set(values)].sort((a, b) => a - b);
  const count = Math.min(STEPS, sorted.length);
  const starts = Array.from({ length: count }, (_, index) => sorted[Math.floor((index * sorted.length) / count)]);
  return starts.map((start, index) => (index === count - 1 ? { gte: start, lte: sorted.at(-1)! } : { gte: start, lt: starts[index + 1] }));
}

export function mapOption(config: PanelConfig, rows: unknown[][], columns: string[], colors: ChartColors): Record<string, unknown> {
  const frame = frameOf(config);
  const type = mapTypeOf(config);
  const ramp = config.colorRange?.length ? config.colorRange : colors.ramp;
  const zoom = zoomRange(config);
  const showLabels = config.showLabels ?? false;
  // The outline keeps a name readable on a dark region.
  const label = { fontSize: 9, color: colors.muted, textBorderColor: colors.surface, textBorderWidth: 2 };
  const pointLabel = { label: { ...label, show: showLabels, formatter: "{b}", position: "top" }, labelLayout: { hideOverlap: true } };
  const name = columns[mapColumns(config).value] ?? "Value";
  // Every map sits on one geo component, which holds the zoom.
  // Regions without data keep the color of the panel, so that they do not read as a low value.
  const geo = {
    map: mapName(frame.map),
    ...(frame.bounds ? { boundingCoords: frame.bounds } : {}),
    aspectScale: frame.aspect ?? 0.75,
    left: 8, right: 8, top: 8, bottom: 8, preserveAspect: true,
    // Zooming is for the buttons, which work whatever this says.
    roam: ["both", "move"].includes(config.mapRoam ?? "both") ? "move" : false,
    roamTrigger: "global",
    zoom: zoom.start,
    ...(config.mapCenter?.length === 2 ? { center: config.mapCenter } : {}),
    scaleLimit: { min: zoom.min, max: zoom.max },
    label: { ...label, show: false },
    itemStyle: { areaColor: colors.surface, borderColor: colors.muted, borderWidth: 0.5 },
    emphasis: { label: { ...label, show: type === "choropleth" }, itemStyle: { areaColor: type === "choropleth" ? colors.series[0] : colors.surface } },
  };
  const scale = (values: number[], inRange: object) => {
    const base = { show: config.legend ?? true, seriesIndex: 0, left: 4, bottom: 4, itemWidth: 10, textStyle: { fontSize: 9 }, inRange };
    if (config.mapScale === "steps" && values.length) return { ...base, type: "piecewise", pieces: steps(values), itemHeight: 10, itemGap: 4 };
    const min = config.min ?? (values.length ? Math.min(...values) : 0);
    const max = config.max ?? (values.length ? Math.max(...values) : 1);
    return {
      ...base, type: "continuous", calculable: true, itemHeight: 80,
      // A scale from a number to itself has no colors.
      min: min === max ? Math.min(0, min) : min, max: min === max && max <= 0 ? 1 : max,
    };
  };
  const option = (values: number[], inRange: object, series: object[], regions: object[] = []) =>
    ({ animationDuration: 700, tooltip: { trigger: "item" }, geo: { ...geo, regions }, visualMap: scale(values, inRange), series });

  if (type === "choropleth") {
    const { data } = regionValues(config, rows);
    return option(data.map((item) => item.value), { color: ramp }, [{ type: "map", name, map: geo.map, geoIndex: 0, data }],
      // Only regions with data get a name, or a world map would be full of them.
      showLabels ? data.map((item) => ({ name: item.name, label: { ...label, show: true } })) : []);
  }
  if (type === "3d") {
    const { data } = regionValues(config, rows);
    const values = data.map((item) => item.value);
    const most = Math.max(...values.map(Math.abs), 0) || 1;
    return {
      tooltip: { trigger: "item" }, visualMap: scale(values, { color: ramp }),
      series: [{
        // The height starts at zero, so that twice the value is twice as high.
        type: "map3D", name, map: geo.map, data: data.map((item) => ({ ...item, height: (8 * Math.max(0, item.value)) / most })), regionHeight: 0.3,
        boxWidth: 100, top: 0, bottom: 0, left: 0, right: 0,
        itemStyle: { color: colors.surface, borderColor: colors.muted, borderWidth: 0.5 },
        label: { show: showLabels, textStyle: { fontSize: 9, color: colors.muted } },
        emphasis: { label: { show: true, textStyle: { fontSize: 10, color: colors.muted } }, itemStyle: { color: colors.series[0] } },
        shading: "lambert", light: { main: { intensity: 0.8, alpha: 45, beta: 30 }, ambient: { intensity: 0.45 } },
        viewControl: {
          distance: 68, alpha: 55, minDistance: 25, maxDistance: 250, animationDurationUpdate: 0,
          rotateSensitivity: ["both", "move"].includes(config.mapRoam ?? "both") ? 1 : 0,
          panSensitivity: ["both", "move"].includes(config.mapRoam ?? "both") ? 1 : 0,
          zoomSensitivity: 0,
        },
      }],
    };
  }
  if (type === "flow") {
    const { lines, ends } = arrows(config, rows);
    return option(lines.map((item) => item.value), { color: ramp }, [{
      type: "lines", name, coordinateSystem: "geo", data: lines, zlevel: 1,
      effect: { show: true, period: 4, trailLength: 0.4, symbol: "arrow", symbolSize: 6 },
      lineStyle: { opacity: 0.7, curveness: 0.2 },
    }, {
      type: "scatter", coordinateSystem: "geo", data: ends, symbolSize: 6, itemStyle: { color: colors.series[0] },
      ...pointLabel, tooltip: { formatter: "{b}" },
    }]);
  }
  const data = points(config, rows);
  const values = data.map((item) => item.value[2]);
  const encode = { lng: 0, lat: 1, value: 2, tooltip: 2 };
  if (type === "heatmap") {
    return option(values, { color: ramp }, [{ type: "heatmap", name, coordinateSystem: "geo", data, encode, pointSize: config.pointSize ?? 5, blurSize: config.blurSize ?? 6 }]);
  }
  const [smallest, largest] = config.symbolSizeRange ?? [8, 34];
  return option(values, { symbolSize: [smallest, largest], color: ramp }, [{
    type: type === "effect" ? "effectScatter" : "scatter", name, coordinateSystem: "geo", data, encode,
    // On a layer of its own, or every ripple would draw the whole map again.
    ...(type === "effect" ? { zlevel: 1 } : {}),
    ...pointLabel,
    ...(type === "effect" ? { rippleEffect: { brushType: "stroke", scale: 3 }, showEffectOn: "render" } : {}),
  }]);
}
