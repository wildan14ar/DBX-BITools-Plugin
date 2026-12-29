import { describe, expect, it } from "bun:test";
import { dataFile, resultTable, toCsv } from "../src/lib/export-data";

const result = {
  columns: [{ name: "label" }, { name: "value" }],
  rows: [["paid", 1204], ["a,b", 37]],
};

describe("export data", () => {
  it("builds a table with a header row", () => {
    expect(resultTable(result)).toEqual([["label", "value"], ["paid", "1204"], ["a,b", "37"]]);
  });

  it("quotes csv cells containing separators", () => {
    expect(toCsv([["label", "value"], ["a,b", "x\"y"]])).toBe('label,value\r\n"a,b","x""y"');
  });

  it("produces a readable zip for xlsx", async () => {
    const blob = dataFile(resultTable(result), "xlsx");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(blob.type).toContain("spreadsheetml.sheet");
    expect(String.fromCharCode(...bytes.slice(0, 2))).toBe("PK");
    expect(bytes.length).toBeGreaterThan(200);
  });

  it("keeps codes and long numbers as text in xlsx, and drops characters Excel refuses", async () => {
    const xml = await dataFile([["a"], ["007"], ["3174012345678901"], ["0x10"], [" "], ["-12.50"], ["1e3"], ["x\u0001<"]], "xlsx").text();
    for (const text of ["007", "3174012345678901", "0x10", " ", "x&lt;"]) expect(xml).toContain(`<t xml:space="preserve">${text}</t>`);
    for (const number of ["-12.50", "1e3"]) expect(xml).toContain(`<v>${number}</v>`);
  });

  it("marks csv as UTF-8 for Excel", async () => {
    const bytes = new Uint8Array(await dataFile([["é"]], "csv").arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  });
});
