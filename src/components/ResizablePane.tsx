import { useState } from "react";
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from "react";

const STORAGE_KEY = "bitools:config-width";
const DEFAULT_WIDTH = 288;
const MIN_WIDTH = 240;
const KEY_STEP = 24;

const maxWidth = () => Math.max(MIN_WIDTH, Math.min(720, window.innerWidth - 480));
const clamp = (width: number) => Math.round(Math.min(maxWidth(), Math.max(MIN_WIDTH, width)));

// Storage can be blocked in the plugin sandbox; the width then lasts until a reload.
let lastWidth = DEFAULT_WIDTH;
try { lastWidth = Number(localStorage.getItem(STORAGE_KEY)) || DEFAULT_WIDTH; } catch { /* keep the default */ }

function remember(width: number) {
  lastWidth = width;
  try { localStorage.setItem(STORAGE_KEY, String(width)); } catch { /* see above */ }
}

/** A pane on the right whose left edge can be dragged; double-click restores the default width. */
export default function ResizablePane({ label, children }: { label: string; children: ReactNode }) {
  const [width, setWidth] = useState(() => clamp(lastWidth));
  const [drag, setDrag] = useState<{ x: number; width: number } | null>(null);

  function resize(next: number) {
    const value = clamp(next);
    setWidth(value);
    remember(value);
  }

  function onKeyDown(event: KeyboardEvent) {
    const step = event.key === "ArrowLeft" ? KEY_STEP : event.key === "ArrowRight" ? -KEY_STEP : 0;
    if (!step) return;
    event.preventDefault();
    resize(width + step);
  }

  return (
    <div className="resizable-pane" style={{ "--pane-width": `${width}px` } as CSSProperties}>
      <div
        className={`pane-handle${drag ? " active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label={`Resize ${label}`}
        aria-valuenow={width}
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={maxWidth()}
        tabIndex={0}
        title="Drag to resize, double-click to reset"
        onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ x: event.clientX, width });
        }}
        onPointerMove={(event) => { if (drag) resize(drag.width + drag.x - event.clientX); }}
        onLostPointerCapture={() => setDrag(null)}
        onDoubleClick={() => resize(DEFAULT_WIDTH)}
        onKeyDown={onKeyDown}
      />
      {children}
    </div>
  );
}
