import { useState } from "react";
import { suggestConnection } from "../lib/connections";
import type { ConnectionSource } from "../lib/connections";
import type { DbConnection } from "../types";
import { ConnectionSelect, ConnectionTable, DatabaseInput, LinkStatus, sourceLabel, Usage, WorkspacePage } from "./ConnectionTable";

export interface ConnectionMapRequest {
  mode: "full" | "dashboard";
  sources: ConnectionSource[];
}

interface ConnectionMapPageProps extends ConnectionMapRequest {
  connections: DbConnection[];
  databaseOptions: Record<string, string[]>;
  onLoadDatabases: (connectionId: string) => void;
  onToggleSidebar: () => void;
  onReload: () => Promise<void>;
  onCancel: () => void;
  onApply: (choices: Record<string, string>, databases: Record<string, string>) => Promise<void>;
}

/** Shown before an import: links the backup's connections to the ones in this DBX. */
export default function ConnectionMapPage({
  mode, sources, connections, databaseOptions, onLoadDatabases, onToggleSidebar, onReload, onCancel, onApply,
}: ConnectionMapPageProps) {
  /** Only what the user picked; everything else follows the suggestion. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [databases, setDatabases] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const choices = Object.fromEntries(
    sources.map((source) => [source.key, picked[source.key] ?? suggestConnection(source, connections)])
  );
  const open = sources.filter((source) => !choices[source.key]).length;

  async function run(task: () => Promise<void>) {
    setBusy(true);
    try { await task(); } finally { setBusy(false); }
  }

  return (
    <WorkspacePage
      title="Match connections"
      onToggleSidebar={onToggleSidebar}
      actions={(
        <>
          <button type="button" className="btn subtle" disabled={busy} onClick={() => void run(onReload)}>Reload DBX list</button>
          <button type="button" className="btn subtle" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy} onClick={() => void run(() => onApply(choices, databases))}>Import</button>
        </>
      )}
    >
      {mode === "full" && <p className="conn-alert">Importing replaces all dashboards, folders and BITools connections you have now.</p>}
      <ConnectionTable
        title={open ? `${open} of ${sources.length} not matched` : "All connections matched"}
        note={`Choose the DBX connection each one in this ${mode === "full" ? "backup" : "dashboard"} should use here. Panels without one show an error until you choose. Missing one? Create it in DBX, then reload the list.`}
        nameLabel="Saved as"
      >
        {sources.map((source) => (
          <tr key={source.key} className="map-row">
            <td>
              <div className="conn-name">
                <LinkStatus linked={!!choices[source.key]} />
                <div className="conn-usage">
                  <strong title={source.id || undefined}>{sourceLabel(source)}</strong>
                  <span className="conn-muted">
                    {source.alias ? `BITools connection${source.name ? `, was linked to ${source.name}` : ""}` : source.dialect}
                  </span>
                </div>
              </div>
            </td>
            <td>
              <ConnectionSelect
                label={sourceLabel(source)}
                value={choices[source.key]}
                emptyLabel="Choose later"
                connections={connections}
                onChange={(id) => setPicked((prev) => ({ ...prev, [source.key]: id }))}
              />
            </td>
            <td className="conn-muted">
              {source.alias ? (
                <DatabaseInput
                  label={sourceLabel(source)}
                  value={databases[source.key] ?? source.databases[0] ?? ""}
                  connectionId={choices[source.key]}
                  databaseOptions={databaseOptions}
                  onChange={(name) => setDatabases((prev) => ({ ...prev, [source.key]: name }))}
                  onLoadDatabases={onLoadDatabases}
                />
              ) : source.databases.join(", ") || "Default database"}
            </td>
            <td><Usage source={source} /></td>
            <td />
          </tr>
        ))}
        {!sources.length && <tr><td colSpan={5} className="conn-empty">No panel in this backup uses a connection.</td></tr>}
      </ConnectionTable>
    </WorkspacePage>
  );
}
