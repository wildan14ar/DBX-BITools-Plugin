/** The small part of Markdown that text panels understand. Anything else stays as typed. */
export type Inline = { type: "text" | "bold" | "italic"; text: string } | { type: "link"; text: string; url: string };
export type Block =
  | { type: "heading"; level: 1 | 2 | 3; content: Inline[] }
  | { type: "list"; ordered: boolean; start: number; items: Inline[][] }
  | { type: "paragraph"; lines: Inline[][] };
export type FormatKind = "bold" | "italic" | "heading" | "list" | "link";

// Stars need a letter right inside them, so "3 * 4 * 5" is left alone.
// No lookbehind: the web view of macOS before 13.3 refuses to load a script that has one.
const INLINE = /\*\*(\S|\S.*?\S)\*\*(?!\*)|\*([^\s*]|[^\s*][^*]*?[^\s*])\*(?![*\w])|\[([^\]]+)\]\((https?:\/\/[^\s()]+)\)/g;
const HEADING = /^(#{1,3})\s+(.+)$/;
const BULLET = /^\s*[-*•]\s+(.+)$/;
const NUMBER = /^\s*(\d{1,3})[.)]\s+(.+)$/;

export function parseInline(text: string): Inline[] {
  const result: Inline[] = [];
  let end = 0;
  const pattern = new RegExp(INLINE);
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    // A star after a letter is a sign or part of a name, as in 2*3*4.
    if (match[2] !== undefined && /[*\w]/.test(text[match.index - 1] ?? "")) {
      pattern.lastIndex = match.index + 1;
      continue;
    }
    if (match.index > end) result.push({ type: "text", text: text.slice(end, match.index) });
    if (match[1] !== undefined) result.push({ type: "bold", text: match[1] });
    else if (match[2] !== undefined) result.push({ type: "italic", text: match[2] });
    else result.push({ type: "link", text: match[3], url: match[4] });
    end = match.index + match[0].length;
  }
  if (end < text.length) result.push({ type: "text", text: text.slice(end) });
  return result;
}

export function parseText(source: string): Block[] {
  const blocks: Block[] = [];
  let open = false;
  for (const line of source.replace(/\r\n?/g, "\n").split("\n")) {
    const last = open ? blocks.at(-1) : undefined;
    open = line.trim() !== "";
    if (!open) continue;
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const number = bullet ? null : NUMBER.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: heading[1].length as 1 | 2 | 3, content: parseInline(heading[2]) });
    } else if (bullet || number) {
      const item = parseInline(bullet ? bullet[1] : number![2]);
      if (last?.type === "list" && last.ordered === !bullet) last.items.push(item);
      else blocks.push({ type: "list", ordered: !bullet, start: number ? Number(number[1]) : 1, items: [item] });
    } else if (last?.type === "paragraph") {
      last.lines.push(parseInline(line));
    } else {
      blocks.push({ type: "paragraph", lines: [parseInline(line)] });
    }
  }
  return blocks;
}

/** A section is its first line as the title, and anything below it as a description. */
export function splitSection(source: string): { title: string; body: string } {
  const [title = "", ...body] = source.trim().split("\n");
  return { title: title.replace(/^#{1,3}\s+/, ""), body: body.join("\n").trim() };
}

/** Applies a toolbar button to the selected part, and says what to select next. Pressing it again undoes it. */
export function formatText(text: string, start: number, end: number, kind: FormatKind): { text: string; start: number; end: number } {
  if (kind === "heading" || kind === "list") {
    const from = text.lastIndexOf("\n", start - 1) + 1;
    const next = text.indexOf("\n", end);
    const to = next < 0 ? text.length : next;
    const lines = text.slice(from, to).split("\n");
    const mark = kind === "heading" ? "## " : "- ";
    const pattern = kind === "heading" ? /^#{1,3}\s+/ : /^\s*[-*•]\s+/;
    const undo = lines.every((line) => !line.trim() || pattern.test(line)) && lines.some((line) => line.trim());
    const changed = lines.map((line) => (undo ? line.replace(pattern, "") : line.trim() || lines.length === 1 ? mark + line.replace(pattern, "") : line)).join("\n");
    return { text: text.slice(0, from) + changed + text.slice(to), start: from + (lines.length === 1 ? changed.length : 0), end: from + changed.length };
  }
  // Spaces at the ends of a selection stay outside the marks.
  const raw = text.slice(start, end);
  const from = start + (raw.trim() ? raw.length - raw.trimStart().length : 0);
  const picked = raw.trim();
  const to = from + (picked ? picked.length : raw.length);
  if (kind === "link") {
    const isUrl = /^https?:\/\/\S+$/.test(picked);
    const label = isUrl ? "link" : picked || "link";
    const url = isUrl ? picked : "https://";
    const at = from + (isUrl ? 1 : label.length + 3);
    return { text: `${text.slice(0, from)}[${label}](${url})${text.slice(to)}`, start: at, end: at + (isUrl ? label.length : url.length) };
  }
  const mark = kind === "bold" ? "**" : "*";
  const size = mark.length;
  const before = text.slice(0, from).match(/\*+$/)?.[0].length ?? 0;
  const after = text.slice(to).match(/^\*+/)?.[0].length ?? 0;
  const marked = (count: number) => (kind === "bold" ? count >= 2 : count === 1 || count === 3);
  if (picked && marked(before) && marked(after)) {
    return { text: text.slice(0, from - size) + picked + text.slice(to + size), start: from - size, end: to - size };
  }
  const inner = picked || "text";
  return { text: text.slice(0, from) + mark + inner + mark + text.slice(to), start: from + size, end: from + size + inner.length };
}
