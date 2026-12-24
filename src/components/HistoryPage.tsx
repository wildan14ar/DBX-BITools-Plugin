import { useEffect, useState } from "react";
import { listVersions } from "../lib/history";
import type { DashboardVersion } from "../lib/history";
import type { Dashboard } from "../types";
import { WorkspacePage } from "./ConnectionTable";

interface HistoryPageProps {
  dashboards: Dashboard[];
  /** True while a dashboard is being edited; restoring would discard those changes. */
  editing: boolean;
  onRestore: (version: DashboardVersion) => Promise<void>;
  onToggleSidebar: () => void;
}

const when = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Earlier versions of every dashboard, including deleted ones. */
export default function HistoryPage({ dashboards, editing, onRestore, onToggleSidebar }: HistoryPageProps) {
  const [versions, setVersions] = useState<DashboardVersion[] | null>(null);
  const [error, setError] = useState("");
  const [restoring, setRestoring] = useState("");

  useEffect(() => {
    let closed = false;
    listVersions()
      .then((list) => { if (!closed) setVersions(list); })
      .catch((reason: unknown) => { if (!closed) setError(reason instanceof Error ? reason.message : String(reason)); });
    return () => { closed = true; };
  }, []);

  async function restore(version: DashboardVersion) {
    setRestoring(version.id);
    await onRestore(version);
    setRestoring("");
  }

  const empty = versions ? "No earlier versions yet. They are kept from the next change on." : "Loading…";
  return (
    <WorkspacePage title="History" onToggleSidebar={onToggleSidebar} actions={null}>
      <section className="conn-section">
        <p>The last 20 versions of each dashboard, kept whenever you or an AI tool changes or deletes it. Restoring one keeps the current version here too.</p>
        {editing && <p>Save or cancel your edit before restoring a version.</p>}
        {error ? <p className="conn-alert" role="alert">History is not available: {error}</p> : (
          <div className="conn-table-wrap">
            <table className="conn-table">
              <thead><tr><th>Dashboard</th><th>Version until</th><th>Replaced by</th><th>Charts</th><th aria-label="Actions" /></tr></thead>
              <tbody>
                {!versions?.length && <tr><td colSpan={5} className="conn-empty">{empty}</td></tr>}
                {versions?.map((version) => (
                  <tr key={version.id}>
                    <td>
                      {version.title}
                      {!dashboards.some((dashboard) => dashboard.id === version.dashboardId) && <span className="conn-muted"> · deleted</span>}
                    </td>
                    <td>{when(version.savedAt)}</td>
                    <td>{version.source === "ai" ? "AI tool" : "You"}</td>
                    <td>{version.panels}</td>
                    <td>
                      <div className="conn-row-actions">
                        <button type="button" className="btn subtle small" disabled={editing || !!restoring} onClick={() => void restore(version)}>
                          {restoring === version.id ? "Restoring…" : "Restore"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </WorkspacePage>
  );
}
