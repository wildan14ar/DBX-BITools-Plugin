import { backdrop, chartPictures } from "./export-dashboard";

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]!);

/** All style rules of this window; a sheet the browser keeps closed is left out. */
function pageStyles(): string {
  return [...document.styleSheets].map((sheet) => {
    try { return [...sheet.cssRules].map((rule) => rule.cssText).join("\n"); } catch { return ""; }
  }).join("\n");
}

/** The colors and fonts DBX has set, written out, so that the file looks the same without DBX. */
function themeValues(styles: string): string {
  const root = getComputedStyle(document.documentElement);
  const names = new Set([...styles.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1]));
  return [...names].map((name) => [name, root.getPropertyValue(name).trim()]).filter(([, value]) => value)
    .map(([name, value]) => `${name}:${value};`).join("");
}

function rename(element: Element, tag: string): HTMLElement {
  const next = document.createElement(tag);
  if (element.className) next.className = element.className;
  const style = element.getAttribute("style");
  if (style) next.setAttribute("style", style);
  next.append(...element.childNodes);
  element.replaceWith(next);
  return next;
}

/** Takes out what only works in the app, so that the file promises nothing it cannot do. */
function makeStatic(copy: HTMLElement) {
  for (const element of copy.querySelectorAll(".no-export, .react-resizable-handle, .bi-pager-actions button, .bi-pager-dropdown-menu, script, canvas")) {
    // A diagram is left out of images because it is drawn onto them afterwards.
    if (!(element instanceof HTMLImageElement)) element.remove();
  }
  for (const element of copy.querySelectorAll("button")) {
    const url = element.dataset.url ?? "";
    if (/^(https?:|mailto:)/i.test(url)) {
      const link = rename(element, "a") as HTMLAnchorElement;
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
    } else {
      const text = rename(element, "span");
      if (element.classList.contains("bi-pager-dropdown-btn")) text.textContent = text.textContent!.replace(/\s*▾\s*$/, "");
    }
  }
}

/**
 * A web page in one file: tables and texts stay text, diagrams stay sharp at any
 * size and charts are pictures. It runs no scripts and loads nothing.
 */
export async function elementHtml(node: HTMLElement, title: string): Promise<Uint8Array> {
  const pictures = await chartPictures(node, (chart) => !chart.vector);
  const { width, height } = node.getBoundingClientRect();
  const isPanel = node.hasAttribute("data-panel-id");

  const copy = node.cloneNode(true) as HTMLElement;
  // The copy has the same elements in the same order.
  const [originals, copies] = [node, copy].map((root) => [...root.querySelectorAll<HTMLElement>("*")]);
  const inCopy = (element: Element) => copies[originals.indexOf(element as HTMLElement)];
  for (const { chart, picture } of pictures) {
    const target = inCopy(chart.element);
    if (!target) throw new Error("The page changed while it was saved. Try again.");
    const image = document.createElement("img");
    image.src = picture.toDataURL("image/png");
    image.setAttribute("style", "display:block;width:100%;height:100%");
    target.replaceChildren(image);
  }
  // A copy forgets what was chosen in a list.
  for (const select of node.querySelectorAll("select")) {
    const target = inCopy(select);
    const text = document.createElement("span");
    text.className = select.className;
    text.textContent = select.selectedOptions[0]?.textContent ?? "";
    target?.replaceWith(text);
  }
  makeStatic(copy);
  for (const image of copy.querySelectorAll("img")) {
    image.alt = image.closest("[data-panel-id]")?.querySelector(".bi-panel-title")?.textContent?.trim() || title;
    image.classList.remove("no-export");
  }
  copy.classList.remove("selected");
  copy.style.width = `${width}px`;
  copy.style.height = isPanel ? `${height}px` : "auto";

  const styles = pageStyles();
  if (!styles) throw new Error("The styles of the page could not be read.");
  const root = document.documentElement;
  const attributes = ["class", "data-dbx-theme"].map((name) => [name, root.getAttribute(name)]).filter(([, value]) => value)
    .map(([name, value]) => ` ${name}="${escapeHtml(value!)}"`).join("");
  const css = [
    styles,
    `:root{${themeValues(styles)}}`,
    "html,body{height:auto!important;min-height:0!important;overflow:auto!important}",
    `body{margin:0;padding:20px;background:${backdrop(isPanel ? document.body : node)}}`,
    "*{animation:none!important;transition:none!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}",
    ".bitools-page{width:max-content;margin:0 auto}.bitools-page>h1{margin:0 12px 4px;font-size:18px;font-weight:600}.bitools-page>.saved{margin:0 12px 8px;font-size:12px;color:var(--bi-muted-foreground)}",
    "button,a,span,.bi-table tr{cursor:auto!important}a{cursor:pointer!important}",
  ].join("\n").replace(/<\//g, "<\\/");
  const saved = new Date().toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  const html = `<!doctype html>
<html lang="en"${attributes}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
${css}
</style>
</head>
<body>
<main class="bitools-page">
${isPanel ? "" : `<h1>${escapeHtml(title)}</h1>\n`}<p class="saved">Saved ${escapeHtml(saved)}</p>
${copy.outerHTML}
</main>
</body>
</html>
`;
  return new TextEncoder().encode(html);
}
