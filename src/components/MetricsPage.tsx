import { useState } from "react";
import { uid } from "../dashboard";
import { notify } from "../lib/notify";
import type { Dashboard, Metric } from "../types";
import { RowActions, WorkspacePage } from "./ConnectionTable";
import { PencilIcon, TrashIcon } from "./icons";

interface MetricsPageProps {
  metrics: Metric[];
  dashboards: Dashboard[];
  /** True while a dashboard is being edited; its Cancel would undo changes made here. */
  editing: boolean;
  onSave: (metric: Metric) => void;
  onRemove: (id: string) => void;
  onToggleSidebar: () => void;
}

/** The company's own definitions, which charts and AI tools refer to. */
export default function MetricsPage({ metrics, dashboards, editing, onSave, onRemove, onToggleSidebar }: MetricsPageProps) {
  const [draft, setDraft] = useState<Metric | null>(null);
  const [removing, setRemoving] = useState("");
  const isNew = !!draft && !metrics.some((metric) => metric.id === draft.id);
  const taken = !!draft && metrics.some((metric) => metric.id !== draft.id && metric.name.toLowerCase() === draft.name.trim().toLowerCase());
  const used = (id: string) => dashboards.flatMap((dashboard) => dashboard.panels).filter((panel) => panel.config.metric === id).length;

  function form(metric: Metric) {
    const patch = (change: Partial<Metric>) => setDraft({ ...metric, ...change });
    return (
      <tr key={metric.id}>
        <td>
          <input autoFocus aria-label="Metric name" placeholder="Net sales" maxLength={100} value={metric.name} onChange={(event) => patch({ name: event.currentTarget.value })} />
        </td>
        <td><textarea aria-label="Definition" rows={3} maxLength={1000} placeholder="What it counts, and what it leaves out" value={metric.definition} onChange={(event) => patch({ definition: event.currentTarget.value })} /></td>
        <td><textarea aria-label="SQL" rows={3} maxLength={4000} spellCheck={false} placeholder="SUM(amount) - SUM(discount)" value={metric.sql ?? ""} onChange={(event) => patch({ sql: event.currentTarget.value })} /></td>
        <td>
          <div className="metric-goal">
            <input aria-label="Unit" placeholder="Unit: IDR" maxLength={40} value={metric.unit ?? ""} onChange={(event) => patch({ unit: event.currentTarget.value })} />
            <input aria-label="Target" placeholder="Target: 5 bn a month" maxLength={200} value={metric.target ?? ""} onChange={(event) => patch({ target: event.currentTarget.value })} />
            <label><input type="checkbox" checked={!!metric.lowerIsBetter} onChange={(event) => patch({ lowerIsBetter: event.currentTarget.checked || undefined })} /> Lower is better</label>
          </div>
        </td>
        <td>
          <RowActions label={metric.name || "metric"} confirm="Save" disabled={!metric.name.trim() || !metric.definition.trim()} onCancel={() => setDraft(null)} onConfirm={() => {
            if (taken) { notify.error("This name is already used."); return; }
            onSave({ ...metric, name: metric.name.trim(), definition: metric.definition.trim() });
            setDraft(null);
          }} />
        </td>
      </tr>
    );
  }

  return (
    <WorkspacePage title="Metrics" onToggleSidebar={onToggleSidebar} actions={
      <button type="button" className="btn primary" disabled={!!draft || editing} onClick={() => setDraft({ id: uid("metric"), name: "", definition: "" })}>+ Add metric</button>
    }>
      <section className="conn-section">
        <p>What your numbers mean, agreed once. AI tools read this before they write SQL or explain a result, and a chart that names a metric shows its definition at the title.</p>
        {editing && <p>Save or cancel your dashboard edit before changing metrics.</p>}
        <div className="conn-table-wrap">
          <table className="conn-table metric-table">
            <thead><tr><th>Metric</th><th>Definition</th><th>SQL</th><th>Unit and target</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {!metrics.length && !draft && (
                <tr><td colSpan={5} className="conn-empty">No metrics yet. Add one, or ask the AI to draft them from your dashboards with the prompt draft-metrics.</td></tr>
              )}
              {metrics.map((metric) => draft?.id === metric.id ? form(draft) : (
                <tr key={metric.id}>
                  <td><strong>{metric.name}</strong>{used(metric.id) > 0 && <div className="conn-muted">{used(metric.id)} {used(metric.id) === 1 ? "chart" : "charts"}</div>}</td>
                  <td>{metric.definition || <span className="conn-muted">No definition</span>}</td>
                  <td>{metric.sql ? <code>{metric.sql}</code> : <span className="conn-muted">—</span>}</td>
                  <td>{[metric.unit, metric.target && `Target: ${metric.target}`, metric.lowerIsBetter && "Lower is better"].filter(Boolean).join(" · ") || <span className="conn-muted">—</span>}</td>
                  <td>
                    {removing === metric.id ? (
                      <RowActions label={metric.name} confirm="Remove" onCancel={() => setRemoving("")} onConfirm={() => { onRemove(metric.id); setRemoving(""); }} />
                    ) : (
                      <div className="conn-row-actions">
                        <button type="button" className="icon-btn" aria-label={`Edit ${metric.name}`} title="Edit" disabled={!!draft || editing} onClick={() => setDraft(metric)}><PencilIcon /></button>
                        <button type="button" className="icon-btn" aria-label={`Remove ${metric.name}`} title="Remove" disabled={!!draft || editing} onClick={() => setRemoving(metric.id)}><TrashIcon /></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {draft && isNew && form(draft)}
            </tbody>
          </table>
        </div>
      </section>
    </WorkspacePage>
  );
}
