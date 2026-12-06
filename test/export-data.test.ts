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
});
