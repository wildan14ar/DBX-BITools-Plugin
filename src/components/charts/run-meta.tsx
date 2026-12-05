import type { QueryResult } from "../../types";

export default function RunMeta({ result }: { result?: QueryResult }) {
  if (!result || result.elapsedMs === undefined) return null;
  const ms = result.elapsedMs;
  const time = ms < 1000 ? `${Math.round(ms)}ms` : `${(ms / 1000).toFixed(1)}s`;
  return (
    <span
      className="run-meta"
      title={result.truncated ? `Query ${time} · hasil dipotong` : `Query ${time}`}
    >
      <span className="run-meta-dot" />
      {time}{result.truncated ? " · dipotong" : ""}
    </span>
  );
}
