import { useEffect, useId } from "react";
import type { ReactNode } from "react";
import type { ConnectionSource } from "../lib/connections";
import type { DbConnection } from "../types";
import { SidebarIcon } from "./icons";

/** A full-size page: title and actions in the top bar, content below it. */
export function WorkspacePage({ title, onToggleSidebar, actions, children }: {
  title: string;
  onToggleSidebar: () => void;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="workspace conn-page" aria-labelledby="page-title">
      <header className="topbar">
        <button type="button" className="crumb home" aria-label="Toggle sidebar" title="Toggle sidebar" onClick={onToggleSidebar}><SidebarIcon /></button>
        <h1 id="page-title" className="doc-title view">{title}</h1>
        <div className="top-actions">{actions}</div>
      </header>
      <main className="conn-content">{children}</main>
    </section>
  );
}

export function ConnectionTable({ title, note, nameLabel, children }: {
  title?: string;
  note?: string;
  nameLabel: string;
  children: ReactNode;
}) {
  return (
    <section className="conn-section">
      {title && <h2>{title}</h2>}
      {note && <p>{note}</p>}
      <div className="conn-table-wrap">
        <table className="conn-table">
          <thead>
            <tr><th>{nameLabel}</th><th>DBX connection</th><th>Database</th><th>Used by</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody>{children}</tbody>
        </table>
      </div>
    </section>
  );
}

export function sourceLabel(source: ConnectionSource): string {
  return source.alias ?? (source.name || (source.id ? "Unknown connection" : "No connection chosen"));
}

export function Usage({ source }: { source?: ConnectionSource }) {
  if (!source?.panels) return <span className="conn-muted">Not used yet</span>;
  return (
    <div className="conn-usage">
      <span>{source.panels} {source.panels === 1 ? "panel" : "panels"}</span>
      <span className="conn-muted" title={source.dashboards.join(", ")}>{source.dashboards.join(", ")}</span>
    </div>
  );
}

/** Cancel and confirm for one row. */
export function RowActions({ label, confirm, disabled, onCancel, onConfirm }: {
  label: string;
  confirm: "Save" | "Remove";
  disabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="conn-row-actions">
      <button type="button" className="btn subtle small" aria-label={`Cancel ${label}`} onClick={onCancel}>Cancel</button>
      <button type="button" className="btn primary small" aria-label={`${confirm} ${label}`} disabled={disabled} onClick={onConfirm}>{confirm}</button>
    </div>
  );
}

/** Shows at a glance whether a row leads to a DBX connection. */
export function LinkStatus({ linked }: { linked: boolean }) {
  const label = linked ? "Linked" : "Not linked";
  return <span className={`conn-dot${linked ? " linked" : ""}`} role="img" aria-label={label} title={label} />;
}

/** The DBX connection of a row that is not being edited. */
export function ConnectionName({ id, connections }: { id: string; connections: DbConnection[] }) {
  const conn = connections.find((item) => item.id === id);
  return conn ? <>{conn.name} ({conn.dialect ?? conn.dbType})</> : <span className="conn-muted">Not linked</span>;
}

export function ConnectionSelect({ label, value, emptyLabel, connections, onChange }: {
  label: string;
  value: string;
  emptyLabel: string;
  connections: DbConnection[];
  onChange: (connectionId: string) => void;
}) {
  return (
    <select
      aria-label={`DBX connection for ${label}`}
      value={connections.some((conn) => conn.id === value) ? value : ""}
      onChange={(event) => onChange(event.currentTarget.value)}
    >
      <option value="">{emptyLabel}</option>
      {connections.map((conn) => (
        <option key={conn.id} value={conn.id}>
          {conn.name} ({conn.dialect ?? conn.dbType}){conn.connected === false ? " · offline" : ""}
        </option>
      ))}
    </select>
  );
}

/** Free text with suggestions: an offline connection cannot list its databases. */
export function DatabaseInput({ label, value, connectionId, databaseOptions, onChange, onLoadDatabases }: {
  label: string;
  value: string;
  connectionId: string;
  databaseOptions: Record<string, string[]>;
  onChange: (database: string) => void;
  onLoadDatabases: (connectionId: string) => void;
}) {
  const listId = useId();
  useEffect(() => { if (connectionId) onLoadDatabases(connectionId); }, [connectionId]);
  return (
    <>
      <input
        aria-label={`Database for ${label}`}
        list={listId}
        placeholder="Default database"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <datalist id={listId}>
        {(databaseOptions[connectionId] ?? []).map((name) => <option key={name} value={name} />)}
      </datalist>
    </>
  );
}
