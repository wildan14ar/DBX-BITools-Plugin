import type { ChangeEvent } from "react";
import type { DashboardTab } from "../types";

interface TabBarProps {
  tabs: DashboardTab[];
  activeId: string;
  editing: boolean;
  onOpen: (id: string) => void;
  onEdit: (change: "add" | "remove" | "left" | "right" | { title: string }) => void;
}

/** The tabs of a dashboard. While editing, the open one can be renamed, moved and removed. */
export default function TabBar({ tabs, activeId, editing, onOpen, onEdit }: TabBarProps) {
  if (!tabs.length && !editing) return null;
  const index = tabs.findIndex((tab) => tab.id === activeId);
  return (
    <div className="tab-bar">
      <div className="tab-list" role="tablist" aria-label="Dashboard tabs">
        {tabs.map((tab) => editing && tab.id === activeId ? (
          <span key={tab.id} className="tab active tab-edit" role="tab" aria-selected="true">
            <button type="button" aria-label="Move tab left" disabled={index === 0} onClick={() => onEdit("left")}>‹</button>
            <input value={tab.title} maxLength={60} aria-label="Tab name" onChange={(event: ChangeEvent<HTMLInputElement>) => onEdit({ title: event.currentTarget.value })} />
            <button type="button" aria-label="Move tab right" disabled={index === tabs.length - 1} onClick={() => onEdit("right")}>›</button>
            <button type="button" aria-label="Remove tab and keep its charts" title="Remove this tab; its charts move to the tab beside it" onClick={() => onEdit("remove")}>×</button>
          </span>
        ) : (
          <button key={tab.id} type="button" role="tab" aria-selected={tab.id === activeId} className={`tab${tab.id === activeId ? " active" : ""}`} onClick={() => onOpen(tab.id)}>{tab.title}</button>
        ))}
      </div>
      {editing && tabs.length < 20 && (
        <button type="button" className="tab tab-add" title={tabs.length ? undefined : "Splits this dashboard into tabs. The charts you have stay in the first one."} onClick={() => onEdit("add")}>
          {tabs.length ? "+ Add tab" : "+ Add tabs"}
        </button>
      )}
    </div>
  );
}
