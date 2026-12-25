import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import TextChart from "../src/components/charts/text-chart";
import { configForType } from "../src/lib/chart-config";
import { formatText, parseInline, parseText, splitSection } from "../src/lib/rich-text";
import { normalizeState } from "../src/dashboard";
import type { FormatKind } from "../src/lib/rich-text";
import type { PanelConfig } from "../src/types";

const html = (config: PanelConfig) => renderToStaticMarkup(createElement(TextChart, { config }));

test("inline marks, and text that only looks like them", () => {
  expect(parseInline("a **b c** *d* [e](https://x.id/a?b=1)")).toEqual([
    { type: "text", text: "a " }, { type: "bold", text: "b c" }, { type: "text", text: " " }, { type: "italic", text: "d" },
    { type: "text", text: " " }, { type: "link", text: "e", url: "https://x.id/a?b=1" },
  ]);
  for (const plain of ["***a", "3 * 4 * 5", "2*3*4", "SELECT * FROM a, b.*", "order_date_id", "** a **", "[a](javascript:alert(1))", "[a](file:///etc)", "a**", "***"]) {
    expect(parseInline(plain)).toEqual([{ type: "text", text: plain }]);
  }
});

test("blocks", () => {
  const blocks = parseText("# T\nline 1\nline 2\n\n- a\n- b\n3. c\n4) d\n\n#tag\n-5 percent\r\n2026 was good");
  expect(blocks.map((block) => block.type)).toEqual(["heading", "paragraph", "list", "list", "paragraph"]);
  expect(blocks[1]).toMatchObject({ lines: [[{ text: "line 1" }], [{ text: "line 2" }]] });
  expect(blocks[2]).toMatchObject({ ordered: false, items: [[{ text: "a" }], [{ text: "b" }]] });
  expect(blocks[3]).toMatchObject({ ordered: true, start: 3 });
  expect(blocks[4]).toMatchObject({ lines: [[{ text: "#tag" }], [{ text: "-5 percent" }], [{ text: "2026 was good" }]] });
  expect(parseText("")).toEqual([]);
  expect(splitSection("## Sales\nPer month\nin IDR")).toEqual({ title: "Sales", body: "Per month\nin IDR" });
});

test("long text without closing marks is read quickly", () => {
  const started = performance.now();
  for (const piece of ["*a", "**a", "[a](", "*a "]) parseInline(piece.repeat(5000));
  expect(performance.now() - started).toBeLessThan(1500);
});

test("toolbar buttons mark the selection and undo it", () => {
  const press = (text: string, start: number, end: number, kind: FormatKind) => formatText(text, start, end, kind);
  for (const [kind, marked] of [["bold", "a **bc** d"], ["italic", "a *bc* d"]] as const) {
    const on = press("a bc d", 2, 4, kind);
    expect(on.text).toBe(marked);
    expect(on.text.slice(on.start, on.end)).toBe("bc");
    expect(press(on.text, on.start, on.end, kind)).toEqual({ text: "a bc d", start: 2, end: 4 });
  }
  expect(press("a bc d", 1, 5, "bold").text).toBe("a **bc** d");
  expect(press("**bc**", 2, 4, "italic").text).toBe("***bc***");
  expect(press("***bc***", 3, 5, "italic").text).toBe("**bc**");
  expect(press("", 0, 0, "bold")).toEqual({ text: "**text**", start: 2, end: 6 });
  const list = press("a\nb\n\nc", 0, 6, "list");
  expect(list.text).toBe("- a\n- b\n\n- c");
  expect(press(list.text, list.start, list.end, "list").text).toBe("a\nb\n\nc");
  expect(press("a\nb", 3, 3, "heading").text).toBe("a\n## b");
  expect(press("# b", 1, 1, "heading").text).toBe("b");
  const link = press("see docs", 4, 8, "link");
  expect(link.text).toBe("see [docs](https://)");
  expect(link.text.slice(link.start, link.end)).toBe("https://");
  expect(press("https://a.id", 0, 12, "link").text).toBe("[link](https://a.id)");
});

test("older text panels look the same, new ones are formatted and safe", () => {
  expect(html({ content: "**a**\n- b", level: "h2" })).toContain("**a**\n- b</h2>");
  const note = html({ textStyle: "note", content: "**a** <img src=x onerror=1>\n\n- b" });
  expect(note).toContain("<strong>a</strong> &lt;img");
  expect(note).toContain("<ul><li>b</li></ul>");
  expect(html({ textStyle: "section", content: "Sales\nPer month" })).toContain("<h2>Sales</h2>");
  expect(html({ textStyle: "callout", tone: "warning", content: "a" })).toContain("tone-warning");
  expect(html({ textStyle: "callout", tone: "odd" as "info", content: "a" })).toContain("<svg");
  expect(configForType("text", {}).textStyle).toBe("note");
  expect(configForType("text", { content: "a", level: "h2" }).textStyle).toBeUndefined();
  const saved = (config: PanelConfig) => normalizeState({ dashboards: [{ id: "d", title: "D", panels: [{ id: "t", chartType: "text", title: "", sql: "", config }] }] }).dashboards[0].panels[0].config;
  expect(saved({ content: "a", level: "h2" })).toMatchObject({ content: "a", level: "h2" });
  expect(saved({ content: "a", level: "h2" }).textStyle).toBeUndefined();
  expect(saved({ content: "a", textStyle: "callout", tone: "good" })).toMatchObject({ textStyle: "callout", tone: "good" });
});
