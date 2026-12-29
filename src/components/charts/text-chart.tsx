import { useMemo } from "react";
import type { ReactNode } from "react";
import { notify } from "../../lib/notify";
import { parseInline, parseText, splitSection } from "../../lib/rich-text";
import type { Inline } from "../../lib/rich-text";
import type { PanelConfig, QueryResult } from "../../types";
import { applyTemplate } from "../../lib/template";
import { AlertIcon, CheckIcon, InfoIcon } from "../icons";
import Heading from "./heading";

const VALIGN = { top: "flex-start", center: "center", bottom: "flex-end" } as const;
const TONE_ICON = { info: InfoIcon, good: CheckIcon, warning: AlertIcon, critical: AlertIcon } as const;

/** DBX lets a plugin open only websites named in its manifest, so a link copies its address instead. */
async function copyLink(url: string) {
  try {
    await navigator.clipboard.writeText(url);
    notify.success("Link address copied.");
  } catch {
    notify.info(url);
  }
}

function Line({ parts }: { parts: Inline[] }) {
  return parts.map((part, index) => {
    if (part.type === "bold") return <strong key={index}><Line parts={parseInline(part.text)} /></strong>;
    if (part.type === "italic") return <em key={index}>{part.text}</em>;
    if (part.type === "link") {
      return <button key={index} type="button" className="bi-text-link" data-url={part.url} title={`Copy ${part.url}`} onClick={(event) => { event.stopPropagation(); void copyLink(part.url); }}>{part.text}</button>;
    }
    return part.text;
  });
}

function RichText({ source }: { source: string }) {
  const blocks = useMemo(() => parseText(source), [source]);
  return blocks.map((block, index): ReactNode => {
    if (block.type === "heading") {
      const Tag = (["h3", "h4", "h5"] as const)[block.level - 1];
      return <Tag key={index} className={`bi-text-h${block.level}`}><Line parts={block.content} /></Tag>;
    }
    if (block.type === "list") {
      const items = block.items.map((item, i) => <li key={i}><Line parts={item} /></li>);
      return block.ordered ? <ol key={index} start={block.start}>{items}</ol> : <ul key={index}>{items}</ul>;
    }
    return <p key={index}>{block.lines.map((line, i) => <span key={i}>{i > 0 && <br />}<Line parts={line} /></span>)}</p>;
  });
}

export default function TextChart({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  const content = useMemo(() => applyTemplate(config.content ?? "", result), [config.content, result]);
  const valign = (config.valign as keyof typeof VALIGN) ?? "top";
  const style = {
    color: config.color || undefined,
    textAlign: (config.align as "left" | "center" | "right") || undefined,
  };
  // Panels from before the styles keep the look they were made with.
  if (!config.textStyle) {
    return (
      <div className="bi-text" style={{ ...style, padding: config.padding ?? 0, justifyContent: VALIGN[valign] ?? "flex-start" }}>
        <Heading level={config.level}>{content}</Heading>
      </div>
    );
  }
  const size = config.textSize ?? "medium";
  const place = `at-${VALIGN[valign] ? valign : "top"}`;
  if (config.textStyle === "section") {
    const { title, body } = splitSection(content);
    return (
      <div className={`bi-text bi-rich bi-section size-${size} ${place}`} style={style}>
        <div className="bi-text-body">
          <h2><Line parts={parseInline(title)} /></h2>
          {body && <div className="bi-section-note"><RichText source={body} /></div>}
        </div>
      </div>
    );
  }
  const tone = config.textStyle === "callout" ? config.tone ?? "info" : undefined;
  const ToneIcon = tone && (TONE_ICON[tone] ?? InfoIcon);
  return (
    <div className={`bi-text bi-rich size-${size} ${place}${tone ? ` bi-callout tone-${tone}` : ""}`} style={style}>
      <div className="bi-text-body">
        {ToneIcon && <span className="bi-callout-icon"><ToneIcon /></span>}
        <RichText source={content} />
      </div>
    </div>
  );
}
