import { expect, test } from "bun:test";
import * as echarts from "echarts";
import { CHART_TYPES, defaultConfig } from "../src/dashboard";
import { BUNDLED_MAPS, MAP_REGIONS, PROVINCES, regionCenter, regionOnMap } from "../src/lib/bundled-maps";
import { buildChartOption } from "../src/lib/chart";
import { mapName, regionValues, rowOfMark, unknownRegions, zoomRange } from "../src/lib/map-option";
import { chartClickFilter } from "../src/lib/click-filter";
import type { ChartType, PanelConfig } from "../src/types";

for (const [region, map] of Object.entries(BUNDLED_MAPS)) echarts.registerMap(mapName(region), map as never);

/** Draws a chart for real: an option can look right and still fail in ECharts. */
function draw(type: ChartType, config: PanelConfig, names: string[], rows: unknown[][]): string {
  const option = buildChartOption(config, type, { columns: names.map((name) => ({ name })), rows });
  if (!option) return "";
  const chart = echarts.init(null, undefined, { renderer: "svg", ssr: true, width: 600, height: 300 });
  try {
    chart.setOption({ ...option, animation: false } as never, true);
    return chart.renderToSVGString();
  } finally {
    chart.dispose();
  }
}

const RED = { colorRange: ["#ff0000", "#ff0000"] };
const reds = (svg: string) => (svg.match(/fill="(rgb\(255,0,0\)|#ff0000|#f00|red)"/g) ?? []).length;

test("every chart type draws with its default config, also without values", () => {
  const rows: Partial<Record<ChartType, unknown[][]>> = {
    calendar: [["2026-01-01", 5, 1], ["2026-01-02", 9, 1]],
    gantt: [["A", "2026-01-01", "2026-01-09"], ["B", "2026-01-03", "2026-02-01"]],
    sankey: [["A", "B", 5], ["B", "C", 3]],
    map: [["Jawa Barat", 5], ["Bali", 3]],
  };
  // The word cloud measures its words on a canvas, which only a browser has.
  for (const type of CHART_TYPES.filter((kind) => kind !== "wordcloud")) {
    draw(type, defaultConfig(type), ["a", "b", "c"], rows[type] ?? [["Jan", 100, 5], ["Feb", 200, null], ["Mar", 150, 8]]);
    draw(type, defaultConfig(type), ["a", "b", "c"], [[null, null, null]]);
  }
});

test("mixed charts draw on both axes and use the column names", () => {
  const rows = [["Jan", 100, 5], ["Feb", 200, null]];
  for (const [first, second] of [["primary", "secondary"], ["secondary", "primary"], ["secondary", "secondary"]] as const) {
    const svg = draw("mixed", { xColumn: 0, mixedConfig: [{ column: 1, type: "bar", axis: first }, { column: 2, type: "line", axis: second }] }, ["bulan", "omzet", "rasio"], rows);
    expect(svg).toContain("omzet");
    expect(svg).toContain("rasio");
  }
  const option = buildChartOption({ mixedConfig: [{ column: 2, type: "bar", axis: "primary", barWidth: "40" }] }, "mixed", { columns: [], rows }) as { series: Array<{ data: unknown[]; barWidth: string }> };
  expect(option.series[0].data).toEqual([5, null]);
  expect(option.series[0].barWidth).toBe("40%");
});

test("every bundled region has a name of its own to match", () => {
  for (const [region, map] of Object.entries(BUNDLED_MAPS)) {
    for (const { properties } of map.features) expect(regionOnMap(region, String(properties.name))).toBe(String(properties.name));
  }
});

