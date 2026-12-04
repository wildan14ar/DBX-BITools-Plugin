import type { CSSProperties, ReactNode } from "react";

const SIZE: Record<string, string> = {
  p: "font-size:13px",
  h1: "font-size:30px;font-weight:700",
  h2: "font-size:24px;font-weight:700",
  h3: "font-size:20px;font-weight:600",
  h4: "font-size:17px;font-weight:600",
  h5: "font-size:15px;font-weight:500",
  h6: "font-size:13px;font-weight:500",
};

export default function Heading({ level, children }: { level?: string; children: ReactNode }) {
  const key = level && SIZE[level] ? level : "p";
  const Tag = (key === "p" ? "span" : key) as "span" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
  return <Tag style={{ whiteSpace: "pre-wrap", ...parseStyle(SIZE[key]) }}>{children}</Tag>;
}

function parseStyle(css: string): CSSProperties {
  return Object.fromEntries(
    css.split(";").filter(Boolean).map((part) => {
      const [k, v] = part.split(":");
      return [k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), v.trim()];
    })
  ) as CSSProperties;
}
