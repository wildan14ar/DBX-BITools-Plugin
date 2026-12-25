import { useEffect, useState } from "react";
import type { MouseEvent } from "react";
import { createPortal } from "react-dom";

interface Tip { text: string; left: number; top?: number; bottom?: number; maxHeight: number }

const WIDTH = 420;
const GAP = 4;

/** Shows the full text of a cut-off table cell or heading while the pointer is on it. */
export function useCellTooltip() {
  const [tip, setTip] = useState<Tip | null>(null);

  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    // Scrolling or resizing moves the cell away from the tooltip.
    window.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("resize", hide);
    };
  }, [tip]);

  function onMouseOver(event: MouseEvent<HTMLElement>) {
    const cell = (event.target as HTMLElement).closest<HTMLElement>("td, th");
    const parts = cell ? [cell, cell.querySelector<HTMLElement>(".bi-cell-filter")] : [];
    if (!cell || !parts.some((part) => part && part.scrollWidth > part.clientWidth)) {
      setTip(null);
      return;
    }
    const box = cell.getBoundingClientRect();
    const below = window.innerHeight - box.bottom;
    const under = below >= box.top || below > 160;
    setTip({
      text: cell.textContent ?? "",
      left: Math.max(8, Math.min(box.left, window.innerWidth - WIDTH - 8)),
      ...(under ? { top: box.bottom + GAP } : { bottom: window.innerHeight - box.top + GAP }),
      maxHeight: (under ? below : box.top) - GAP - 8,
    });
  }

  return {
    handlers: { onMouseOver, onMouseLeave: () => setTip(null) },
    // In the body, because panels are moved with a transform and cut off their content.
    tooltip: tip && createPortal(
      <div className="cell-tooltip" role="tooltip" style={{ left: tip.left, top: tip.top, bottom: tip.bottom, maxHeight: tip.maxHeight, maxWidth: WIDTH }}>
        {tip.text}
      </div>,
      document.body,
    ),
  };
}
