import { toCanvas } from "html-to-image";
import { chartsIn } from "./chart-registry";
import type { ChartHandle } from "./chart-registry";

export type ExportFormat = "png" | "pdf" | "html";

const encoder = new TextEncoder();

export function backdrop(node: HTMLElement): string {
  const own = getComputedStyle(node).backgroundColor;
  if (own !== "rgba(0, 0, 0, 0)" && own !== "transparent") return own;
  return getComputedStyle(document.body).backgroundColor || "#ffffff";
}

const MAX_WAIT_MS = 30_000;
const PENDING = "[data-animating], .bi-echart:empty";

/** The next frame, or a moment later in a window that is not drawn at all. */
const nextFrame = () => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, 200);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); }));
});

/** The panel something belongs to, as people know it. */
function panelName(element: Element): string {
  const title = element.closest("[data-panel-id]")?.querySelector(".bi-panel-title")?.textContent?.trim();
  return title ? `"${title}"` : "A chart";
}

/** True while rows and texts still fade in. */
function fading(node: HTMLElement): boolean {
  return !!node.getAnimations?.({ subtree: true }).some((animation) =>
    animation.playState === "running" && Number.isFinite(Number(animation.effect?.getComputedTiming().endTime)));
}

/**
 * Waits until charts have been set up and numbers and marks have stopped moving,
 * so that no half-way value is exported. The first diagram or 3D map also loads
 * its library, which can take a while: a file without it would look finished.
 */
async function settled(node: HTMLElement): Promise<void> {
  const deadline = Date.now() + MAX_WAIT_MS;
  do await nextFrame();
  while ((node.querySelector(PENDING) || fading(node)) && Date.now() < deadline);
  const pending = node.querySelector(PENDING);
  if (pending) throw new Error(`${panelName(pending)} is still loading. Try again in a moment.`);
}

export interface ChartPicture { chart: ChartHandle; box: DOMRect; picture: HTMLCanvasElement }

/** The charts of `node`, drawn once all of it is ready. Better no file than a file with blank charts. */
export async function chartPictures(node: HTMLElement, wanted: (chart: ChartHandle) => boolean = () => true): Promise<ChartPicture[]> {
  for (const chart of chartsIn(node)) chart.resize();
  await settled(node);
  // Started together, because a refresh may replace a chart while others are drawn.
  return Promise.all(chartsIn(node).filter(wanted).map(async (chart) => {
    const box = chart.element.getBoundingClientRect();
    const name = panelName(chart.element);
    const picture = await chart.render(2);
    if (!picture) throw new Error(`${name} could not be drawn.`);
    return { chart, box, picture };
  }));
}

/** What only works in the app. */
const LEFT_OUT = ["no-export", "react-resizable-handle"];

/**
 * Draws the page through an SVG, then the charts straight onto the result.
 * WebKit (DBX on Linux and macOS) may draw an SVG before the pictures inside it
 * have loaded, so a chart must never go through the SVG as a picture.
 */
async function capture(node: HTMLElement): Promise<HTMLCanvasElement> {
  const pictures = await chartPictures(node);
  const page = node.getBoundingClientRect();
  const options = {
    pixelRatio: 2,
    backgroundColor: backdrop(node),
    filter: (element: HTMLElement) => !(element instanceof HTMLCanvasElement) && !LEFT_OUT.some((name) => element.classList?.contains(name)),
  };
  const canvas = await toCanvas(node, options).catch(() => toCanvas(node, { ...options, skipFonts: true }));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The image could not be created.");

  // A very tall dashboard is scaled down to the largest canvas a browser allows.
  const scaleX = canvas.width / page.width;
  const scaleY = canvas.height / page.height;
  for (const { box, picture } of pictures) {
    context.drawImage(
      picture,
      (box.left - page.left) * scaleX, (box.top - page.top) * scaleY,
      box.width * scaleX, box.height * scaleY,
    );
  }
  return canvas;
}

async function encode(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  if (!blob) throw new Error("The image could not be created.");
  return new Uint8Array(await blob.arrayBuffer());
}

export async function elementPng(node: HTMLElement): Promise<Uint8Array> {
  return encode(await capture(node), "image/png");
}

export async function elementPdf(node: HTMLElement): Promise<Uint8Array> {
  const canvas = await capture(node);
  const pdf = jpegToPdf(await encode(canvas, "image/jpeg", 0.92), canvas.width, canvas.height);
  return new Uint8Array(await pdf.arrayBuffer());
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

export function fileSlug(title: string, fallback: string): string {
  return title.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 100) || fallback;
}

/** Uses DBX's native save dialog when available; returns false when the user cancels. */
export async function saveExport(name: string, bytes: Uint8Array, contentType: string): Promise<boolean> {
  const host = window.dbxPlugin;
  const transfer = host.capabilities?.fileTransfer?.beginSave ? host.fileTransfer : undefined;
  if (transfer?.beginSave && transfer.write && transfer.finish) {
    const target = await transfer.beginSave({ name, contentType, size: bytes.length });
    if (!target) return false;
    const chunkBytes = target.chunkBytes || bytes.length;
    try {
      let offset = 0;
      while (offset < bytes.length) {
        const slice = bytes.subarray(offset, offset + chunkBytes);
        const result = await transfer.write(target.handleId, offset, slice);
        const next = result?.nextOffset ?? offset + slice.length;
        // A part that was not written would leave a broken file.
        if (next <= offset) throw new Error("DBX stopped writing the file.");
        offset = next;
      }
      await transfer.finish(target.handleId);
    } catch (error) {
      await transfer.cancel?.(target.handleId);
      throw error;
    }
    return true;
  }

  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const url = URL.createObjectURL(new Blob([buffer], { type: contentType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
