import type { CSSProperties } from "react";
import type { PanelConfig } from "../../types";

export default function PanelTitle({ title, config }: { title: string; config: PanelConfig }) {
  if (!title || config.titlePosition === "none") return null;
  const style: CSSProperties = {
    textAlign: (config.titleAlign as CSSProperties["textAlign"]) || "left",
    fontWeight: config.titleBold ? "bold" : "normal",
    fontStyle: config.titleItalic ? "italic" : "normal",
    textDecoration: config.titleStrikethrough ? "line-through" : "none",
    color: config.titleColor || undefined,
    fontSize: config.titleSize || 12,
    padding: config.padding ?? 8,
  };
  return <div className="bi-panel-title" style={style}>{title}</div>;
}
