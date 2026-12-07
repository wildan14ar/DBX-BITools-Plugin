import { describe, expect, it } from "bun:test";
import { jpegToPdf } from "../src/lib/export-dashboard";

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
