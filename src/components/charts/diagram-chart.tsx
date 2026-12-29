import { useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { paletteColors } from "../../lib/chart-colors";
import { registerChart } from "../../lib/chart-registry";
import { useChartColors, useTextColor } from "../../lib/chart-theme";
import { drawDiagram, fillDiagram } from "../../lib/diagram";
import { fillsDiagram } from "../../lib/diagram-default";
import type { DrawnDiagram } from "../../lib/diagram";
import type { PanelConfig, QueryResult } from "../../types";
import EmptyState from "./empty-state";

const MAX_ZOOM = 20;
/** A small diagram is not blown up to fill a large panel. */
const MAX_FIT = 1.5;
const CENTERED = { zoom: 1, x: 0, y: 0 };

/** Kept free for the zoom buttons, in pixels. */
const BUTTONS_WIDTH = 28;

/** What came of drawing one text; `text` tells whether it is still the current one. */
type Outcome = { key: string; drawn?: DrawnDiagram; error?: string };

export default function DiagramChart({ config, result, onDrawn }: {
  config: PanelConfig;
  result?: QueryResult;
  /** Tells how the drawing went: the error, or null. */
  onDrawn?: (error: string | null) => void;
}) {
  const theme = useChartColors();
  const textColor = useTextColor();
  const colors = useMemo(() => paletteColors(theme, config.palette), [theme, config.palette]);
  const template = config.diagram ?? "";
  const empty = fillsDiagram(template) && !result?.rows?.length;
  const filled = useMemo(() => {
    if (empty) return { text: "" };
    try { return { text: fillDiagram(template, result) }; } catch (error) { return { text: "", error: (error as Error).message }; }
  }, [template, result, empty]);
  const key = JSON.stringify([filled.text, colors, textColor]);

  const [outcome, setOutcome] = useState<Outcome>({ key: "" });
  useEffect(() => {
    if (empty || filled.error) return;
    let current = true;
    const finish = (next: Omit<Outcome, "key">) => { if (current) setOutcome({ key, ...next }); };
    drawDiagram(filled.text, colors, textColor)
      .then((drawn) => finish({ drawn }), (error: Error) => finish({ error: error.message }));
    return () => { current = false; };
  }, [key, empty, filled.error]);

  const error = filled.error ?? (outcome.key === key ? outcome.error : undefined);
  const done = !empty && (!!filled.error || outcome.key === key);
  const report = useRef(onDrawn);
  useEffect(() => { report.current = onDrawn; });
  // Again for every result, because the run of the query is reported as well.
  useEffect(() => { if (done) report.current?.(error ?? null); }, [done, error, key, result]);

  if (empty) return <EmptyState />;
  if (error) return <div className="bi-diagram-error" role="alert"><b>This diagram could not be drawn.</b><pre>{error}</pre></div>;
  if (!outcome.drawn) return <div className="bi-map" data-animating />;
  return <Picture drawn={outcome.drawn} settled={outcome.key === key} buttons={config.roam ?? true} />;
}

const loadPicture = (source: string) => new Promise<HTMLImageElement | undefined>((resolve) => {
  const picture = new Image();
  picture.onload = () => resolve(picture);
  picture.onerror = () => resolve(undefined);
  picture.src = source;
});

/** An SVG shown as a picture cannot run scripts, open links or load anything. */
function Picture({ drawn, settled, buttons }: { drawn: DrawnDiagram; settled: boolean; buttons: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState(CENTERED);
  const [loaded, setLoaded] = useState("");
  const source = useMemo(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawn.svg)}`, [drawn.svg]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const room = Math.max(1, size.width - (buttons ? BUTTONS_WIDTH : 0));
  const fit = Math.min(MAX_FIT, room / drawn.width, size.height / drawn.height);
  const width = drawn.width * fit * view.zoom;
  const height = drawn.height * fit * view.zoom;
  /** Keeps the diagram within reach: it cannot be moved out of the panel. */
  const place = (next: typeof CENTERED) => {
    const most = (whole: number, space: number) => Math.max(0, (whole * fit * next.zoom - space) / 2);
    const [x, y] = [most(drawn.width, room), most(drawn.height, size.height)];
    return { zoom: next.zoom, x: Math.min(x, Math.max(-x, next.x)), y: Math.min(y, Math.max(-y, next.y)) };
  };
  const shown = place(view);
  const left = (room - width) / 2 + shown.x;
  const top = (size.height - height) / 2 + shown.y;
  const zoomBy = (factor: number) => setView(() => {
    const zoom = Math.min(MAX_ZOOM, Math.max(1, shown.zoom * factor));
    return place({ zoom, x: shown.x * zoom / shown.zoom, y: shown.y * zoom / shown.zoom });
  });

  const frame = useRef({ left, top, width, height, source });
  frame.current = { left, top, width, height, source };
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    return registerChart({
      element,
      resize: () => undefined,
      vector: true,
      render: async (pixelRatio) => {
        // A picture of its own: the one on the page may just be loading again.
        const at = frame.current;
        const picture = await loadPicture(at.source);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(element.clientWidth * pixelRatio));
        canvas.height = Math.max(1, Math.round(element.clientHeight * pixelRatio));
        const context = canvas.getContext("2d");
        if (!context || !picture) return undefined;
        context.drawImage(picture, at.left * pixelRatio, at.top * pixelRatio, at.width * pixelRatio, at.height * pixelRatio);
        return canvas;
      },
    });
  }, []);

  const movable = buttons && shown.zoom > 1;
  const move = (event: PointerEvent) => {
    if (!drag.current) return;
    const [x, y] = [event.clientX - drag.current.x, event.clientY - drag.current.y];
    drag.current = { x: event.clientX, y: event.clientY };
    setView((now) => place({ ...now, x: now.x + x, y: now.y + y }));
  };
  const stop = () => { drag.current = null; };

  return (
    <div className="bi-map" ref={box} data-animating={settled && loaded === source && size.width ? undefined : ""}>
      <div
        className={`bi-diagram${movable ? " movable" : ""}`}
        onPointerDown={(event) => {
          if (!movable || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={move}
        onPointerUp={stop}
        onPointerCancel={stop}
      >
        <img className="no-export" src={source} alt="Diagram" draggable={false} style={{ left, top, width, height }} onLoad={() => setLoaded(source)} />
      </div>
      {buttons && (
        <div className="bi-map-controls no-export" role="group" aria-label="Zoom the diagram">
          <button type="button" title="Zoom in" aria-label="Zoom in" onClick={() => zoomBy(1.5)}>+</button>
          <button type="button" title="Zoom out" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.5)}>−</button>
          <button type="button" title="Reset the view" aria-label="Reset the view" onClick={() => setView(CENTERED)}>⟲</button>
        </div>
      )}
    </div>
  );
}
