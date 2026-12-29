import { expect, test } from "bun:test";
import * as echarts from "echarts";
import { buildChartOption } from "../src/lib/chart";
import { openingPath, partsBy, rowsUnder, splitColumns, strongestSplit } from "../src/lib/decomposition";
import { driversOf, outcomes } from "../src/lib/drivers-option";
import { parallelAxes } from "../src/lib/parallel-option";
import { linksOf, placeDots } from "../src/lib/relation-options";
import { duration, periodsOf, timeOf } from "../src/lib/state-timeline-option";
import type { ChartType, PanelConfig } from "../src/types";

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
interface Tip { tooltip: { formatter: (point: unknown) => string }; series: Array<{ data: unknown[]; links?: unknown[] }> }
const build = (type: ChartType, config: PanelConfig, names: string[], rows: unknown[][]) =>
  buildChartOption(config, type, { columns: names.map((name) => ({ name })), rows }) as unknown as Tip;

const SALES = ["region", "channel", "year", "before", "sales"];
const ROWS = [["West", "Online", 2026, 100, 40], ["West", "Store", 2026, 100, 95], ["East", "Online", 2026, 100, 105], ["East", "Store", 2026, 50, 50], [null, "Store", 2026, 5, "5"]];

test("a breakdown splits by text columns and starts where one part stands out", () => {
  const config: PanelConfig = { compareColumn: 3 };
  expect(splitColumns(config, ROWS, SALES)).toEqual([0, 1]);
  expect(splitColumns({ splitColumns: [1, 4, 9, 2] }, ROWS, SALES)).toEqual([1, 2]);
  expect(partsBy(config, ROWS, SALES, 0)).toEqual([{ name: "West", value: 135, before: 200 }, { name: "East", value: 155, before: 150 }, { name: "(empty)", value: 5, before: 5 }]);
  expect(strongestSplit(config, ROWS, SALES, [0, 1])).toBe(0);
  expect(openingPath(config, ROWS, SALES)).toEqual([{ column: 0, picked: "West" }, { column: 1, picked: "" }]);
  expect(openingPath({ splitColumns: [1, 0], treeDepth: 1 }, ROWS, SALES)).toEqual([{ column: 1, picked: "" }]);
  expect(rowsUnder(ROWS, [{ column: 0, picked: "(empty)" }])).toHaveLength(1);
  // Every level adds up to the part it splits.
  const under = partsBy(config, rowsUnder(ROWS, [{ column: 0, picked: "West" }]), SALES, 1);
  expect(under.reduce((sum, part) => sum + part.value, 0)).toBe(135);
});

/** Late with one courier and far away; the day has nothing to do with it. */
const parcels = Array.from({ length: 400 }, (_, i) => {
  const [courier, far] = [["JNE", "SiCepat", "Pos"][i % 3], i % 100 >= 50];
  return [(courier === "Pos" ? i % 7 !== 0 : i % 11 === 0) || (far && i % 5 === 0) ? "yes" : "no", courier, i % 100, ["Mon", "Tue"][Math.floor(i / 2) % 2], `P${i}`];
});
const PARCEL = ["late", "courier", "km", "day", "id"];

test("influencers name what goes together with the outcome and leave chance out", () => {
  const found = driversOf({}, parcels, PARCEL);
  expect(found[0]).toMatchObject({ factor: "courier", group: "Pos" });
  expect(found[0].difference).toBeGreaterThan(0.5);
  expect(found[0].mean - found[0].rest).toBeCloseTo(found[0].difference);
  expect(found.some((driver) => driver.factor === "day" || driver.factor === "id")).toBe(false);
  expect(driversOf({ factorColumns: [3] }, parcels, PARCEL)).toEqual([]);
  expect(draw("drivers", {}, PARCEL, parcels)).toContain("courier: Pos");
  expect(draw("drivers", { factorColumns: [3] }, PARCEL, parcels)).toContain("No clear influencers");
});

