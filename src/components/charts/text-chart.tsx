import type { PanelConfig } from "../../types";
import Heading from "./heading";

const VALIGN = { top: "flex-start", center: "center", bottom: "flex-end" } as const;

export default function TextChart({ config }: { config: PanelConfig }) {
  return (
    <div
      className="bi-text"
      style={{
        justifyContent: VALIGN[(config.valign as keyof typeof VALIGN) ?? "top"] ?? "flex-start",
        color: config.color || undefined,
        textAlign: (config.align as "left" | "center" | "right") || undefined,
        padding: config.padding ?? 0,
      }}
    >
      <Heading level={config.level}>{config.content ?? ""}</Heading>
    </div>
  );
}
