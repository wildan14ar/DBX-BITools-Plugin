import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import { slidesOf } from "../lib/presentation";
import type { PresentScope, Slide } from "../lib/presentation";
import type { Dashboard } from "../types";

const SECONDS = [15, 30, 60, 300];
const every = (seconds: number) => (seconds < 60 ? `${seconds} seconds` : seconds === 60 ? "minute" : `${seconds / 60} minutes`);

export interface PresentPlan {
  slides: Slide[];
  seconds: number;
}

/** The Present button with what to show and how fast. */
export function PresentMenu({ dashboards, current, disabled, onStart }: {
  dashboards: Dashboard[];
  current: Dashboard;
  disabled: boolean;
  onStart: (plan: PresentPlan) => void;
}) {
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<PresentScope>("dashboard");
  const [seconds, setSeconds] = useState(30);
  const root = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const count = (value: PresentScope) => new Set(slidesOf(dashboards, current, value).map((slide) => slide.dashboardId)).size;
  const slides = slidesOf(dashboards, current, scope);
  return (
    <div className="refresh-group" ref={root}>
      <button type="button" className="btn subtle" disabled={disabled} aria-expanded={open} title="Show dashboards full size and in turn" onClick={() => setOpen((value) => !value)}>Present</button>
      {open && (
        <div className="refresh-menu present-menu">
          <span className="refresh-menu-heading">Show</span>
          {([["dashboard", "This dashboard"], ["folder", `This folder (${count("folder")})`], ["all", `All dashboards (${count("all")})`]] as const).map(([value, label]) => (
            <button type="button" key={value} aria-pressed={scope === value} className={scope === value ? "active" : ""} onClick={() => setScope(value)}>{label}</button>
          ))}
          <span className="refresh-menu-heading">Move on every</span>
          {SECONDS.map((value) => (
            <button type="button" key={value} aria-pressed={seconds === value} className={seconds === value ? "active" : ""} onClick={() => setSeconds(value)}>{every(value)}</button>
          ))}
          <button type="button" className="btn primary present-start" disabled={!slides.length} onClick={() => { setOpen(false); onStart({ slides, seconds }); }}>Start</button>
        </div>
      )}
    </div>
  );
}

/** Moves through the slides, first down a long one, and shows its controls when the pointer moves. */
export function PresentBar({ plan, current, scroller, onShow, onExit }: {
  plan: PresentPlan;
  current: { dashboardId: string; tabId: string };
  scroller: RefObject<HTMLElement | null>;
  onShow: (slide: Slide) => void;
  onExit: () => void;
}) {
  const [playing, setPlaying] = useState(true);
  const [awake, setAwake] = useState(true);
  const [step, setStep] = useState(0);
  const { slides, seconds } = plan;
  const index = Math.max(0, slides.findIndex((slide) => slide.dashboardId === current.dashboardId && slide.tabId === current.tabId));

  function go(to: number) {
    scroller.current?.scrollTo({ top: 0 });
    onShow(slides[(to + slides.length) % slides.length]);
    setStep((value) => value + 1);
  }

  function advance() {
    const node = scroller.current;
    if (node && node.scrollTop + node.clientHeight < node.scrollHeight - 8) {
      node.scrollBy({ top: node.clientHeight * 0.85, behavior: "smooth" });
      setStep((value) => value + 1);
    } else {
      go(index + 1);
    }
  }

  const latest = useRef({ advance, go, onExit, index });
  useLayoutEffect(() => { latest.current = { advance, go, onExit, index }; });

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => latest.current.advance(), seconds * 1000);
    return () => window.clearTimeout(timer);
  }, [playing, seconds, step]);

  useEffect(() => {
    let timer = 0;
    const wake = () => {
      setAwake(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setAwake(false), 2500);
    };
    const onKey = (event: KeyboardEvent) => {
      const typing = event.target instanceof Element && event.target.closest("input, select, textarea");
      if (event.key === "Escape") latest.current.onExit();
      else if (typing) return;
      else if (event.key === "ArrowRight") latest.current.go(latest.current.index + 1);
      else if (event.key === "ArrowLeft") latest.current.go(latest.current.index - 1);
    };
    // DBX may not let a plugin fill the screen; then the presentation fills the plugin tab.
    const onFullscreen = () => { if (!document.fullscreenElement) latest.current.onExit(); };
    wake();
    document.addEventListener("pointermove", wake);
    document.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", wake);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFullscreen);
    };
  }, []);

  return (
    <div className={`present-bar${awake || !playing ? " awake" : ""}`} role="toolbar" aria-label="Presentation">
      <button type="button" aria-label="Previous" disabled={slides.length < 2} onClick={() => go(index - 1)}>‹</button>
      <button type="button" onClick={() => setPlaying((value) => !value)}>{playing ? "Pause" : "Play"}</button>
      <button type="button" aria-label="Next" disabled={slides.length < 2} onClick={() => go(index + 1)}>›</button>
      <span>{index + 1} / {slides.length}</span>
      <button type="button" onClick={onExit}>Exit (Esc)</button>
    </div>
  );
}
