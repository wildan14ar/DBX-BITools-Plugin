import { useEffect, useState } from "react";
import { ChevronDownIcon, RefreshIcon } from "./icons";

interface RefreshMenuProps {
  disabled?: boolean;
  /** The interval of this dashboard. */
  intervalMs: number;
  onIntervalChange: (ms: number) => void;
  /** Gives every dashboard this interval. */
  onUseForAll: () => void;
  onRefreshAll: () => Promise<void> | void;
}

const INTERVALS = [
  { ms: 0, label: "Off" },
  { ms: 5000, label: "Every 5 seconds" },
  { ms: 10000, label: "Every 10 seconds" },
  { ms: 30000, label: "Every 30 seconds" },
  { ms: 60000, label: "Every minute" },
  { ms: 300000, label: "Every 5 minutes" },
  { ms: 900000, label: "Every 15 minutes" },
  { ms: 3600000, label: "Every hour" },
];
const short = (ms: number) => ms >= 3600000 ? `${ms / 3600000}h` : ms >= 60000 ? `${ms / 60000}m` : `${ms / 1000}s`;

export default function RefreshMenu({
  disabled,
  intervalMs,
  onIntervalChange,
  onUseForAll,
  onRefreshAll,
}: RefreshMenuProps) {
  const [open, setOpen] = useState(false);
  const [spinning, setSpinning] = useState(false);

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

  async function refresh() {
    setSpinning(true);
    const started = Date.now();
    try {
      await onRefreshAll();
    } finally {
      const remaining = 400 - (Date.now() - started);
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
      setSpinning(false);
    }
  }

  return (
    <div className="refresh-group">
      <button
        type="button"
        className="btn primary refresh-main"
        disabled={disabled}
        aria-expanded={open}
        title={intervalMs > 0 ? `Auto-refresh every ${short(intervalMs)}` : "Refresh options"}
        onClick={() => setOpen((value) => !value)}
      >
        <span>Refresh{intervalMs > 0 ? ` · ${short(intervalMs)}` : ""}</span>
        <ChevronDownIcon />
      </button>
      <button
        type="button"
        className="btn primary refresh-icon"
        disabled={disabled || spinning}
        aria-label="Refresh all panels in this dashboard"
        title="Refresh all panels in this dashboard"
        onClick={() => void refresh()}
      >
        <span className={spinning ? "refresh-spin" : ""}><RefreshIcon /></span>
      </button>

      {open && (
        <div className="refresh-menu">
          <span className="refresh-menu-heading">This dashboard</span>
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
          <button type="button" className="refresh-menu-all" onClick={() => { onUseForAll(); setOpen(false); }}>Use for all dashboards</button>
        </div>
      )}
    </div>
  );
}
