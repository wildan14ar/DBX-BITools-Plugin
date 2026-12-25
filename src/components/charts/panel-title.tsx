import type { CSSProperties } from "react";
import type { Metric, PanelConfig } from "../../types";

export default function PanelTitle({ title, config, metric }: { title: string; config: PanelConfig; metric?: Metric }) {
  if (!title || config.titlePosition === "none") return null;
  const style: CSSProperties = {
    textAlign: (config.titleAlign as CSSProperties["textAlign"]) || "left",
    fontWeight: config.titleBold ? "bold" : "normal",
    fontStyle: config.titleItalic ? "italic" : "normal",
    textDecoration: config.titleStrikethrough ? "line-through" : "none",
    color: config.titleColor || undefined,
    fontSize: config.titleSize || 12,
  };
  const about = metric && [`${metric.name}: ${metric.definition}`, metric.target && `Target: ${metric.target}`].filter(Boolean).join("\n");
  return (
    <div className="bi-panel-title" style={style}>
      {title}
      {about && <span className="bi-metric-info" role="img" aria-label={about} title={about}>i</span>}
    </div>
  );
}
