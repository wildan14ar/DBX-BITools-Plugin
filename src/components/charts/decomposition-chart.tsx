import { Fragment, useMemo, useState } from "react";
import type { ChangeEvent } from "react";
import { paletteColors } from "../../lib/chart-colors";
import { useChartColors } from "../../lib/chart-theme";
import { resultColumns, resultRows } from "../../lib/chart";
import { nextSplit, openingPath, partsBy, rowsUnder, splitColumns, totalOf } from "../../lib/decomposition";
import type { Part, Step } from "../../lib/decomposition";
import { formatNumber } from "../../lib/format";
import type { PanelConfig, QueryResult } from "../../types";
import EmptyState from "./empty-state";

/** More parts than this are not worth reading one by one. */
const MAX_PARTS = 100;

/** Takes a total apart step by step: every column splits the part picked in the one before it. */
export default function DecompositionChart({ config, result }: { config: PanelConfig; result?: QueryResult }) {
  const theme = useChartColors();
  const color = paletteColors(theme, config.palette).series[0];
  const columns = useMemo(() => resultColumns(result), [result]);
  const rows = useMemo(() => resultRows(result), [result]);
  const opening = useMemo(() => openingPath(config, rows, columns), [config, rows, columns]);
  /** What someone opened; null as long as the chart is as it was made. */
  const [own, setOwn] = useState<Step[] | null>(null);
  const splits = useMemo(() => splitColumns(config, rows, columns), [config, rows, columns]);
  if (!rows.length) return <EmptyState />;
  if (!splits.length) return <EmptyState label="Add a column to split by" />;

  const compared = (config.compareColumn ?? -1) >= 0;
  const write = (value: number) => formatNumber(Number(value.toFixed(6)), config.format ?? {});
  // Other data may no longer have a column or a part that was opened.
  const path: Step[] = [];
  for (const step of own ?? opening) {
    if (!splits.includes(step.column)) break;
    const known = partsBy(config, rowsUnder(rows, path), columns, step.column).some((part) => part.name === step.picked);
    path.push(known ? step : { ...step, picked: "" });
    if (!known) break;
  }
  const total = totalOf(config, rows, columns);

  function pick(level: number, name: string) {
    const step = path[level];
    const before = path.slice(0, level);
    if (step.picked === name) return setOwn([...before, { ...step, picked: "" }]);
    const next = [...before, { ...step, picked: name }];
    const left = splits.filter((column) => !next.some((item) => item.column === column));
    const column = nextSplit(config, rowsUnder(rows, next), columns, left);
    setOwn(column === undefined ? next : [...next, { column, picked: "" }]);
  }

  const verdict = (difference: number) => (difference === 0 ? "" : (difference > 0) !== (config.lowerIsBetter ?? false) ? " good" : " bad");

  function change(part: Part) {
    if (!compared) return null;
    const difference = part.value - part.before;
    const good = verdict(difference);
    const share = part.before ? ` (${formatNumber(difference / Math.abs(part.before), { style: "ratio", decimals: 1, locale: config.format?.locale })})` : "";
    return <span className={`bi-split-change${good}`}>{difference > 0 ? "▲" : difference < 0 ? "▼" : "="} {write(Math.abs(difference))}{share}</span>;
  }

  return (
    <div className="bi-split">
      <div className="bi-split-root">
        <span className="bi-split-name">{total.name}</span>
        <b>{write(total.value)}</b>
        {change(total)}
        {own && <button type="button" className="bi-split-reset no-export" title="Back to the start" onClick={() => setOwn(null)}>⟲ Reset</button>}
      </div>
      {path.map((step, level) => {
        const parts = partsBy(config, rowsUnder(rows, path.slice(0, level)), columns, step.column);
        const weight = (part: Part) => Math.abs(compared ? part.value - part.before : part.value);
        const most = weight(parts[0]) || 1;
        const taken = path.slice(0, level).map((item) => item.column);
        const choices = splits.filter((column) => !taken.includes(column));
        return (
          <Fragment key={level}>
            <span className="bi-split-arrow" aria-hidden="true">›</span>
            <div className="bi-split-level">
              <select
                aria-label={`Split level ${level + 1} by`} value={step.column}
                onChange={(event: ChangeEvent<HTMLSelectElement>) => setOwn([...path.slice(0, level), { column: Number(event.currentTarget.value), picked: "" }])}
              >
                {choices.map((column) => <option key={column} value={column}>{columns[column] || `Column ${column + 1}`}</option>)}
              </select>
              <div className="bi-split-parts">
                {parts.slice(0, MAX_PARTS).map((part) => (
                  <button key={part.name} type="button" className={`bi-split-part${part.name === step.picked ? " picked" : ""}`} aria-pressed={part.name === step.picked} title={part.name} onClick={() => pick(level, part.name)}>
                    <span className="bi-split-line"><span className="bi-split-name">{part.name}</span><b>{write(part.value)}</b></span>
                    {/* With a comparison the bar is the change, so it has the color of the change. */}
                    <span className={`bi-split-track${compared ? verdict(part.value - part.before) : ""}`}><span style={{ width: `${Math.max(1, (weight(part) / most) * 100)}%`, ...(compared ? {} : { background: color }) }} /></span>
                    {change(part)}
                  </button>
                ))}
                {parts.length > MAX_PARTS && <span className="bi-split-more">and {(parts.length - MAX_PARTS).toLocaleString()} more</span>}
              </div>
            </div>
          </Fragment>
        );
      })}
    </div>
  );
}
