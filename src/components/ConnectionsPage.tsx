import { useState } from "react";
import { uid } from "../dashboard";
import { connectionEditError, sameName, suggestConnection } from "../lib/connections";
import type { BiConnectionEdit, ConnectionSource } from "../lib/connections";
import type { BiConnection, DbConnection } from "../types";
import { ConnectionName, ConnectionSelect, ConnectionTable, DatabaseInput, LinkStatus, RowActions, sourceLabel, Usage, WorkspacePage } from "./ConnectionTable";
import { PencilIcon, TrashIcon } from "./icons";

interface ConnectionsPageProps {
  biConnections: BiConnection[];
  sources: ConnectionSource[];
  connections: DbConnection[];
  databaseOptions: Record<string, string[]>;
  onLoadDatabases: (connectionId: string) => void;
  onToggleSidebar: () => void;
  onReload: () => Promise<void>;
  onSave: (edits: BiConnectionEdit[], removedIds: string[], choices: Record<string, string>) => void;
}

const without = <T,>(items: Record<string, T>, key: string) => {
  const { [key]: _gone, ...rest } = items;
  return rest;
};

/** Creates BITools connections and links them to DBX connections. Every row is saved on its own. */
export default function ConnectionsPage({
  biConnections, sources, connections, databaseOptions, onLoadDatabases, onToggleSidebar, onReload, onSave,
}: ConnectionsPageProps) {
  /** Rows being edited, by id, including new ones. */
  const [drafts, setDrafts] = useState<Record<string, BiConnectionEdit>>({});
  /** DBX connections chosen for direct rows being edited, by source key. */
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [removing, setRemoving] = useState("");
  const [error, setError] = useState({ id: "", text: "" });

  const savedOf = (id: string) => biConnections.find((bi) => bi.id === id);
  const rows: BiConnectionEdit[] = [
    ...biConnections.map((bi) => drafts[bi.id] ?? bi),
    ...Object.values(drafts).filter((draft) => !savedOf(draft.id)),
  ];
  const direct = sources.filter((source) => !source.alias && !rows.some((row) => row.from === source.key));
  const exists = (id: string) => connections.some((conn) => conn.id === id);
  const choiceOf = (source: ConnectionSource) => picked[source.key] ?? suggestConnection(source, connections);
  const currentOf = (source: ConnectionSource) => exists(source.id) ? source.id : "";
  const usedBy = (row: BiConnectionEdit) => sources.find((item) => item.key === (row.from ?? `bi:${row.id}`));

  function patch(row: BiConnectionEdit, change: Partial<BiConnection>) {
    setError({ id: "", text: "" });
    setDrafts((prev) => ({ ...prev, [row.id]: { ...row, ...change } }));
  }

  function add(change: Partial<BiConnectionEdit> = {}) {
    const base = change.name || "New connection";
    let name = base;
    for (let count = 2; rows.some((row) => sameName(row.name, name)); count += 1) name = `${base} ${count}`;
    const id = uid("connection");
    setDrafts((prev) => ({ ...prev, [id]: { id, connectionId: "", database: "", ...change, name } }));
  }

  function cancel(row: BiConnectionEdit) {
    setError({ id: "", text: "" });
    setRemoving("");
    setDrafts((prev) => without(prev, row.id));
  }

  function save(row: BiConnectionEdit) {
    const text = connectionEditError([...biConnections.filter((bi) => bi.id !== row.id), row]);
    if (text) { setError({ id: row.id, text }); return; }
    onSave([row], [], {});
    cancel(row);
  }

  function remove(row: BiConnectionEdit) {
    onSave([], [row.id], {});
    cancel(row);
  }

  const pick = (source: ConnectionSource, id: string) => setPicked((prev) => ({ ...prev, [source.key]: id }));

  function saveDirect(source: ConnectionSource) {
    onSave([], [], { [source.key]: choiceOf(source) });
    setPicked((prev) => without(prev, source.key));
  }

  return (
    <WorkspacePage
      title="Connections"
      onToggleSidebar={onToggleSidebar}
      actions={(
        <>
          <button type="button" className="btn subtle" onClick={() => void onReload()}>Reload DBX list</button>
          <button type="button" className="btn subtle" onClick={() => add()}>+ New connection</button>
        </>
      )}
    >
      <ConnectionTable nameLabel="Name">
        {rows.map((row) => {
          const editing = row.id in drafts;
          return (
            <tr key={row.id} className="map-row">
              <td>
                <div className="conn-name">
                  <LinkStatus linked={exists(row.connectionId)} />
                  {editing ? (
                    <input
                      autoFocus
                      aria-label="BITools connection name"
                      value={row.name}
                      maxLength={100}
                      onChange={(event) => patch(row, { name: event.currentTarget.value })}
                    />
                  ) : <strong>{row.name}</strong>}
                </div>
                {error.id === row.id && <p className="conn-error" role="alert">{error.text}</p>}
              </td>
              <td>
                {editing ? (
                  <ConnectionSelect
                    label={row.name}
                    value={row.connectionId}
                    emptyLabel="Choose a DBX connection"
                    connections={connections}
                    onChange={(connectionId) => patch(row, { connectionId })}
                  />
                ) : <ConnectionName id={row.connectionId} connections={connections} />}
              </td>
              <td>
                {editing ? (
                  <DatabaseInput
                    label={row.name}
                    value={row.database}
                    connectionId={exists(row.connectionId) ? row.connectionId : ""}
                    databaseOptions={databaseOptions}
                    onChange={(database) => patch(row, { database })}
                    onLoadDatabases={onLoadDatabases}
                  />
                ) : row.database || <span className="conn-muted">Default database</span>}
              </td>
              <td>
                {removing === row.id
                  ? <span className="conn-muted">Its panels keep using the DBX connection.</span>
                  : <Usage source={usedBy(row)} />}
              </td>
              <td>
                {removing === row.id ? (
                  <RowActions label={row.name} confirm="Remove" onCancel={() => setRemoving("")} onConfirm={() => remove(row)} />
                ) : editing ? (
                  <RowActions label={row.name} confirm="Save" onCancel={() => cancel(row)} onConfirm={() => save(row)} />
                ) : (
                  <div className="conn-row-actions">
                    <button type="button" className="icon-btn" aria-label={`Edit ${row.name}`} title="Edit" onClick={() => patch(row, {})}><PencilIcon /></button>
                    <button type="button" className="icon-btn" aria-label={`Remove ${row.name}`} title="Remove" onClick={() => setRemoving(row.id)}><TrashIcon /></button>
                  </div>
                )}
              </td>
            </tr>
          );
        })}
        {!rows.length && <tr><td colSpan={5} className="conn-empty">No BITools connections yet. Create one, or convert the panels below.</td></tr>}
      </ConnectionTable>

      {direct.length > 0 && (
        <ConnectionTable
          title="Panels linked directly to DBX"
          note="Convert these so their panels follow a BITools connection."
          nameLabel="Saved connection"
        >
          {direct.map((source) => (
            <tr key={source.key} className="map-row">
              <td>
                <div className="conn-name">
                  <LinkStatus linked={!!currentOf(source)} />
                  <strong title={source.id || undefined}>{sourceLabel(source)}</strong>
                </div>
              </td>
              <td>
                {source.key in picked ? (
                  <ConnectionSelect
                    label={sourceLabel(source)}
                    value={choiceOf(source)}
                    emptyLabel="Choose a DBX connection"
                    connections={connections}
                    onChange={(id) => pick(source, id)}
                  />
                ) : <ConnectionName id={source.id} connections={connections} />}
              </td>
              <td className="conn-muted">{source.databases.join(", ") || "Default database"}</td>
              <td><Usage source={source} /></td>
              <td>
                {source.key in picked ? (
                  <RowActions
                    label={sourceLabel(source)}
                    confirm="Save"
                    disabled={!choiceOf(source)}
                    onCancel={() => setPicked((prev) => without(prev, source.key))}
                    onConfirm={() => saveDirect(source)}
                  />
                ) : (
                  <div className="conn-row-actions">
                    <button type="button" className="icon-btn" aria-label={`Edit ${sourceLabel(source)}`} title="Edit" onClick={() => pick(source, choiceOf(source))}><PencilIcon /></button>
                    <button
                      type="button"
                      className="btn subtle small"
                      aria-label={`Make BITools connection from ${sourceLabel(source)}`}
                      onClick={() => add({
                        from: source.key,
                        name: source.name,
                        connectionId: choiceOf(source),
                        database: source.sharedDatabase,
                      })}
                    >Convert</button>
                  </div>
                )}
              </td>
            </tr>
          ))}
        </ConnectionTable>
      )}
    </WorkspacePage>
  );
}
