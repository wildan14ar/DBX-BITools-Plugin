import { describe, expect, it } from "bun:test";
import { jpegToPdf, saveExport } from "../src/lib/export-dashboard";

describe("dashboard pdf export", () => {
  it("writes a single-page PDF that embeds the whole JPEG", async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const blob = jpegToPdf(jpeg, 1600, 900);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const text = new TextDecoder("latin1").decode(bytes);

    expect(blob.type).toBe("application/pdf");
    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("/Filter /DCTDecode /Length 4");
    expect(text).toContain("/MediaBox [0 0 1200 675]");
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);

    const startxref = Number(text.match(/startxref\n(\d+)/)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    expect(text.indexOf("1 0 obj")).toBe(Number(text.match(/xref\n0 6\n\d+ \d+ f \n(\d{10})/)?.[1]));
  });
});

describe("dashboard save dialog", () => {
  it("streams chunks to the native save target and finishes it", async () => {
    const writes: Array<[number, number]> = [];
    let finished = false;
    const previous = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).window = {
      dbxPlugin: {
        capabilities: { fileTransfer: { beginSave: true } },
        fileTransfer: {
          beginSave: async () => ({ handleId: "h", chunkBytes: 2 }),
          write: async (_id: string, offset: number, data: Uint8Array) => {
            writes.push([offset, data.length]);
            return { nextOffset: offset + data.length };
          },
          finish: async () => { finished = true; },
        },
      },
    };
    try {
      const saved = await saveExport("x.png", new Uint8Array([1, 2, 3, 4, 5]), "image/png");
      expect(saved).toBe(true);
      expect(writes).toEqual([[0, 2], [2, 2], [4, 1]]);
      expect(finished).toBe(true);
    } finally {
      (globalThis as Record<string, unknown>).window = previous;
    }
  });
});
