import { useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from "react";

const KEY_STEP = 24;

// Storage can be blocked in the plugin sandbox; a width then lasts until a reload.
const widths = new Map<string, number>();

function recall(key: string, fallback: number): number {
  try { return widths.get(key) ?? (Number(localStorage.getItem(key)) || fallback); } catch { return fallback; }
}

function remember(key: string, width: number) {
  widths.set(key, width);
  try { localStorage.setItem(key, String(width)); } catch { /* see above */ }
}

interface ResizablePaneProps {
  label: string;
  /** Where the pane stands; its other edge can be dragged. */
  side?: "left" | "right";
  storageKey: string;
  defaultWidth: number;
  minWidth: number;
  limit: number;
  collapsed?: boolean;
  children: ReactNode;
}

/** A pane with a draggable edge; double-click restores the default width. */
export default function ResizablePane({ label, side = "right", storageKey, defaultWidth, minWidth, limit, collapsed = false, children }: ResizablePaneProps) {
  const maxWidth = () => Math.max(minWidth, Math.min(limit, window.innerWidth - 480));
  const clamp = (value: number) => Math.round(Math.min(maxWidth(), Math.max(minWidth, value)));
  const [width, setWidth] = useState(() => clamp(recall(storageKey, defaultWidth)));
  const [drag, setDrag] = useState<{ x: number; width: number } | null>(null);
  /** Which way the pane grows. */
  const direction = side === "left" ? 1 : -1;

  function resize(next: number) {
    const value = clamp(next);
    setWidth(value);
    remember(storageKey, value);
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === "ArrowRight" ? KEY_STEP : event.key === "ArrowLeft" ? -KEY_STEP : 0;
    if (!step) return;
    event.preventDefault();
    resize(width + step * direction);
  }

  return (
    <div className={["resizable-pane", side, collapsed && "collapsed", drag && "dragging"].filter(Boolean).join(" ")} style={{ "--pane-width": `${width}px` } as CSSProperties}>
      <div
        className={`pane-handle${drag ? " active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label}`}
        aria-valuenow={width}
        aria-valuemin={minWidth}
        aria-valuemax={maxWidth()}
        tabIndex={0}
        title="Drag to resize, double-click to reset"
        onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ x: event.clientX, width });
        }}
        onPointerMove={(event) => { if (drag) resize(drag.width + (event.clientX - drag.x) * direction); }}
        onLostPointerCapture={() => setDrag(null)}
        onDoubleClick={() => resize(defaultWidth)}
        onKeyDown={onKeyDown}
      />
      {children}
    </div>
  );
}