test("regions are found by their usual spellings", () => {
  for (const [name, own] of [["JAWA BARAT", "Jawa Barat"], ["Prov. Banten", "Banten"], ["DIY", "DI Yogyakarta"], ["D.I. Yogyakarta", "DI Yogyakarta"], ["jakarta", "DKI Jakarta"], ["NTB", "Nusa Tenggara Barat"], ["DI. ACEH", "Aceh"]]) {
    expect(regionOnMap("indonesia", name)).toBe(own);
  }
  expect(regionOnMap("world", "United States")).toBe("United States");
  for (const [name, own] of [["USA", "United States"], ["Jepang", "Japan"], ["ID", "Indonesia"], ["Singapura", "Singapore"], ["Inggris", "United Kingdom"], ["AU", "Australia"]]) {
    expect(regionOnMap("asean", name)).toBe(own);
  }
  expect(regionOnMap("world", "Côte d’Ivoire")).toBe("Côte d'Ivoire");
  expect(regionOnMap("indonesia", "Kaltara")).toBe("Kalimantan Utara");
  expect(regionOnMap("indonesia", "32")).toBe("Jawa Barat");
  expect(regionOnMap("indonesia", "Atlantis")).toBeUndefined();
});

test("a choropleth colors its regions, adds rows up and tells what is not on the map", () => {
  const config: PanelConfig = { ...defaultConfig("map"), ...RED };
  const rows = [["JAWA BARAT", 5], ["Jabar", 2], ["Bali", "3"], ["Atlantis", 9], ["Banten", null]];
  expect(regionValues(config, rows)).toEqual({ data: [{ name: "Jawa Barat", value: 7 }, { name: "Bali", value: 3 }], unknown: ["Atlantis"] });
  expect(reds(draw("map", config, ["provinsi", "nilai"], rows))).toBeGreaterThanOrEqual(2);
});

test("maps by coordinates use the right columns and skip rows without a place", () => {
  const points = [[-6.2, 106.8, 10, "Jakarta"], [-7.25, 112.75, 5, "Surabaya"], [null, null, 99, "?"]];
  for (const mapType of ["bubble", "effect", "heatmap"] as const) {
    const option = buildChartOption({ ...defaultConfig("map"), mapType }, "map", { columns: [], rows: points }) as { series: Array<{ data: Array<{ value: number[] }> }> };
    expect(option.series[0].data.map((item) => item.value)).toEqual([[106.8, -6.2, 10], [112.75, -7.25, 5]]);
    if (mapType !== "heatmap") draw("map", { ...defaultConfig("map"), mapType }, [], points); // a heatmap needs a canvas
  }
  const flow = [[-6.2, 106.8, -7.25, 112.75, 42, "Jakarta", "Surabaya"]];
  const option = buildChartOption({ ...defaultConfig("map"), mapType: "flow" }, "map", { columns: [], rows: flow }) as { series: Array<{ data: unknown[] }> };
  expect(option.series[0].data).toEqual([{ name: "Jakarta → Surabaya", coords: [[106.8, -6.2], [112.75, -7.25]], value: 42, lineStyle: { width: 5 } }]);
  draw("map", { ...defaultConfig("map"), mapType: "flow" }, [], flow);
});

test("radar columns become the axes", () => {
  const svg = draw("radar", { radarColumns: [1, 2] }, ["cabang", "omzet", "margin"], [["A", 100, 5], ["B", 80, 9]]);
  expect(svg).toContain("omzet");
  expect(svg).toContain("margin");
});

test("the Indonesian map has the 38 provinces, each with a middle inside the country", () => {
  const names = BUNDLED_MAPS.indonesia.features.map(({ properties }) => properties.name);
  expect(new Set(names).size).toBe(38);
  for (const name of names) {
    const [lon, lat] = regionCenter("indonesia", name)!;
    expect(lon > 94 && lon < 142 && lat > -12 && lat < 7).toBe(true);
  }
});

test("every map region draws", () => {
  for (const mapRegion of Object.keys(MAP_REGIONS)) {
    const rows = mapRegion.startsWith("indonesia") ? [["Bali", 5], ["Kab. Garut", 5]] : [["Indonesia", 5], ["Japan", 2], ["France", 1], ["Egypt", 4], ["Brazil", 4], ["USA", 3], ["Iraq", 3]];
    expect(reds(draw("map", { mapRegion, ...RED }, ["a", "b"], rows))).toBeGreaterThan(0);
  }
});

