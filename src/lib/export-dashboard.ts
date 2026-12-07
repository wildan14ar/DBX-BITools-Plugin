import { toJpeg, toPng } from "html-to-image";

const encoder = new TextEncoder();

function backdrop(node: HTMLElement): string {
  const own = getComputedStyle(node).backgroundColor;
  if (own !== "rgba(0, 0, 0, 0)" && own !== "transparent") return own;
  return getComputedStyle(document.body).backgroundColor || "#ffffff";
}

async function capture(node: HTMLElement, format: "png" | "jpeg"): Promise<string> {
  const backgroundColor = backdrop(node);
  for (const options of [
    { pixelRatio: 2, backgroundColor },
    { pixelRatio: 2, backgroundColor, skipFonts: true },
  ]) {
    try {
      return format === "png"
        ? await toPng(node, options)
        : await toJpeg(node, { ...options, quality: 0.92 });
    } catch {
      // retry with a simpler capture strategy
    }
  }
  throw new Error("Dashboard capture failed.");
}

export async function dashboardPng(node: HTMLElement): Promise<string> {
  return capture(node, "png");
}

export async function dashboardPdf(node: HTMLElement): Promise<Blob> {
  const url = await capture(node, "jpeg");
  const image = new Image();
  image.src = url;
  await image.decode();
  const binary = atob(url.slice(url.indexOf(",") + 1));
  const jpeg = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return jpegToPdf(jpeg, image.naturalWidth, image.naturalHeight);
}

/** Minimal single-page PDF that embeds one JPEG at 96 DPI, so nothing is cropped. */
export function jpegToPdf(jpeg: Uint8Array, width: number, height: number): Blob {
  const pointsWide = width * 0.75;
  const pointsHigh = height * 0.75;
  const content = encoder.encode(`q\n${pointsWide} 0 0 ${pointsHigh} 0 0 cm\n/Im0 Do\nQ\n`);
  const objects = [
    encoder.encode("<< /Type /Catalog /Pages 2 0 R >>"),
    encoder.encode("<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    encoder.encode(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pointsWide} ${pointsHigh}] ` +
      `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    ),
    null,
    encoder.encode(`<< /Length ${content.length} >>\nstream\n`),
  ];

  const parts: Uint8Array[] = [encoder.encode("%PDF-1.4\n")];
  const offsets: number[] = [0];
  let length = parts[0].length;
  function push(part: Uint8Array) {
    parts.push(part);
    length += part.length;
  }
  objects.forEach((object, index) => {
    offsets[index + 1] = length;
    push(encoder.encode(`${index + 1} 0 obj\n`));
    if (object) {
      push(object);
    } else {
      push(encoder.encode(
        `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
      ));
      push(jpeg);
      push(encoder.encode("\nendstream"));
    }
    if (index === 4) push(content);
    if (index === 4) push(encoder.encode("endstream"));
    push(encoder.encode("\nendobj\n"));
  });

  const startxref = length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index <= objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`;
  push(encoder.encode(xref));
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
