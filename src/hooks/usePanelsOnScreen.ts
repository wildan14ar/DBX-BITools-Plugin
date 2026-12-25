import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

/** Reports which panels are on screen, or close enough to be scrolled to next. */
export function usePanelsOnScreen(
  canvas: RefObject<HTMLElement | null>,
  /** Changes whenever other panels are drawn. */
  key: string,
  report: (changes: Array<{ id: string; visible: boolean }>) => void,
) {
  const latest = useRef(report);
  useLayoutEffect(() => { latest.current = report; });

  useEffect(() => {
    const panels = [...(canvas.current?.querySelectorAll<HTMLElement>("[data-panel-id]") ?? [])];
    const all = (visible: boolean) => latest.current(panels.map((panel) => ({ id: panel.dataset.panelId!, visible })));
    if (!panels.length) return;
    if (typeof IntersectionObserver === "undefined") {
      all(true);
      return () => all(false);
    }
    const observer = new IntersectionObserver(
      (entries) => latest.current(entries.map((entry) => ({ id: (entry.target as HTMLElement).dataset.panelId!, visible: entry.isIntersecting }))),
      { root: canvas.current!.closest(".content"), rootMargin: "300px 0px" },
    );
    for (const panel of panels) observer.observe(panel);
    return () => {
      observer.disconnect();
      all(false);
    };
  }, [canvas, key]);
}