test("region names place bubbles and arrows without coordinates", () => {
  const bubble: PanelConfig = { mapRegion: "indonesia", mapType: "bubble", placeBy: "region" };
  const option = buildChartOption(bubble, "map", { columns: [], rows: [["Jabar", 5], ["Atlantis", 1]] }) as { series: Array<{ data: unknown[] }> };
  expect(option.series[0].data).toEqual([{ name: "Jawa Barat", value: [...regionCenter("indonesia", "Jawa Barat")!, 5] }]);
  const flow: PanelConfig = { mapRegion: "indonesia", mapType: "flow", placeBy: "region" };
  const rows = [["Jabar", "Bali", 10], ["Jabar", "Atlantis", 3]];
  const lines = (buildChartOption(flow, "map", { columns: [], rows }) as { series: Array<{ data: Array<{ name: string }> }> }).series[0].data;
  expect(lines.map((line) => line.name)).toEqual(["Jawa Barat → Bali"]);
  expect(unknownRegions(flow, rows)).toEqual(["Atlantis"]);
  draw("map", flow, [], rows);
});

test("names on a map are those of the regions with data", () => {
  const svg = draw("map", { mapRegion: "indonesia", showLabels: true }, ["provinsi", "nilai"], [["Jabar", 5], ["Bali", 2]]);
  expect(svg).toContain("Jawa Barat");
  expect(svg).not.toContain("Aceh");
  expect(svg).not.toContain("{b}");
});

test("zoom stays within its limits", () => {
  expect(zoomRange({})).toEqual({ min: 1, max: 20, start: 1 });
  expect(zoomRange({ mapZoom: 9, maxZoom: 4 })).toEqual({ min: 1, max: 4, start: 4 });
  expect(zoomRange({ minZoom: 3, maxZoom: 2 })).toEqual({ min: 3, max: 3, start: 3 });
});

test("stepped colors spread skewed values, also with a number format", () => {
  const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 100000];
  const names = BUNDLED_MAPS.indonesia.features.map(({ properties }) => properties.name);
  const rows = values.map((value, index) => [names[index], value]);
  const config: PanelConfig = { mapRegion: "indonesia", mapScale: "steps", format: { style: "number", compact: true } };
  const { visualMap } = buildChartOption(config, "map", { columns: [], rows }) as { visualMap: { pieces: Array<{ gte: number }> } };
  expect(visualMap.pieces.map((piece) => piece.gte)).toEqual([1, 3, 5, 7, 9]);
  expect(draw("map", config, [], rows)).toContain("–");
});

test("a click on a map or a mixed chart finds its filter", () => {
  const filters = [{ key: "provinsi", column: "p.provinsi", type: "enum" as const }];
  const map: PanelConfig = { mapRegion: "indonesia" };
  expect(chartClickFilter("map", map, filters, ["provinsi", "nilai"])).toBe(filters[0]);
  expect(chartClickFilter("mixed", {}, filters, ["provinsi", "nilai"])).toBe(filters[0]);
  expect(rowOfMark(map, [["BALI", 1], ["JAWA BARAT", 2]], "Jawa Barat")).toEqual(["JAWA BARAT", 2]);
});

test("the district map has all 514, and tells a regency from a city", () => {
  expect(BUNDLED_MAPS.districts.features.length).toBe(514);
  expect(PROVINCES.reduce((total, province) => total + BUNDLED_MAPS[`districts-${province}`].features.length, 0)).toBe(514);
  for (const [name, own] of [["Bandung", "Kab. Bandung"], ["KAB. BANDUNG", "Kab. Bandung"], ["Kabupaten Bandung Barat", "Kab. Bandung Barat"], ["KOTA BANDUNG", "Kota Bandung"], ["Surabaya", "Kota Surabaya"], ["32.73", "Kota Bandung"]]) {
    expect(regionOnMap("indonesia-districts", name)).toBe(own);
  }
  expect(regionOnMap("indonesia-districts", "3273")).toBeUndefined();
});

test("one province shows its own districts only", () => {
  const config: PanelConfig = { mapRegion: "indonesia-districts", mapProvince: "Jabar", ...RED };
  const rows = [["Kota Bandung", 5], ["Garut", 2], ["Surabaya", 9]];
  expect(regionValues(config, rows).unknown).toEqual(["Surabaya"]);
  expect(reds(draw("map", config, ["kabupaten", "nilai"], rows))).toBeGreaterThanOrEqual(2);
});
