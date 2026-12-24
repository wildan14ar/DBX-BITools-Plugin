import type { QueryResult } from "../../types";

export default function RunMeta({ result }: { result?: QueryResult }) {
  if (!result || (result.elapsedMs === undefined && !result.truncated)) return null;
  const ms = result.elapsedMs ?? 0;
  const time = ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
  if (result.truncated) {
    const rows = result.rows.length.toLocaleString();
    return (
      <span
        className="run-meta partial"
        title={`Only the first ${rows} rows were loaded, so totals can be too low. Group the data in SQL, or raise "Rows to load" in Chart Config. Query ${time}.`}
      >⚠ First {rows} rows</span>
    );
  }
  return (
    <span className="run-meta" title={`Query ${time}`}>
      <span className="run-meta-dot" />
      {time}
    </span>
  );
}