test("influencers know numbers, yes and no, and a text that is asked for", () => {
  expect(outcomes({}, [["ya"], ["Tidak"], [null]])).toEqual({ share: true, values: [1, 0, null] });
  expect(outcomes({}, [[5], ["7.5"], [""]])).toEqual({ share: false, values: [5, 7.5, null] });
  expect(outcomes({ outcomeValue: "Resigned" }, [["resigned"], ["active"]])).toEqual({ share: true, values: [1, 0] });
  expect(draw("drivers", {}, ["status", "a"], [["resigned", "x"], ["active", "y"]])).toContain("status is text");
  // Four people in a team who all left are too few, and five are no proof by themselves.
  const few = Array.from({ length: 60 }, (_, i) => [i < 5 || i % 2 ? 1 : 0, i < 5 ? "small" : "big"]);
  expect(driversOf({}, few, ["left", "team"])).toEqual([]);
  // Many numbers become ranges.
  const range = driversOf({}, Array.from({ length: 200 }, (_, i) => [i * 3, i]), ["pay", "years"]).map((driver) => driver.group);
  expect(new Set(range)).toEqual(new Set(["≤ 49", "49 – 99", "99 – 149", "> 149"]));
});

test("links are added up, and without a direction both ways are one", () => {
  const rows = [["A", "B", 2], ["B", "A", "3"], ["A", "B", 1], ["A", "", 9], ["C", "D", 0], ["C", "C", 4]];
  expect(linksOf({}, rows, true)).toEqual([{ source: "C", target: "C", value: 4 }, { source: "A", target: "B", value: 3 }, { source: "B", target: "A", value: 3 }]);
  expect(linksOf({}, rows, false)[0]).toEqual({ source: "A", target: "B", value: 6 });
  expect(linksOf({ valueColumn: -1 }, rows, false).find((link) => link.source === "A")?.value).toBe(3);
  for (const networkLayout of ["force", "circular"] as const) expect(draw("network", { networkLayout, colorColumn: 0, showLabels: true }, [], rows)).toContain(">A<");
  expect(build("network", { limit: 1 }, [], rows).series[0].links).toHaveLength(1);
  const tip = build("network", { format: { style: "currency", locale: "id-ID" } }, [], [["<b>", "B", 1500]]).tooltip.formatter;
  expect(tip({ dataType: "edge", data: { source: "<b>", target: "B", value: 1500 } }).replace("\u00a0", " ")).toBe("&#60;b&#62; → B: <b>Rp 1.500</b>");
  const chord = draw("chord", {}, [], rows);
  expect(chord).toContain(">A<");
  expect(chord).not.toContain(">D<");
});

test("a state lasts until the next one, its end, or the newest time", () => {
  const at = (hour: number) => new Date(2026, 0, 5, hour).getTime();
  const rows = [["M1", "2026-01-05 11:00", "Down"], ["M1", "2026-01-05 08:00", "Run"], ["M1", "2026-01-05 09:00", "Run"], ["M2", "2026-01-05 08:00", "Run"], ["M2", "2026-01-05 10:00", null], ["M2", "2026-01-05 12:00", "Run"]];
  expect(periodsOf({}, rows)).toEqual([
    { item: "M1", state: "Run", start: at(8), end: at(11) }, { item: "M1", state: "Down", start: at(11), end: at(12) },
    { item: "M2", state: "Run", start: at(8), end: at(10) }, { item: "M2", state: "Run", start: at(12), end: at(12) },
  ]);
  expect(periodsOf({ endColumn: 3 }, [["A", "2026-01-05 08:00", "x", "2026-01-05 09:00"], ["A", "2026-01-05 10:00", "x", "2026-01-05 11:00"]])).toHaveLength(2);
  expect(draw("statetimeline", {}, ["m", "t", "s"], rows)).toContain("M2");
  // One moment only is drawn as well.
  expect(draw("statetimeline", {}, ["m", "t", "s"], rows.slice(0, 1))).toContain("M1");
  expect([duration(30_000), duration(45 * 60_000), duration(150 * 60_000), duration(26 * 3_600_000), duration(48 * 3_600_000)]).toEqual(["30s", "45m", "2h 30m", "1d 2h", "2d"]);
});

