import { useEffect, useRef, useState } from "react";
import type { Panel } from "../types";
import { ChevronDownIcon, RefreshIcon } from "./icons";

interface RefreshMenuProps {
  panels: Panel[];
  selectedPanelId: string;
  disabled?: boolean;
  intervalMs: number;
  onIntervalChange: (ms: number) => void;
  onRefreshAll: () => Promise<void> | void;
  onRefreshPanel: (panel: Panel) => Promise<void> | void;
}

const INTERVALS = [
  { ms: 5000, label: "Every 5 seconds" },
  { ms: 10000, label: "Every 10 seconds" },
  { ms: 30000, label: "Every 30 seconds" },
  { ms: 60000, label: "Every 60 seconds" },
];

export default function RefreshMenu({
  panels,
  selectedPanelId,
  disabled,
  intervalMs,
  onIntervalChange,
  onRefreshAll,
  onRefreshPanel,
}: RefreshMenuProps) {
  const [open, setOpen] = useState(false);
  const [spinning, setSpinning] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const refreshable = panels.filter((panel) => panel.chartType !== "text");
  const selected = refreshable.find((panel) => panel.id === selectedPanelId);

  useEffect(() => {
    function onOutside(event: PointerEvent) {
      if (event.target instanceof Element && event.target.closest(".refresh-group")) return;
      setOpen(false);
    }
    function onEscape(event: globalThis.KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, []);

  async function refresh(action: () => Promise<void> | void) {
    setSpinning(true);
    const started = Date.now();
    try {
      await action();
    } finally {
      const remaining = 400 - (Date.now() - started);
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
      setSpinning(false);
    }
  }

  return (
    <div className="refresh-group" ref={rootRef}>
      <button
        type="button"
        className="btn primary refresh-main"
        disabled={disabled}
        aria-expanded={open}
        title={intervalMs > 0 ? `Auto-refresh every ${intervalMs / 1000}s` : "Refresh options"}
        onClick={() => setOpen((value) => !value)}
      >
        <span>Refresh{intervalMs > 0 ? ` · ${intervalMs / 1000}s` : ""}</span>
        <ChevronDownIcon />
      </button>
      <button
        type="button"
        className="btn primary refresh-icon"
        disabled={disabled || spinning}
        aria-label="Refresh this dashboard"
        title="Refresh this dashboard"
        onClick={() => void refresh(onRefreshAll)}
      >
        <span className={spinning ? "refresh-spin" : ""}><RefreshIcon /></span>
      </button>

      {open && (
        <div className="refresh-menu">
          {selected && (
            <button type="button" onClick={() => { void refresh(() => onRefreshPanel(selected)); setOpen(false); }}>
              Selected panel
            </button>
          )}
          {refreshable.map((panel) => (
            <button
              type="button"
              key={panel.id}
              onClick={() => { void refresh(() => onRefreshPanel(panel)); setOpen(false); }}
            >
              <span className="refresh-menu-label">{panel.title || "Untitled panel"}</span>
              <span className="refresh-menu-type">{panel.chartType}</span>
            </button>
          ))}
          {INTERVALS.map((option) => (
            <button
              type="button"
              key={option.ms}
              className={intervalMs === option.ms ? "active" : ""}
              onClick={() => { onIntervalChange(option.ms); setOpen(false); }}
            >
              <span className="refresh-menu-label">{option.label}</span>
              {intervalMs === option.ms && <span className="refresh-menu-dot" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
