import type { QueryResult } from "../types";

export type DataFormat = "csv" | "xlsx";

export function resultTable(result?: QueryResult): string[][] {
  const header = (result?.columns ?? []).map((column) => column?.name ?? "");
  const rows = (result?.rows ?? []).map((row) =>
    row.map((cell) => cell == null ? "" : typeof cell === "object" ? JSON.stringify(cell) : String(cell))
  );
  return header.length || rows.length ? [header, ...rows] : [];
}

export function toCsv(table: string[][]): string {
  return table
    .map((row) => row.map((cell) => /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell).join(","))
    .join("\r\n");
}

const encoder = new TextEncoder();

function escapeXml(value: string): string {
  // One control character would make Excel call the whole file damaged.
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/[<>&"']/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;",
  })[char] ?? char);
}

function columnName(index: number): string {
  let name = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + (n - 1) % 26) + name;
  }
  return name;
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

/** What Excel takes in one cell. */
const MAX_CELL = 32_767;

/** Codes such as 007 or a number of 16 digits stay text: as a number Excel would change them. */
const isNumber = (cell: string) =>
  /^-?(0|[1-9]\d*)(\.\d+)?(e[+-]?\d+)?$/i.test(cell) && Number.isFinite(Number(cell)) && !/^\d{16,}$/.test(cell.replace(/^-|\..*$|e.*$/gi, ""));

/** Minimal XLSX: an uncompressed ZIP of the few parts Excel requires. */
function toXlsx(table: string[][]): Blob {
  const rows = table.map((row, index) => `<row r="${index + 1}">${row.map((cell, col) => {
    const ref = `${columnName(col)}${index + 1}`;
    if (index > 0 && isNumber(cell)) {
      return `<c r="${ref}"><v>${cell}</v></c>`;
    }
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.slice(0, MAX_CELL))}</t></is></c>`;
  }).join("")}</row>`).join("");
  const sitemap = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  const files: Array<[string, string]> = [
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
    ["_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ["xl/workbook.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ["xl/_rels/workbook.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'],
    ["xl/worksheets/sheet1.xml", sitemap],
  ];

  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const nameBytes = encoder.encode(name);
    const data = encoder.encode(content);
    const checksum = crc32(data);
    const local = new Uint8Array(30 + nameBytes.length);
    const localView = new DataView(local.buffer);
    localView.setUint32(0, 0x04034b50, true);
    localView.setUint16(4, 20, true);
    localView.setUint16(8, 0, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, data.length, true);
    localView.setUint32(22, data.length, true);
    localView.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    parts.push(local, data);

    const directory = new Uint8Array(46 + nameBytes.length);
    const dirView = new DataView(directory.buffer);
    dirView.setUint32(0, 0x02014b50, true);
    dirView.setUint16(4, 20, true);
    dirView.setUint16(6, 20, true);
    dirView.setUint32(16, checksum, true);
    dirView.setUint32(20, data.length, true);
    dirView.setUint32(24, data.length, true);
    dirView.setUint16(28, nameBytes.length, true);
    dirView.setUint32(42, offset, true);
    directory.set(nameBytes, 46);
    central.push(directory);
    offset += local.length + data.length;
  }

  const centralSize = central.reduce((total, part) => total + part.length, 0);
  const footer = new Uint8Array(22);
  const footerView = new DataView(footer.buffer);
  footerView.setUint32(0, 0x06054b50, true);
  footerView.setUint16(8, central.length, true);
  footerView.setUint16(10, central.length, true);
  footerView.setUint32(12, centralSize, true);
  footerView.setUint32(16, offset, true);
  const all = [...parts, ...central, footer];
  const output = new Uint8Array(all.reduce((total, part) => total + part.length, 0));
  let position = 0;
  for (const part of all) {
    output.set(part, position);
    position += part.length;
  }
  return new Blob([output], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function dataFile(table: string[][], format: DataFormat): Blob {
  if (format === "xlsx") return toXlsx(table);
  // The mark at the start tells Excel that this is UTF-8.
  return new Blob(["\ufeff", toCsv(table)], { type: "text/csv;charset=utf-8" });
}