test("dates are read the way databases write them", () => {
  const time = Date.UTC(2026, 0, 5, 1, 30);
  for (const written of ["2026-01-05 08:30:00+07", "2026-01-05T08:30:00+07:00", "2026-01-05 01:30:00.000000+00", "2026-01-05 08:30:00 +0700", "2026-01-05 01:30:00 UTC", "2026-01-05T01:30:00Z", time, time / 1000]) expect(timeOf(written)).toBe(time);
  expect(timeOf("2026-01-05")).toBe(new Date(2026, 0, 5).getTime());
  expect([timeOf("soon"), timeOf(null), timeOf(5), timeOf("2026-13-45")]).toEqual([null, null, null, null]);
});

test("parallel coordinates take the numeric columns and keep gaps", () => {
  const rows = [["A", "x", 1, "2", "low"], ["B", "y", null, 5, "high"]];
  expect(parallelAxes({ colorColumn: 1 }, rows)).toEqual([2, 3]);
  expect(draw("parallel", { colorColumn: 1, axisColumns: [2, 3, 4] }, ["n", "g", "Jam", "Skor", "Level"], rows)).toContain("Level");
  expect(build("parallel", {}, ["n", "g"], [["A", 1]])).toBeNull();
  expect((build("parallel", { colorColumn: 1 }, [], rows).series[1].data[0] as { value: unknown[] }).value).toEqual(["-", 5]);
});

test("the area of a petal follows the value, and labels keep the value", () => {
  const option = build("rose", {}, ["m", "n"], [["Jan", 4], ["Feb", 16], ["Jan", 5], ["Mar", 0]]);
  expect(option.series[0].data).toEqual([{ name: "Jan", amount: 9, value: 3 }, { name: "Feb", amount: 16, value: 4 }]);
  expect(option.tooltip.formatter({ data: option.series[0].data[0] })).toBe("<b>Jan</b>: 9 (36%)");
  const many = Array.from({ length: 20 }, (_, i) => [`Item ${String.fromCharCode(65 + i)}`, i + 1]);
  expect(build("rose", {}, [], many).series[0].data).toHaveLength(12);
  expect(draw("rose", { labelMode: "value" }, [], [["Jan", 1234.5]])).toContain("1,234.5");
});

test("linked dots are placed near each other, the same every time", () => {
  const names = ["a", "b", "c", "x", "y", "z"];
  const links = [["a", "b"], ["b", "c"], ["c", "a"], ["x", "y"], ["y", "z"], ["z", "x"]].map(([source, target]) => ({ source, target, value: 1 }));
  const dots = placeDots(names, links);
  expect(placeDots(names, links)).toEqual(dots);
  const between = (a: number, b: number) => Math.hypot(dots[a].x - dots[b].x, dots[a].y - dots[b].y);
  expect(Math.max(between(0, 1), between(1, 2), between(3, 4))).toBeLessThan(Math.min(between(0, 3), between(1, 4), between(2, 5)));
  expect((build("network", {}, [], [["A", "B", 1]]).series[0] as unknown as { preserveAspect: boolean }).preserveAspect).toBe(true); // else dots become ovals
  expect(placeDots(["a"], []).every(({ x, y }) => Number.isFinite(x + y))).toBe(true);
  const many = Array.from({ length: 600 }, (_, i) => `n${i}`);
  const start = performance.now();
  placeDots(many, many.slice(1).map((target) => ({ source: "n0", target, value: 1 })));
  expect(performance.now() - start).toBeLessThan(2000);
});
